import { useState } from "react";
import locales from "@/data/locales.json";
export function Translate({ text }: { text: string }) {
  const [source, from] = useState("eng_Latn"),
    [target, to] = useState("tel_Telu"),
    [result, set] = useState(""),
    [running, wait] = useState(false);
  async function translate() {
    wait(true);
    try {
      const r = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, target, text }),
      });
      const data = await r.json();
      set(data.text || data.error);
    } catch {
      set("Translation unavailable.");
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>Translate draft · optional local adapter</summary>
      <p>English ↔ Indic · retains the original text</p>
      {[source, target].map((v, i) => (
        <select
          key={i}
          aria-label={i ? "Target script" : "Source script"}
          value={v}
          disabled={running}
          onChange={(e) => {
            (i ? to : from)(e.target.value);
            set("");
          }}
        >
          {locales.flatMap(([, name, tags]) =>
            tags.split("|").map((tag) => (
              <option key={tag} value={tag}>
                {name} · {tag}
              </option>
            )),
          )}
        </select>
      ))}
      <button disabled={!text || running} onClick={translate}>
        {running ? "Translating…" : "Translate locally"}
      </button>
      <p>{result}</p>
    </details>
  );
}
