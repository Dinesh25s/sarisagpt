"use client";
import { useRouter } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import {
  Paperclip,
  X,
  ArrowUp,
  Square,
  AudioLines,
  ChevronDown,
  FileText,
} from "lucide-react";
import { accepted, extract } from "@/lib/chat/files";
import { type Attachment, type Mode, type RequestChat } from "@/lib/chat/types";
import { choices, type AnswerMode } from "@/lib/chat/modes";
import { Voice } from "./Voice";

export function Composer({
  send,
  busy,
  stop,
  owner,
  available,
  thread,
  project,
}: {
  send: (message: string, settings: RequestChat) => Promise<boolean>;
  busy: boolean;
  stop: () => void;
  owner: string;
  available: string[];
  thread?: string;
  project?: string | null;
}) {
  const router = useRouter();
  const [draft, update] = useState("");
  const [mode, setMode] = useState<Mode>("auto");
  const pref = "answer-mode:" + owner;
  const [choice, setChoice] = useState<AnswerMode>("Instant");
  useEffect(() => {
    const id = setTimeout(() => {
      let v: string | null = null;
      try {
        v = localStorage.getItem(pref);
      } catch {}
      setChoice(
        choices.find((k) => k === v && available.includes(k)) ||
          choices.find((k) => available.includes(k)) ||
          "Instant",
      );
    }, 0);
    return () => clearTimeout(id);
  }, [pref, available]);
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
      !available.includes(choice)
    )
      return;
    notice("");
    const message = draft.trim(),
      settings = {
        files,
        mode,
        answerMode: choice,
      };
    if (await send(message, settings)) {
      update("");
      setFiles([]);
      setMode("auto");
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
          <div className="spacer" />
          <div className="tool-choice">
            <span>{choice}</span>
            <ChevronDown size={14} />
            <select
              aria-label="Answer mode"
              value={choice}
              disabled={busy}
              onChange={(e) => {
                setChoice(e.target.value as AnswerMode);
                try {
                  localStorage.setItem(pref, e.target.value);
                } catch {}
              }}
            >
              {choices.map((k) => (
                <option key={k} value={k} disabled={!available.includes(k)}>
                  {k}
                  {available.includes(k) ? "" : " · No eligible model"}
                </option>
              ))}
            </select>
          </div>
          <Voice
            draft={draft}
            update={update}
            notice={notice}
            disabled={busy}
            recording={record}
          />
          <button
            type="button"
            disabled={busy || listening}
            aria-label="Voice mode"
            onClick={() =>
              router.push(
                "/assist?voice=1" +
                  (thread ? "&c=" + encodeURIComponent(thread) : "") +
                  (project ? "&p=" + encodeURIComponent(project) : ""),
              )
            }
          >
            <AudioLines size={18} />
          </button>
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
                !available.includes(choice)
              }
            >
              <ArrowUp size={20} />
            </button>
          )}
        </div>
      </form>
      <small role="status">
        {error ||
          (!available.length
            ? "No eligible model. Ask an administrator to enable a tested route."
            : "") ||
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
