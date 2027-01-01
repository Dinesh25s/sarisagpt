"use client";
import { useRouter } from "next/navigation";
import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  Folder,
  FolderOpen,
  FileText,
  FolderPlus,
  Upload,
  Download,
  Trash2,
  SquarePen,
  Plus,
  MessageSquare,
  Archive,
  ArrowLeft,
  Code2,
  BookOpen,
  ChevronRight,
  Files,
  ArchiveRestore,
} from "lucide-react";
import { request, upload, download } from "@/lib/projects/client";
import {
  type Dashboard,
  type Entry,
  size,
  MAX_EDIT,
  textFile,
} from "@/lib/projects/types";
import "./projects.css";
type Mode =
  | "New project"
  | "Rename project"
  | "Delete project"
  | "New folder"
  | "Rename or move"
  | "Delete item"
  | "New file"
  | "File";
export default function Projects({ project }: { project: string }) {
  const [data, set] = useState<Dashboard>(),
    [archived, tab] = useState(false),
    [busy, status] = useState(""),
    [error, warn] = useState("");
  const [parent, select] = useState<string | null>(null),
    [expanded, expand] = useState<string[]>([]);
  const [mode, show] = useState<Mode>(),
    [item, pick] = useState<Entry>(),
    [original, remember] = useState(""),
    [body, edit] = useState("");
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const current = data?.projects.find((p) => p.id === project),
    entries = data?.entries || [];
  const writable = current && !current.archived;
  const editor = mode === "File" || mode === "New file";
  const dirty = editor && body !== original;
  const editable = writable && data?.configured && (!item || item.editable);
  useEffect(() => {
    let active = true;
    request<Dashboard>(project)
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [project]);
  useEffect(() => {
    if (!dirty) return;
    function protect(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  async function run(label: string, fn: () => Promise<void>) {
    if (busy) return;
    status(label);
    warn("");
    try {
      await fn();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Please retry.");
    } finally {
      status("");
    }
  }
  async function refresh() {
    const d = await request<Dashboard>(project);
    set(d);
    window.dispatchEvent(new Event("history-refresh"));
    if (!d.entries.some((e) => e.id === parent)) select(null);
  }
  function dialog(m: Mode, file?: Entry, value = "") {
    pick(file);
    show(m);
    edit(value);
    remember(value);
    warn("");
  }
  function close() {
    if (!busy && (!dirty || confirm("Discard unsaved changes?"))) {
      show(undefined);
      warn("");
    }
  }
  function path(id: string | null) {
    const parts = [];
    while (id) {
      const f = entries.find((e) => e.id === id);
      if (!f) break;
      parts.unshift(f.title);
      id = f.parent;
    }
    return "/" + parts.join("/");
  }
  function send(files: File[]) {
    if (!files.length || !writable || !data?.configured) return;
    void run("Uploading", async () => {
      try {
        for (const f of files) {
          status("Uploading " + f.name);
          await upload(project, parent, f);
        }
      } finally {
        await refresh();
      }
    });
  }
  function save(form: FormData) {
    const title = String(form.get("name") || "").trim();
    const ref = { id: item?.id, revision: item?.revision };
    void run("Saving", async () => {
      if (mode === "New project" || mode === "Delete project") {
        if (mode === "Delete project") {
          await request(project, { action: "delete" });
          router.push("/projects");
        } else {
          const { id } = await request<{ id: string }>(project, {
            action: "create",
            title,
            kind: form.get("kind"),
          });
          router.push("/projects?p=" + id);
        }
        return;
      }
      if (editor) {
        const name = item?.title || title;
        if (!item && !textFile(name))
          throw Error("Include a text or code extension such as .md or .ts.");
        const file = new File([body], name);
        if (file.size > MAX_EDIT)
          throw Error("Keep editable files under 512 KB.");
        await upload(project, item ? item.parent : parent, file, item);
      } else
        await request(
          project,
          mode === "New folder"
            ? { action: "folder", title, parent }
            : mode === "Rename project"
              ? { action: "rename", title }
              : mode === "Delete item"
                ? { action: "remove", ...ref }
                : {
                    action: "update",
                    ...ref,
                    title,
                    parent: form.get("parent") || null,
                  },
        );
      show(undefined);
      await refresh();
    });
  }
  function tree(id: string | null): ReactNode {
    const children = entries.filter((e) => e.parent === id);
    return (
      <ul>
        {children.map((f) => {
          const open = expanded.includes(f.id);
          return (
            <li key={f.id}>
              <div className="pf-row" data-active={parent === f.id}>
                <button
                  className="pf-name"
                  aria-expanded={f.folder ? open : undefined}
                  onClick={() => {
                    if (f.folder) {
                      select(open ? f.parent : f.id);
                      expand(
                        open
                          ? expanded.filter((v) => v !== f.id)
                          : [...expanded, f.id],
                      );
                    } else
                      void run("Opening", async () => {
                        const result = await request<{ body: string }>(
                          project,
                          { action: "open", id: f.id, revision: f.revision },
                        );
                        dialog("File", f, result.body);
                      });
                  }}
                >
                  {f.folder ? open ? <FolderOpen /> : <Folder /> : <FileText />}
                  <span>{f.title}</span>
                </button>
                {!f.folder && (
                  <>
                    <small>{size(f.bytes)}</small>
                    <button
                      aria-label={"Download " + f.title}
                      onClick={() =>
                        run("Downloading", () => download(project, f))
                      }
                    >
                      <Download />
                    </button>
                  </>
                )}
                {writable && (
                  <>
                    <button
                      aria-label={"Rename or move " + f.title}
                      onClick={() => dialog("Rename or move", f)}
                    >
                      <SquarePen />
                    </button>
                    <button
                      aria-label={"Delete " + f.title}
                      onClick={() => dialog("Delete item", f)}
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </div>
              {open && tree(f.id)}
            </li>
          );
        })}
        {id && !children.length && (
          <li>
            <small>Empty folder</small>
          </li>
        )}
      </ul>
    );
  }
  const visible = data?.projects.filter((p) => p.archived === archived);
  const alert = error && <p role="alert">{error}</p>;
  const wait = busy && <p role="status">{busy}…</p>;
  const destructive = mode?.startsWith("Delete");
  return (
    <section className="pf" aria-label="Projects">
      {project && (
        <a className="pf-back" href="/projects">
          <ArrowLeft />
          Projects
        </a>
      )}
      {!mode && (
        <>
          {alert}
          {wait}
        </>
      )}
      {!data && !error && <p>Loading projects…</p>}
      {data && (
        <>
          <header>
            <div>
              <small>
                {current
                  ? (current.archived ? "Archived · " : "") + current.kind
                  : "Workspace"}
              </small>
              <h1>{current?.title || "Projects"}</h1>
            </div>
            {!current ? (
              <button className="pf-main" onClick={() => dialog("New project")}>
                <Plus />
                New project
              </button>
            ) : (
              <div className="pf-actions">
                {writable && (
                  <button onClick={() => dialog("Rename project")}>
                    <SquarePen />
                    Rename
                  </button>
                )}
                <button
                  onClick={() =>
                    run("Updating", async () => {
                      await request(project, {
                        action: "archive",
                        archived: !current.archived,
                      });
                      await refresh();
                    })
                  }
                >
                  {writable ? (
                    <>
                      <Archive />
                      Archive
                    </>
                  ) : (
                    <>
                      <ArchiveRestore />
                      Restore
                    </>
                  )}
                </button>
                <button
                  aria-label="Delete project"
                  onClick={() => dialog("Delete project")}
                >
                  <Trash2 />
                </button>
              </div>
            )}
          </header>
          {!current ? (
            <>
              <div className="pf-tabs">
                {["Active", "Archived"].map((label, i) => (
                  <button
                    key={label}
                    aria-pressed={archived === !!i}
                    onClick={() => tab(!!i)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="pf-cards">
                {visible?.map((p) => (
                  <a key={p.id} href={"/projects?p=" + p.id}>
                    <div>
                      {p.kind === "coding" ? <Code2 /> : <BookOpen />}
                      {p.kind}
                      <ChevronRight />
                    </div>
                    <h2>{p.title}</h2>
                    <small>
                      {p.files} files · {p.chats} chats
                    </small>
                  </a>
                ))}
              </div>
              {!visible?.length && (
                <div className="pf-empty">
                  <Files />
                  <h2>
                    {archived
                      ? "No archived projects"
                      : "Start your first project"}
                  </h2>
                  <p>
                    {archived
                      ? "Projects you archive will appear here."
                      : "Keep code, research and related chats together."}
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="pf-grid">
              <article
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  send(Array.from(e.dataTransfer.files));
                }}
              >
                <div className="pf-actions">
                  <h2>Files</h2>
                  {writable && (
                    <>
                      <button
                        onClick={() => dialog("New folder")}
                        aria-label="New folder"
                        title="New folder"
                      >
                        <FolderPlus />
                      </button>
                      <button
                        disabled={!data.configured}
                        onClick={() => dialog("New file")}
                      >
                        New file
                      </button>
                      <button
                        className="pf-main"
                        disabled={!data.configured}
                        onClick={() => picker.current?.click()}
                      >
                        <Upload />
                        Upload
                      </button>
                      <input
                        hidden
                        type="file"
                        multiple
                        ref={picker}
                        onChange={(e) => {
                          send(Array.from(e.target.files || []));
                          e.target.value = "";
                        }}
                      />
                    </>
                  )}
                </div>
                <button className="pf-root" onClick={() => select(null)}>
                  <Folder />
                  Root {path(parent)}
                </button>
                {tree(null)}
                {!entries.length && (
                  <div className="pf-empty">
                    <FolderOpen />
                    <h2>No files yet</h2>
                    {writable && data.configured && (
                      <p>Drop files here, up to 10 MB each.</p>
                    )}
                  </div>
                )}
                {writable && !data.configured && (
                  <p>Connect private S3 storage to upload or edit files.</p>
                )}
              </article>
              <article>
                <div className="pf-actions">
                  <h2>Chats</h2>
                  {writable && (
                    <button
                      className="pf-main"
                      onClick={() =>
                        run("Starting chat", async () => {
                          const { id } = await request<{ id: string }>(
                            project,
                            { action: "chat" },
                          );
                          router.push("/chat?c=" + id);
                        })
                      }
                    >
                      <Plus />
                      New chat
                    </button>
                  )}
                </div>
                <p>
                  {writable
                    ? "Relevant file text may be sent to the AI provider when you chat."
                    : "Restore this project to make changes."}
                </p>
                {data.threads.map((t) => (
                  <a className="pf-thread" key={t.id} href={"/chat?c=" + t.id}>
                    <MessageSquare />
                    {t.title}
                  </a>
                ))}
              </article>
            </div>
          )}
          <footer>
            <progress max={data.limit || 1} value={data.used} />
            {size(data.used)} of {size(data.limit)} used across your account
          </footer>
        </>
      )}
      {mode && (
        <dialog
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          aria-label={mode}
          className={editor ? "pf-editor" : ""}
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save(new FormData(e.currentTarget));
            }}
          >
            <h2>{mode === "File" ? item?.title : mode}</h2>
            {destructive ? (
              <p>
                {item
                  ? "Delete " +
                    item.title +
                    (item.folder ? " and everything inside it" : "") +
                    "?"
                  : "Delete " +
                    current?.title +
                    " and all its files? Chats will remain in history."}{" "}
                This cannot be undone.
              </p>
            ) : (
              mode !== "File" && (
                <label>
                  Name
                  <input
                    name="name"
                    required
                    maxLength={100}
                    defaultValue={
                      item?.title ||
                      (mode === "Rename project" ? current?.title : "")
                    }
                    placeholder={mode === "New file" ? "notes.md" : undefined}
                  />
                </label>
              )
            )}
            {mode === "New project" && (
              <label>
                Type
                <select name="kind">
                  <option value="research">Research</option>
                  <option value="coding">Coding</option>
                </select>
              </label>
            )}
            {mode === "Rename or move" && (
              <label>
                Destination
                <select name="parent" defaultValue={item?.parent || ""}>
                  <option value="">Root</option>
                  {entries
                    .filter((f) => f.folder && f.id !== item?.id)
                    .map((f) => (
                      <option value={f.id} key={f.id}>
                        {path(f.id)}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {editor && (
              <>
                {item && !item.editable && !item.indexed ? (
                  <p>
                    Download this file to view it. No searchable text is
                    available.
                  </p>
                ) : (
                  <>
                    <textarea
                      aria-label="File contents"
                      spellCheck={false}
                      readOnly={!editable}
                      value={body}
                      onChange={(e) => edit(e.target.value)}
                    />
                    <small>
                      {editable
                        ? size(new Blob([body]).size) +
                          (dirty ? " · Unsaved changes" : "")
                        : item?.editable
                          ? "Read only"
                          : "Extracted text · Read only"}
                    </small>
                  </>
                )}
              </>
            )}
            {alert}
            {wait}
            <div className="pf-actions">
              <button type="button" onClick={close}>
                Close
              </button>
              {editor && item && (
                <button
                  type="button"
                  onClick={() =>
                    run("Downloading", () => download(project, item))
                  }
                >
                  <Download />
                  Download
                </button>
              )}
              {(!editor || editable) && (
                <button
                  className={destructive ? "pf-danger" : "pf-main"}
                  disabled={!!busy || (mode === "File" && !dirty)}
                >
                  {destructive ? "Delete" : "Save"}
                </button>
              )}
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
