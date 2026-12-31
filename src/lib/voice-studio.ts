"use client";

export interface JarvisVoiceProfile {
  id: string;
  label: string;
  kokoroVoice: string;
  pitch: number;
  rate: number;
  jarvisFilter: boolean;
  description: string;
}

export const JARVIS_VOICE_PRESETS: JarvisVoiceProfile[] = [
  {
    id: "jarvis-butler",
    label: "Measured · British English",
    kokoroVoice: "bm_george",
    pitch: 0.94,
    rate: 1.04,
    jarvisFilter: true,
    description: "Crisp British aerospace command cadence with subtle HUD harmonic sheen.",
  },
  {
    id: "friday-ops",
    label: "Clear · British English",
    kokoroVoice: "bf_emma",
    pitch: 1.04,
    rate: 1.06,
    jarvisFilter: true,
    description: "Precision tactical flight-operations telemetry voice.",
  },
  {
    id: "tars-engineer",
    label: "Low · British English",
    kokoroVoice: "bm_daniel",
    pitch: 0.86,
    rate: 1.0,
    jarvisFilter: true,
    description: "Grounded low-register mission control & SITL diagnostics voice.",
  },
  {
    id: "aero-commander",
    label: "Direct · US English",
    kokoroVoice: "am_onyx",
    pitch: 0.92,
    rate: 1.05,
    jarvisFilter: false,
    description: "Clean US command brief voice for client calls & demos.",
  },
  {
    id: "nova-studio",
    label: "Warm · US English",
    kokoroVoice: "af_nova",
    pitch: 1.02,
    rate: 1.02,
    jarvisFilter: false,
    description: "Warm natural studio voice for long robotics documentation reads.",
  },
];

let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let kokoroPromise: Promise<{ generate: (text: string, opts: { voice: string; speed?: number }) => Promise<{ audio: Float32Array; sampling_rate: number }> } | null> | null = null;
let activeSource: AudioBufferSourceNode | null = null;

function ensureAudioCtx(): { ctx: AudioContext; analyser: AnalyserNode } | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    analyser.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return analyser ? { ctx: audioCtx, analyser } : null;
}

export function getAudioFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
  if (!analyser) return false;
  analyser.getByteFrequencyData(target);
  return true;
}

export function playJarvisHudCue(cue: "boot" | "listen" | "tool" | "complete" | "alert") {
  const audio = ensureAudioCtx();
  if (!audio) return;
  const { ctx, analyser: dest } = audio;

  const tone = (freq: number, dur: number, type: OscillatorType, gainVal: number, delay = 0) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gainVal, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  if (cue === "boot") {
    tone(220, 0.16, "triangle", 0.04, 0);
    tone(330, 0.18, "sine", 0.045, 0.06);
    tone(523.25, 0.24, "sine", 0.04, 0.13);
  } else if (cue === "listen") {
    tone(660, 0.09, "sine", 0.04, 0);
    tone(880, 0.12, "sine", 0.035, 0.06);
  } else if (cue === "tool") {
    tone(740, 0.06, "triangle", 0.025, 0);
    tone(987, 0.07, "sine", 0.02, 0.04);
  } else if (cue === "complete") {
    tone(523.25, 0.09, "sine", 0.03, 0);
    tone(659.25, 0.12, "sine", 0.03, 0.05);
  } else {
    tone(190, 0.18, "sawtooth", 0.035, 0);
  }
}

let speechGeneration=0;
export function stopSpeaking() {
  speechGeneration++;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  if (activeSource) {
    try {
      activeSource.stop();
    } catch {
      /* noop */
    }
    activeSource = null;
  }
}

export async function preloadKokoroNeuralTts(onStatus?: (s: string) => void) {
  if (typeof window === "undefined") return null;
  if (!kokoroPromise) {
    kokoroPromise = (async () => {
      try {
        onStatus?.("Downloading Kokoro-82M open-weights neural voice (~93MB cached)...");
        const { KokoroTTS } = await import("kokoro-js");

        const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
          dtype: "q8",
          device: "wasm",
        });
        onStatus?.("Kokoro-82M Neural Voice Engine ready");
        return tts as unknown as {
          generate: (text: string, opts: { voice: string; speed?: number }) => Promise<{ audio: Float32Array; sampling_rate: number }>;
        };
      } catch {
        onStatus?.("Using low-latency System Speech engine");
        return null;
      }
    })();
  }
  const loaded = await kokoroPromise;
  if (!loaded) kokoroPromise = null;
  return loaded;
}

export function sanitizeTextForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " Code block omitted. Inspect the telemetry card for full syntax. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

export async function speakWithJarvisVoice(params: {
  text: string;
  profile: JarvisVoiceProfile;
  useKokoroNeural: boolean;
  systemVoiceName?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onStatus?: (msg: string) => void;
}) {
  stopSpeaking();
  const generation=speechGeneration;
  const clean = sanitizeTextForSpeech(params.text);
  if (!clean) return;

  if (params.useKokoroNeural) {
    const tts = await preloadKokoroNeuralTts(params.onStatus);
    if(generation!==speechGeneration)return;
    const audio = ensureAudioCtx();
    if (tts && audio) {
      try {
        params.onStart?.();
        const out = await tts.generate(clean, {
          voice: params.profile.kokoroVoice,
          speed: params.profile.rate,
        });
        if(generation!==speechGeneration)return;
        const buffer = audio.ctx.createBuffer(1, out.audio.length, out.sampling_rate || 24000);
        buffer.getChannelData(0).set(out.audio);
        const src = audio.ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = Math.max(0.75, Math.min(1.25, params.profile.pitch));

        if (params.profile.jarvisFilter) {
          const highpass = audio.ctx.createBiquadFilter();
          highpass.type = "highpass";
          highpass.frequency.value = 180;
          const presence = audio.ctx.createBiquadFilter();
          presence.type = "peaking";
          presence.frequency.value = 2600;
          presence.Q.value = 1.4;
          presence.gain.value = 4.2;
          src.connect(highpass);
          highpass.connect(presence);
          presence.connect(audio.analyser);
        } else {
          src.connect(audio.analyser);
        }

        activeSource = src;
        src.onended = () => {
          if(generation!==speechGeneration)return;
          activeSource = null;
          params.onEnd?.();
        };
        params.onStatus?.("Kokoro-82M Neural Voice Engine ready");
        src.start();
        return;
      } catch {
        params.onStatus?.("Neural speech could not play. Trying system speech.");
      }
    }
  }

  if(generation!==speechGeneration)return;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    const utter = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    const chosen =
      (params.systemVoiceName && voices.find((v) => v.name === params.systemVoiceName)) ||
      voices.find((v) => /en-GB|British|Daniel|George/i.test(v.name + v.lang)) ||
      voices.find((v) => v.lang.startsWith("en"));
    if (chosen) utter.voice = chosen;
    utter.pitch = params.profile.pitch;
    utter.rate = params.profile.rate;
    utter.onstart = () => { params.onStatus?.("System speech active"); params.onStart?.(); };
    utter.onend = () => params.onEnd?.();
    utter.onerror = (event) => {
      if (!["canceled", "interrupted"].includes(event.error)) {
        params.onStatus?.("System speech failed. Enable Kokoro neural speech or install a browser voice.");
      }
      params.onEnd?.();
    };
    window.speechSynthesis.speak(utter);
  } else {
    params.onEnd?.();
  }
}
