export type Attachment =
  { name: string; text: string } | { name: string; image: string };
export type Thread = {
  id: string;
  title: string;
  project: string | null;
  updated_at: string;
};
export type Project = { id: string; title: string; archived?: boolean };
export type ToolCard = {
  step: number;
  name: string;
  state: "running" | "failed" | "done" | "confirm" | "dismissed";
  detail: string;
  sources?: { id: string; title: string }[];
  title?: string;
  body?: string;
  project?: string | null;
};
export type Source = {
  kind: "Memory" | "Project" | "Note";
  title: string;
  id: string;
};
export type Turn = {
  sources?: Source[];
  id: string;
  prompt: string;
  answer: string;
  status: string;
  problem?: string;
  files: string[];
  cards: ToolCard[];
  retry_of?: string;
};
export type RequestChat = {
  answerMode?: import("./modes").AnswerMode;
  assist?: boolean;
  project?: string;
  conversation?: string;
  retry?: string;
  resume?: string;
  files: Attachment[];
  mode: string;
  externalQuery?: string;
  zone?: string;
};
export const names = {
  auto: "Auto",
  none: "No tools",
  calculator: "Calculator",
  current_time: "Current time",
  search_knowledge: "Search knowledge",
  search_project_files: "Search project files",
  create_note: "Create note",
  save_memory: "Save memory",
  add_file_to_project: "Add file to project",
  search_papers: "Search papers",
  weather: "Weather",
  read_page: "Read web page",
  web_search: "Web search",
};
export type Mode = keyof typeof names;
export type ToolName = Exclude<Mode, "auto" | "none">;
