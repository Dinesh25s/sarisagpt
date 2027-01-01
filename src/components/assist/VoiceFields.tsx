"use client";
import type { Preferences } from "@/lib/assist/session";
export default function VoiceFields({
  s,
  preference,
  voices,
  output,
}: {
  s: Preferences;
  preference: (p: Partial<Preferences>) => void;
  voices: SpeechSynthesisVoice[];
  output: boolean;
}) {
  const langs = Array.from(
    new Set(
      [
        s.language,
        "en-US",
        "en-GB",
        "en-IN",
        "es-ES",
        "fr-FR",
        "hi-IN",
        "de-DE",
        "pt-BR",
        "ja-JP",
        "zh-CN",
        ...voices.map((v) => v.lang),
      ].filter(Boolean),
    ),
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
          onChange={(e) => preference({ language: e.target.value, voice: "" })}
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
          value={s.voice}
          onChange={(e) => preference({ voice: e.target.value })}
        >
          <option value="">Browser default</option>
          {voices.map((v, i) => (
            <option value={v.voiceURI} key={i}>
              {v.name} · {v.lang}
            </option>
          ))}
        </select>
      </label>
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
