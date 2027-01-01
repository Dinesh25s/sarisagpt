"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { choices } from "@/lib/chat/modes";
import { SquarePen, RotateCcw, FileText, ArrowDown } from "lucide-react";
import { Card, Sources } from "./chat/Card";
import { Mark } from "./Brand";
import { api, History, Modal } from "./chat/History";
import { RichText, CopyText } from "./chat/Markdown";
import { Composer } from "./chat/Composer";
import {
  type Project,
  type Thread,
  type Turn,
  type RequestChat,
  type Attachment,
} from "@/lib/chat/types";
import type { Update } from "@/lib/catalog";
import "./chat/chat.css";
type Page = { turns: Turn[]; more: boolean; thread: Thread };
export default function Reply({
  owner,
  available,
}: {
  owner: string;
  available: string[];
}) {
  const [current, select] = useState<Thread>();
  const [messages, replace] = useState<Turn[]>([]);
  const [pendingProject, assign] = useState<string>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [, setWeb] = useState(false);
  const [more, paginate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, load] = useState(false);
  const [notice, report] = useState("");
  const [version, refresh] = useState(0);
  const [composer, restart] = useState(0);
  const [editing, edit] = useState<Turn>();
  function selectedMode() {
    let value: string | null = null;
    try {
      value = localStorage.getItem("answer-mode:" + owner);
    } catch {}
    return (
      choices.find((k) => k === value && available.includes(k)) ||
      choices.find((k) => available.includes(k))
    );
  }
  const [preview, show] = useState<Attachment>();
  const [away, setAway] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const bottom = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const cursor = useRef(0);
  const choose = useCallback(async (t?: Thread) => {
    assign(undefined);
    const request = ++cursor.current;
    report("");
    restart((i) => i + 1);
    if (!t) {
      bottom.current = true;
      setAway(false);
      select(undefined);
      replace([]);
      paginate(false);
      window.history.replaceState(null, "", "/chat");
      return;
    }
    load(true);
    try {
      const result = await api<Page>("?id=" + encodeURIComponent(t.id));
      if (request !== cursor.current) return;
      select(result.thread);
      bottom.current = true;
      replace(result.turns);
      paginate(result.more);
      window.history.replaceState(null, "", "/chat?c=" + result.thread.id);
    } catch {
      report("Unable to open this conversation. Try again.");
    } finally {
      load(false);
    }
  }, []);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("c");
    const timer = setTimeout(() => {
      if (!id)
        assign(new URLSearchParams(location.search).get("p") || undefined);
      if (id) choose({ id, title: "", project: null, updated_at: "" });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.current?.abort();
    };
  }, [choose]);
  useEffect(() => {
    if (bottom.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages]);
  async function older() {
    if (!current || !messages.length) return;
    load(true);
    try {
      const result = await api<Page>(
        "?id=" + current.id + "&before=" + messages[0].id,
      );
      const old = scroll.current?.scrollHeight || 0;
      bottom.current = false;
      replace((m) => [...result.turns, ...m]);
      paginate(result.more);
      requestAnimationFrame(() => {
        const node = scroll.current;
        if (node) node.scrollTop += node.scrollHeight - old;
      });
    } catch {
      report("Could not load earlier messages.");
    } finally {
      load(false);
    }
  }
  function patch(id: string, fn: (m: Turn) => Turn) {
    replace((list) => list.map((m) => (m.id === id ? fn(m) : m)));
  }
  async function send(prompt: string, settings: RequestChat) {
    if (busy || loading || controller.current) return false;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    report("");
    bottom.current = true;
    let id = "",
      complete = false;
    const original = messages.find((m) => m.id === settings.retry);
    const fail = (message: string) => {
      if (id)
        patch(id, (m) => ({
          ...m,
          status: "interrupted",
          problem: message,
          cards: m.cards.map((c) =>
            c.state === "running"
              ? { ...c, state: "failed", detail: "Interrupted" }
              : c,
          ),
        }));
      else report(message);
    };
    try {
      const response = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...settings,
          prompt,
          conversation: current?.id,
          project: current ? undefined : pendingProject,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
        signal: abort.signal,
      });
      if (!response.ok || !response.body) {
        fail(
          response.status === 403
            ? "Sign in again to continue."
            : "Check your message and attachments, then retry.",
        );
        return false;
      }
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let pending = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const lines = (pending + chunk.value).split("\n");
        pending = lines.pop()!;
        for (const line of lines) {
          const event: Update = JSON.parse(line);
          if (event.type === "saved" && event.reply && event.thread) {
            id = event.reply;
            const saved: Turn = {
              id,
              prompt,
              answer: "",
              status: "streaming",
              files: original?.files || settings.files.map((f) => f.name),
              cards: [],
              retry_of: settings.retry,
            };
            replace((m) => [...m, saved]);
            if (current?.title === "New chat" && !messages.length)
              select({ ...current, title: prompt.slice(0, 90) });
            if (!current) {
              select({
                id: event.thread,
                title: prompt.slice(0, 90),
                project: pendingProject || null,
                updated_at: "",
              });
              window.history.replaceState(null, "", "/chat?c=" + event.thread);
            }
            refresh((v) => v + 1);
          } else if (event.type === "error") {
            complete = true;
            fail(
              event.text +
                (event.reset
                  ? " Try after " + new Date(event.reset).toLocaleString()
                  : ""),
            );
          } else if (event.type === "done") {
            complete = true;
            patch(id, (m) => ({ ...m, status: "complete" }));
          } else if (event.type === "tool" && event.card) {
            const card = event.card;
            patch(id, (m) => ({
              ...m,
              cards: [...m.cards.filter((c) => c.step !== card.step), card],
            }));
          } else {
            const text =
              event.type === "continued"
                ? "\n\n— " + event.text + " —\n\n"
                : event.text;
            patch(id, (m) => ({ ...m, answer: m.answer + text }));
          }
        }
      }
      if (!complete) throw Error();
    } catch {
      fail(
        abort.signal.aborted
          ? "Stopped."
          : "The stream was interrupted. Retry your message.",
      );
    } finally {
      controller.current = null;
      setBusy(false);
      refresh((v) => v + 1);
    }
    return !!id;
  }
  async function inspect(reply: string, index: number) {
    try {
      show(await api<Attachment>("?file=" + reply + "&index=" + index));
    } catch {
      report("Could not open this attachment.");
    }
  }
  const disabled = busy || loading;
  return (
    <div className={"chat-page " + (messages.length ? "" : "blank")}>
      <div className="chat-bar">
        <History
          current={current?.id}
          busy={disabled}
          open={choose}
          changed={select}
          version={version}
          onWeb={setWeb}
          onProjects={setProjects}
        />
        <span>
          {(current?.project || pendingProject) && (
            <small>
              <a href={"/projects?p=" + (current?.project || pendingProject)}>
                {projects.find(
                  (p) => p.id === (current?.project || pendingProject),
                )?.title || "Project"}
              </a>{" "}
              /{" "}
            </small>
          )}
          {current?.title || "New chat"}
        </span>
        <button
          aria-label="Start a new chat"
          title="New chat"
          disabled={disabled}
          onClick={() => choose()}
        >
          <SquarePen size={18} />
        </button>
      </div>
      {loading && (
        <div role="status" className="loading">
          Loading conversation…
        </div>
      )}
      <div
        ref={scroll}
        className="transcript"
        onScroll={(e) => {
          const el = e.currentTarget;
          bottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 70;
          setAway(!bottom.current);
        }}
      >
        {!messages.length ? (
          <div className="welcome">
            <Mark />
            <h1>What’s on your mind?</h1>
          </div>
        ) : (
          <div className="thread">
            {more && (
              <button className="older" disabled={disabled} onClick={older}>
                Load earlier messages
              </button>
            )}
            {messages.map((m, i) => (
              <article className="turn" key={m.id}>
                {m.retry_of ? (
                  <details>
                    <summary className="previous">Regenerated response</summary>
                    <div className="question">{m.prompt}</div>
                  </details>
                ) : (
                  <div className="question">
                    {m.files.map((name, index) => (
                      <button key={index} onClick={() => inspect(m.id, index)}>
                        <FileText size={15} />
                        {name}
                      </button>
                    ))}
                    <div>{m.prompt}</div>
                  </div>
                )}
                <div className="response">
                  <Mark />
                  <section>
                    <Sources items={m.sources} />
                    {m.cards.map((card) => (
                      <Card
                        key={card.step}
                        reply={m.id}
                        value={card}
                        change={(updated) =>
                          patch(m.id, (item) => ({
                            ...item,
                            cards: item.cards.map((c) =>
                              c.step === updated.step ? updated : c,
                            ),
                          }))
                        }
                      />
                    ))}
                    {m.answer && <RichText value={m.answer} />}
                    {m.status === "streaming" &&
                      busy &&
                      i === messages.length - 1 &&
                      !m.answer && (
                        <span role="status" className="thinking">
                          Thinking…
                        </span>
                      )}
                    {m.status !== "complete" && (!busy || m.problem) && (
                      <p className="notice">
                        {m.problem ||
                          (m.status === "stopped"
                            ? "Stopped."
                            : "Reply incomplete. Reload or retry.")}
                      </p>
                    )}
                    <div className="response-actions">
                      <button disabled={disabled} onClick={() => edit(m)}>
                        Edit &amp; resend
                      </button>
                      {m.answer &&
                        m.status !== "complete" &&
                        i === messages.length - 1 &&
                        !disabled && (
                          <button
                            onClick={() =>
                              send(
                                "Continue from the last sentence without repeating the previous answer.",
                                {
                                  resume: m.id,
                                  files: [],
                                  mode: "auto",
                                  answerMode: selectedMode(),
                                },
                              )
                            }
                          >
                            Continue
                          </button>
                        )}
                      {m.answer && (
                        <CopyText label="Copy response" read={() => m.answer} />
                      )}
                      {i === messages.length - 1 && !disabled && (
                        <button
                          onClick={() =>
                            send(m.prompt, {
                              retry: m.id,
                              answerMode: selectedMode(),
                              files: [],
                              mode: "auto",
                            })
                          }
                        >
                          <RotateCcw size={15} />
                          {m.status === "complete" ? "Regenerate" : "Retry"}
                        </button>
                      )}
                    </div>
                  </section>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      {away && messages.length > 0 && (
        <button
          className="jump"
          aria-label="Jump to latest"
          onClick={() => {
            if (scroll.current)
              scroll.current.scrollTop = scroll.current.scrollHeight;
          }}
        >
          <ArrowDown size={17} />
        </button>
      )}
      {notice && (
        <p className="notice" role="alert">
          {notice}
        </p>
      )}
      <Composer
        key={composer}
        send={send}
        busy={busy}
        stop={() => controller.current?.abort()}
        owner={owner}
        available={available}
        thread={current?.id}
        project={current?.project || pendingProject}
      />
      {editing && (
        <Modal
          title="Edit and send as a new message"
          close={() => edit(undefined)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const text = String(
                new FormData(e.currentTarget).get("prompt"),
              ).trim();
              if (text) {
                edit(undefined);
                void send(text, {
                  files: [],
                  mode: "auto",
                  answerMode: selectedMode(),
                });
              }
            }}
          >
            <textarea
              name="prompt"
              required
              maxLength={12000}
              aria-label="Edited message"
              defaultValue={editing.prompt}
            />
            {editing.files.length > 0 && (
              <p>
                Only the text will be sent. Attachments stay with the original.
              </p>
            )}
            <button className="primary">Send</button>
          </form>
        </Modal>
      )}
      {preview && (
        <Modal title={preview.name} close={() => show(undefined)}>
          {"text" in preview ? (
            <pre>{preview.text}</pre>
          ) : (
            <a href={preview.image} download={preview.name}>
              Download image
            </a>
          )}
        </Modal>
      )}
    </div>
  );
}
