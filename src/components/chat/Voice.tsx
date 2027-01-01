"use client";
import { Mic, MicOff } from "lucide-react";
import { useRef, useState, useEffect } from "react";
type Speech = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
  onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
};
type Engine = new () => Speech;
export function Voice({
  draft,
  update,
  notice,
  disabled,
  recording,
}: {
  draft: string;
  update: (s: string) => void;
  notice: (s: string) => void;
  disabled: boolean;
  recording: (v: boolean) => void;
}) {
  const [lang, language] = useState("en-US");
  const ref = useRef<Speech | null>(null);
  const [listening, set] = useState(false);
  useEffect(
    () => () => {
      const speech = ref.current;
      ref.current = null;
      speech?.abort();
    },
    [],
  );
  function toggle() {
    if (ref.current) {
      ref.current.stop();
      return;
    }
    const w = window as Window & {
      SpeechRecognition?: Engine;
      webkitSpeechRecognition?: Engine;
    };
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Recognition) {
      notice(
        "Voice input is unavailable in this browser. You can still type your message.",
      );
      return;
    }
    const speech = new Recognition();
    ref.current = speech;
    speech.lang = lang;
    speech.continuous = true;
    speech.interimResults = true;
    speech.onresult = (e) => {
      if (ref.current !== speech) return;
      const words = Array.from(e.results, (r) => r[0].transcript).join(" ");
      update((draft + (draft ? " " : "") + words).slice(0, 12000));
    };
    speech.onend = () => {
      if (ref.current === speech) {
        ref.current = null;
        set(false);
        recording(false);
      }
    };
    speech.onerror = (e) => {
      notice(
        e.error === "not-allowed"
          ? "Microphone access denied. Allow it in browser settings or type instead."
          : "Dictation stopped. Review your message or type instead.",
      );
      speech.onend();
    };
    try {
      notice("");
      speech.start();
      set(true);
      recording(true);
    } catch {
      speech.onerror({ error: "failed" });
    }
  }
  return (
    <>
      <select
        style={{ width: 48, fontSize: 12 }}
        aria-label="Dictation language"
        disabled={disabled || listening}
        value={lang}
        onChange={(e) => language(e.target.value)}
      >
        <option value="en-US">EN · English</option>
        <option value="te-IN">TE · Telugu</option>
        <option value="hi-IN">HI · Hindi</option>
      </select>
      <button
        type="button"
        className={listening ? "recording" : ""}
        disabled={disabled}
        aria-label={listening ? "Stop dictation" : "Dictate message"}
        aria-pressed={listening}
        title="Browser dictation may send audio to your browser’s speech service"
        onClick={toggle}
      >
        {listening ? <MicOff size={19} /> : <Mic size={19} />}
      </button>
    </>
  );
}
