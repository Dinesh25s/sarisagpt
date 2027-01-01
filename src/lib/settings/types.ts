export type Preferences = {
  display_name: string;
  response_style: "Balanced" | "Concise" | "Detailed";
  reply_language: string;
  instructions: string;
  use_name: boolean;
  recall_memory: boolean;
  recall_notes: boolean;
  web_enabled?: boolean;
  save_chats: boolean;
  settings_revision: number;
};
export type Usage = {
  daily: number;
  rpm: number;
  today: number;
  remaining: number;
  calls: number;
  minute: number;
  tokens: number;
  reset: string;
  used: number;
  limit: number;
};
export type Account = {
  profile: Preferences;
  usage: Usage;
  owner: string;
  email: string;
};
export type ExportRow = {
  id: string;
  original?: boolean;
  filename?: string;
  title?: string;
  project?: string;
  revision?: number;
};
export const datasets = [
  "conversations",
  "replies",
  "resources",
  "projects",
  "tools",
  "links",
  "usage",
] as const;
