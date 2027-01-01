"use client";
import { useState, useRef, useEffect } from "react";
import {
  Paperclip,
  X,
  ArrowUp,
  Square,
  SlidersHorizontal,
  ChevronDown,
  FileText,
} from "lucide-react";
import { accepted, extract } from "@/lib/chat/files";
import {
  names,
  type Attachment,
  type Mode,
  type RequestChat,
} from "@/lib/chat/types";
import { Voice } from "./Voice";

export function Composer({
  send,
  busy,
  stop,
  web,
  project,
}: {
  send: (message: string, settings: RequestChat) => Promise<boolean>;
  busy: boolean;
  stop: () => void;
  web: boolean;
  project: boolean;
}) {
  const [draft, update] = useState("");
  const [mode, setMode] = useState<Mode>("auto");
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [error, notice] = useState("");
  const [working, work] = useState(false);
  const [listening, record] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("knowledge")) {
      const timer = setTimeout(() => {
        setMode("search_knowledge");
        update(sessionStorage.getItem("knowledge-question") || "");
        sessionStorage.removeItem("knowledge-question");
      }, 0);
      return () => clearTimeout(timer);
    }
  }, []);
  const external = mode === "web_search" || mode === "search_papers";
  async function attach(items: File[]) {
    if (busy || working || !items.length) return;
    if (items.length + files.length > 4) {
      notice("Attach up to four files per message.");
      return;
    }
    work(true);
    notice("");
    try {
      const next = [...files];
      for (const file of items) next.push(await extract(file));
      if (
        next.reduce((sum, f) => sum + ("text" in f ? f.text.length : 0), 0) >
          40000 ||
        new Blob([JSON.stringify(next)]).size > 3000000
      )
        throw Error(
          "Use smaller attachments. The limit is 40,000 characters or 2 MB of images combined.",
        );
      setFiles(next);
    } catch (e) {
      notice((e as Error).message.slice(0, 160) || "Could not read that file.");
    } finally {
      work(false);
    }
  }
  async function submit() {
    if (
      !draft.trim() ||
      working ||
      busy ||
      listening ||
      (external && !query.trim())
    )
      return;
    notice("");
    const message = draft.trim(),
      settings = {
        files,
        mode,
        externalQuery: external ? query.trim() : undefined,
      };
    if (await send(message, settings)) {
      update("");
      setFiles([]);
      setMode("auto");
      setQuery("");
    }
  }
  return (
    <div className="compose-area">
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onDrop={(e) => {
          e.preventDefault();
          attach(Array.from(e.dataTransfer.files));
        }}
        onDragOver={(e) => e.preventDefault()}
      >
        {files.length > 0 && (
          <div className="chips">
            {files.map((file, i) => (
              <button
                type="button"
                disabled={busy || working}
                key={i}
                onClick={() => setFiles(files.filter((_, j) => i !== j))}
                aria-label={"Remove " + file.name}
              >
                <FileText size={14} />
                <span>{file.name}</span>
                <X size={14} />
              </button>
            ))}
          </div>
        )}
        <textarea
          readOnly={listening}
          aria-label="Message"
          rows={2}
          maxLength={12000}
          disabled={busy}
          value={draft}
          onChange={(e) => update(e.target.value)}
          placeholder={listening ? "Listening…" : "Message Sarisa GPT"}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              attach(Array.from(e.clipboardData.files));
            }
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              matchMedia("(pointer:fine)").matches
            ) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {external && (
          <label>
            Send only this search query to{" "}
            {mode === "web_search" ? "Tavily" : "Crossref"}
            <input
              name="query"
              maxLength={300}
              required
              disabled={busy}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}
        <div className="composer-row">
          <input
            ref={upload}
            type="file"
            hidden
            multiple
            accept={accepted}
            onChange={(e) => {
              attach(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
          <button
            type="button"
            aria-label="Attach files"
            title="Attach images, documents or code"
            disabled={busy || working}
            onClick={() => upload.current?.click()}
          >
            <Paperclip size={19} />
          </button>
          <div className="tool-choice">
            <SlidersHorizontal size={16} />
            <span>{mode === "auto" ? "Tools" : names[mode]}</span>
            <ChevronDown size={14} />
            <select
              aria-label="Choose tool"
              value={mode}
              disabled={busy}
              onChange={(e) => setMode(e.target.value as Mode)}
            >
              {(Object.keys(names) as Mode[]).map((k) => (
                <option
                  key={k}
                  value={k}
                  disabled={
                    (k === "web_search" && !web) ||
                    (k.includes("project") && !project)
                  }
                >
                  {names[k]}
                  {k === "web_search" && !web
                    ? " (key required)"
                    : k.includes("project") && !project
                      ? " (move chat to project first)"
                      : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="spacer" />
          <Voice
            draft={draft}
            update={update}
            notice={notice}
            disabled={busy}
            recording={record}
          />
          {busy ? (
            <button
              type="button"
              className="send"
              aria-label="Stop response"
              onClick={stop}
            >
              <Square size={15} fill="currentColor" />
            </button>
          ) : (
            <button
              type="submit"
              className="send"
              aria-label="Send message"
              disabled={
                !draft.trim() ||
                working ||
                listening ||
                (external && !query.trim())
              }
            >
              <ArrowUp size={20} />
            </button>
          )}
        </div>
      </form>
      <small role="status">
        {error ||
          (working
            ? "Reading attachments…"
            : listening
              ? "Listening. Stop dictation to edit and send."
              : files.length
                ? "Documents are shared as extracted text. Images require a vision model."
                : "Sarisa GPT can make mistakes. Check important information.")}
      </small>
    </div>
  );
}
