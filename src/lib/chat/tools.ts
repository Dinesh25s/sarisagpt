import { publicQuery, readPage, weather, searchKey } from "./live";
import { search, indexBatch } from "../knowledge/search";
import type { Store } from "../router/db";
import { runOnce } from "../router/tools";
import { names, type ToolCard, type ToolName, type RequestChat } from "./types";
import type { Prepared } from "./history";

type Definition = {
  name: ToolName;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: "string" }>;
    required: string[];
  };
};
function define(
  name: ToolName,
  description: string,
  ...args: string[]
): Definition {
  return {
    name,
    description,
    parameters: {
      type: "object",
      properties: Object.fromEntries(args.map((k) => [k, { type: "string" }])),
      required: args,
    },
  };
}
const tools = [
  define("weather", "Current conditions for a city named by the user", "city"),
  define(
    "read_page",
    "Read a public HTTPS URL supplied in this message",
    "url",
  ),
  define(
    "calculator",
    "Evaluate arithmetic with + - * / ^ and parentheses.",
    "expression",
  ),
  define("current_time", "Read the current local date and time."),
  define(
    "search_knowledge",
    "Find relevant private notes, documents, saved chats and memories by keyword or meaning. Cite source titles.",
    "query",
  ),
  define(
    "search_project_files",
    "Find text in the current project by literal keyword.",
    "query",
  ),
  define(
    "create_note",
    "Propose a Markdown note. The user must confirm before saving.",
    "title",
    "body",
  ),
  define(
    "save_memory",
    "Propose a memory explicitly requested by the user. Requires confirmation.",
    "title",
    "body",
  ),
  define(
    "add_file_to_project",
    "Propose a text file in this project. Requires confirmation.",
    "filename",
    "body",
  ),
  define(
    "search_papers",
    "Search Crossref. Use only keywords from the current user message.",
    "query",
  ),
  define(
    "web_search",
    "Search current facts with public keywords from this user message only. Never include private context.",
    "query",
  ),
];
export function definitions(mode: string, project: string | null) {
  return tools.filter(
    (t) =>
      (mode === t.name || mode === "auto") &&
      (project || !t.name.includes("project")),
  );
}
// A small, bounded arithmetic grammar. No JavaScript expression evaluation.
export function calculate(source: string) {
  if (!source.trim() || source.length > 180) throw Error();
  const tokens =
    source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|\S/g) || [];
  let pos = 0;
  function expr(min: number): number {
    const t = tokens[pos++];
    let n: number;
    if (t === "(") {
      n = expr(0);
      if (tokens[pos++] !== ")") throw Error();
    } else if (t === "-" || t === "+") n = (t === "-" ? -1 : 1) * expr(3);
    else {
      n = Number(t);
      if (!Number.isFinite(n)) throw Error();
    }
    for (;;) {
      const op = tokens[pos],
        p =
          op === "^"
            ? 3
            : op === "*" || op === "/"
              ? 2
              : op === "+" || op === "-"
                ? 1
                : 0;
      if (!p || p < min) break;
      pos++;
      const b = expr(op === "^" ? p : p + 1);
      n =
        op === "^"
          ? n ** b
          : op === "*"
            ? n * b
            : op === "/"
              ? n / b
              : op === "+"
                ? n + b
                : n - b;
      if (!Number.isFinite(n)) throw Error();
    }
    return n;
  }
  const result = expr(0);
  if (pos !== tokens.length) throw Error();
  return result;
}
async function external(
  key: string | undefined,
  papers: boolean,
  query: string,
  signal: AbortSignal,
) {
  if (!query.trim() || query.length > 300 || (!papers && !key)) throw Error();
  const response = await fetch(
    papers
      ? "https://api.crossref.org/works?rows=5&query.bibliographic=" +
          encodeURIComponent(query)
      : "https://api.tavily.com/search",
    {
      signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      redirect: "error",
      cache: "no-store",
      ...(!papers
        ? {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + key,
            },
            body: JSON.stringify({
              query,
              max_results: 5,
              search_depth: "basic",
            }),
          }
        : {}),
    },
  );
  if (!response.ok) throw Error();
  const json = await response.json();
  const rows: {
    title: string | string[];
    url?: string;
    URL?: string;
    content?: string;
  }[] = papers ? json.message.items : json.results;
  return (
    rows
      .slice(0, 5)
      .map((r) =>
        [
          Array.isArray(r.title) ? r.title[0] : r.title,
          r.url || r.URL,
          r.content?.slice(0, 420),
        ]
          .filter(Boolean)
          .join(" • "),
      )
      .join("\n") || "No results."
  );
}
export async function invoke(
  db: Store,
  owner: string,
  reply: string,
  step: number,
  prepared: Prepared,
  chat: RequestChat,
  def: Definition,
  args: string,
  signal: AbortSignal,
) {
  return (await runOnce(
    db,
    owner,
    reply,
    step,
    def.name,
    async (): Promise<ToolCard> => {
      const card: ToolCard = {
        step,
        name: def.name,
        state: "done",
        detail: "",
      };
      try {
        signal.throwIfAborted();
        if (args.length > 16000) throw Error();
        const values = JSON.parse(args || "{}");
        const get = (name: string, max = 200) => {
          const v = values[name];
          if (
            typeof v !== "string" ||
            !v.trim() ||
            v.length > max ||
            v.includes("\u0000")
          )
            throw Error();
          return v;
        };
        switch (def.name) {
          case "calculator": {
            const expression = get("expression");
            card.detail = expression + " = " + calculate(expression);
            break;
          }
          case "current_time":
            card.detail = new Intl.DateTimeFormat("en-US", {
              dateStyle: "full",
              timeStyle: "long",
              timeZone: chat.zone || "UTC",
            }).format();
            break;
          case "weather":
          case "read_page":
          case "web_search":
          case "search_papers": {
            if (prepared.preferences?.web_enabled === false) throw Error();
            if (def.name === "read_page") {
              const link = get("url", 1024);
              if (!prepared.prompt.split(/\s+/).includes(link)) throw Error();
              card.detail = await readPage(link, signal);
            } else {
              const query =
                chat.externalQuery ||
                publicQuery(
                  get(def.name === "weather" ? "city" : "query", 160),
                  prepared.prompt,
                );
              const papers = def.name === "search_papers";
              card.detail =
                query +
                "\n" +
                (def.name === "weather"
                  ? await weather(query, signal)
                  : await external(
                      papers ? undefined : await searchKey(db.query),
                      papers,
                      query,
                      signal,
                    ));
            }
            break;
          }
          case "search_knowledge": {
            const query = get("query");
            await indexBatch(db.query, owner).catch(() => {});
            const { hits } = await search(db.query, owner, query);
            const memories = await db.query<{ title: string; body: string }>(
              "select title,left(body,600) body from sarisa.resources where owner_id=$1 and kind='memory' and strpos(lower(title||' '||body),lower($2))>0 limit 2",
              [owner, query],
            );
            card.detail =
              [...hits.slice(0, 5), ...memories]
                .map((r) => r.title + " — " + r.body)
                .join("\n") || "No results.";
            card.sources = hits
              .slice(0, 5)
              .map(({ id, title }) => ({ id, title }));
            break;
          }
          case "search_project_files": {
            const project =
              def.name === "search_project_files" ? prepared.project : null;
            const rows = await db.query<{ title: string; body: string }>(
              `select title,substring(body from greatest(1,strpos(lower(body),lower($3))-180) for 750) body from sarisa.resources
 where owner_id=$1 and not folder and project is not distinct from $2::uuid and strpos(lower(title||' '||body),lower($3))>0 order by created_at desc limit 5`,
              [owner, project, get("query")],
            );
            card.detail =
              rows.map((r) => r.title + " — " + r.body).join("\n") ||
              "No results.";
            break;
          }
          default: {
            const file = def.name === "add_file_to_project";
            const title = get(file ? "filename" : "title", 100).trim();
            if (
              file &&
              (!prepared.project ||
                /[\\/\x00-\x1f]/.test(title) ||
                title === "." ||
                title === "..")
            )
              throw Error();
            card.title = title;
            card.body = get("body", 8000);
            card.project = file ? prepared.project : null;
            card.state = "confirm";
            card.detail = "Review before saving";
          }
        }
        card.detail = card.detail.slice(0, 4500);
      } catch {
        return {
          step,
          name: def.name,
          state: "failed",
          detail:
            names[def.name] +
            " could not complete. Check the input or service settings.",
        };
      }
      return card;
    },
  )) as ToolCard;
}
