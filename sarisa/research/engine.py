from __future__ import annotations

import asyncio
import re
import xml.etree.ElementTree as ET
from urllib.parse import quote_plus

import httpx
from pydantic import BaseModel, Field

from sarisa.core.config import SarisaSettings, get_settings
from sarisa.core.epistemic import EpistemicStatus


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
    citation_count: int | None = None
    epistemic_status: EpistemicStatus = EpistemicStatus.PREPRINT
    bibtex: str = ""


class ResearchReport(BaseModel):
    query: str
    papers: list[PaperCandidate] = Field(default_factory=list)
    sources_queried: list[str] = Field(default_factory=list)
    extracted_equations: list[str] = Field(default_factory=list)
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


def _extract_equations(texts: list[str]) -> list[str]:
    found: list[str] = []
    pat = re.compile(r"\$\$(.+?)\$\$|\$(.+?)\$")
    for txt in texts:
        for m in pat.finditer(txt):
            expr = (m.group(1) or m.group(2) or "").strip()
            if expr and expr not in found:
                found.append(expr)
    return found[:12]


class ResearchEngine:
    """Real multi-source scholarly fetcher querying arXiv, OpenAlex, Crossref & Semantic Scholar."""

    def __init__(self, settings: SarisaSettings | None = None, timeout_sec: float = 10.0) -> None:
        self.settings = settings or get_settings()
        self.timeout_sec = timeout_sec

    async def _fetch_arxiv(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = (
            f"https://export.arxiv.org/api/query?search_query=all:{quote_plus(query)}"
            f"&start=0&max_results={limit}"
        )
        resp = await client.get(url)
        resp.raise_for_status()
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
            p.bibtex = format_bibtex(p)
            papers.append(p)
        return papers

    async def _fetch_openalex(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = f"https://api.openalex.org/works?search={quote_plus(query)}&per-page={limit}&mailto={quote_plus(self.settings.research_contact_email)}"
        resp = await client.get(url)
        resp.raise_for_status()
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
            p.bibtex = format_bibtex(p)
            papers.append(p)
        return papers

    async def _fetch_crossref(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = f"https://api.crossref.org/works?query={quote_plus(query)}&rows={limit}"
        resp = await client.get(url, headers={"User-Agent": f"SarisaGPT/2.0 (mailto:{self.settings.research_contact_email})"})
        resp.raise_for_status()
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
            p = PaperCandidate(
                external_id=str(doi or title),
                source="crossref",
                title=title,
                authors=authors[:10],
                year=year if isinstance(year, int) else None,
                venue=venue,
                doi=doi,
                url=it.get("URL") or (f"https://doi.org/{doi}" if doi else ""),
                citation_count=it.get("is-referenced-by-count"),
                epistemic_status=EpistemicStatus.PEER_REVIEWED if venue_list else EpistemicStatus.PREPRINT,
            )
            p.bibtex = format_bibtex(p)
            papers.append(p)
        return papers

    async def _fetch_semantic_scholar(self, client: httpx.AsyncClient, query: str, limit: int) -> list[PaperCandidate]:
        url = (
            "https://api.semanticscholar.org/graph/v1/paper/search"
            f"?query={quote_plus(query)}&limit={limit}"
            "&fields=title,authors,year,abstract,citationCount,externalIds,url,venue"
        )
        resp = await client.get(url)
        resp.raise_for_status()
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
            p.bibtex = format_bibtex(p)
            papers.append(p)
        return papers

    async def search(
        self,
        query: str,
        limit_per_source: int = 5,
        sources: list[str] | None = None,
    ) -> ResearchReport:
        selected = sources or ["arxiv", "openalex", "crossref", "semantic_scholar"]
        warnings: list[str] = []
        raw_papers: list[PaperCandidate] = []

        async with httpx.AsyncClient(timeout=self.timeout_sec, follow_redirects=True) as client:
            tasks: list[tuple[str, asyncio.Future[list[PaperCandidate]] | object]] = []
            coros = []
            names = []
            for src in selected:
                if src == "arxiv":
                    names.append(src)
                    coros.append(self._fetch_arxiv(client, query, limit_per_source))
                elif src == "openalex":
                    names.append(src)
                    coros.append(self._fetch_openalex(client, query, limit_per_source))
                elif src == "crossref":
                    names.append(src)
                    coros.append(self._fetch_crossref(client, query, limit_per_source))
                elif src == "semantic_scholar":
                    names.append(src)
                    coros.append(self._fetch_semantic_scholar(client, query, limit_per_source))
            del tasks
            results = await asyncio.gather(*coros, return_exceptions=True)

        for src_name, res in zip(names, results, strict=True):
            if isinstance(res, Exception):
                warnings.append(f"{src_name} unavailable: {type(res).__name__}: {str(res)[:120]}")
            elif isinstance(res, list):
                raw_papers.extend(res)

        # Deduplicate by normalized DOI or normalized title
        deduped: list[PaperCandidate] = []
        seen_keys: set[str] = set()
        for p in raw_papers:
            key = (p.doi or re.sub(r"[^a-z0-9]", "", p.title.lower())).strip()
            if not key or key in seen_keys:
                continue
            seen_keys.add(key)
            deduped.append(p)

        equations = _extract_equations([p.abstract for p in deduped if p.abstract])
        return ResearchReport(
            query=query,
            papers=deduped,
            sources_queried=selected,
            extracted_equations=equations,
            warnings=warnings,
        )
