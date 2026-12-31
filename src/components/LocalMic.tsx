import { useEffect, useRef, useState } from "react";
import { usableDraft } from "@/lib/transcript";
import { interrupt } from "@/lib/pilot";
export function LocalMic({
  locale,
  edit,
  enabled,
  cancel,
  onBusy,
}: {
  locale: string;
  edit: (text: string) => void;
  enabled: boolean;
  cancel: number;
  onBusy: (busy: boolean) => void;
}) {
  const [phase, phaseSet] = useState(""),
    [notice, tell] = useState("");
  const run = useRef<{
    controller?: AbortController;
    worker?: Worker;
    stream?: MediaStream;
    rec?: MediaRecorder;
    timer?: number;
  }>({});
  function stop() {
    const state = run.current;
    run.current = {};
    clearTimeout(state.timer);
    state.controller?.abort();
    state.worker?.terminate();
    if (state.rec?.state === "recording") state.rec.stop();
    state.stream?.getTracks().forEach((t) => t.stop());
    phaseSet("");
    onBusy(false);
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      stop();
    };
    // onBusy is a React state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, enabled, cancel]);
  const native =
    process.env.NEXT_PUBLIC_SARISA_INDIC === "1" &&
    ["te-IN", "hi-IN"].includes(locale) &&
    typeof window !== "undefined" &&
    location.origin === "http://127.0.0.1:43139";
  async function listen() {
    if (phase === "Recording") {
      run.current.rec?.stop();
      return;
    }
    if (phase) {
      stop();
      return;
    }
    if (
      !confirm(
        native
          ? "Record up to 15 seconds for local recognition? The browser sends audio to the preview process on this computer only. No recording is saved. Review every number and unit."
          : "Use the microphone for one local draft, up to 15 seconds? First use may download about 300 MB per language from Hugging Face. Audio is processed in memory in this browser. Check all units before submitting.",
      )
    )
      return;
    interrupt();
    tell("");
    phaseSet("Starting");
    onBusy(true);
    const state = run.current;
    const fail = (reason: string) => {
      if (state === run.current) {
        stop();
        tell(reason + " Use editable text.");
      }
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (state !== run.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      state.stream = stream;
      const rec = (state.rec = new MediaRecorder(stream));
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (state === run.current) chunks.push(e.data);
      };
      rec.onerror = () => fail("Recording failed.");
      rec.onstop = async () => {
        if (state !== run.current) return;
        clearTimeout(state.timer);
        stream.getTracks().forEach((t) => t.stop());
        phaseSet("Transcribing");
        try {
          const ctx = new OfflineAudioContext(1, 16000, 16000);
          const pcm = await ctx.decodeAudioData(
            await new Blob(chunks).arrayBuffer(),
          );
          if (state !== run.current) return;
          const samples = pcm.getChannelData(0).slice(0, 240000);
          if (!samples.some((s) => Math.abs(s) > 0.012))
            return fail("No audible input.");
          const finish = (text: string, model: string) => {
            if (state !== run.current) return;
            if (!usableDraft(text, locale))
              return fail("Unreliable or wrong-script transcript withheld.");
            edit(text);
            stop();
            tell(
              model +
                " · Unverified draft. Check all names, numbers and units.",
            );
          };
          if (native) {
            state.controller = new AbortController();
            try {
              const r = await fetch("/api/device-asr", {
                method: "POST",
                headers: {
                  "Content-Type": "application/octet-stream",
                  "X-Sarisa-Language": locale.split("-")[0],
                },
                body: samples.buffer,
                signal: state.controller.signal,
              });
              if (!r.ok)
                return fail(
                  r.status === 429
                    ? "Recognizer busy. Try again."
                    : "No reliable transcript. Try again in a quiet room.",
                );
              finish(
                (await r.json()).text,
                locale === "te-IN"
                  ? "Telugu · Whisper Small"
                  : "Hindi · Whisper Small",
              );
            } catch {
              fail("Local recognizer unavailable.");
            }
            return;
          }
          const worker = (state.worker = new Worker("/recognize.mjs", {
            type: "module",
          }));
          worker.onerror = () => fail("Local recognizer unavailable.");
          worker.onmessage = ({ data }) =>
            data.error ? fail("Model unavailable. Check your connection and available memory.") : finish(data.text || "", "Whisper");
          state.timer = window.setTimeout(
            () => fail("Recognition timed out."),
            360000,
          );
          worker.postMessage({ samples, language: locale.split("-")[0] }, [
            samples.buffer,
          ]);
        } catch {
          fail("Could not decode the audio.");
        }
      };
      rec.start();
      phaseSet("Recording");
      state.timer = window.setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 15000);
    } catch {
      fail("Microphone access unavailable.");
    }
  }
  return (
    <>
      <button
        className="mic-key"
        aria-live="polite"
        data-recording={phase === "Recording"}
        onClick={listen}
        disabled={!enabled}
      >
        {phase === "Recording"
          ? "Finish recording"
          : phase
            ? phase + " · Cancel"
            : "Local mic"}
      </button>
      {notice && <small>{notice}</small>}
    </>
  );
}
