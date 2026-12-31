"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  FlaskConical,
  Play,
  Rocket,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { LabSection } from "./types";

export function HomePanel({
  onNavigate,
  onLaunchFlagshipChat,
  pythonConnected,
}: {
  onNavigate: (sec: LabSection) => void;
  onLaunchFlagshipChat: () => void;
  pythonConnected: boolean;
}) {
  return (
    <div className="space-y-5">
      <div className="sr-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-[var(--accent-cyan)]">
              <FlaskConical className="h-3.5 w-3.5" />
              SARISA ROBOTICS · AUTONOMOUS RESEARCH LABORATORY
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Sarisa — Robotics, Physics, Coding & Scientific Verification Platform
            </h1>
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              Engineered for aerial autonomy, ROS 2 systems, manipulator kinematics, mathematical verification, and low-cost open-weight model orchestration (Qwen4-35B-A3B, DeepSeek V4.1 Flash 1214, Gemma 4 26B-A4B &amp; optional restricted Kimi K3.1 Pro).
            </p>
          </div>
          <div className="flex flex-col gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium ${
                pythonConnected
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-cyan-500/30 bg-cyan-500/10 text-[var(--accent-cyan)]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {pythonConnected
                ? "Python FastAPI + SymPy/SciPy Worker Online"
                : "AWS Amplify Serverless Parity + WebGPU Active"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 font-medium text-[var(--accent-amber)]">
              <ShieldAlert className="h-3.5 w-3.5" />
              Physical Hardware Actuation Locked by Default
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate("robotics")}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-cyan)] px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:opacity-90"
          >
            <Rocket className="h-4 w-4" />
            Open Flagship EKF Precision Landing Lab
          </button>
          <button
            type="button"
            onClick={onLaunchFlagshipChat}
            className="sr-panel-strong inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold hover:border-cyan-500/40"
          >
            Ask Chat Copilot: Design EKF Landing System
          </button>
          <button
            type="button"
            onClick={() => onNavigate("experiments")}
            className="sr-panel-strong inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold hover:border-cyan-500/40"
          >
            Run SarisaBench Suite
          </button>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            id: "research" as LabSection,
            title: "Deep Research Engine",
            desc: "Live arXiv, OpenAlex, Crossref & Semantic Scholar queries with BibTeX & epistemic tags.",
          },
          {
            id: "math" as LabSection,
            title: "Mathematics & KaTeX",
            desc: "Symbolic/numerical calculus, finite-difference residuals & exportable Jupyter .ipynb.",
          },
          {
            id: "physics" as LabSection,
            title: "Physics & Aerodynamics",
            desc: "7D SI dimensional verifier, RK4 damped dynamics & rotor hover momentum theory.",
          },
          {
            id: "code" as LabSection,
            title: "Sarisa Code Sandbox",
            desc: "Path-jailed file browser, unified diffs, AST/URDF checks & test sandbox.",
          },
        ].map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => onNavigate(card.id)}
            className="sr-panel flex flex-col items-start rounded-xl p-4 text-left transition hover:border-cyan-500/40"
          >
            <h3 className="font-display text-sm font-semibold">{card.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">{card.desc}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

interface ResearchPaperItem {
  externalId?: string;
  external_id?: string;
  source: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string;
  abstract: string;
  citationCount?: number | null;
  citation_count?: number | null;
  epistemicStatus?: string;
  epistemic_status?: string;
  bibtex: string;
}

export function DeepResearchPanel() {
  const [query, setQuery] = useState("Extended Kalman Filter UAV precision landing AprilTag");
  const [loading, setLoading] = useState(false);
  const [papers, setPapers] = useState<ResearchPaperItem[]>([]);
  const [equations, setEquations] = useState<string[]>([]);
  const [bibtex, setBibtex] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [engineLabel, setEngineLabel] = useState("");
  const [error, setError] = useState("");

  const runSearch = async () => {
    setLoading(true);
    setError("");
    setPapers([]);setEquations([]);setBibtex("");setWarnings([]);
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, limitPerSource: 4 }),
      });
      const data = (await res.json()) as {
        engine?: string;
        papers?: ResearchPaperItem[];
        extractedEquations?: string[];
        extracted_equations?: string[];
        bibtexBundle?: string;
        warnings?: string[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Failed query");
      setPapers(data.papers || []);
      setEquations(data.extractedEquations || data.extracted_equations || []);
      setBibtex(
        data.bibtexBundle || (data.papers || []).map((p) => p.bibtex || "").filter(Boolean).join("\n\n"),
      );
      setWarnings(data.warnings || []);
      setEngineLabel(data.engine || "live");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scholarly lookup failed");
    } finally {
      setLoading(false);
    }
  };

  const downloadBibtex = () => {
    const blob = new Blob([bibtex], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sarisagpt-references.bib";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-[var(--accent-cyan)]" />
              Sarisa Deep Research Engine (Live Scholarly Sources)
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Queries real arXiv, OpenAlex, Crossref, and Semantic Scholar APIs with explicit epistemic classification. Zero fabricated DOIs or citations.
            </p>
          </div>
          {bibtex && (
            <button
              type="button"
              onClick={downloadBibtex}
              className="sr-panel-strong inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium hover:border-cyan-500/40"
            >
              <Download className="h-3.5 w-3.5" /> Export BibTeX ({papers.length})
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runSearch()}
            placeholder="Search robotics, state estimation, Navier-Stokes, ROS 2..."
            className="sr-panel-strong flex-1 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-cyan-500/50"
          />
          <button
            type="button"
            onClick={runSearch}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-cyan)] px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-60"
          >
            <Search className="h-4 w-4" />
            {loading ? "Querying APIs..." : "Search Literature"}
          </button>
        </div>

        {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
        {warnings.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-300">
            {warnings.join(" | ")}
          </div>
        )}
        {engineLabel && (
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">
            Engine: {engineLabel} · Deduplicated Results: {papers.length}
          </p>
        )}
      </div>

      {equations.length > 0 && (
        <div className="sr-panel rounded-xl p-4">
          <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Extracted LaTeX Formulations
          </h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {equations.map((eq, i) => (
              <code key={i} className="rounded bg-slate-900/60 px-2 py-1 text-xs font-mono text-cyan-300">
                {eq}
              </code>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {papers.map((p, idx) => {
          const status = p.epistemicStatus || p.epistemic_status || "unknown";
          const cites = p.citationCount ?? p.citation_count;
          return (
            <div key={`${p.source}-${idx}`} className="sr-panel rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-display text-sm font-semibold leading-snug">{p.title}</h3>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    className={`rounded-md px-2 py-0.5 font-medium ${
                      status === "peer_reviewed"
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {status === "peer_reviewed" ? "Peer-Reviewed" : status === "preprint" ? "Preprint" : "Review unknown"}
                  </span>
                  <span className="rounded-md bg-slate-500/15 px-2 py-0.5 text-[var(--text-muted)]">
                    {p.source} {p.year ? `· ${p.year}` : ""}
                  </span>
                  {typeof cites === "number" && (
                    <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-amber-300">
                      {cites} citations
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {p.authors.slice(0, 6).join(", ") || "Unknown authors"} · {p.venue}
              </p>
              {p.abstract && (
                <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--text-primary)]/90">
                  {p.abstract}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                {p.url && (
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--accent-cyan)] hover:underline"
                  >
                    Open Source <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {p.doi && <span className="font-mono text-[11px] text-[var(--text-muted)]">DOI: {p.doi}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CodingWorkspacePanel() {
  const [files, setFiles] = useState<Array<{ path: string; extension: string }>>([]);
  const [selectedPath, setSelectedPath] = useState("src/lib/sarisa-core.ts");
  const [originalCode, setOriginalCode] = useState("");
  const [editedCode, setEditedCode] = useState("");
  const [diffText, setDiffText] = useState("");
  const [verifyMsg, setVerifyMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const loadTree = async () => {
    const res = await fetch("/api/code?action=tree");
    const data = (await res.json()) as { files?: Array<{ path: string; extension: string }> };
    setFiles(data.files || []);
  };

  const openFile = async (rel: string) => {
    setSelectedPath(rel);
    setDiffText("");
    setVerifyMsg("");
    const res = await fetch(`/api/code?action=read&path=${encodeURIComponent(rel)}`);
    const data = (await res.json()) as { content?: string; error?: string };
    const text = data.content ?? data.error ?? "";
    setOriginalCode(text);
    setEditedCode(text);
  };

  useEffect(() => {
    void loadTree();
    void openFile("src/lib/sarisa-core.ts");
  }, []);

  const previewDiff = async () => {
    const res = await fetch("/api/code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "diff",
        path: selectedPath,
        oldContent: originalCode,
        newContent: editedCode,
      }),
    });
    const data = (await res.json()) as {
      diff?: { unifiedDiff: string; addedLines: number; removedLines: number };
    };
    if (data.diff) {
      setDiffText(data.diff.unifiedDiff || "(No line changes)");
    }
  };

  const verifyCode = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "run_sandbox",
          path: selectedPath,
          newContent: editedCode,
          commandKey: "pytest",
        }),
      });
      const data = (await res.json()) as {
        passed?: boolean;
        diagnostics?: string[];
        note?: string;
        stdout?: string;
        stderr?: string;
      };
      const diags = data.diagnostics?.length ? ` Issues: ${data.diagnostics.join("; ")}` : "";
      setVerifyMsg(
        `${data.passed ? "PASSED" : "FAILED"}${diags}${data.note ? ` — ${data.note}` : ""}${data.stdout ? `\n${data.stdout}` : ""}`,
      );
    } finally {
      setLoading(false);
    }
  };

  const downloadPatch = () => {
    const blob = new Blob([diffText || editedCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedPath.split("/").pop() || "change"}.patch`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="sr-panel rounded-2xl p-4 lg:col-span-4 max-h-[680px] overflow-y-auto">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-[var(--accent-cyan)]" /> Workspace Explorer ({files.length})
          </h2>
          <button
            type="button"
            onClick={loadTree}
            className="text-[11px] text-[var(--accent-cyan)] hover:underline"
          >
            Refresh
          </button>
        </div>
        <div className="space-y-1">
          {files.slice(0, 80).map((f) => (
            <button
              key={f.path}
              type="button"
              onClick={() => openFile(f.path)}
              className={`block w-full truncate rounded-lg px-2.5 py-1.5 text-left font-mono text-[11px] transition ${
                selectedPath === f.path
                  ? "bg-cyan-500/15 text-[var(--accent-cyan)]"
                  : "text-[var(--text-muted)] hover:bg-slate-500/10"
              }`}
            >
              {f.path}
            </button>
          ))}
        </div>
      </div>

      <div className="sr-panel rounded-2xl p-4 lg:col-span-8 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-[var(--accent-cyan)]">
            <Code2 className="mr-1.5 inline h-4 w-4" />
            {selectedPath}
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={previewDiff}
              className="sr-panel-strong rounded-lg px-3 py-1.5 text-xs font-medium hover:border-cyan-500/40"
            >
              Preview Unified Diff
            </button>
            <button
              type="button"
              onClick={verifyCode}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-3 py-1.5 text-xs font-semibold text-slate-950"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? "Checking..." : "Verify / Sandbox"}
            </button>
            <button
              type="button"
              onClick={downloadPatch}
              className="sr-panel-strong inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" /> Patch
            </button>
          </div>
        </div>

        <textarea
          value={editedCode}
          onChange={(e) => setEditedCode(e.target.value)}
          rows={15}
          spellCheck={false}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-slate-950/80 p-3 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500/50"
        />

        {verifyMsg && (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 font-mono text-xs whitespace-pre-wrap">
            <Terminal className="mr-1.5 inline h-3.5 w-3.5" />
            {verifyMsg}
          </div>
        )}

        {diffText && (
          <pre className="max-h-60 overflow-auto rounded-xl border border-[var(--border-subtle)] bg-slate-950/90 p-3 font-mono text-[11px] text-emerald-300">
            {diffText}
          </pre>
        )}
      </div>
    </div>
  );
}
