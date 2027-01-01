"use client";
import { useEffect, useState } from "react";
import { Trash2, Plus } from "lucide-react";
import type { Project } from "@/lib/chat/types";
type Memory = { id: string; title: string; body: string; revision: number };
export async function library(projectsOnly = false) {
  const r = await fetch(projectsOnly ? "/api/assist?projects" : "/api/assist", {
    cache: "no-store",
  });
  if (!r.ok) throw Error("Private library unavailable.");
  return (await r.json()) as { projects: Project[]; memories: Memory[] };
}
const empty = { id: "", title: "", body: "", revision: 0 };
export default function Memory({ selected }: { selected: string }) {
  const [items, set] = useState<Memory[]>(),
    [draft, edit] = useState<Memory>(),
    [busy, work] = useState(false),
    [error, warn] = useState("");
  useEffect(() => {
    let active = true;
    library()
      .then((d) => {
        if (active) {
          set(d.memories);
          edit(d.memories.find((m) => m.id === selected));
        }
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [selected]);
  async function save(remove = false) {
    if (!draft || busy) return;
    if (
      remove &&
      !confirm("Delete this saved memory? Existing messages will remain.")
    )
      return;
    work(true);
    warn("");
    try {
      const r = await fetch("/api/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          action: remove ? "delete" : draft.id ? "edit" : "create",
        }),
      });
      if (!r.ok) throw Error((await r.json()).error);
      edit(undefined);
      set((await library()).memories);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <div className="as-memory">
      <p>
        Matching memories and memories you ask to recall can be shared with the
        selected AI provider. Deleting a memory leaves previous conversations
        intact.
      </p>
      {error && <p role="alert">{error}</p>}
      {draft ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Title
            <input
              required
              maxLength={100}
              value={draft.title}
              onChange={(e) => edit({ ...draft, title: e.target.value })}
            />
          </label>
          <label>
            Memory
            <textarea
              required
              maxLength={8000}
              value={draft.body}
              onChange={(e) => edit({ ...draft, body: e.target.value })}
            />
          </label>
          <div className="as-actions">
            {draft.id && (
              <button
                type="button"
                aria-label="Delete memory"
                disabled={busy}
                onClick={() => save(true)}
              >
                <Trash2 />
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => edit(undefined)}
            >
              Cancel
            </button>
            <button disabled={busy} className="as-main">
              Confirm save
            </button>
          </div>
        </form>
      ) : (
        <>
          <button onClick={() => edit(empty)}>
            <Plus />
            Add memory
          </button>
          {items?.map((m) => (
            <button key={m.id} className="as-entry" onClick={() => edit(m)}>
              <strong>{m.title}</strong>
              <span>{m.body.slice(0, 160)}</span>
            </button>
          ))}
          {items && !items.length && <p>No memories saved yet.</p>}
        </>
      )}
    </div>
  );
}
