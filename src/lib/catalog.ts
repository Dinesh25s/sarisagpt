export const providers = {
  Gemini: "https://generativelanguage.googleapis.com/v1beta",
  OpenAI: "https://api.openai.com/v1",
  Claude: "https://api.anthropic.com/v1",
  xAI: "https://api.x.ai/v1",
  Groq: "https://api.groq.com/openai/v1",
  DeepSeek: "https://api.deepseek.com",
  Qwen: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
  Kimi: "https://api.moonshot.ai/v1",
  OpenRouter: "https://openrouter.ai/api/v1",
  Custom: "",
};
export type Kind = keyof typeof providers;
export type Limits = {
  budget: number;
  daily: number;
  rpm: number;
  storage: number;
  signup: boolean;
  premium: boolean;
};
export type Model = {
  modes?: Record<string, number>;
  max_output?: number;
  id: string;
  kid: string;
  model: string;
  context_size: number;
  tools: boolean;
  images: boolean;
  input_price: string;
  output_price: string;
  priority: number;
  tier: number;
  enabled: boolean;
  tested: boolean;
  revision: number;
};
export type KeyInfo = {
  id: string;
  provider: string;
  kind: Kind;
  endpoint: string;
  personal: boolean;
  tts_paid: boolean;
  suffix: string;
  enabled: boolean;
  health: string;
  reason: string | null;
  until_at: string | null;
  catalog: string[];
  reported: number;
  estimated: number;
  calls: number;
  micros: number;
};
export type Dashboard = {
  web?: boolean;
  limits: Limits;
  keys: KeyInfo[];
  models: Model[];
  members: {
    id: string;
    email: string;
    disabled: boolean;
    calls: number;
    micros: number;
  }[];
  audit: {
    created_at: string;
    actor: string;
    action: string;
    target: string;
  }[];
  spent: number;
};
export type Update = {
  sources?: import("./chat/types").Source[];
  card?: import("./chat/types").ToolCard;
  thread?: string;
  reply?: string;
  type:
    | "sources"
    | "text"
    | "continued"
    | "error"
    | "refusal"
    | "done"
    | "saved"
    | "tool";
  text: string;
  reset?: string;
};
