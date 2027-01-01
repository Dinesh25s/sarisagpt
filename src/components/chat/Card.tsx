"use client";
import { useState } from "react";
import { LoaderCircle, Wrench, Check } from "lucide-react";
import { upload } from "@/lib/projects/client";
import { api } from "./History";
import {
  names,
  type ToolName,
  type ToolCard,
  type Source,
} from "@/lib/chat/types";
export function Sources({ items }: { items?: Source[] }) {
  if (!items?.length) return null;
  return (
    <div className="assist-sources">
      <small>Context sent</small>
      {items.map((s, i) => (
        <a
          key={i}
          href={
            s.kind === "Note"
              ? "/knowledge?n=" + s.id
              : s.kind === "Project"
                ? "/projects?p=" + s.id
                : "/assist?memory=" + s.id
          }
        >
          {s.kind} · {s.title}
        </a>
      ))}
    </div>
  );
}
export function Card({
  value,
  reply,
  change,
}: {
  value: ToolCard;
  reply: string;
  change: (c: ToolCard) => void;
}) {
  const [busy, work] = useState(false);
  const [error, notice] = useState("");
  async function decide(approve: boolean) {
    work(true);
    try {
      if (
        approve &&
        value.name === "add_file_to_project" &&
        value.project &&
        value.body &&
        value.title
      ) {
        await upload(
          value.project,
          null,
          new File([value.body], value.title),
          undefined,
          { reply, step: value.step },
        );
        change({ ...value, state: "done", detail: "Saved" });
        return;
      }
      change(
        await api<ToolCard>("", {
          action: "decide",
          id: reply,
          step: value.step,
          approve,
        }),
      );
    } catch (e) {
      notice((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <section className="tool-card">
      <h3>
        {value.state === "running" ? (
          <LoaderCircle size={16} className="spin" />
        ) : value.state === "done" ? (
          <Check size={16} />
        ) : (
          <Wrench size={16} />
        )}
        {names[value.name as ToolName] || value.name}
      </h3>
      <p>{value.detail}</p>
      {value.sources?.map((s) => (
        <div key={s.id}>
          <a href={"/knowledge?n=" + s.id}>{s.title}</a>
        </div>
      ))}
      {value.title && (
        <>
          <strong>{value.title}</strong>
          <div>{value.body}</div>
        </>
      )}
      {value.state === "confirm" && (
        <div className="confirm">
          <button disabled={busy} onClick={() => decide(true)}>
            Confirm save
          </button>
          <button disabled={busy} onClick={() => decide(false)}>
            Dismiss
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
