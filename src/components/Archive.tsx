import { useState, useRef } from "react";
import type { Project } from "./Projects";
import { backup, restore } from "@/lib/snapshot";
import { Download, Upload, Cloud } from "lucide-react";
type Entry = {
  name: string;
  timestamp: string;
  created: number;
  expires: number;
};
export function Archive({
  active,
  open,
}: {
  active: Project;
  open: (project: Project) => void;
}) {
  const enabled = process.env.NEXT_PUBLIC_SARISA_ARCHIVES === "1";
  const [entries, show] = useState<Entry[]>([]),
    [message, tell] = useState(""),
    [busy, wait] = useState(false);
  const pending = useRef<{ id: string; content: string } | null>(null);
  async function post(action: string, params: object = {}) {
    const r = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...params }),
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || "Storage unavailable");
    return data;
  }
  function save(content: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([content], { type: "application/json" }),
    );
    a.download = "sarisa-research.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
  async function run(action: string, id?: string, file?: File) {
    if (busy) return;
    wait(true);
    tell("");
    try {
      if (action === "file") {
        save(backup(active.name, active.id, localStorage));
        tell("Research backup downloaded.");
        return;
      }
      if (action === "import" && file) {
        if (file.size > 300000) throw Error("File exceeds 300 KB.");
        open(restore(await file.text(), localStorage));
        return;
      }
      if (action === "save") {
        if (
          !confirm(
            "Send this project’s metadata, screening decisions, settings and simulation records to your AWS account in Mumbai for 30 days?",
          )
        )
          return;
        const content = backup(active.name, active.id, localStorage);
        if (pending.current?.content !== content)
          pending.current = { id: crypto.randomUUID(), content };
        await post(action, { ...pending.current, name: active.name });
        pending.current = null;
        tell("Snapshot saved.");
      }
      if (
        action === "delete" &&
        confirm("Delete this account snapshot permanently?")
      )
        await post(action, { id });
      if (action === "read" || action === "restore") {
        const data = await post("read", { id });
        if (!data.content) throw Error("Snapshot unavailable or expired.");
        if (action === "restore") open(restore(data.content, localStorage));
        else save(data.content);
        return;
      }
      if (action === "logout") {
        await post(action);
        show([]);
        pending.current = null;
        tell("Account sync signed out. Device copies remain.");
        return;
      }
      const items: Entry[] = [];
      let after;
      do {
        const page = await post("list", { after });
        items.push(...page.items);
        after = page.after;
      } while (after);
      show(items.sort((a, b) => b.created - a.created));
    } catch (e) {
      if (!file) show([]);
      tell(e instanceof Error ? e.message : "Storage unavailable.");
    } finally {
      wait(false);
    }
  }
  return (
    <article className="vault">
      <header>
        <span>
          <Cloud size={16} /> PROJECT BACKUPS
        </span>
        <small>
          {enabled ? "Mumbai · Manual sync" : "Local preview · AWS sync off"}
        </small>
      </header>
      <h2>{active.id ? active.name : "Restore a project"}</h2>
      <p>
        Backups include citations, decisions, settings and experiment results.
        Files, source text, notes, queries and chats stay here. Restoring
        creates a new project without replacing the original.
      </p>
      <footer>
        {active.id && (
          <button disabled={busy} className="cta" onClick={() => run("file")}>
            <Download size={16} />
            Download backup
          </button>
        )}
        <label>
          <Upload size={16} />
          Restore from file
          <input
            hidden
            aria-label="Restore backup"
            type="file"
            accept=".json"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void run("import", undefined, f);
              e.target.value = "";
            }}
          />
        </label>
      </footer>
      {enabled && (
        <>
          <footer>
            <a href="/cloud.html#projects">Sign in</a>
            <button disabled={busy} onClick={() => run("list")}>
              Refresh snapshots
            </button>
            {active.id && (
              <button disabled={busy} onClick={() => run("save")}>
                Save to AWS
              </button>
            )}
            <button disabled={busy} onClick={() => run("logout")}>
              End session
            </button>
          </footer>
          {entries.map((e) => (
            <footer key={e.timestamp}>
              {e.name} · {new Date(e.created * 1000).toLocaleString()} · expires{" "}
              {new Date(e.expires * 1000).toLocaleDateString()}
              <button
                disabled={busy}
                onClick={() => run("restore", e.timestamp)}
              >
                Restore copy
              </button>
              <button disabled={busy} onClick={() => run("read", e.timestamp)}>
                Download
              </button>
              <button
                disabled={busy}
                onClick={() => run("delete", e.timestamp)}
              >
                Delete
              </button>
            </footer>
          ))}
        </>
      )}
      <p role="status">{message}</p>
    </article>
  );
}
