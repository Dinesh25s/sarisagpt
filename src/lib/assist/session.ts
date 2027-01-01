import type { Update } from "../catalog";
import type { ToolCard, Turn } from "../chat/types";
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
  onresult: (e: {
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
};
type Engine = new () => Recognition;
export function engine() {
  const w = window as Window & {
    SpeechRecognition?: Engine;
    webkitSpeechRecognition?: Engine;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}
export type Stage = "Idle" | "Listening" | "Thinking" | "Speaking";
export type Preferences = {
  voice: string;
  language: string;
  rate: number;
  spoken: boolean;
  review: boolean;
};
type State = Preferences & {
  stage: Stage;
  handsFree: boolean;
  draft: string;
  notice: string;
  thread?: string;
  project: string;
  turns: Turn[];
  mode: string;
};
export function speechParts(text: string) {
  const plain = text
    .replace(/```[\s\S]*?```/g, " Code is in the transcript. ")
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "link")
    .replace(/[*_`#>~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.match(/.{1,180}(?:[.!?]\s+|\s+|$)|.{1,180}/gu) || [];
}
export class Session {
  private state: State = {
    stage: "Idle",
    handsFree: false,
    draft: "",
    notice: "",
    project: "",
    turns: [],
    voice: "",
    language: "",
    rate: 1,
    spoken: true,
    review: false,
    mode: "auto",
  };
  private version = 0;
  private mic?: Recognition;
  private request?: AbortController;
  private timer?: ReturnType<typeof setTimeout>;
  private utterance?: SpeechSynthesisUtterance;
  private silent = 0;
  private listeners = new Set<() => void>();
  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => {
      this.listeners.delete(f);
    };
  };
  snapshot = () => this.state;
  update(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((f) => f());
  }
  private patch(index: number, changes: Partial<Turn>) {
    const turns = this.state.turns.slice();
    turns[index] = { ...turns[index], ...changes };
    this.update({ turns });
  }
  card(index: number, card: ToolCard) {
    if (!this.state.turns[index]) return;
    this.patch(index, {
      cards: [
        ...this.state.turns[index].cards.filter((c) => c.step !== card.step),
        card,
      ],
    });
  }
  stop(message = "") {
    ++this.version;
    clearTimeout(this.timer);
    const mic = this.mic;
    this.mic = undefined;
    mic?.abort();
    this.request?.abort();
    this.request = undefined;
    if (this.utterance) {
      this.utterance = undefined;
      window.speechSynthesis?.cancel();
    }
    const last = this.state.turns.length - 1;
    if (this.state.turns[last]?.status === "streaming")
      this.patch(last, { status: "stopped" });
    this.update({ handsFree: false, stage: "Idle", notice: message });
  }
  reset(project = this.state.project) {
    this.stop();
    this.update({
      turns: [],
      thread: undefined,
      draft: "",
      mode: "auto",
      project,
    });
  }
  start(free = false) {
    this.stop();
    this.silent = 0;
    this.update({ handsFree: free });
    this.listen();
  }
  private resume() {
    if (!this.state.handsFree) {
      this.update({ stage: "Idle" });
      return;
    }
    if (document.hidden) {
      this.stop();
      return;
    }
    this.update({ stage: "Idle" });
    this.timer = setTimeout(() => this.listen(), 450);
  }
  private listen() {
    const Engine = engine();
    if (!Engine || document.hidden) {
      this.stop("Voice input is unavailable here. You can type instead.");
      return;
    }
    const base = this.state.draft.trim();
    let final = "",
      interim = "";
    try {
      const mic = new Engine();
      this.mic = mic;
      mic.lang = this.state.language || navigator.language;
      mic.continuous = !this.state.handsFree;
      mic.interimResults = true;
      mic.onresult = (e) => {
        if (this.mic !== mic) return;
        const rows = Array.from(e.results);
        const join = (all: boolean) =>
          [
            base,
            ...rows.filter((r) => all || r.isFinal).map((r) => r[0].transcript),
          ]
            .join(" ")
            .trim()
            .slice(0, 12000);
        interim = join(true);
        final = rows.length && rows.every((r) => r.isFinal) ? join(false) : "";
        this.update({ draft: interim });
      };
      mic.onerror = (e) => {
        if (this.mic !== mic) return;
        if (e.error === "no-speech") {
          mic.onend();
          return;
        }
        this.stop(
          ["not-allowed", "service-not-allowed"].includes(e.error)
            ? "Microphone access denied. Check browser permissions or type instead."
            : "Voice input stopped. Check your microphone and connection, or type instead.",
        );
      };
      mic.onend = () => {
        if (this.mic !== mic) return;
        clearTimeout(this.timer);
        this.mic = undefined;
        if (!final) {
          if (!interim && this.state.handsFree && ++this.silent < 3) {
            this.resume();
            return;
          }
          this.stop(
            interim
              ? "Check the unfinished transcript before sending."
              : "No speech detected. Try again.",
          );
          return;
        }
        this.silent = 0;
        this.update({ draft: final, stage: "Idle" });
        if (this.state.handsFree || !this.state.review) void this.send();
      };
      this.update({ stage: "Listening", notice: "" });
      mic.start();
      if (this.mic === mic)
        this.timer = setTimeout(() => this.release(), 60000);
    } catch {
      this.stop("Could not start the microphone. You can type instead.");
    }
  }
  release() {
    const mic = this.mic;
    if (!mic) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => this.stop("Dictation timed out. Review the transcript."),
      5000,
    );
    try {
      mic.stop();
    } catch {
      this.stop("Review the transcript before sending.");
    }
  }
  speak(text: string) {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      this.stop("Speech output is unavailable. Read the transcript below.");
      return;
    }
    const parts = speechParts(text);
    const id = ++this.version;
    this.update({ stage: "Speaking" });
    let i = 0;
    const next = () => {
      if (id !== this.version) return;
      clearTimeout(this.timer);
      this.utterance = undefined;
      if (i === parts.length) {
        this.resume();
        return;
      }
      try {
        const u = new window.SpeechSynthesisUtterance(parts[i++]);
        this.utterance = u;
        u.voice =
          synth.getVoices().find((v) => v.voiceURI === this.state.voice) ||
          null;
        u.lang = u.voice?.lang || this.state.language || navigator.language;
        u.rate = this.state.rate;
        u.onend = () => {
          if (this.utterance === u) next();
        };
        u.onerror = () => {
          if (this.utterance === u)
            this.stop("Playback failed. Try a different voice.");
        };
        this.timer = setTimeout(() => this.stop("Playback timed out."), 60000);
        synth.speak(u);
      } catch {
        this.stop("Could not play speech. Try another voice.");
      }
    };
    next();
  }
  async send() {
    const { draft, stage, turns, thread, project, mode } = this.state;
    const prompt = draft.trim();
    if (!prompt || stage !== "Idle") return;
    clearTimeout(this.timer);
    const id = ++this.version,
      index = turns.length;
    const controller = new AbortController();
    this.request = controller;
    this.update({
      stage: "Thinking",
      draft: "",
      notice: "",
      turns: [
        ...turns,
        {
          prompt,
          answer: "",
          cards: [],
          id: "",
          files: [],
          status: "streaming",
        },
      ],
    });
    let answer = "",
      done = false;
    try {
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          mode,
          assist: true,
          project: project || undefined,
          conversation: thread,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body)
        throw Error(
          res.status === 403
            ? "Sign in again to continue."
            : "Could not start this reply.",
        );
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      for (;;) {
        const result = await reader.read();
        if (id !== this.version) return;
        if (result.done) break;
        const lines = (pending + result.value).split("\n");
        pending = lines.pop() || "";
        for (const line of lines) {
          const event: Update = JSON.parse(line);
          if (event.type === "error") throw Error(event.text);
          if (event.type === "saved") {
            this.update({ thread: event.thread, mode: "auto" });
            this.patch(index, { id: event.reply! });
          }
          if (event.type === "sources")
            this.patch(index, { sources: event.sources });
          if (event.type === "tool" && event.card) this.card(index, event.card);
          if (["text", "continued", "refusal"].includes(event.type)) {
            answer +=
              event.type === "continued"
                ? "\n\n— " + event.text + " —\n\n"
                : event.text;
            this.patch(index, { answer });
          }
          if (event.type === "done") done = true;
        }
      }
      if (!done) throw Error("The connection ended early.");
      this.request = undefined;
      this.patch(index, { status: "complete" });
      const confirmation = this.state.turns[index].cards.some(
        (c) => c.state === "confirm",
      );
      if (confirmation)
        this.update({
          handsFree: false,
          notice: "Review the proposed change below. Hands-free is off.",
        });
      if (this.state.spoken && answer) this.speak(answer);
      else this.resume();
    } catch (e) {
      if (id !== this.version) return;
      this.stop(e instanceof Error ? e.message : "Connection failed.");
      this.update({ draft: prompt });
    }
  }
}
