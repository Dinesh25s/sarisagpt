"use client";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  SquarePen,
  Ellipsis,
  FolderInput,
  Pencil,
  Trash2,
  X,
  History as HistoryIcon,
} from "lucide-react";
import type { Project, Thread } from "@/lib/chat/types";
export async function api<T>(query: string, body?: object): Promise<T> {
  const response = await fetch(
    "/api/history" + query,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "History unavailable.");
  return data;
}
export function Modal({
  close,
  children,
  title,
}: {
  close: () => void;
  children: ReactNode;
  title: string;
}) {
  return (
    <dialog
      className="chat-modal"
      aria-label={title}
      onCancel={close}
      ref={(node) => {
        if (node && !node.open) node.showModal();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function History({
  current,
  busy,
  open,
  version,
  onProjects,
  onWeb,
  changed,
}: {
  current?: string;
  busy: boolean;
  open: (thread?: Thread) => void;
  version: number;
  onProjects: (p: Project[]) => void;
  onWeb: (v: boolean) => void;
  changed: (t: Thread) => void;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [editing, edit] = useState<Thread>();
  const [action, select] = useState("menu");
  const [destination, dest] = useState("");
  const [notice, message] = useState("Loading…");
  const [error, show] = useState("");
  const [refresh, update] = useState(0);
  useEffect(() => {
    const changed = () => update((v) => v + 1);
    window.addEventListener("history-refresh", changed);
    return () => window.removeEventListener("history-refresh", changed);
  }, []);
  const [saving, save] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setHost(document.getElementById("chat-history-slot")),
    );
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(
      () =>
        api<{ threads: Thread[]; projects: Project[]; web: boolean }>(
          "?q=" + encodeURIComponent(search),
        )
          .then((d) => {
            if (!alive) return;
            setThreads(d.threads);
            setProjects(d.projects);
            onProjects(d.projects);
            onWeb(d.web);
            message(
              d.threads.length
                ? ""
                : search
                  ? "No matching conversations."
                  : "Your conversations will appear here.",
            );
          })
          .catch(() => {
            if (alive) message("Could not load chats.");
          }),
      180,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [search, version, refresh, onProjects, onWeb]);
  function choose(t?: Thread) {
    setDrawer(false);
    setSearch("");
    window.dispatchEvent(new Event("close-drawer"));
    open(t);
  }
  function manage(t: Thread) {
    edit(t);
    select("menu");
    dest(t.project || "");
    show("");
  }
  const row = (t: Thread) => (
    <div className={current === t.id ? "chosen" : ""} key={t.id}>
      <button disabled={busy} title={t.title} onClick={() => choose(t)}>
        <span>{t.title}</span>
        {t.project && (
          <small>{projects.find((p) => p.id === t.project)?.title}</small>
        )}
      </button>
      <button
        disabled={busy}
        aria-label={"Manage " + t.title}
        onClick={() => manage(t)}
      >
        <Ellipsis size={17} />
      </button>
    </div>
  );
  const recent = (
    <section className="history-panel">
      <button className="new-chat" disabled={busy} onClick={() => choose()}>
        <SquarePen size={17} /> New chat
      </button>
      <div className="finder">
        <Search size={16} />
        <input
          type="search"
          aria-label="Search chats"
          placeholder="Search chats"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          maxLength={150}
        />
      </div>
      <h3>{search ? "Results" : "Chats"}</h3>
      {notice && (
        <p>
          {notice}
          {notice.startsWith("Could") && (
            <button onClick={() => update((v) => v + 1)}>Retry</button>
          )}
        </p>
      )}
      <div className="history-items">
        {threads.filter((t) => search || !t.project).map((t) => row(t))}
        {!search && (
          <>
            <h3>Projects</h3>
            {projects.map((p) => (
              <details
                key={p.id}
                open={threads.some(
                  (t) => t.project === p.id && t.id === current,
                )}
              >
                <summary>{p.title}</summary>
                {!p.archived && <a href={"/chat?p=" + p.id}>+ New chat</a>}
                {threads.filter((t) => t.project === p.id).map(row)}
              </details>
            ))}
            {!projects.length && <a href="/projects">Create a project</a>}
          </>
        )}
      </div>
    </section>
  );
  async function apply(form: FormData) {
    if (!editing || saving) return;
    save(true);
    show("");
    try {
      let project = destination || null;
      const title = String(form.get("title") || "").trim();
      if (action === "move" && destination === "new") {
        const created = await api<Project>("", {
          action: "project",
          title,
          kind: form.get("kind"),
        });
        project = created.id;
      }
      await api("", { action, id: editing.id, title, project });
      setThreads((list) =>
        action === "delete"
          ? list.filter((t) => t.id !== editing.id)
          : list.map((t) =>
              t.id !== editing.id
                ? t
                : {
                    ...t,
                    project,
                    title: action === "rename" ? title : t.title,
                  },
            ),
      );
      if (current === editing.id) {
        if (action === "delete") choose();
        else
          changed({
            ...editing,
            project,
            title: action === "rename" ? title : editing.title,
          });
      }
      edit(undefined);
      update((v) => v + 1);
    } catch (e) {
      show((e as Error).message);
    } finally {
      save(false);
    }
  }
  return (
    <>
      {host && createPortal(recent, host)}
      <button
        className="mobile-history"
        aria-label="Chat history"
        onClick={() => setDrawer(true)}
      >
        <HistoryIcon size={19} />
      </button>
      {drawer && (
        <Modal close={() => setDrawer(false)} title="Chat history">
          {recent}
        </Modal>
      )}
      {editing && (
        <Modal
          close={() => edit(undefined)}
          title={
            action === "menu"
              ? "Manage chat"
              : action === "rename"
                ? "Rename chat"
                : action === "delete"
                  ? "Delete chat?"
                  : "Move to project"
          }
        >
          {action === "menu" ? (
            <div className="chat-actions">
              <button onClick={() => select("rename")}>
                <Pencil size={17} />
                Rename
              </button>
              <button onClick={() => select("move")}>
                <FolderInput size={17} />
                Move to project
              </button>
              <button onClick={() => select("delete")}>
                <Trash2 size={17} />
                Delete
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                apply(new FormData(e.currentTarget));
              }}
            >
              {action === "delete" && (
                <p>
                  This permanently deletes “{editing.title}” and its messages.
                </p>
              )}
              {action === "move" && (
                <label>
                  Destination
                  <select
                    value={destination}
                    onChange={(e) => dest(e.target.value)}
                  >
                    <option value="">No project</option>
                    {projects
                      .filter((p) => !p.archived)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    <option value="new">+ New project</option>
                  </select>
                </label>
              )}
              {(action === "rename" ||
                (action === "move" && destination === "new")) && (
                <label>
                  {action === "rename" ? "Chat title" : "New project name"}
                  <input
                    name="title"
                    maxLength={100}
                    required
                    defaultValue={action === "rename" ? editing.title : ""}
                  />
                </label>
              )}
              {action === "move" && destination === "new" && (
                <label>
                  Project type
                  <select name="kind">
                    <option value="research">Research</option>
                    <option value="coding">Coding</option>
                  </select>
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={saving}>
                {action === "delete" ? "Delete permanently" : "Save"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
