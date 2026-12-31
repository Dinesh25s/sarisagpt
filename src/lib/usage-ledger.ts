import { CLOUD_OPENSOURCE_MODELS } from "@/lib/models-config";

export interface UsageRecord {
  timestamp: string;
  modelId: string;
  provider: string;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  costUsd: number;
  costInr: number;
  latencyMs: number;
}

export interface ProjectItem {
  id: string;
  name: string;
  domain: string;
  description: string;
  pinnedModel: string | null;
  defaultMode: string;
  tags: string[];
  updatedAt: string;
}

const USD_INR_RATE = Number(process.env.SARISA_USD_INR_RATE || 85);
const DAILY_BUDGET_INR = Number(process.env.SARISA_DAILY_BUDGET_INR || 150);
const MONTHLY_BUDGET_INR = Number(process.env.SARISA_MONTHLY_BUDGET_INR || 3500);

const usageRecords: UsageRecord[] = [];
const projectStore: ProjectItem[] = [
  {
    id: "sarisa-uas-precision-landing",
    name: "SARISA Autonomous Drone Precision Landing",
    domain: "aerial-robotics",
    description:
      "AprilTag + IMU + Barometer EKF sensor fusion, ROS 2 supervisory nodes & ArduPilot SITL adapter.",
    pinnedModel: null,
    defaultMode: "robotics_lab",
    tags: ["ekf", "ros2", "uav", "precision-landing", "mavlink"],
    updatedAt: new Date().toISOString(),
  },
  {
    id: "sarisa-amr-nav2-fleet",
    name: "SARISA Warehouse AMR SLAM & Nav2 Stack",
    domain: "amr",
    description:
      "LiDAR-inertial Cartographer/SLAM Toolbox mapping, costmap tuning & fleet health diagnostics.",
    pinnedModel: null,
    defaultMode: "robotics_lab",
    tags: ["amr", "nav2", "slam", "ros2"],
    updatedAt: new Date().toISOString(),
  },
];

export function estimateTokenCost(
  modelId: string,
  promptTokens: number,
  completionTokens: number,
  cachedTokens = 0,
): { costUsd: number; costInr: number } {
  const spec = CLOUD_OPENSOURCE_MODELS.find((m) => m.id === modelId);
  if (!spec) {
    return { costUsd: 0, costInr: 0 };
  }
  const uncachedPrompt = Math.max(0, promptTokens - cachedTokens);
  const cachedRate = spec.cachedInputUsdPer1m ?? spec.inputUsdPer1m;
  const usd =
    (uncachedPrompt / 1_000_000) * spec.inputUsdPer1m +
    (cachedTokens / 1_000_000) * cachedRate +
    (completionTokens / 1_000_000) * spec.outputUsdPer1m;
  return {
    costUsd: Number(usd.toFixed(6)),
    costInr: Number((usd * USD_INR_RATE).toFixed(4)),
  };
}

export function recordUsageEntry(entry: Omit<UsageRecord, "timestamp">): UsageRecord {
  const item: UsageRecord = {
    ...entry,
    timestamp: new Date().toISOString(),
  };
  usageRecords.push(item);
  if (usageRecords.length > 500) {
    usageRecords.shift();
  }
  return item;
}

export function getUsageSummary() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  let dailyInr = 0;
  let monthlyInr = 0;
  let totalUsd = 0;
  let totalTokens = 0;
  let cachedTokens = 0;
  let latencySum = 0;

  const byModel: Record<
    string,
    { requests: number; tokens: number; costUsd: number; costInr: number }
  > = {};

  for (const r of usageRecords) {
    if (r.timestamp.startsWith(todayStr)) dailyInr += r.costInr;
    if (r.timestamp.startsWith(monthPrefix)) monthlyInr += r.costInr;
    totalUsd += r.costUsd;
    totalTokens += r.promptTokens + r.completionTokens;
    cachedTokens += r.cachedTokens;
    latencySum += r.latencyMs;

    const b = byModel[r.modelId] ?? { requests: 0, tokens: 0, costUsd: 0, costInr: 0 };
    b.requests += 1;
    b.tokens += r.promptTokens + r.completionTokens;
    b.costUsd = Number((b.costUsd + r.costUsd).toFixed(6));
    b.costInr = Number((b.costInr + r.costInr).toFixed(4));
    byModel[r.modelId] = b;
  }

  return {
    totalRequests: usageRecords.length,
    totalTokens,
    cachedTokens,
    dailySpendInr: Number(dailyInr.toFixed(4)),
    dailyBudgetInr: DAILY_BUDGET_INR,
    monthlySpendInr: Number(monthlyInr.toFixed(4)),
    monthlyBudgetInr: MONTHLY_BUDGET_INR,
    totalCostUsd: Number(totalUsd.toFixed(6)),
    avgLatencyMs: usageRecords.length ? Number((latencySum / usageRecords.length).toFixed(1)) : 0,
    usdInrRate: USD_INR_RATE,
    lowCostMode: process.env.SARISA_LOW_COST_MODE !== "false",
    budgetExceeded: dailyInr >= DAILY_BUDGET_INR || monthlyInr >= MONTHLY_BUDGET_INR,
    byModel,
    recentEntries: usageRecords.slice(-15).reverse(),
  };
}

export function listProjects(): ProjectItem[] {
  return projectStore;
}

export function createProject(input: {
  name: string;
  domain?: string;
  description?: string;
  pinnedModel?: string | null;
  defaultMode?: string;
  tags?: string[];
}): ProjectItem {
  const item: ProjectItem = {
    id: `proj-${Date.now().toString(36)}`,
    name: input.name.trim(),
    domain: input.domain || "robotics",
    description: input.description || "",
    pinnedModel: input.pinnedModel || null,
    defaultMode: input.defaultMode || "auto",
    tags: input.tags || [],
    updatedAt: new Date().toISOString(),
  };
  projectStore.unshift(item);
  return item;
}

export function pinProjectModel(projectId: string, modelId: string | null): ProjectItem | null {
  const target = projectStore.find((p) => p.id === projectId);
  if (!target) return null;
  target.pinnedModel = modelId;
  target.updatedAt = new Date().toISOString();
  return target;
}
