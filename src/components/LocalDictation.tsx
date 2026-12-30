"use client";

import { useEffect, useRef, useState } from "react";

async function loadRecognizer() {
  const { pipeline } = await import("@huggingface/transformers");
  return pipeline("automatic-speech-recognition", "Xenova/whisper-tiny.en", {
    device: "wasm",
    dtype: "q8",
  });
}
let model: ReturnType<typeof loadRecognizer> | undefined;

async function transcribe(clip: Blob) {
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const decoded = await ctx.decodeAudioData(await clip.arrayBuffer());
  const samples = decoded.getChannelData(0);
  if (!samples.some((sample) => Math.abs(sample) > 0.005)) return "";
  model ??= loadRecognizer().catch((error) => {
    model = undefined;
    throw error;
  });
  const output = await (await model)(samples, { max_new_tokens: 96 });
  return (Array.isArray(output) ? output[0] : output)?.text.trim();
}

export default function LocalDictation({ onText, disabled }: {
  onText: (text: string) => void;
  disabled: boolean;
}) {
  const [state, setState] = useState<"idle"|"starting"|"recording"|"processing">("idle");
  const [message, setMessage] = useState("Optional English dictation. Downloads Whisper Tiny on first use. Audio stays on this device.");
  const current = useRef<MediaRecorder | null>(null);
  const active = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      const rec = current.current;
      if (rec?.state === "recording") rec.stop();
      rec?.stream.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function toggle() {
    if (current.current?.state === "recording") {
      current.current.stop();
      return;
    }
    setState("starting");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      current.current = recorder;
      const parts: Blob[] = [];
      recorder.ondataavailable = event => parts.push(event.data);
      recorder.onstop = async () => {
        clearTimeout(timer);
        recorder.stream.getTracks().forEach(track => track.stop());
        current.current = null;
        if (!active.current) return;
        setState("processing");
        setMessage("Transcribing locally. First use may take a minute.");
        try {
          const text = await transcribe(new Blob(parts, { type: recorder.mimeType }));
          if (!active.current) return;
          if (text) onText(text);
          setMessage(text ? "Review your transcript in the prompt before sending." : "No speech detected. Please try again.");
        } catch {
          setMessage("Could not transcribe. Check the model download or type your prompt.");
        } finally {
          if (active.current) setState("idle");
        }
      };
      recorder.start();
      const timer = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 15000);
      setState("recording");
      setMessage("Recording up to 15 seconds. Stop when you finish speaking.");
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      setMessage("Microphone unavailable. Check browser permissions.");
      setState("idle");
    }
  }

  return <div className="space-y-2">
    <button type="button" className="rounded-lg border border-slate-500 px-3 py-2 text-xs font-semibold disabled:opacity-50"
      disabled={state !== "recording" && (disabled || state !== "idle")}
      onClick={() => void toggle()}>
      {state === "recording" ? "Stop dictation" : state === "processing" ? "Transcribing…" : "Dictate locally"}
    </button>
    <p role="status" className="text-xs text-slate-400">{message}</p>
  </div>;
}
