"use client";
import { Archive } from "./Archive";
import { useState, useEffect } from "react";
import { FolderOpen, Trash2, ArrowRight } from "lucide-react";
import { dropProject } from "@/lib/indexeddb-rag";
export type Project = { id: string; name: string; created: string };
export const guest: Project = { id: "", name: "Guest", created: "" };
export function useSaved<T>(id: string, key: string, initial: T) {
  const storage = "sarisa." + id + "." + key;
  const [value, set] = useState<T>(() => {
    try {
      return id
        ? (JSON.parse(localStorage.getItem(storage) ?? "null") ?? initial)
        : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    if (!id) return;
    try {
      localStorage.setItem(storage, JSON.stringify(value));
    } catch {
      window.dispatchEvent(new Event("sarisa-storage-error"));
    }
  }, [id, storage, value]);
  return [value, set] as const;
}
export function Projects({
  active,
  open,
}: {
  active: Project;
  open: (p: Project) => void;
}) {
  const [list, change] = useSaved<Project[]>("workspace", "projects", []);
  const [name, edit] = useState(""),
    [error, warn] = useState("");
  function create() {
    const n = name.trim();
    if (!n || list.some((p) => p.name.toLowerCase() === n.toLowerCase()))
      return warn("Choose a unique name.");
    const p = {
      id: crypto.randomUUID(),
      name: n,
      created: new Date().toISOString(),
    };
    try {
      localStorage.setItem(
        "sarisa.workspace.projects",
        JSON.stringify([...list, p]),
      );
      open(p);
    } catch {
      warn("Browser storage is unavailable.");
    }
  }
  async function remove(p: Project) {
    if (
      !confirm(
        "Delete " +
          p.name +
          " and all its local research, chats and documents?",
      )
    )
      return;
    try {
      await dropProject(p.id);
      for (const key of Object.keys(localStorage))
        if (key.startsWith("sarisa." + p.id + "."))
          localStorage.removeItem(key);
      const remaining = list.filter((x) => x.id !== p.id);
      localStorage.setItem(
        "sarisa.workspace.projects",
        JSON.stringify(remaining),
      );
      change(remaining);
      if (p.id === active.id) open(guest);
    } catch {
      warn("Could not finish deletion. Close other project tabs and retry.");
    }
  }
  return (
    <section className="study desk">
      <header>PROJECTS · THIS BROWSER</header>
      <h1>Research projects</h1>

      <article>
        <h2>Create a workspace</h2>
        <p>
          Saved projects keep papers, documents, chats and experiments on this
          browser until deleted. Anyone with access to this browser profile can
          open them. Guest work disappears on reload or switch.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <input
            aria-label="Project name"
            required
            maxLength={70}
            placeholder="Project name"
            value={name}
            onChange={(e) => edit(e.target.value)}
          />
          <button className="cta">Create project</button>
        </form>
        {error}
      </article>
      <Archive active={active} open={open} />
      {[guest, ...list].map((p) => (
        <article key={p.id} className="projectrow">
          <FolderOpen />
          <strong>{p.name}</strong>
          {active.id === p.id ? (
            <small>Current</small>
          ) : (
            <button onClick={() => open(p)}>
              Open <ArrowRight size={14} />
            </button>
          )}
          {p.id && (
            <button aria-label={"Delete " + p.name} onClick={() => remove(p)}>
              <Trash2 size={17} />
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
