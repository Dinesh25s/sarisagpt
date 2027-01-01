"use client";
import {
  useState,
  useSyncExternalStore,
  useEffect,
  useRef,
  lazy,
  Suspense,
} from "react";
import {
  Mic,
  Square,
  AudioLines,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Brain,
  ArrowUp,
  Plus,
  X,
  MessageSquare,
  Folder,
  RotateCcw,
} from "lucide-react";
import { Session, engine, type Preferences } from "@/lib/assist/session";
import type { Project } from "@/lib/chat/types";
import { Card, Sources } from "../chat/Card";
import { RichText } from "../chat/Markdown";
import VoiceFields from "./VoiceFields";
import { Mark } from "../Brand";
import Memory, { library } from "./Memory";
import "../chat/chat.css";
import "./assist.css";
const Core = lazy(() => import("./Core"));
export default function Assist({ owner }: { owner: string }) {
  const [session] = useState(() => new Session());
  const s = useSyncExternalStore(
    session.subscribe,
    session.snapshot,
    session.snapshot,
  );
  const [panel, show] = useState<"Memory" | "Voice settings">(),
    [selected, pick] = useState(""),
    [projects, set] = useState<Project[]>([]),
    [voices, list] = useState<SpeechSynthesisVoice[]>([]),
    [input, enable] = useState(true),
    [output, audio] = useState(true);
  const transcript = useRef<HTMLDivElement>(null),
    follow = useRef(true),
    held = useRef(false);
  const key = "sarisa.voice." + owner;
  useEffect(() => {
    let mounted = true;
    const synth = window.speechSynthesis;
    const refresh = () => list(synth?.getVoices() || []);
    const hide = () => {
      if (document.hidden) {
        held.current = false;
        session.stop();
      }
    };
    const leave = () => {
      held.current = false;
      session.stop();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    const timer = setTimeout(() => {
      enable(!!engine());
      audio(!!synth && !!window.SpeechSynthesisUtterance);
      refresh();
      try {
        const pref = JSON.parse(localStorage.getItem(key) || "{}");
        session.update({
          language:
            typeof pref.language === "string"
              ? pref.language
              : navigator.language,
          voice: typeof pref.voice === "string" ? pref.voice : "",
          rate: pref.rate >= 0.6 && pref.rate <= 1.6 ? Number(pref.rate) : 1,
          spoken: !!synth && pref.spoken !== false,
          review: pref.review === true,
        });
      } catch {
        session.update({ language: navigator.language, spoken: !!synth });
      }
      const params = new URLSearchParams(location.search);
      if (params.has("voice")) {
        session.update({
          thread: params.get("c") || undefined,
          project: params.get("p") || "",
          handsFree: false,
        });
        document.body.classList.add("voice-screen");
      }
      const memory = new URLSearchParams(location.search).get("memory");
      if (memory) {
        pick(memory);
        show("Memory");
      }
    }, 0);
    library(true)
      .then((data) => {
        if (mounted) set(data.projects);
      })
      .catch(() => {
        if (mounted)
          session.update({ notice: "Could not load your projects." });
      });
    synth?.addEventListener("voiceschanged", refresh);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    window.addEventListener("keydown", escape);
    return () => {
      document.body.classList.remove("voice-screen");
      mounted = false;
      clearTimeout(timer);
      leave();
      synth?.removeEventListener("voiceschanged", refresh);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("keydown", escape);
    };
  }, [key, session]);
  useEffect(() => {
    const el = transcript.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [s.turns]);
  function preference(p: Partial<Preferences>) {
    session.update(p);
    const { language, voice, spoken, review, rate } = session.snapshot();
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ language, voice, spoken, review, rate }),
      );
    } catch {
      session.update({ notice: "Preferences apply to this session only." });
    }
  }
  const active = s.stage !== "Idle" || s.handsFree;
  function open(p: "Memory" | "Voice settings") {
    session.stop();
    pick("");
    show(p);
  }
  function start() {
    if (held.current) return;
    held.current = true;
    follow.current = true;
    session.start();
  }
  function release() {
    if (held.current) {
      held.current = false;
      session.release();
    }
  }
  function send() {
    follow.current = true;
    void session.send();
  }
  function reset(project = s.project) {
    const draft = session.snapshot().draft;
    session.reset(project);
    if (project !== s.project) session.update({ draft });
    follow.current = true;
  }
  return (
    <section className="as">
      <header>
        <h1>Assist</h1>
        <div className="as-actions">
          <button onClick={() => open("Memory")}>
            <Brain />
            Memory
          </button>
          <button onClick={() => open("Voice settings")}>
            <SlidersHorizontal />
            Voice
          </button>
          <button
            aria-label="New session"
            title="New session"
            onClick={() => reset()}
          >
            <Plus />
          </button>
        </div>
      </header>
      <div className="as-grid">
        <div className="as-stage" data-stage={s.stage}>
          <div className="as-top">
            <span>
              <span className="as-dot" />
              {s.handsFree ? "Hands-free" : "Push to talk"}
            </span>
            <button
              aria-label={s.spoken ? "Mute replies" : "Speak replies"}
              aria-pressed={s.spoken}
              disabled={!output}
              onClick={() => {
                if (s.stage === "Speaking") session.stop();
                preference({ spoken: !s.spoken });
              }}
            >
              {s.spoken ? <Volume2 /> : <VolumeX />}
            </button>
          </div>
          <Suspense
            fallback={
              <div className="as-core">
                <Mark />
              </div>
            }
          >
            <Core stage={s.stage} />
          </Suspense>
          <div className="as-state" role="status">
            {s.stage === "Idle"
              ? s.handsFree
                ? "Resuming…"
                : "Ready"
              : s.stage}
          </div>
          <p>
            {s.stage === "Listening"
              ? s.handsFree
                ? "Pause to send"
                : s.review
                  ? "Release to review"
                  : "Release to send"
              : s.stage === "Thinking"
                ? "Preparing a reply"
                : s.stage === "Speaking"
                  ? "Hold the mic to interrupt"
                  : "Speak or type a message"}
          </p>
          <div className="as-controls">
            <button
              className="as-talk"
              aria-label="Hold to talk"
              disabled={!input}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                start();
              }}
              onPointerUp={release}
              onLostPointerCapture={release}
              onPointerCancel={() => {
                held.current = false;
                session.stop();
              }}
              onKeyDown={(e) => {
                if ([" ", "Enter"].includes(e.key)) {
                  e.preventDefault();
                  if (!e.repeat) start();
                }
              }}
              onKeyUp={(e) => {
                if ([" ", "Enter"].includes(e.key)) {
                  e.preventDefault();
                  release();
                }
              }}
              onBlur={release}
              onClick={(e) => {
                if (e.detail === 0 && !held.current) {
                  if (s.stage === "Listening") session.release();
                  else session.start();
                }
              }}
            >
              <Mic />
              Hold to talk
            </button>
            {active ? (
              <button
                onClick={() => {
                  held.current = false;
                  session.stop();
                }}
              >
                <Square />
                Stop
              </button>
            ) : (
              <button
                disabled={!input || !!s.draft.trim()}
                aria-pressed={s.handsFree}
                onClick={() => {
                  follow.current = true;
                  session.start(true);
                }}
              >
                <AudioLines />
                Hands-free
              </button>
            )}
          </div>
          <small>
            {!input
              ? "This browser has no speech input. You can type instead."
              : s.handsFree
                ? "Listening resumes after each reply. Stop ends the session."
                : "Your browser may send audio or text to its speech service."}
          </small>
        </div>
        <section className="as-conversation">
          <header>
            <h2>Conversation</h2>
            <a href={s.thread ? "/chat?c=" + s.thread : "/chat"}>Open chat</a>
          </header>
          <div
            className="as-log"
            ref={transcript}
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current =
                el.scrollHeight - el.clientHeight - el.scrollTop < 65;
            }}
          >
            {!s.turns.length && (
              <div className="as-empty">
                <MessageSquare />
                <h3>What’s on your mind?</h3>
                <p>
                  Ask about your notes, saved memories or a project. You’ll see
                  the sources shared with the AI.
                </p>
              </div>
            )}
            {s.turns.map((turn, i) => (
              <article key={i}>
                <div className="as-question">{turn.prompt}</div>
                <Sources items={turn.sources} />
                {turn.cards.map((card) => (
                  <Card
                    key={card.step}
                    reply={turn.id}
                    value={card}
                    change={(updated) => {
                      if (session.snapshot().turns[i]?.id === turn.id)
                        session.card(i, updated);
                    }}
                  />
                ))}
                {turn.answer && <RichText value={turn.answer} />}
                {turn.status === "stopped" && <small>Interrupted</small>}
                {turn.answer && !active && output && (
                  <button
                    className="as-replay"
                    onClick={() => session.speak(turn.answer)}
                  >
                    <RotateCcw />
                    Replay
                  </button>
                )}
              </article>
            ))}
          </div>
          {s.notice && <p role="alert">{s.notice}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              aria-label="Message"
              rows={2}
              maxLength={12000}
              readOnly={active}
              placeholder={
                s.stage === "Listening" ? "Listening…" : "Message Assist"
              }
              value={s.draft}
              onChange={(e) => session.update({ draft: e.target.value })}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <div className="as-options">
              <Folder />
              <select
                aria-label="Project"
                title="Changing projects starts a new session"
                disabled={active}
                value={s.project}
                onChange={(e) => reset(e.target.value)}
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <select
                aria-label="Action"
                disabled={active}
                value={s.mode}
                onChange={(e) => session.update({ mode: e.target.value })}
              >
                <option value="auto">Auto</option>
                <option value="save_memory">Remember</option>
                <option value="create_note">Create note</option>
                {s.project && (
                  <option value="add_file_to_project">Add file</option>
                )}
              </select>
              <button
                className="as-main"
                aria-label="Send message"
                disabled={!s.draft.trim() || active}
              >
                <ArrowUp />
              </button>
            </div>
          </form>
          <small>Saved in chat history · Changes require confirmation</small>
        </section>
      </div>
      {panel && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => show(undefined)}
          aria-label={panel}
        >
          <header>
            <h2>{panel}</h2>
            <button aria-label="Close" onClick={() => show(undefined)}>
              <X />
            </button>
          </header>
          {panel === "Memory" ? (
            <Memory selected={selected} />
          ) : (
            <VoiceFields
              s={s}
              preference={preference}
              voices={voices}
              output={output}
            />
          )}
        </dialog>
      )}
    </section>
  );
}
