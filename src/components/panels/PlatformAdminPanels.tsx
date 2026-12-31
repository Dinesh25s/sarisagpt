"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Cpu,
  FolderKanban,
  Pin,
  Plus,
  Settings2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  AMPLIFY_ARCHITECTURE_LIMITS,
  CLOUD_OPENSOURCE_MODELS,
  WEBGPU_MODELS,
} from "@/lib/models-config";
import { CORE_ROUTING_MODES } from "@/lib/sarisa-core";

export function ProjectsPanel() {
  const [projects, setProjects] = useState<
    Array<{
      id: string;
      name: string;
      domain: string;
      description: string;
      pinnedModel: string | null;
      defaultMode: string;
      tags: string[];
    }>
  >([]);
  const [newName, setNewName] = useState("");
  const [newDomain, setNewDomain] = useState("aerial-robotics");

  const reload = useCallback(async () => {
    const res = await fetch("/api/projects");
    const data = (await res.json()) as { projects?: typeof projects };
    setProjects(data.projects || []);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", name: newName, domain: newDomain }),
    });
    setNewName("");
    await reload();
  };

  const handlePin = async (projectId: string, modelId: string) => {
    await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "pin",
        projectId,
        pinnedModel: modelId || null,
      }),
    });
    await reload();
  };

  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5 space-y-3">
        <h2 className="font-display text-lg font-bold flex items-center gap-2">
          <FolderKanban className="h-5 w-5 text-[var(--accent-cyan)]" />
          Research Projects &amp; Model Pinning
        </h2>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New robotics/research project name..."
            className="sr-panel-strong flex-1 rounded-xl px-3 py-2 text-sm"
          />
          <select
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            className="sr-panel-strong rounded-xl px-3 py-2 text-xs"
          >
            <option value="aerial-robotics">Aerial / UAV</option>
            <option value="amr">AMR / Nav2</option>
            <option value="manipulator">Manipulator / MoveIt 2</option>
            <option value="physics">Scientific Physics</option>
          </select>
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950"
          >
            <Plus className="h-4 w-4" /> Create Project
          </button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {projects.map((p) => (
          <div key={p.id} className="sr-panel rounded-xl p-4 space-y-3">
            <div>
              <h3 className="font-display text-sm font-bold">{p.name}</h3>
              <p className="text-xs text-[var(--text-muted)]">{p.description}</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Pin className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
              <select
                value={p.pinnedModel || ""}
                onChange={(e) => handlePin(p.id, e.target.value)}
                className="sr-panel-strong flex-1 rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="">Auto (Sarisa Core Routing)</option>
                {CLOUD_OPENSOURCE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ModelsManagementPanel() {
  const [testPrompt, setTestPrompt] = useState("Design an EKF precision landing node for ArduPilot drone");
  const [routeOut, setRouteOut] = useState<string>("");

  const testRouter = async () => {
    const res = await fetch("/api/gateway", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: testPrompt, mode: "auto" }),
    });
    setRouteOut(JSON.stringify(await res.json(), null, 2));
  };

  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5 space-y-3">
        <h2 className="font-display text-lg font-bold flex items-center gap-2">
          <Cpu className="h-5 w-5 text-[var(--accent-cyan)]" />
          Sarisa Model Registry &amp; 11-Mode Intelligent Router
        </h2>
        <p className="text-xs text-[var(--text-muted)]">{AMPLIFY_ARCHITECTURE_LIMITS.summary}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={testPrompt}
            onChange={(e) => setTestPrompt(e.target.value)}
            className="sr-panel-strong flex-1 rounded-xl px-3 py-2 text-xs font-mono"
          />
          <button
            type="button"
            onClick={testRouter}
            className="rounded-xl bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Test Sarisa Core Router
          </button>
        </div>
        {routeOut && (
          <pre className="max-h-48 overflow-auto rounded-xl bg-slate-950/90 p-3 font-mono text-[11px] text-cyan-300">
            {routeOut}
          </pre>
        )}
      </div>

      <div className="sr-panel rounded-xl p-4">
        <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Verified Cloud &amp; Gateway Models (License-Audited)
        </h3>
        <div className="mt-3 space-y-2.5">
          {CLOUD_OPENSOURCE_MODELS.map((m) => (
            <div key={m.id} className="sr-panel-strong rounded-xl p-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-semibold">{m.label}</span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      m.licenseClass === "restricted_custom"
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {m.licenseName} {m.licenseClass === "restricted_custom" ? "(Restricted)" : "(Permissive)"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-muted)]">{m.notes}</p>
              </div>
              <div className="font-mono text-[11px] text-right text-[var(--text-muted)]">
                <div>In: ${m.inputUsdPer1m}/1M · Out: ${m.outputUsdPer1m}/1M</div>
                <div>Ctx: {(m.contextWindow / 1024).toFixed(0)}K</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="sr-panel rounded-xl p-4">
        <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          11 Sarisa Core Routing Modes &amp; Browser WebGPU Models ({WEBGPU_MODELS.length})
        </h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_ROUTING_MODES.map((rm) => (
            <div key={rm.id} className="sr-panel-strong rounded-lg p-2.5 text-xs">
              <div className="font-semibold text-[var(--accent-cyan)]">{rm.label}</div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{rm.description}</div>
              <div className="mt-1 font-mono text-[10px] text-slate-400">
                Primary: {rm.defaultModel} · {rm.costTier}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UsageCostAnalyticsPanel() {
  const [usage, setUsage] = useState<{
    serverlessLedger?: {
      totalRequests: number;
      totalTokens: number;
      cachedTokens: number;
      dailySpendInr: number;
      dailyBudgetInr: number;
      monthlySpendInr: number;
      monthlyBudgetInr: number;
      totalCostUsd: number;
      avgLatencyMs: number;
      lowCostMode: boolean;
      byModel: Record<string, { requests: number; tokens: number; costUsd: number; costInr: number }>;
    };
  } | null>(null);

  useEffect(() => {
    void fetch("/api/usage")
      .then((r) => r.json())
      .then((d) => setUsage(d as typeof usage));
  }, []);

  const ledger = usage?.serverlessLedger;
  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5">
        <h2 className="font-display text-lg font-bold flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[var(--accent-cyan)]" />
          Usage &amp; Cost Analytics (INR 2,000–5,000/mo Guardrails)
        </h2>
        {ledger && (
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="sr-panel-strong rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Daily Spend vs Cap</div>
              <div className="font-display text-lg font-bold text-emerald-400">
                ₹{ledger.dailySpendInr.toFixed(2)} / ₹{ledger.dailyBudgetInr}
              </div>
            </div>
            <div className="sr-panel-strong rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Monthly Spend vs Cap</div>
              <div className="font-display text-lg font-bold">
                ₹{ledger.monthlySpendInr.toFixed(2)} / ₹{ledger.monthlyBudgetInr}
              </div>
            </div>
            <div className="sr-panel-strong rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Tokens / Cached Saved</div>
              <div className="font-display text-lg font-bold text-[var(--accent-cyan)]">
                {ledger.totalTokens} / {ledger.cachedTokens}
              </div>
            </div>
            <div className="sr-panel-strong rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Total API Requests</div>
              <div className="font-display text-lg font-bold">{ledger.totalRequests}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SettingsPanel({
  provider,
  setProvider,
  cloudModel,
  setCloudModel,
  apiKey,
  setApiKey,
  allowRestricted,
  setAllowRestricted,
}: {
  provider: "auto" | "openrouter" | "huggingface" | "groq" | "custom";
  setProvider: (p: "auto" | "openrouter" | "huggingface" | "groq" | "custom") => void;
  cloudModel: string;
  setCloudModel: (m: string) => void;
  apiKey: string;
  setApiKey: (k: string) => void;
  allowRestricted: boolean;
  setAllowRestricted: (v: boolean) => void;
}) {
  return (
    <div className="sr-panel rounded-2xl p-5 space-y-4">
      <h2 className="font-display text-lg font-bold flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-[var(--accent-cyan)]" />
        Laboratory Settings, Provider Keys &amp; Safety Interlocks
      </h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs space-y-1">
          <span className="text-[var(--text-muted)]">Cloud Gateway Provider</span>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as typeof provider)}
            className="sr-panel-strong w-full rounded-xl px-3 py-2 text-xs"
          >
            <option value="auto">Auto (Sarisa Core Best Match)</option>
            <option value="openrouter">OpenRouter</option>
            <option value="huggingface">Hugging Face Inference Router</option>
            <option value="groq">Groq Fast LPU</option>
            <option value="custom">Custom OpenAI-Compatible (vLLM / Ollama)</option>
          </select>
        </label>

        <label className="text-xs space-y-1">
          <span className="text-[var(--text-muted)]">Preferred Cloud Model Override</span>
          <select
            value={cloudModel}
            onChange={(e) => setCloudModel(e.target.value)}
            className="sr-panel-strong w-full rounded-xl px-3 py-2 text-xs"
          >
            {CLOUD_OPENSOURCE_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block text-xs space-y-1">
        <span className="text-[var(--text-muted)]">
          Session API Key (Stored only in browser React state for this session; optional if set server-side)
        </span>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="sk-or-v1-... / hf_... / gsk_..."
          className="sr-panel-strong w-full rounded-xl px-3 py-2 font-mono text-xs"
        />
      </label>

      <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3.5 text-xs">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={allowRestricted}
            onChange={(e) => setAllowRestricted(e.target.checked)}
          />
          <span>
            Allow optional escalation to restricted custom-license models (<code>moonshotai/Kimi-K3.1-Pro</code>, ~$3/$15 per 1M)
          </span>
        </label>
        <div className="flex items-center gap-2 text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
          Prompt-injection isolation (`&lt;untrusted_context&gt;`) enabled.
        </div>
        <div className="flex items-center gap-2 text-amber-300">
          <ShieldAlert className="h-4 w-4" />
          Physical robotics actuation remains locked (`ALLOW_PHYSICAL_HARDWARE_CONTROL=false`).
        </div>
      </div>
    </div>
  );
}
