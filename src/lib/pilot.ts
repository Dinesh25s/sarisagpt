import { technicalQuery } from "./transcript";
import { compare, type Paper } from "./review";
export function answer(
  query: string,
  locale: string,
  papers: Paper[],
  mass: number,
  length: number,
) {
  const lang = /[\u0c00-\u0c7f]|in telugu/i.test(query)
    ? "te-IN"
    : /[\u0900-\u097f]|in hindi/i.test(query)
      ? "hi-IN"
      : /in english/i.test(query)
        ? "en-US"
        : locale;
  query = technicalQuery(query);
  const t = (en: string, hi: string, te: string) =>
    lang.startsWith("hi") ? hi : lang.startsWith("te") ? te : en;
  const values = Array.from(
    query
      .replace(/\bnot\s+[-+]?\d+(?:\.\d+)?\s*(?:metres?|meters?|m)\b/gi, "")
      .matchAll(
        /(-?\d+(?:\.\d+)?)\s*(?:m\b|metres?\b|meters?\b|मीटर|మీటర్ల|మీటరు)/gi,
      ),
  );
  const change = values.at(-1)?.[1];
  const weight = query.match(
    /(-?\d+(?:\.\d+)?)\s*(?:kg|kilograms?|किलो|కిలో)/i,
  )?.[1];
  let text = "";
  if (/deploy|send .*report|तैनात|పంపు/i.test(query))
    text = t(
      "No external action. Recipient, environment and cost require separate review.",
      "कोई बाहरी कार्रवाई नहीं की गई।",
      "బాహ్య చర్య జరగలేదు.",
    );
  else if (/गति|వేగం|robot speed/i.test(query))
    text = t(
      "Speed requires displacement and elapsed time. No robot telemetry is connected.",
      "गति के लिए दूरी और समय चाहिए। रोबोट का डेटा उपलब्ध नहीं है।",
      "వేగం తెలుసుకోవడానికి దూరం, సమయం కావాలి. రోబోట్ డేటా అందుబాటులో లేదు.",
    );
  else if (/gps/i.test(query))
    text = t(
      "GPS noise standard deviation is 0.85 m in the landing simulation. This is a setting, not a measurement.",
      "लैंडिंग सिमुलेशन में GPS का मानक विचलन 0.85 m है। यह माप नहीं है।",
      "ల్యాండింగ్ సిమ్యులేషన్‌లో GPS noise standard deviation 0.85 m. ఇది అమరిక మాత్రమే, కొలిచిన విలువ కాదు.",
    );
  else if (/compare|तुलना|పోల్చ|lower trajectory/i.test(query))
    text =
      papers.length > 1
        ? compare(papers[0], papers[1], lang)
        : t(
            "Select two sources first.",
            "पहले दो स्रोत चुनें।",
            "రెండు మూలాలను ఎంచుకోండి.",
          );
  else if (/second paper|दूसर|రెండవ/i.test(query))
    text = papers[1]
      ? papers[1].title +
        " · " +
        (papers[1].conditions || "Assumptions unknown") +
        " · " +
        papers[1].locator
      : "Select a second paper.";
  else if (
    change ||
    weight ||
    /torque|equation|టార్క్|समीकरण|टॉर्क/i.test(query)
  ) {
    const m = Number(weight ?? mass),
      r = Number(change ?? length);
    if (
      /(?:^|[^0-9])\.\d|[−–]\s*\d|[-+]\s+\d|\d\s*(?:cm|mm|km|feet|ft)\b/i.test(
        query,
      ) ||
      /minus|negative|ऋण|माइनस|మైనస్|ఋణ/i.test(query) ||
      values.length > 1 ||
      m <= 0 ||
      r <= 0 ||
      !Number.isFinite(m * r * 9.80665) ||
      /\d,\d/.test(query)
    )
      text = t(
        "Check the units and enter one positive decimal value.",
        "इकाई जाँचें और एक धनात्मक दशमलव मान दें।",
        "ప్రమాణాలు తనిఖీ చేసి ఒక ధన విలువ ఇవ్వండి.",
      );
    else
      text =
        t(
          "Static holding torque for a horizontal massless link. Multiply weight by distance.",
          "क्षैतिज भारहीन भुजा के लिए बल और दूरी का गुणनफल।",
          "అడ్డంగా ఉన్న బరువులేని భుజానికి బలాన్ని దూరంతో గుణించండి.",
        ) +
        " τ = " +
        m +
        " kg × 9.80665 m/s² × " +
        r +
        " m = " +
        Number((m * r * 9.80665).toPrecision(8)) +
        " N·m";
  } else if (/continue in|भाषा|భాష/i.test(query))
    text = t(
      "I’ll keep code and units unchanged.",
      "कोड और इकाइयाँ नहीं बदलेंगी।",
      "కోడ్ మరియు ప్రమాణాలు మారవు.",
    );
  else
    text = t(
      "Try GPS noise, torque or compare two papers. For other questions use Chat.",
      "GPS, टॉर्क या दो शोधपत्रों की तुलना पूछें।",
      "GPS, టార్క్ లేదా రెండు పత్రాల పోలిక గురించి అడగండి.",
    );
  return {
    lang,
    text,
    change:
      text.includes("τ =") && (weight || change)
        ? { mass: Number(weight ?? mass), length: Number(change ?? length) }
        : null,
  };
}
let audio: HTMLAudioElement | undefined,
  serial = 0;
export function interrupt() {
  serial++;
  if (audio) {
    audio.pause();
    URL.revokeObjectURL(audio.src);
    audio = undefined;
  }
  window.speechSynthesis?.cancel();
}
export async function say(
  text: string,
  locale: string,
  onStatus: (s: string) => void,
  speed = 1,
) {
  interrupt();
  const turn = serial;
  const code = locale.split("-")[0];
  const fallback = "Matching local voice unavailable. Use the transcript.";
  try {
    const engine = window.speechSynthesis;
    const voice = engine
      ?.getVoices()
      .find((v) => v.localService && v.lang.split(/[-_]/)[0] === code);
    if (voice) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = locale;
      u.rate = speed;
      u.voice = voice;
      u.onerror = () => {
        if (turn === serial) onStatus(fallback);
      };
      u.onend = () => {
        if (turn === serial) onStatus("Finished");
      };
      onStatus(voice.name);
      engine.speak(u);
      return;
    }
    if (location.origin !== "http://127.0.0.1:43139") throw Error();
    const r = await fetch("/api/device-speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, text: text.slice(0, 900) }),
    });
    if (!r.ok) throw Error();
    const blob = await r.blob();
    if (turn !== serial) return;
    audio = new Audio(URL.createObjectURL(blob));
    audio.playbackRate = speed;
    audio.onended = () => {
      if (turn === serial) {
        interrupt();
        onStatus("Finished");
      }
    };
    await audio.play();
    if (turn === serial)
      onStatus("Speaking · " + r.headers.get("X-Voice") + " · " + code);
  } catch {
    if (turn === serial) onStatus(fallback);
  }
}
