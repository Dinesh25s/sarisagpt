import {
  CLOUD_OPENSOURCE_MODELS,
  type CloudOpenSourceModelOption,
  type LicenseClass,
} from "@/lib/models-config";

export type CoreRoutingMode =
  | "auto"
  | "fast"
  | "think"
  | "deep_think"
  | "deep_research"
  | "code_agent"
  | "mathematics"
  | "physics"
  | "robotics_lab"
  | "expert"
  | "local_private";

export type EpistemicStatus =
  | "unknown"
  | "peer_reviewed"
  | "preprint"
  | "deterministic_computation"
  | "executed_simulation"
  | "established_knowledge"
  | "experimental_evidence"
  | "unverified_hypothesis"
  | "unverified_assumption";

export interface CoreModeMeta {
  id: CoreRoutingMode;
  label: string;
  description: string;
  defaultModel: string;
  fallbacks: string[];
  temperature: number;
  maxTokens: number;
  intendedTools: string[];
  specialistPrefix: string;
  costTier: string;
}

export const CORE_ROUTING_MODES: CoreModeMeta[] = [
  {
    id: "auto",
    label: "Auto (Sarisa Core)",
    description: "Classifies task domain & complexity to minimize INR cost without sacrificing accuracy.",
    defaultModel: "google/gemma-4-26B-A4B-it",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    temperature: 0.2,
    maxTokens: 2048,
    intendedTools: ["hybrid_rag_search"],
    specialistPrefix: "Sarisa Core adaptive router: use deterministic tools first.",
    costTier: "Adaptive Low-Cost",
  },
  {
    id: "fast",
    label: "Fast",
    description: "Low-latency voice/chat & crisp multimodal lookups.",
    defaultModel: "google/gemma-4-26B-A4B-it",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    temperature: 0.2,
    maxTokens: 1024,
    intendedTools: ["hybrid_rag_search"],
    specialistPrefix: "Concise low-latency robotics assistant.",
    costTier: "$0.0455/$0.221 per 1M",
  },
  {
    id: "think",
    label: "Think",
    description: "Balanced analytical synthesis with structured citations.",
    defaultModel: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "google/gemma-4-26B-A4B-it"],
    temperature: 0.25,
    maxTokens: 2048,
    intendedTools: ["hybrid_rag_search", "project_memory"],
    specialistPrefix: "Structured robotics & systems engineering architect.",
    costTier: "$0.15/$0.60 per 1M",
  },
  {
    id: "deep_think",
    label: "Deep Think",
    description: "Multi-step architecture, hypothesis verification & extended reasoning.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1-0528"],
    temperature: 0.18,
    maxTokens: 4096,
    intendedTools: ["hybrid_rag_search", "research_search", "sympy_solver"],
    specialistPrefix: "Multi-step verifier: validate equations, edge cases & assumptions cleanly.",
    costTier: "$0.02/$0.15 per 1M",
  },
  {
    id: "deep_research",
    label: "Deep Research",
    description: "Live arXiv/OpenAlex/Crossref/Semantic Scholar queries with epistemic badges.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    temperature: 0.15,
    maxTokens: 4096,
    intendedTools: ["research_search", "hybrid_rag_search", "citation_formatter"],
    specialistPrefix: "Scientific research engine: cite verified scholarly records; distinguish facts, hypotheses & unknowns.",
    costTier: "$0.02/$0.15 per 1M",
  },
  {
    id: "code_agent",
    label: "Code Agent",
    description: "Scoped workspace exploration, multi-file diffs, compiler & test verification.",
    defaultModel: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen2.5-Coder-32B-Instruct"],
    temperature: 0.1,
    maxTokens: 3072,
    intendedTools: ["workspace_tree", "workspace_diff", "sandbox_test_runner"],
    specialistPrefix: "Scoped coding agent: inspect -> plan -> edit -> test -> review; never invent test output.",
    costTier: "$0.003 cached in",
  },
  {
    id: "mathematics",
    label: "Mathematics",
    description: "Symbolic derivation, matrix algebra, residuals & LaTeX rendering.",
    defaultModel: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-R1-0528"],
    temperature: 0.05,
    maxTokens: 3072,
    intendedTools: ["sympy_solver", "equation_verifier", "notebook_exporter"],
    specialistPrefix: "Deterministic math lab: offload arithmetic & symbolic steps to SymPy/numeric solvers.",
    costTier: "Deterministic + Flash",
  },
  {
    id: "physics",
    label: "Physics",
    description: "SI dimensional consistency, kinematics, fluid dynamics & RK4 solvers.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    temperature: 0.08,
    maxTokens: 3072,
    intendedTools: ["dimensional_checker", "rk4_integrator", "aero_hover"],
    specialistPrefix: "Computational physics engine: enforce 7D SI dimensions & validity assumptions.",
    costTier: "Deterministic + Qwen4",
  },
  {
    id: "robotics_lab",
    label: "Robotics Lab",
    description: "EKF/UKF/PID/MPC control, ROS 2 nodes, URDF inspection & MAVLink/SITL workflows.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "google/gemma-4-26B-A4B-it"],
    temperature: 0.12,
    maxTokens: 4096,
    intendedTools: ["ekf_precision_landing", "urdf_inertia_validator", "ned_enu_bridge", "pid_mpc_analyzer"],
    specialistPrefix: "SARISA Robotics Lab engineer: enforce REP-103 NED<->ENU frames, PD inertia & locked hardware actuation.",
    costTier: "Supervised Lab",
  },
  {
    id: "expert",
    label: "Expert (Optional Kimi Escalation)",
    description: "High-budget frontier escalation; defaults to Qwen4 unless restricted tier enabled.",
    defaultModel: "moonshotai/Kimi-K3.1-Pro",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    temperature: 0.15,
    maxTokens: 4096,
    intendedTools: ["research_search", "sympy_solver", "ekf_precision_landing", "sandbox_test_runner"],
    specialistPrefix: "Expert frontier escalation mode (restricted license & higher output pricing).",
    costTier: "$0.30/$8.00 Restricted",
  },
  {
    id: "local_private",
    label: "Local / Private (WebGPU)",
    description: "Zero external cloud calls; runs purely on WebGPU & local deterministic engines.",
    defaultModel: "Qwen3.5-4B-q4f16_1-MLC",
    fallbacks: ["SmolLM2-360M-Instruct-q4f32_1-MLC"],
    temperature: 0.2,
    maxTokens: 1024,
    intendedTools: ["hybrid_rag_search", "local_webgpu"],
    specialistPrefix: "100% client-private offline mode: no outbound network calls.",
    costTier: "₹0 / Offline",
  },
];

export class ProviderCircuitBreaker {
  private readonly threshold: number;
  private readonly cooldownMs: number;
  private failures = new Map<string, number>();
  private openedAt = new Map<string, number>();

  constructor(threshold = 3, cooldownMs = 45_000) {
    this.threshold = threshold;
    this.cooldownMs = cooldownMs;
  }

  allow(key: string): boolean {
    const opened = this.openedAt.get(key);
    if (opened === undefined) return true;
    return Date.now() - opened >= this.cooldownMs;
  }

  recordSuccess(key: string): void {
    this.failures.delete(key);
    this.openedAt.delete(key);
  }

  recordFailure(key: string): void {
    const next = (this.failures.get(key) ?? 0) + 1;
    this.failures.set(key, next);
    if (next >= this.threshold) {
      this.openedAt.set(key, Date.now());
    }
  }

  status(key: string): "closed" | "open" | "half_open" {
    const opened = this.openedAt.get(key);
    if (opened === undefined) return "closed";
    return Date.now() - opened >= this.cooldownMs ? "half_open" : "open";
  }
}

export const globalProviderBreaker = new ProviderCircuitBreaker();

export interface CoreRoutingDecision {
  requestedMode: CoreRoutingMode;
  resolvedMode: CoreRoutingMode;
  primaryModel: string;
  fallbackModels: string[];
  temperature: number;
  maxTokens: number;
  intendedTools: string[];
  specialistPrefix: string;
  licenseName: string;
  licenseClass: LicenseClass;
  complexityScore: number;
  pinned: boolean;
  rationale: string;
  warnings: string[];
}

export function classifyPromptMode(prompt: string): {
  mode: CoreRoutingMode;
  complexity: number;
  rationale: string;
} {
  const p = prompt.toLowerCase();
  if (/(ekf|kalman|ros ?2|urdf|px4|ardupilot|mavlink|slam|nav2|drone|jacobian|gazebo|sitl|inertia)/.test(p)) {
    return {
      mode: "robotics_lab",
      complexity: 0.85,
      rationale: "Detected autonomous robotics, kinematics, ROS 2, or UAV state estimation intent.",
    };
  }
  if (/(derive|integral|differential equation|eigenvalue|sympy|laplace|taylor|linear system|dsolve|ode)/.test(p)) {
    return {
      mode: "mathematics",
      complexity: 0.8,
      rationale: "Detected symbolic or numerical mathematics intent.",
    };
  }
  if (/(kinematics|orbital|aerodynamic|reynolds|lift|drag|lagrangian|dimensional|unit check)/.test(p)) {
    return {
      mode: "physics",
      complexity: 0.78,
      rationale: "Detected physics conservation & SI dimensional verification intent.",
    };
  }
  if (/(arxiv|paper|citation|literature review|doi|benchmark|state of the art|survey|contradiction)/.test(p)) {
    return {
      mode: "deep_research",
      complexity: 0.82,
      rationale: "Detected live scholarly lookup & epistemic literature review intent.",
    };
  }
  if (/(refactor|pytest|unit test|diff|bug|compile|cmake|dockerfile|typescript|python node|commit|pull request)/.test(p)) {
    return {
      mode: "code_agent",
      complexity: 0.75,
      rationale: "Detected workspace code authoring & verification intent.",
    };
  }
  if (p.length > 220 || /(compare|architecture|tradeoff|prove|analyze)/.test(p)) {
    return {
      mode: "think",
      complexity: 0.65,
      rationale: "Detected multi-step analytical prompt.",
    };
  }
  return {
    mode: "fast",
    complexity: 0.25,
    rationale: "Concise direct query assigned to fast low-cost tier.",
  };
}

export function routeWithSarisaCore(params: {
  prompt: string;
  mode?: CoreRoutingMode;
  pinnedModel?: string | null;
  lowCostMode?: boolean;
  allowRestricted?: boolean;
}): CoreRoutingDecision {
  const requestedMode = params.mode || "auto";
  const lowCost = params.lowCostMode ?? true;
  const allowRestricted = params.allowRestricted ?? false;
  const warnings: string[] = [];

  const lookupModel = (id: string): CloudOpenSourceModelOption | undefined =>
    CLOUD_OPENSOURCE_MODELS.find((m) => m.id === id);

  if (params.pinnedModel) {
    const found = lookupModel(params.pinnedModel);
    const resolvedMode: CoreRoutingMode = requestedMode === "auto" ? "think" : requestedMode;
    const meta = CORE_ROUTING_MODES.find((m) => m.id === resolvedMode) ?? CORE_ROUTING_MODES[2];
    if (found?.optionalEscalationOnly && !allowRestricted) {
      warnings.push(
        `Pinned model ${found.id} carries ${found.licenseName} (restricted) and higher output cost; confirm allowRestricted to invoke.`,
      );
    }
    return {
      requestedMode,
      resolvedMode,
      primaryModel: params.pinnedModel,
      fallbackModels: meta.fallbacks.filter((m) => m !== params.pinnedModel),
      temperature: meta.temperature,
      maxTokens: meta.maxTokens,
      intendedTools: meta.intendedTools,
      specialistPrefix: meta.specialistPrefix,
      licenseName: found?.licenseName ?? "Apache 2.0",
      licenseClass: found?.licenseClass ?? "permissive_open_weight",
      complexityScore: 0.5,
      pinned: true,
      rationale: `User-pinned model \`${params.pinnedModel}\`.`,
      warnings,
    };
  }

  let resolvedMode = requestedMode;
  let complexity = 0.7;
  let rationale = `User selected mode \`${requestedMode}\`.`;

  if (requestedMode === "auto") {
    const classified = classifyPromptMode(params.prompt);
    resolvedMode = classified.mode;
    complexity = classified.complexity;
    rationale = classified.rationale;
  }

  const meta = CORE_ROUTING_MODES.find((m) => m.id === resolvedMode) ?? CORE_ROUTING_MODES[0];
  let primary = meta.defaultModel;
  let fallbacks = meta.fallbacks;

  if (resolvedMode === "expert" && (lowCost || !allowRestricted)) {
    warnings.push(
      "Low-Cost / Permissive Policy redirected Expert mode from restricted Kimi K3.1 Pro to Apache 2.0 Qwen4-35B-A3B.",
    );
    primary = "Qwen/Qwen4-35B-A3B";
    fallbacks = ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1-0528"];
  }

  const spec = lookupModel(primary);
  return {
    requestedMode,
    resolvedMode,
    primaryModel: primary,
    fallbackModels: fallbacks,
    temperature: meta.temperature,
    maxTokens: meta.maxTokens,
    intendedTools: meta.intendedTools,
    specialistPrefix: meta.specialistPrefix,
    licenseName: spec?.licenseName ?? "Apache 2.0",
    licenseClass: spec?.licenseClass ?? "permissive_open_weight",
    complexityScore: complexity,
    pinned: false,
    rationale,
    warnings,
  };
}

export interface ObservableStepSummary {
  stepNumber: number;
  name: string;
  status: "completed" | "skipped" | "failed";
  summary: string;
}

export const REASONING_STEP_TITLES = [
  "Intent & Domain Classification",
  "Routing Mode Resolution",
  "Security & Injection Screen",
  "Workspace & Project Memory Hydration",
  "Literature & Knowledge Retrieval",
  "Hypothesis / Equation Formulation",
  "Tool & Code Synthesis",
  "Deterministic Verification",
  "Bounded Revision Loop",
  "Epistemic Grounding Pass",
  "Artifact & Chart Packaging",
  "Usage & Audit Commit",
] as const;

export function buildObservableTrace(
  summaries: Partial<Record<number, { status: "completed" | "skipped" | "failed"; summary: string }>>,
): ObservableStepSummary[] {
  return REASONING_STEP_TITLES.map((name, idx) => {
    const stepNumber = idx + 1;
    const entry = summaries[stepNumber];
    return {
      stepNumber,
      name,
      status: entry?.status ?? "skipped",
      summary: entry?.summary ?? "Not needed for this query.",
    };
  });
}

export async function queryPythonBackend<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 5000,
): Promise<{ ok: true; data: T } | { ok: false; reason: string }> {
  const baseUrl = process.env.SARISA_API_URL?.trim().replace(/\/$/, "");
  if (!baseUrl) {
    return { ok: false, reason: "SARISA_API_URL not configured (running Amplify serverless parity)." };
  }
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init?.headers as Record<string, string> | undefined),
    };
    const internalKey = process.env.SARISA_INTERNAL_API_KEY?.trim();
    if (internalKey) {
      headers["x-sarisa-internal-key"] = internalKey;
    }
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, reason: `Python backend returned HTTP ${res.status}` };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Python worker unreachable",
    };
  }
}
