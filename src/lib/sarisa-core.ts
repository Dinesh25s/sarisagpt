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
  costTier: string;
}

export const CORE_ROUTING_MODES: CoreModeMeta[] = [
  {
    id: "auto",
    label: "Auto (Sarisa Core)",
    description: "Classifies task domain & complexity to minimize INR cost without sacrificing accuracy.",
    defaultModel: "google/gemma-4-26B-A4B-it",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "Qwen/Qwen4-35B-A3B"],
    costTier: "Adaptive Low-Cost",
  },
  {
    id: "fast",
    label: "Fast",
    description: "Low-latency voice/chat & crisp multimodal lookups.",
    defaultModel: "google/gemma-4-26B-A4B-it",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    costTier: "$0.07/$0.34 per 1M",
  },
  {
    id: "think",
    label: "Think",
    description: "Balanced analytical synthesis with structured citations.",
    defaultModel: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "google/gemma-4-26B-A4B-it"],
    costTier: "$0.14/$1.01 per 1M",
  },
  {
    id: "deep_think",
    label: "Deep Think",
    description: "Multi-step architecture, hypothesis verification & extended reasoning.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1"],
    costTier: "$0.15/$0.60 per 1M",
  },
  {
    id: "deep_research",
    label: "Deep Research",
    description: "Live arXiv/OpenAlex/Crossref/Semantic Scholar queries with epistemic badges.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    costTier: "$0.15/$0.60 per 1M",
  },
  {
    id: "code_agent",
    label: "Code Agent",
    description: "Scoped workspace exploration, multi-file diffs, compiler & test verification.",
    defaultModel: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen2.5-Coder-32B-Instruct"],
    costTier: "$0.003 cached in",
  },
  {
    id: "mathematics",
    label: "Mathematics",
    description: "Symbolic derivation, matrix algebra, residuals & LaTeX rendering.",
    defaultModel: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-R1"],
    costTier: "Deterministic + Flash",
  },
  {
    id: "physics",
    label: "Physics",
    description: "SI dimensional consistency, kinematics, fluid dynamics & RK4 solvers.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    costTier: "Deterministic + Qwen4",
  },
  {
    id: "robotics_lab",
    label: "Robotics Lab",
    description: "EKF/UKF/PID/MPC control, ROS 2 nodes, URDF inspection & MAVLink/SITL workflows.",
    defaultModel: "Qwen/Qwen4-35B-A3B",
    fallbacks: ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "google/gemma-4-26B-A4B-it"],
    costTier: "Supervised Lab",
  },
  {
    id: "expert",
    label: "Expert (Optional Kimi Escalation)",
    description: "High-budget frontier escalation; defaults to Qwen4 unless restricted tier enabled.",
    defaultModel: "moonshotai/Kimi-K3.1-Pro",
    fallbacks: ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    costTier: "$3.00/$15.00 Restricted",
  },
  {
    id: "local_private",
    label: "Local / Private (WebGPU)",
    description: "Zero external cloud calls; runs purely on WebGPU & local deterministic engines.",
    defaultModel: "Qwen3.5-4B-q4f16_1-MLC",
    fallbacks: [],
    costTier: "₹0 / Offline",
  },
];

export interface CoreRoutingDecision {
  requestedMode: CoreRoutingMode;
  resolvedMode: CoreRoutingMode;
  primaryModel: string;
  fallbackModels: string[];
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
  if (/(ekf|kalman|ros ?2|urdf|px4|ardupilot|mavlink|slam|nav2|drone|jacobian|gazebo|sitl)/.test(p)) {
    return {
      mode: "robotics_lab",
      complexity: 0.85,
      rationale: "Detected autonomous robotics, kinematics, ROS 2, or UAV state estimation intent.",
    };
  }
  if (/(derive|integral|differential equation|eigenvalue|sympy|laplace|taylor|linear system)/.test(p)) {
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
  if (/(arxiv|paper|citation|literature review|doi|benchmark|state of the art|survey)/.test(p)) {
    return {
      mode: "deep_research",
      complexity: 0.82,
      rationale: "Detected live scholarly lookup & epistemic literature review intent.",
    };
  }
  if (/(refactor|pytest|unit test|diff|bug|compile|cmake|dockerfile|typescript|python node)/.test(p)) {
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
    if (found?.optionalEscalationOnly && !allowRestricted) {
      warnings.push(
        `Pinned model ${found.id} carries ${found.licenseName} (restricted) and high API cost; confirm allowRestricted to invoke.`,
      );
    }
    return {
      requestedMode,
      resolvedMode,
      primaryModel: params.pinnedModel,
      fallbackModels: CORE_ROUTING_MODES.find((m) => m.id === resolvedMode)?.fallbacks.filter(
        (m) => m !== params.pinnedModel,
      ) ?? ["Qwen/Qwen4-35B-A3B"],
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
    fallbacks = ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1"];
  }

  const spec = lookupModel(primary);
  return {
    requestedMode,
    resolvedMode,
    primaryModel: primary,
    fallbackModels: fallbacks,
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
