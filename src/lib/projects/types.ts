export type ProjectInfo = {
  id: string;
  title: string;
  kind: "coding" | "research";
  archived: boolean;
  updated_at: string;
  files: number;
  chats: number;
};
export type Entry = {
  id: string;
  parent: string | null;
  title: string;
  folder: boolean;
  bytes: number;
  editable: boolean;
  revision: number;
  updated_at: string;
  indexed: boolean;
};
export type Dashboard = {
  projects: ProjectInfo[];
  entries: Entry[];
  threads: { id: string; title: string }[];
  configured: boolean;
  used: number;
  limit: number;
};
export const MAX_FILE = 10_000_000;
export const MAX_EDIT = 512_000;
export function textFile(name: string) {
  return (
    /\.(txt|md|mdx|csv|tsv|json|jsonl|yaml|yml|ini|toml|log|sql|xml|svg|html?|css|scss|less|js|ts|tsx|jsx|mjs|cjs|py|java|kt|c|h|hpp|cpp|cs|go|rs|rb|php|lua|swift|sh|bash|tex|r|dart|vue|svelte|ipynb)$/i.test(
      name,
    ) || /^(dockerfile|makefile|readme|license|\.gitignore)$/i.test(name)
  );
}
export function size(bytes: number) {
  return bytes >= 1e6
    ? (bytes / 1e6).toFixed(2) + " MB"
    : bytes >= 1000
      ? (bytes / 1000).toFixed(1) + " KB"
      : bytes + " B";
}
