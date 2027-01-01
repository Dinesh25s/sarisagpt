"use client";
import { useState, useEffect, useSyncExternalStore } from "react";
import { Session, type Preferences } from "@/lib/assist/session";
export default function VoiceFields({
  s,
  preference,

  output,
}: {
  s: Preferences;
  preference: (p: Partial<Preferences>) => void;
  voices: SpeechSynthesisVoice[];
  output: boolean;
}) {
  const [preview] = useState(() => new Session());
  const state = useSyncExternalStore(
    preview.subscribe,
    preview.snapshot,
    preview.snapshot,
  );
  useEffect(() => () => preview.stop(), [preview]);
  const langs = Array.from(
    new Set(["en-US", "hi-IN", "te-IN", s.language].filter(Boolean)),
  );
  const language = (tag: string) => {
    try {
      return new Intl.DisplayNames(["en"], { type: "language" }).of(tag) || tag;
    } catch {
      return tag;
    }
  };
  return (
    <>
      <label>
        Recognition language
        <select
          value={s.language}
          onChange={(e) => preference({ language: e.target.value })}
        >
          {langs.map((lang) => (
            <option key={lang} value={lang}>
              {language(lang)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={s.review}
          onChange={(e) => preference({ review: e.target.checked })}
        />{" "}
        Review before sending push-to-talk messages
      </label>
      <label>
        <input
          type="checkbox"
          disabled={!output}
          checked={s.spoken}
          onChange={(e) => preference({ spoken: e.target.checked })}
        />{" "}
        Speak replies
      </label>
      <label>
        Voice
        <select
          disabled={!output}
          value={s.voice === "Charon" ? "Charon" : "Kore"}
          onChange={(e) => preference({ voice: e.target.value })}
        >
          <option value="Kore">Female</option>
          <option value="Charon">Male</option>
        </select>
      </label>
      {["Kore", "Charon"].map((voice) => (
        <button
          key={voice}
          type="button"
          onClick={() => {
            preview.update({ language: s.language, rate: s.rate, voice });
            preview.speak(
              s.language.startsWith("hi")
                ? "नमस्ते, आज आपका दिन कैसा है?"
                : s.language.startsWith("te")
                  ? "నమస్కారం, మీకు ఎలా సహాయపడగలను?"
                  : "Hello, how can I help you today?",
            );
          }}
        >
          Preview {voice === "Kore" ? "Female" : "Male"}
        </button>
      ))}
      <button type="button" onClick={() => preview.stop()}>
        Stop preview
      </button>
      <small role="status">{state.notice}</small>
      <label>
        Speed · {s.rate.toFixed(1)}×
        <input
          type="range"
          min=".6"
          max="1.6"
          step=".1"
          disabled={!output}
          value={s.rate}
          onChange={(e) => preference({ rate: Number(e.target.value) })}
        />
      </label>
      <p>
        {output
          ? "Hands-free sends finalized speech automatically. Stop or press Escape to interrupt."
          : "Speech playback is unavailable in this browser."}
      </p>
    </>
  );
}
