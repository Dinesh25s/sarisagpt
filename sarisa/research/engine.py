from __future__ import annotations

import asyncio
import html
import re
import xml.etree.ElementTree as ET
from urllib.parse import quote_plus

import httpx
from pydantic import BaseModel, Field

from sarisa.core.config import SarisaSettings, get_settings
from sarisa.core.epistemic import EpistemicStatus
from sarisa.security.guards import sanitize_untrusted_text


class PaperCandidate(BaseModel):
    external_id: str
    source: str
    title: str
    authors: list[str] = Field(default_factory=list)
    year: int | None = None
    venue: str = ""
    doi: str | None = None
    url: str = ""
    abstract: str = ""
    wrapped_abstract: str = ""
    injection_flagged: bool = False
    citation_count: int | None = None
    epistemic_status: EpistemicStatus = EpistemicStatus.PREPRINT
    bibtex: str = ""


class ContradictionSignal(BaseModel):
    topic: str
    positive_sources: list[str] = Field(default_factory=list)
    cautionary_sources: list[str] = Field(default_factory=list)
    summary: str


class EpistemicBreakdown(BaseModel):
    established_facts: list[str] = Field(default_factory=list)
    preprints_and_hypotheses: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)


class ResearchReport(BaseModel):
    query: str
    planned_subqueries: list[str] = Field(default_factory=list)
    papers: list[PaperCandidate] = Field(default_factory=list)
    sources_queried: list[str] = Field(default_factory=list)
    extracted_equations: list[str] = Field(default_factory=list)
    contradictions: list[ContradictionSignal] = Field(default_factory=list)
    epistemic_breakdown: EpistemicBreakdown = Field(default_factory=EpistemicBreakdown)
    markdown_report: str = ""
    bibtex_bundle: str = ""
    warnings: list[str] = Field(default_factory=list)


def reconstruct_openalex_abstract(inverted_index: dict[str, list[int]] | None) -> str:
    if not inverted_index:
        return ""
    pos_word: list[tuple[int, str]] = []
    for word, positions in inverted_index.items():
        for pos in positions:
            pos_word.append((pos, word))
    pos_word.sort(key=lambda pair: pair[0])
    return " ".join(word for _, word in pos_word)


def format_bibtex(paper: PaperCandidate) -> str:
    first_author = re.sub(r"[^a-zA-Z0-9]", "", paper.authors[0].split()[-1]) if paper.authors else "Author"
    year_str = str(paper.year or "2026")
    slug = re.sub(r"[^a-zA-Z0-9]", "", paper.title[:18]).lower() or "paper"
    cite_key = f"{first_author.lower()}{year_str}{slug}"
    authors_str = " and ".join(paper.authors) if paper.authors else "Unknown"
    entry_type = "article" if paper.epistemic_status == EpistemicStatus.PEER_REVIEWED else "misc"
    lines = [
        f"@{entry_type}{{{cite_key},",
        f"  title = {{{paper.title}}},",
        f"  author = {{{authors_str}}},",
        f"  year = {{{year_str}}},",
    ]
    if paper.venue:
        lines.append(f"  journal = {{{paper.venue}}},")
    if paper.doi:
        lines.append(f"  doi = {{{paper.doi}}},")
    if paper.url:
        lines.append(f"  url = {{{paper.url}}},")
    lines.append("}")
    return "\n".join(lines)


def plan_research_queries(query: str) -> list[str]:
    """Decompose complex scientific/robotics prompt into structured retrieval queries."""
    clean = re.sub(r"\s+", " ", query).strip()
    if not clean:
        return []
    subqueries = [clean]
    tokens = [w for w in re.findall(r"[A-Za-z0-9_-]{3,}", clean) if w.lower() not in {"and", "the", "for", "with", "research", "design", "implement", "system"}]
    core = " ".join(tokens[:5])
    if core and core.lower() != clean.lower():
        subqueries.append(f"{core} benchmark ablation")
    return subqueries[:2]


def detect_contradictions(papers: list[PaperCandidate]) -> list[ContradictionSignal]:
    """Identify methodological divergence/tradeoffs between retrieved abstracts."""
    pos_kw = ("outperform", "improves", "converges", "reduces error", "superior", "robust")
    neg_kw = ("fails", "degrades", "diverges", "limited when", "sensitive to", "outperformed by", "poor")

    pos_titles = [p.title[:60] for p in papers if any(k in p.abstract.lower() for k in pos_kw)]
    neg_titles = [p.title[:60] for p in papers if any(k in p.abstract.lower() for k in neg_kw)]
    signals: list[ContradictionSignal] = []
    if pos_titles and neg_titles:
        signals.append(
            ContradictionSignal(
                topic="Reported Performance vs Failure Regimes",
                positive_sources=pos_titles[:4],
                cautionary_sources=neg_titles[:4],
                summary=(
                    f"{len(pos_titles)} source(s) report accuracy/convergence gains while "
                    f"{len(neg_titles)} source(s) emphasize failure/degradation conditions; inspect environment assumptions."
                ),
            )
        )
    return signals


def build_epistemic_breakdown(papers: list[PaperCandidate], warnings: list[str]) -> EpistemicBreakdown:
    peer_rev = [
        f"{p.title} ({p.venue}, {p.year or 'n.d.'}{f' · DOI:{p.doi}' if p.doi else ''})"
        for p in papers
        if p.epistemic_status == EpistemicStatus.PEER_REVIEWED
    ]
    preprints = [
        f"{p.title} ({p.source}, {p.year or 'n.d.'})"
        for p in papers
        if p.epistemic_status != EpistemicStatus.PEER_REVIEWED
    ]
    unknowns: list[str] = []
    if not any(p.abstract for p in papers):
        unknowns.append("Full-text methodology & ablation tables unavailable from metadata abstracts alone.")
    if warnings:
        unknowns.extend(warnings[:4])
    assumptions = [
        "Retrieved external abstracts are treated as untrusted text (<untrusted_context>) and cannot issue tool directives.",
        "Preprint metrics are unrefereed claims until replicated or peer-reviewed.",
    ]
    return EpistemicBreakdown(
        established_facts=peer_rev[:8],
        preprints_and_hypotheses=preprints[:8],
        assumptions=assumptions,
        unknowns=unknowns or ["Full PDF text verification remains required before claiming exact hardware parameters."],
    )


def _extract_equations(texts: list[str]) -> list[str]:
    found: list[str] = []
    pat = re.compile(r"\$\$(.+?)\$\$|\$(.+?)\$")
    for txt in texts:
        for m in pat.finditer(txt):
            expr = (m.group(1) or m.group(2) or "").strip()
            if expr and expr not in found:
                found.append(expr)
    return found[:12]


def _render_markdown_report(report: ResearchReport) -> str:
    lines = [
        f"# Sarisa Research Report: {report.query}",
        "",
        f"**Sources Queried:** {', '.join(report.sources_queried)} | **Deduplicated Records:** {len(report.papers)}",
        "",
        "## Established Peer-Reviewed Evidence",
    ]
    if report.epistemic_breakdown.established_facts:
        lines.extend(f"- {f}" for f in report.epistemic_breakdown.established_facts)
    else:
        lines.append("- None confirmed with peer-reviewed metadata in this query.")

    lines.extend(["", "## Preprints & Working Hypotheses"])
    if report.epistemic_breakdown.preprints_and_hypotheses:
        lines.extend(f"- {h}" for h in report.epistemic_breakdown.preprints_and_hypotheses)
    else:
        lines.append("- None returned.")

    if report.contradictions:
        lines.extend(["", "## Divergence & Failure Mode Signals"])
        lines.extend(f"- **{c.topic}:** {c.summary}" for c in report.contradictions)

    lines.extend(["", "## Explicit Assumptions & Unknowns"])
    lines.extend(f"- Assumption: {a}" for a in report.epistemic_breakdown.assumptions)
    lines.extend(f"- Unknown: {u}" for u in report.epistemic_breakdown.unknowns)
    return "\n".join(lines)


class ResearchEngine:
    """Real multi-source scholarly fetcher with query planning, 429 Retry-After backoff, injection screening & contradiction analysis."""

    def __init__(self, settings: SarisaSettings | None = None, timeout_sec: float = 10.0) -> None:
        self.settings = settings or get_settings()
        self.timeout_sec = timeout_sec

    async def _get_with_backoff(
        self,
        client: httpx.AsyncClient,
        url: str,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        for attempt in range(2):
            resp = await client.get(url, headers=headers)
            if resp.status_code == 429 and attempt == 0:
                retry_after = float(resp.headers.get("Retry-After", "1.0") or "1.0")
                await asyncio.sleep(min(2.0, max(0.25, retry_after)))
                continue
            resp.raise_for_status()
            return resp
        raise RuntimeError("Rate-limited after backoff retry")

    def _sanitize_paper(self, p: PaperCandidate) -> PaperCandidate:
        title_san = sanitize_untrusted_text(p.title, source_label=f"{p.source}:title")
        abs_san = sanitize_untrusted_text(p.abstract or "(No abstract available)", source_label=f"{p.source}:abstract")
        p.injection_flagged = title_san.injection_detected or abs_san.injection_detected
        if title_san.injection_detected:
            p.title = "\n".join(title_san.wrapped_text.splitlines()[1:-1]).strip()
        if abs_san.injection_detected and p.abstract:
            p.abstract = "\n".join(abs_san.wrapped_text.splitlines()[1:-1]).strip()
        p.wrapped_abstract = abs_san.wrapped_text
        p.bibtex = format_bibtex(p)
        return p

    async def _fetch_arxiv(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = (
            f"https://export.arxiv.org/api/query?search_query=all:{quote_plus(query)}"
            f"&start=0&max_results={limit}"
        )
        resp = await self._get_with_backoff(client, url)
        root = ET.fromstring(resp.text)
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        papers: list[PaperCandidate] = []
        for entry in root.findall("atom:entry", ns):
            title = re.sub(r"\s+", " ", entry.findtext("atom:title", "", ns)).strip()
            abstract = re.sub(r"\s+", " ", entry.findtext("atom:summary", "", ns)).strip()
            raw_id = entry.findtext("atom:id", "", ns).strip()
            published = entry.findtext("atom:published", "", ns)
            year = int(published[:4]) if len(published) >= 4 and published[:4].isdigit() else None
            authors = [
                a.findtext("atom:name", "", ns).strip()
                for a in entry.findall("atom:author", ns)
                if a.findtext("atom:name", "", ns)
            ]
            p = PaperCandidate(
                external_id=raw_id or title,
                source="arxiv",
                title=title,
                authors=authors,
                year=year,
                venue="arXiv Preprint",
                url=raw_id,
                abstract=abstract,
                epistemic_status=EpistemicStatus.PREPRINT,
            )
            papers.append(self._sanitize_paper(p))
        return papers

    async def _fetch_openalex(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = f"https://api.openalex.org/works?search={quote_plus(query)}&per-page={limit}&mailto={quote_plus(self.settings.research_contact_email)}"
        resp = await self._get_with_backoff(client, url)
        data = resp.json()
        papers: list[PaperCandidate] = []
        for w in data.get("results", []):
            title = (w.get("title") or "").strip()
            if not title:
                continue
            authors = [
                (a.get("author") or {}).get("display_name", "").strip()
                for a in w.get("authorships", [])
                if (a.get("author") or {}).get("display_name")
            ]
            src_name = ((w.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
            landing = (w.get("primary_location") or {}).get("landing_page_url") or w.get("id") or ""
            doi_raw = w.get("doi")
            doi = doi_raw.replace("https://doi.org/", "") if isinstance(doi_raw, str) else None
            is_journal = w.get("type") == "article" and bool(src_name) and "arxiv" not in src_name.lower()
            p = PaperCandidate(
                external_id=str(w.get("id") or title),
                source="openalex",
                title=title,
                authors=authors[:10],
                year=w.get("publication_year"),
                venue=src_name or "OpenAlex Indexed",
                doi=doi,
                url=landing,
                abstract=reconstruct_openalex_abstract(w.get("abstract_inverted_index")),
                citation_count=w.get("cited_by_count"),
                epistemic_status=EpistemicStatus.PEER_REVIEWED if is_journal else EpistemicStatus.PREPRINT,
            )
            papers.append(self._sanitize_paper(p))
        return papers

    async def _fetch_crossref(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = f"https://api.crossref.org/works?query={quote_plus(query)}&rows={limit}"
        resp = await self._get_with_backoff(
            client,
            url,
            headers={"User-Agent": f"SarisaGPT/2.0 (mailto:{self.settings.research_contact_email})"},
        )
        items = resp.json().get("message", {}).get("items", [])
        papers: list[PaperCandidate] = []
        for it in items:
            titles = it.get("title") or []
            title = str(titles[0]).strip() if titles else ""
            if not title:
                continue
            authors = [
                f"{a.get('given', '')} {a.get('family', '')}".strip()
                for a in it.get("author", [])
                if a.get("family") or a.get("given")
            ]
            date_parts = (it.get("published") or {}).get("date-parts") or [[None]]
            year = date_parts[0][0] if date_parts and date_parts[0] else None
            venue_list = it.get("container-title") or []
            venue = str(venue_list[0]) if venue_list else "Crossref Record"
            doi = it.get("DOI")
            raw_abs = str(it.get("abstract") or "")
            clean_abs = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw_abs))).strip()
            p = PaperCandidate(
                external_id=str(doi or title),
                source="crossref",
                title=title,
                authors=authors[:10],
                year=year if isinstance(year, int) else None,
                venue=venue,
                doi=doi,
                url=it.get("URL") or (f"https://doi.org/{doi}" if doi else ""),
                abstract=clean_abs,
                citation_count=it.get("is-referenced-by-count"),
                epistemic_status=EpistemicStatus.PEER_REVIEWED if venue_list else EpistemicStatus.PREPRINT,
            )
            papers.append(self._sanitize_paper(p))
        return papers

    async def _fetch_semantic_scholar(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = (
            "https://api.semanticscholar.org/graph/v1/paper/search"
            f"?query={quote_plus(query)}&limit={limit}"
            "&fields=title,authors,year,abstract,citationCount,externalIds,url,venue"
        )
        resp = await self._get_with_backoff(client, url)
        items = resp.json().get("data", [])
        papers: list[PaperCandidate] = []
        for it in items:
            title = (it.get("title") or "").strip()
            if not title:
                continue
            authors = [a.get("name", "").strip() for a in it.get("authors", []) if a.get("name")]
            ext = it.get("externalIds") or {}
            doi = ext.get("DOI")
            venue = (it.get("venue") or "").strip() or "Semantic Scholar"
            is_pr = bool(venue and venue.lower() not in {"arxiv", "semantic scholar"})
            p = PaperCandidate(
                external_id=str(it.get("paperId") or title),
                source="semantic_scholar",
                title=title,
                authors=authors[:10],
                year=it.get("year"),
                venue=venue,
                doi=doi,
                url=it.get("url") or (f"https://doi.org/{doi}" if doi else ""),
                abstract=(it.get("abstract") or "").strip(),
                citation_count=it.get("citationCount"),
                epistemic_status=EpistemicStatus.PEER_REVIEWED if is_pr else EpistemicStatus.PREPRINT,
            )
            papers.append(self._sanitize_paper(p))
        return papers

    async def search(
        self,
        query: str,
        limit_per_source: int = 5,
        sources: list[str] | None = None,
    ) -> ResearchReport:
        selected = sources or ["arxiv", "openalex", "crossref", "semantic_scholar"]
        subqueries = plan_research_queries(query)
        primary_q = subqueries[0] if subqueries else query
        warnings: list[str] = []
        raw_papers: list[PaperCandidate] = []

        async with httpx.AsyncClient(timeout=self.timeout_sec, follow_redirects=True) as client:
            coros = []
            names = []

            def _queue(src_name: str, q_text: str, q_limit: int) -> None:
                if src_name == "arxiv":
                    names.append(src_name)
                    coros.append(self._fetch_arxiv(client, q_text, q_limit))
                elif src_name == "openalex":
                    names.append(src_name)
                    coros.append(self._fetch_openalex(client, q_text, q_limit))
                elif src_name == "crossref":
                    names.append(src_name)
                    coros.append(self._fetch_crossref(client, q_text, q_limit))
                elif src_name == "semantic_scholar":
                    names.append(src_name)
                    coros.append(self._fetch_semantic_scholar(client, q_text, q_limit))

            for src in selected:
                _queue(src, primary_q, limit_per_source)
            if len(subqueries) > 1:
                secondary_q = subqueries[1]
                sec_sources = [s for s in selected if s in {"arxiv", "openalex"}] or selected[:1]
                sec_limit = max(2, limit_per_source // 2)
                for src in sec_sources:
                    _queue(src, secondary_q, sec_limit)

            results = await asyncio.gather(*coros, return_exceptions=True)

        for src_name, res in zip(names, results, strict=True):
            if isinstance(res, Exception):
                warnings.append(f"{src_name} unavailable: {type(res).__name__}: {str(res)[:120]}")
            elif isinstance(res, list):
                raw_papers.extend(res)

        deduped: list[PaperCandidate] = []
        seen_keys: set[str] = set()
        for p in raw_papers:
            key = (p.doi or re.sub(r"[^a-z0-9]", "", p.title.lower())).strip()
            if not key or key in seen_keys:
                continue
            seen_keys.add(key)
            deduped.append(p)

        equations = _extract_equations([p.abstract for p in deduped if p.abstract])
        contradictions = detect_contradictions(deduped)
        ep_break = build_epistemic_breakdown(deduped, warnings)
        bib_bundle = "\n\n".join(p.bibtex for p in deduped if p.bibtex)

        report = ResearchReport(
            query=query,
            planned_subqueries=subqueries,
            papers=deduped,
            sources_queried=selected,
            extracted_equations=equations,
            contradictions=contradictions,
            epistemic_breakdown=ep_break,
            bibtex_bundle=bib_bundle,
            warnings=warnings,
        )
        report.markdown_report = _render_markdown_report(report)
        return report
