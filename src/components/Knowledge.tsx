"use client";
import { useRouter } from "next/navigation";
import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  Plus,
  Upload,
  Download,
  Network,
  List,
  FileText,
  StickyNote,
  MessageSquare,
  Search,
  Trash2,
  BookOpen,
  ArrowUpRight,
} from "lucide-react";
import {
  accepted,
  type Library,
  type Note,
  type DocumentNote,
} from "@/lib/knowledge/types";
import type { Hit } from "@/lib/knowledge/search";
import { api, exportZip, importFile, original } from "@/lib/knowledge/client";
import { RichText } from "./chat/Markdown";
import "./chat/chat.css";
import "./knowledge.css";
const Graph = lazy(() => import("./KnowledgeGraph"));
const blank: DocumentNote = {
  id: "",
  title: "",
  notebook: "",
  body: "",
  revision: 0,
  tags: [],
  links: [],
  filename: null,
  origin: null,
  updated_at: "",
  extraction_error: null,
  pending: false,
};
export default function Knowledge() {
  const router = useRouter();
  const [data, set] = useState<Library>(),
    [doc, choose] = useState<DocumentNote>(),
    [draft, edit] = useState<DocumentNote>(),
    [graph, plot] = useState(false);
  const [busy, status] = useState(""),
    [error, warn] = useState(""),
    [query, type] = useState(""),
    [mode, match] = useState("hybrid"),
    [folder, filter] = useState(""),
    [tag, tagged] = useState(""),
    [results, show] = useState<Hit[]>(),
    [indexing, index] = useState("");
  const input = useRef<HTMLInputElement>(null),
    cursor = useRef(0),
    reader = useRef<HTMLElement>(null);
  const notes = useMemo(() => data?.notes || [], [data]);
  const dirty = !!draft && draft !== doc;
  useEffect(() => {
    if (!dirty) return;
    function protect(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  const open = useCallback(
    async (n: Note) => {
      if (dirty && !confirm("Discard unsaved changes?")) return;
      const token = ++cursor.current;
      try {
        const r = await api<{ body: string; revision: number }>({
          action: "read",
          id: n.id,
        });
        if (token !== cursor.current) return;
        if (r.revision !== n.revision)
          throw Error("Note changed. Refresh the library.");
        choose({ ...n, body: r.body });
        edit(undefined);
        plot(false);
        warn("");
        window.history.replaceState(null, "", "/knowledge?n=" + n.id);
        if (innerWidth < 950) reader.current?.scrollIntoView();
      } catch (e) {
        warn((e as Error).message);
      }
    },
    [dirty],
  );
  useEffect(() => {
    let live = true;
    api<Library>()
      .then(async (d) => {
        if (!live) return;
        set(d);
        const id = new URLSearchParams(location.search).get("n");
        const note = id ? d.notes.find((n) => n.id === id) : d.notes[0];
        if (!note) {
          if (id) warn("Note unavailable.");
          return;
        }
        const token = ++cursor.current;
        const r = await api<{ body: string; revision: number }>({
          action: "read",
          id: note.id,
        });
        if (live && token === cursor.current && r.revision === note.revision)
          choose({ ...note, body: r.body });
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    async function process() {
      if (!notes.some((n) => n.pending)) {
        index("");
        return;
      }
      index("Indexing for semantic search…");
      try {
        while (
          live &&
          (await api<{ more: boolean }>({ action: "index" })).more
        ) {}
        if (live) {
          const updated = await api<Library>();
          if (live) set(updated);
        }
      } catch {
        if (live)
          index(
            "Semantic indexing paused. Reload to retry. Text search is available.",
          );
      }
    }
    const timer = setTimeout(process, 100);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [notes]);
  const visible = useMemo(() => {
    const byId = new Map(notes.map((n) => [n.id, n]));
    return (
      results ? results.flatMap((h) => byId.get(h.id) || []) : notes
    ).filter(
      (n) =>
        (!folder ||
          n.notebook === folder ||
          n.notebook.startsWith(folder + "/")) &&
        (!tag || n.tags.includes(tag)),
    );
  }, [notes, results, tag, folder]);
  const folders = Array.from(
    new Set(
      notes
        .flatMap((n) =>
          n.notebook.split("/").map((_, i, a) => a.slice(0, i + 1).join("/")),
        )
        .filter(Boolean),
    ),
  ).sort();
  const tags = Array.from(new Set(notes.flatMap((n) => n.tags))).sort();
  const backlinks = doc
    ? notes.filter((n) => n.links.includes(doc.title.toLowerCase()))
    : [];
  async function run(label: string, work: () => Promise<void>) {
    if (busy) return;
    warn("");
    status(label);
    try {
      await work();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      status("");
    }
  }
  function reset() {
    show(undefined);
    type("");
    filter("");
    tagged("");
  }
  async function reload(id?: string) {
    const d = await api<Library>();
    set(d);
    reset();
    const n = d.notes.find((n) => n.id === id);
    if (n) {
      const result = await api<{ body: string; revision: number }>({
        action: "read",
        id,
      });
      choose({ ...n, ...result });
      window.history.replaceState(null, "", "/knowledge?n=" + n.id);
    } else {
      choose(undefined);
      window.history.replaceState(null, "", "/knowledge");
    }
    edit(undefined);
    plot(false);
  }
  function create(title = "") {
    if (dirty && !confirm("Discard unsaved changes?")) return;
    cursor.current++;
    plot(false);
    edit({ ...blank, title, notebook: folder });
    warn("");
    if (innerWidth < 950) reader.current?.scrollIntoView();
  }
  function wiki(name: string) {
    const target = name.split(/[|#]/)[0].trim();
    const n = notes.find((n) => n.title.toLowerCase() === target.toLowerCase());
    if (n) void open(n);
    else create(target);
  }
  function ask() {
    sessionStorage.setItem(
      "knowledge-question",
      query.trim() || doc?.title || "",
    );
    router.push("/chat?knowledge=1");
  }
  const [imports, track] = useState<{ file: File; step: string }[]>([]);
  function upload(files: File[]) {
    if (!files.length || draft || !data?.configured) return;
    void run("Uploading", async () => {
      let id;
      try {
        track(files.map((file) => ({ file, step: "Queued" })));
        for (const file of files) {
          const progress = (step: string) =>
            track((rows) =>
              rows.map((row) => (row.file === file ? { file, step } : row)),
            );
          try {
            id = (
              await importFile(file, folder, (s) =>
                progress(
                  s.startsWith("Extracting") ? "Extracting" : "Uploading",
                ),
              )
            ).id;
            progress("Imported");
          } catch (e) {
            progress(
              "Failed · " + (e instanceof Error ? e.message : "Try again"),
            );
          }
        }
      } finally {
        if (id) await reload(id);
      }
    });
  }
  return (
    <section className="kg">
      <header>
        <div>
          <small>Private library</small>
          <h1>Knowledge Base</h1>
        </div>
        <div className="kg-actions">
          <button
            title="Export ZIP"
            aria-label="Export ZIP"
            disabled={!notes.length || !!busy}
            onClick={() => run("Exporting", () => exportZip(notes, status))}
          >
            <Download />
          </button>
          <button
            disabled={!data?.configured || !!busy || !!draft}
            onClick={() => input.current?.click()}
          >
            <Upload />
            Import
          </button>
          <input
            hidden
            type="file"
            accept={accepted}
            ref={input}
            multiple
            onChange={(e) => {
              upload(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
          <button
            className="kg-primary"
            disabled={!data || !!busy}
            onClick={() => create()}
          >
            <Plus />
            New note
          </button>
        </div>
      </header>
      <form
        className="kg-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (!query.trim()) {
            show(undefined);
            return;
          }
          void run("Searching", async () => {
            const r = await api<{ hits: Hit[]; unavailable: boolean }>({
              action: "search",
              query,
              mode,
            });
            show(r.hits);
            if (r.unavailable)
              warn("Semantic search unavailable. Try text search.");
          });
        }}
      >
        <Search />
        <input
          aria-label="Search knowledge"
          type="search"
          maxLength={250}
          placeholder="Search library"
          value={query}
          onChange={(e) => {
            type(e.target.value);
            show(undefined);
          }}
        />
        <select
          aria-label="Search mode"
          value={mode}
          onChange={(e) => {
            match(e.target.value);
            show(undefined);
          }}
        >
          <option value="hybrid">Hybrid</option>
          <option value="text">Text</option>
          <option value="semantic">Semantic</option>
        </select>
        <button disabled={!!busy}>Search</button>
      </form>
      <div className="kg-tools">
        <select
          aria-label="Folder"
          value={folder}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All folders</option>
          {folders.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <select
          aria-label="Tag"
          value={tag}
          onChange={(e) => tagged(e.target.value)}
        >
          <option value="">All tags</option>
          {tags.map((t) => (
            <option value={t} key={t}>
              #{t}
            </option>
          ))}
        </select>
        {(results || tag || folder) && <button onClick={reset}>Clear</button>}
        <button
          aria-pressed={graph}
          disabled={!!draft}
          onClick={() => plot(!graph)}
        >
          {graph ? (
            <>
              <List />
              List
            </>
          ) : (
            <>
              <Network />
              3D graph
            </>
          )}
        </button>
        <button disabled={!!draft} onClick={ask}>
          Ask in chat
          <ArrowUpRight />
        </button>
      </div>
      {imports.length > 0 && (
        <div className="import-progress" role="status">
          {imports.map(({ file, step }, i) => (
            <div key={i}>
              {file.name} · {step}
              <progress
                aria-label={file.name}
                max={3}
                value={
                  ["Queued", "Extracting", "Uploading", "Imported"].indexOf(
                    step,
                  ) + 0
                }
              />
            </div>
          ))}
          {!busy && imports.some((r) => r.step.startsWith("Failed")) && (
            <button
              onClick={() =>
                upload(
                  imports
                    .filter((r) => r.step.startsWith("Failed"))
                    .map((r) => r.file),
                )
              }
            >
              Retry failed files
            </button>
          )}
          {!busy && <button onClick={() => track([])}>Dismiss</button>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div role="status">
        {busy || indexing || (!data && !error ? "Loading library…" : "")}
      </div>
      {data && (
        <>
          <div
            className="kg-grid"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              upload(Array.from(e.dataTransfer.files));
            }}
          >
            <div className="kg-list">
              <small>
                {visible.length} {visible.length === 1 ? "note" : "notes"}
              </small>
              {visible.map((n) => {
                const hit = results?.find((h) => h.id === n.id);
                return (
                  <button
                    key={n.id}
                    aria-current={!graph && doc?.id === n.id && !draft}
                    onClick={() => open(n)}
                  >
                    {n.filename ? (
                      <FileText />
                    ) : n.origin ? (
                      <MessageSquare />
                    ) : (
                      <StickyNote />
                    )}
                    <span>
                      {n.title}
                      <small>
                        {n.extraction_error
                          ? "Extraction failed"
                          : hit?.method || n.notebook || "Unfiled"}{" "}
                        · {new Date(n.updated_at).toLocaleDateString()}
                      </small>
                      {hit && <small>{hit.body.slice(0, 120)}</small>}
                    </span>
                  </button>
                );
              })}
              {!visible.length && (
                <p>
                  {notes.length
                    ? "No matching notes."
                    : "Your library is empty."}
                </p>
              )}
            </div>
            <article ref={reader}>
              {graph && visible.length ? (
                <Suspense fallback="Loading graph…">
                  <Graph notes={visible} open={open} />
                </Suspense>
              ) : draft ? (
                <form
                  className="kg-editor"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("Saving", async () => {
                      const { id } = await api<{ id: string }>({
                        action: "save",
                        id: draft.id || undefined,
                        revision: draft.revision || undefined,
                        title: draft.title,
                        notebook: draft.notebook,
                        body: draft.body,
                      });
                      await reload(id);
                    });
                  }}
                >
                  <input
                    aria-label="Title"
                    autoFocus
                    required
                    maxLength={140}
                    placeholder="Note title"
                    value={draft.title}
                    onChange={(e) => edit({ ...draft, title: e.target.value })}
                  />
                  <input
                    aria-label="Note folder"
                    list="kg-folders"
                    placeholder="Folder or nested/path"
                    maxLength={140}
                    value={draft.notebook}
                    onChange={(e) =>
                      edit({ ...draft, notebook: e.target.value })
                    }
                  />
                  <datalist id="kg-folders">
                    {folders.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </datalist>
                  <textarea
                    aria-label="Markdown"
                    maxLength={500000}
                    placeholder="Write Markdown, add #tags and link [[another note]]"
                    value={draft.body}
                    onChange={(e) => edit({ ...draft, body: e.target.value })}
                  />
                  <small>
                    {draft.origin
                      ? "Saving detaches this note from the chat."
                      : draft.filename
                        ? "Editing the extracted text leaves the original unchanged."
                        : "Use [[title]] to connect notes and #tags to group them."}
                  </small>
                  <div className="kg-actions">
                    <button type="button" onClick={() => edit(undefined)}>
                      Cancel
                    </button>
                    <button className="kg-primary" disabled={!!busy}>
                      Save note
                    </button>
                  </div>
                </form>
              ) : doc && !graph ? (
                <>
                  <div className="kg-actions">
                    <small>{doc.notebook || "Unfiled"}</small>
                    {doc.filename && (
                      <button
                        onClick={() =>
                          run("Downloading", async () => {
                            const a = document.createElement("a");
                            a.href = await original(doc.id);
                            a.rel = "noreferrer";
                            a.download = doc.filename!;
                            a.click();
                          })
                        }
                      >
                        <Download />
                        Original
                      </button>
                    )}
                    <button onClick={() => edit(doc)}>Edit</button>
                    <button
                      aria-label="Delete note"
                      onClick={() => {
                        if (
                          confirm("Delete this note and any attached original?")
                        )
                          void run("Deleting", async () => {
                            await api({
                              action: "delete",
                              id: doc.id,
                              revision: doc.revision,
                            });
                            await reload();
                          });
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <h2>{doc.title}</h2>
                  {doc.filename && (
                    <p>
                      {doc.extraction_error
                        ? "Extraction failed. " +
                          doc.extraction_error +
                          " Edit to add text manually."
                        : "Text indexed · " + doc.filename}
                    </p>
                  )}
                  {doc.tags.map((t) => (
                    <button
                      key={t}
                      className="kg-link"
                      onClick={() => tagged(t)}
                    >
                      #{t}
                    </button>
                  ))}
                  <RichText value={doc.body} wiki={wiki} />
                  <footer>
                    <strong>Backlinks · {backlinks.length}</strong>
                    {backlinks.map((n) => (
                      <button
                        className="kg-link"
                        key={n.id}
                        onClick={() => open(n)}
                      >
                        {n.title}
                      </button>
                    ))}
                  </footer>
                </>
              ) : (
                <div className="kg-empty">
                  <BookOpen />
                  <h2>
                    {graph ? "No notes to display" : "Build your library"}
                  </h2>
                  <p>
                    Create a note or drop a document here. Connect ideas with
                    [[wikilinks]].
                  </p>
                  <button onClick={() => create()}>Create note</button>
                </div>
              )}
            </article>
          </div>
          <div className="kg-options">
            <label>
              <input
                type="checkbox"
                checked={data.automatic}
                disabled={!!busy}
                onChange={(e) => {
                  const automatic = e.target.checked;
                  void run("Updating", async () => {
                    await api({ action: "preference", automatic });
                    set({ ...data, automatic });
                  });
                }}
              />{" "}
              Save new chat replies as notes
            </label>
            <small>
              {data.configured
                ? "PDF, DOCX, XLSX, Markdown, TXT, CSV and images · 5 MB each"
                : "Private S3 storage is required for imports."}
            </small>
          </div>
        </>
      )}
    </section>
  );
}
