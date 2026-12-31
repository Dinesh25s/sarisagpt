"use client";
import { useEffect, useState, useRef } from "react";
import { Region } from "./Region";
import { Translate } from "./Translate";
import { LocalMic } from "./LocalMic";
import { useSaved } from "./Projects";
import { answer, say, interrupt } from "@/lib/pilot";
import type { OcrDocumentChunk } from "@/lib/hybrid-rag";
import type { ResearchPaper } from "@/lib/research-engine";
import {
  fixtures,
  mergePapers,
  fromProvider,
  exportReview,
  paper,
  included,
  toMetres,
  type Paper,
} from "@/lib/review";
import locales from "@/data/locales.json";
import { Mic, Square, Volume2, Library, ArrowUpRight } from "lucide-react";
export type Input = { id: string; label: string; value: number };
export function Desk({
  scope,
  language,
  change,
  mic,
  listening,
  draft,
  edit,
  chunks,
  upload,
  map,
  linked,
  study,
  visible,
  privateMode,
}: {
  privateMode: boolean;
  scope: string;
  language: string;
  change: (l: string) => void;
  mic: () => void;
  listening: boolean;
  draft: string;
  edit: (s: string) => void;
  chunks: OcrDocumentChunk[];
  upload: (f: FileList | null) => void;
  map: (x: Input | null) => void;
  linked: Input | null;
  study: () => void;
  visible: boolean;
}) {
  const [papers, put] = useSaved<Paper[]>(scope, "papers", []),
    [protocol, record] = useSaved<string[]>(scope, "protocol", []),
    [q, query] = useSaved(scope, "query", ""),
    [unit, prefer] = useSaved(scope, "metres", false),
    [joint, setJoint] = useSaved(scope, "joint", { mass: 2, length: 0.4 }),
    [history, log] = useSaved<string[]>(scope, "turns", []);
  const [capturing, capture] = useState(false),
    [cancel, reset] = useState(0);
  const [providers, choose] = useSaved(scope, "providers", [
      "arxiv",
      "openalex",
      "crossref",
      "semantic_scholar",
    ]),
    [speed, pace] = useSaved(scope, "speed", 1),
    [audit, stamp] = useSaved<string[]>(scope, "audit", []);
  const [filter, screen] = useState("All"),
    [term, find] = useState("");
  const [excerpt, mark] = useState("");
  const [tab, go] = useState(0),
    [focus, select] = useState(0),
    [pair, pick] = useState(1),
    [busy, wait] = useState(false),
    [status, tell] = useState(""),
    [reply, show] = useState(""),
    [pending, propose] = useState<typeof joint | null>(null),
    [noise, setNoise] = useState(""),
    [confirmed, confirmFrame] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      interrupt();
    },
    [],
  );
  useEffect(() => {
    if (!visible) {
      request.current?.abort();
      interrupt();
      tell("");
    }
  }, [visible]);
  useEffect(() => {
    const jump = () => {
      if (location.hash === "#voice") go(3);
    };
    jump();
    window.addEventListener("hashchange", jump);
    return () => window.removeEventListener("hashchange", jump);
  }, []);
  useEffect(() => {
    show("");
    propose(null);
  }, [draft]);
  const current = papers[focus],
    other = papers[pair];
  const selected = [current, other].filter(
    (p, i) => p && (i === 0 || p !== current),
  );
  function update(patch: Partial<Paper>) {
    if (patch.status || patch.decision)
      stamp([
        new Date().toISOString() +
          " · " +
          current.id +
          " · " +
          (patch.status || patch.decision),
        ...audit,
      ]);
    put(papers.map((p) => (p === current ? { ...p, ...patch } : p)));
    if (linked?.id === current.id) map(null);
    show("");
    confirmFrame(false);
  }
  function open(i: number) {
    mark("");
    select(i);
    go(1);
    show("");
    setNoise("");
    confirmFrame(false);
  }
  function append(incoming: Paper[]) {
    const next = mergePapers(papers, incoming);
    if (next.some((p) => p.id === linked?.id && p.status === "Retracted"))
      map(null);
    put(next);
    if (next.length > papers.length) {
      open(papers.length);
      if (next.length > papers.length + 1) pick(papers.length + 1);
    } else tell("Already indexed or no results.");
  }
  async function search() {
    if (privateMode) return tell("Online search is disabled in private mode.");
    if (
      !providers.length ||
      !q.trim() ||
      busy ||
      !confirm("Send only this query to " + providers.join(", ") + "?\n" + q)
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    wait(true);
    tell("");
    try {
      const r = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: q,
          limitPerSource: 4,
          direct: true,
          sources: providers,
        }),
        signal: controller.signal,
      });
      if (!r.ok) throw Error();
      const data = await r.json();
      const found = (data.papers as ResearchPaper[]).map(fromProvider);
      const warnings: string[] = data.warnings || [];
      record([
        new Date().toISOString() +
          " · " +
          q +
          " · " +
          providers.join(", ") +
          " · 4 per provider · " +
          found.length +
          " results · " +
          (warnings.length
            ? "Partial coverage · " + warnings.join(" · ")
            : "Correction status unchecked"),
        ...protocol,
      ]);
      if (controller.signal.aborted) return;
      append(found);
      tell(
        warnings.length
          ? "Partial coverage. See search history."
          : found.length + " records returned.",
      );
    } catch {
      tell(
        controller.signal.aborted
          ? "Search cancelled."
          : "Search unavailable. Local papers retained.",
      );
    } finally {
      wait(false);
    }
  }
  function ask(text: string) {
    interrupt();
    tell("");
    const a = answer(text, language, selected, joint.mass, joint.length);
    if (/second paper/i.test(text) && selected.length === 2) open(pair);
    if (/forget.*preference/i.test(text)) {
      prefer(false);
      a.text = "Preference removed.";
    } else if (
      /remember.*metre/i.test(text) &&
      confirm("Remember metres in this project?")
    ) {
      prefer(true);
      a.text = "Metres selected for this project.";
    }
    change(a.lang);
    show(a.text);
    propose(a.change);
    log([text + " → " + a.text, ...history].slice(0, 30));
  }
  function download(format: string) {
    if (papers.some((p) => p.decision === "Exclude" && !p.reason.trim()))
      return tell("Enter a reason for each exclusion first.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          exportReview(papers, format) +
            (format === "md"
              ? "\n\n## Protocol and decisions\n\n" +
                [...protocol, ...audit].join("\n\n")
              : ""),
        ],
        {
          type: "text/plain;charset=utf-8",
        },
      ),
    );
    a.download = "review." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const ids = [...new Set(chunks.map((c) => c.docId))];
  const filtered = chunks.filter((c) =>
    c.text.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <section className="study desk">
      <header>
        <span>
          <Library size={16} /> RESEARCH LIBRARY
        </span>
        <small>{scope ? "Saved on this device" : "Guest session"} · $0</small>
      </header>
      <h1>Evidence workspace</h1>
      <nav>
        {["Discover", "Read", "Compare", "Voice", "Export"].map((t, i) => (
          <button
            key={t}
            disabled={busy}
            aria-pressed={tab === i}
            onClick={() => {
              if (listening) mic();
              go(i);
              tell("");
              interrupt();
              show("");
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === 0 && (
        <article>
          <h2>Find research</h2>
          <p>
            Search indexed passages as you type. Online search shares only your
            approved query.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <input
              aria-label="Search query"
              placeholder="Search by topic or phrase"
              value={q}
              onChange={(e) => query(e.target.value)}
              disabled={busy}
            />
            {busy ? (
              <button type="button" onClick={() => request.current?.abort()}>
                Cancel
              </button>
            ) : (
              <button className="cta" disabled={!q.trim() || !providers.length}>
                Search online <ArrowUpRight size={15} />
              </button>
            )}
          </form>
          <details>
            <summary>Search protocol · {providers.length} providers</summary>
            {["arxiv", "openalex", "crossref", "semantic_scholar"].map((p) => (
              <label key={p}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={providers.includes(p)}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...providers, p]
                        : providers.filter((x) => x !== p),
                    )
                  }
                />
                {p}
              </label>
            ))}
            <button
              disabled={!q.trim() || busy}
              onClick={() => query(q + " limitations conflicting results")}
            >
              Find contrary evidence · edit query
            </button>
          </details>
          <footer>
            <label>
              Upload files
              <input
                hidden
                multiple
                type="file"
                onChange={(e) => {
                  upload(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              disabled={busy}
              onClick={() => {
                const title = prompt("Source title");
                if (title?.trim()) append([paper(crypto.randomUUID(), title)]);
              }}
            >
              Add citation
            </button>
            <button disabled={busy} onClick={() => append(fixtures())}>
              Load fictional examples
            </button>
          </footer>
          <Region language={language} append={append} />
          {ids.length > 0 && (
            <p>
              {ids.length} {ids.length === 1 ? "file" : "files"} ·{" "}
              {filtered.length} matching{" "}
              {filtered.length === 1 ? "passage" : "passages"}
            </p>
          )}
          {filtered.map((c) => (
            <details key={c.id}>
              <summary>
                {c.filename} · v{c.version} · p. {c.page}
              </summary>
              <p>{c.text}</p>
              <button
                onClick={() =>
                  append([
                    {
                      ...paper(crypto.randomUUID(), c.filename),
                      scope: "Indexed passage",
                      version: c.id,
                      origin: "Upload",
                      body: c.text,
                      locator: "v" + c.version + " p. " + c.page,
                    },
                  ])
                }
              >
                Add passage to review
              </button>
            </details>
          ))}
          <details>
            <summary>Search history ({protocol.length})</summary>
            {protocol.map((s, i) => (
              <p key={i}>{s}</p>
            ))}
          </details>
        </article>
      )}
      {tab === 0 && (
        <article>
          <h2>Sources · {papers.length}</h2>
          {!papers.length && (
            <p>Start with a paper, a saved passage or the example dataset.</p>
          )}
          {papers.length > 0 && (
            <div className="fields">
              <input
                aria-label="Filter sources"
                value={term}
                onChange={(e) => find(e.target.value)}
                placeholder="Filter title, author, DOI or year"
              />
              <select
                aria-label="Screening filter"
                value={filter}
                onChange={(e) => screen(e.target.value)}
              >
                {["All", "Review", "Include", "Exclude", "Retracted"].map(
                  (f) => (
                    <option key={f}>{f}</option>
                  ),
                )}
              </select>
            </div>
          )}
          {papers.map(
            (p, i) =>
              (filter === "All" ||
                filter ===
                  (p.status === "Retracted" ? "Retracted" : p.decision)) &&
              [p.title, ...p.authors, p.doi, p.year]
                .join(" ")
                .toLowerCase()
                .includes(term.trim().toLowerCase()) && (
                <button
                  className="paperrow"
                  key={p.id}
                  disabled={busy}
                  onClick={() => open(i)}
                >
                  <strong>
                    {i + 1}. {p.title}
                  </strong>
                  <small>
                    {p.status === "Retracted" ? "Retracted" : p.decision} ·{" "}
                    {p.scope}
                  </small>
                </button>
              ),
          )}
        </article>
      )}
      {(tab === 1 || tab === 2) && !current && (
        <article>
          <button onClick={() => go(0)}>Add a source in Discover →</button>
        </article>
      )}
      {tab === 1 && current && (
        <article>
          <select
            aria-label="Read source"
            value={focus}
            onChange={(e) => open(+e.target.value)}
          >
            {papers.map((p, i) => (
              <option key={p.id} value={i}>
                {p.title}
              </option>
            ))}
          </select>
          <p>
            {current.origin} · {current.scope} ·{" "}
            {current.year ?? "Unknown year"} · Review status unverified
          </p>
          {current.url.match(/^https?:\/\//) && (
            <a target="_blank" rel="noreferrer" href={current.url}>
              Open source ↗
            </a>
          )}
          <blockquote
            onMouseUp={() => {
              const s = window.getSelection()?.toString().trim() || "";
              if (s && current.body.includes(s)) mark(s);
            }}
          >
            {excerpt && current.body.includes(excerpt) ? (
              <>
                {current.body.slice(0, current.body.indexOf(excerpt))}
                <mark>{excerpt}</mark>
                {current.body.slice(
                  current.body.indexOf(excerpt) + excerpt.length,
                )}
              </>
            ) : (
              current.body ||
              "Metadata only. Upload an authorized copy for passage-level reading."
            )}
          </blockquote>
          {excerpt && current.body.includes(excerpt) && (
            <p>
              {/RMSE/i.test(excerpt)
                ? "RMSE is the square root of the average squared error. Check the dimensions and sampling interval."
                : /σ|standard deviation/i.test(excerpt)
                  ? "σ represents standard deviation. Variance is σ². Confirm the sensor and frame."
                  : "Review the original notation and units. No verified interpretation available."}{" "}
              <button
                onClick={() => {
                  update({ notes: current.notes + " " + excerpt });
                  mark("");
                }}
              >
                Copy to editable notes
              </button>
            </p>
          )}
          {current.origin === "Manual" && (
            <div className="fields">
              <label>
                Authors
                <input
                  placeholder="Separate with ;"
                  value={current.authors.join(";")}
                  onChange={(e) =>
                    update({ authors: e.target.value.split(";") })
                  }
                />
              </label>
              <label>
                DOI
                <input
                  value={current.doi}
                  onChange={(e) => update({ doi: e.target.value })}
                />
              </label>
              <label>
                Year
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={current.year ?? ""}
                  onChange={(e) =>
                    update({ year: Number(e.target.value) || null })
                  }
                />
              </label>
            </div>
          )}
          {current.scope === "Abstract" && (
            <p>
              Only the abstract is available. Full methods cannot be verified
              here.
            </p>
          )}
          <div className="fields">
            {(
              [
                "locator",
                "metric",
                "outcome",
                "conditions",
                "notes",
                "reason",
              ] as const
            ).map((k) => (
              <label key={k}>
                {k}
                <input
                  value={current[k]}
                  onChange={(e) => update({ [k]: e.target.value })}
                />
              </label>
            ))}
            <label>
              Screening
              <select
                value={current.decision}
                onChange={(e) =>
                  update({ decision: e.target.value as Paper["decision"] })
                }
              >
                {["Review", "Include", "Exclude"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Manual status
              <select
                disabled={
                  current.status === "Retracted" &&
                  current.origin === "openalex"
                }
                value={current.status}
                onChange={(e) =>
                  update({ status: e.target.value as Paper["status"] })
                }
              >
                {["Unchecked", "Corrected", "Retracted"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          {current.status === "Retracted" && (
            <p role="alert">
              Excluded. Recheck earlier reports and downloaded copies.
            </p>
          )}
          <details>
            <summary>Use as a simulation input</summary>
            <p>
              Only position standard deviation in the simulated tag frame is
              supported. Verify the original units and locator.
            </p>
            <input
              aria-label="Position standard deviation"
              placeholder="40 mm"
              value={noise}
              onChange={(e) => {
                setNoise(e.target.value);
                confirmFrame(false);
              }}
            />
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => confirmFrame(e.target.checked)}
              />
              I verified the tag frame, standard deviation and source.
            </label>
            <button
              className="cta"
              disabled={
                !confirmed ||
                !included(current) ||
                !current.locator ||
                !toMetres(noise)
              }
              onClick={() => {
                map({
                  value: toMetres(noise)!,
                  label:
                    current.title + " · " + current.locator + " · " + noise,
                  id: current.id,
                });
                study();
              }}
            >
              Review in simulator
            </button>
          </details>
          <footer>
            <button onClick={() => go(2)}>Compare →</button>
            <button
              onClick={() => {
                if (confirm("Remove this source?")) {
                  if (linked?.id === current.id) map(null);
                  put(papers.filter((p) => p !== current));
                  open(0);
                  go(0);
                }
              }}
            >
              Remove source
            </button>
          </footer>
        </article>
      )}
      {tab === 2 && current && (
        <article>
          <h2>Compare reported evidence</h2>
          {[focus, pair].map((v, i) => (
            <select
              key={i}
              aria-label={"Paper " + (i + 1)}
              value={papers[v] ? v : ""}
              onChange={(e) => {
                (i ? pick : select)(+e.target.value);
                confirmFrame(false);
                setNoise("");
                show("");
              }}
            >
              <option disabled value="">
                Choose a source
              </option>
              {papers.map((p, k) => (
                <option key={p.id} value={k}>
                  {p.title}
                </option>
              ))}
            </select>
          ))}
          {selected.map((p) => (
            <button
              key={p.id}
              className="paperrow"
              onClick={() => open(papers.indexOf(p))}
            >
              {p.metric} · {p.outcome}
              <small>
                {p.conditions} · {p.locator}
              </small>
            </button>
          ))}
          <blockquote>
            {
              answer("compare", language, selected, joint.mass, joint.length)
                .text
            }
          </blockquote>
          <button className="cta" onClick={() => go(3)}>
            Discuss with Sarisa →
          </button>
        </article>
      )}
      {tab === 3 && (
        <article>
          <h2>Talk to Sarisa</h2>
          <p>
            Choose a language and review the transcript before sending. Local
            mic stays on this computer. Browser mic may use an external service.
          </p>
          <div className="language-bar">
            {[
              ["en-US", "English"],
              ["te-IN", "తెలుగు"],
              ["hi-IN", "हिन्दी"],
            ].map(([id, label]) => (
              <button
                key={id}
                lang={id}
                disabled={capturing || listening}
                aria-pressed={language === id}
                onClick={() => {
                  interrupt();
                  change(id);
                  show("");
                  tell("");
                }}
              >
                {label}
              </button>
            ))}
            <select
              aria-label="Speech language"
              disabled={capturing || listening}
              value={language}
              onChange={(e) => {
                interrupt();
                change(e.target.value);
                show("");
              }}
            >
              {locales.map(([code, name]) => (
                <option
                  key={code}
                  value={code === "en" ? "en-US" : code + "-IN"}
                >
                  {name}
                </option>
              ))}
            </select>
          </div>
          <p className="voice-scope">
            {selected.map((p) => p.title).join(" + ") || "No papers selected"} ·{" "}
            {unit ? "Metres" : "SI units"}
          </p>
          <label>
            Playback speed · {speed}×
            <input
              type="range"
              min="0.75"
              max="1.5"
              step="0.25"
              value={speed}
              onChange={(e) => pace(+e.target.value)}
            />
          </label>
          <textarea
            rows={3}
            aria-label="Editable transcript"
            lang={language}
            readOnly={capturing || listening}
            placeholder={
              language === "te-IN"
                ? "జీ పీ ఎస్ లో ఎంత శబ్దం ఉంది?"
                : language === "hi-IN"
                  ? "जी पी एस में कितना शोर है?"
                  : "Ask about GPS noise, torque or two papers…"
            }
            value={draft}
            onChange={(e) => {
              edit(e.target.value);
              show("");
              propose(null);
            }}
          />
          <footer>
            {["te-IN", "en-US", "hi-IN"].includes(language) && (
              <LocalMic
                enabled={visible && !listening}
                edit={edit}
                locale={language}
                cancel={cancel}
                onBusy={capture}
              />
            )}
            <button disabled={capturing || privateMode} onClick={mic}>
              <Mic size={16} />
              {listening ? "End dictation" : "Browser mic"}
            </button>
            <button
              className="cta"
              disabled={!draft.trim() || listening || capturing}
              onClick={() => ask(draft)}
            >
              Ask Sarisa
            </button>
            <button
              onClick={() => {
                interrupt();
                if (listening) mic();
                reset((n) => n + 1);
                tell("Stopped");
              }}
            >
              <Square size={14} /> Stop
            </button>
          </footer>
          {!reply && (
            <div className="voice-examples">
              <small>Try an example</small>
              {(language === "te-IN"
                ? ["జీ పీ ఎస్ శబ్దం ఎంత?", "రెండు పత్రాలను పోల్చండి"]
                : language === "hi-IN"
                  ? [
                      "जी पी एस में कितना शोर है?",
                      "दोनों शोधपत्रों की तुलना करो",
                    ]
                  : ["What is the GPS noise?", "Compare both papers"]
              ).map((x) => (
                <button
                  disabled={listening || capturing}
                  key={x}
                  onClick={() => edit(x)}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
          {reply && (
            <>
              <blockquote>{reply}</blockquote>
              <button
                disabled={capturing || listening}
                onClick={() => void say(reply, language, tell, speed)}
              >
                <Volume2 size={16} /> Listen
              </button>
              {pending && (
                <button
                  className="cta"
                  onClick={() => {
                    setJoint(pending);
                    propose(null);
                  }}
                >
                  Confirm {pending.mass} kg · {pending.length} m
                </button>
              )}
            </>
          )}
          <Translate key={draft} text={draft} />
          <details>
            <summary>Project transcript ({history.length})</summary>
            {history.map((s, i) => (
              <p key={i}>{s}</p>
            ))}
          </details>
        </article>
      )}
      {tab === 4 && (
        <article>
          <h2>Export review</h2>
          <p>
            {papers.filter(included).length} included of {papers.length}{" "}
            records. Bibliographies include accepted records only. CSV and
            reports include screening decisions. The report includes search
            queries and the screening history. Review fields and titles for
            private details before sharing. No source text or private notes are
            appended.
          </p>
          <footer>
            {["csv", "bib", "ris", "md"].map((f, i) => (
              <button className="cta" key={f} onClick={() => download(f)}>
                {["CSV", "BibTeX", "RIS", "Report"][i]}
              </button>
            ))}
          </footer>
        </article>
      )}
      {status && <article role="status">{status}</article>}
    </section>
  );
}
