"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  Layers,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Play,
  Send,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import JarvisOrb from "./JarvisOrb";
import MarkdownMessage from "./MarkdownMessage";
import LocalDictation from "./LocalDictation";
import TelemetryBay3D from "./TelemetryBay3D";
import {
  DINESH_PROFILE,
  DINESH_PROJECTS,
  FREELANCE_PACKAGES,
  SARISA_UAS_STACKS,
} from "@/data/dinesh-portfolio";
import {
  hybridSearchCorpus,
  type OcrDocumentChunk,
  type RankedSearchResult,
} from "@/lib/hybrid-rag";
import { getStaticKnowledgeCorpus } from "@/lib/knowledge-base";
import {
  deleteOcrDocument,
  getBrowserEmbedder,
  loadAllOcrRecords,
  type StoredOcrDocument,
} from "@/lib/indexeddb-rag";
import {
  AMPLIFY_ARCHITECTURE_LIMITS,
  CLOUD_OPENSOURCE_MODELS,
  WEBGPU_MODELS,
} from "@/lib/models-config";
import { ingestFileWithOcr, type OcrProgressUpdate } from "@/lib/ocr-client";
import { synthesizeZeroWaitReply } from "@/lib/response-synthesizer";
import {
  executeRoboticsTool,
  selectToolsForPrompt,
  type BayVehicleMode,
  type SarisaMode,
  type ToolExecutionResult,
} from "@/lib/tools";
import {
  JARVIS_VOICE_PRESETS,
  playJarvisHudCue,
  preloadKokoroNeuralTts,
  speakWithJarvisVoice,
  stopSpeaking,
  type JarvisVoiceProfile,
} from "@/lib/voice-studio";
import {
  detectWebGpuSupport,
  ensureWebGpuEngine,
  generateWithWebGpuEngine,
} from "@/lib/webgpu-engine";

type EngineBackend = "instant" | "webgpu" | "cloud";
type StudioTab = "voice" | "ocr" | "models";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelLabel?: string;
  toolResults?: ToolExecutionResult[];
  citations?: RankedSearchResult[];
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: {error?:string}) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const QUICK_PROMPTS: Array<{ label: string; mode: SarisaMode; prompt: string }> = [
  {
    label: "Dinesh Working Projects",
    mode: "sarisa-uav",
    prompt: "Give me a full engineering brief on Dinesh's active working projects at Arka Aerospace, Skye Air Mobility, and SARISA UAS stacks.",
  },
  {
    label: "UAV TWR & Endurance",
    mode: "sarisa-uav",
    prompt: "Calculate UAV propulsion for a 3.6kg quadrotor with 2.1kg max thrust per motor and a 6S 10000mAh LiPo battery.",
  },
  {
    label: "NED <-> ENU Transform",
    mode: "sarisa-uav",
    prompt: "Convert PX4 NED attitude roll 0, pitch 5, yaw 90 degrees to ROS 2 REP-103 ENU quaternions and explain the bridge rule.",
  },
  {
    label: "Scope Freelance Sprint",
    mode: "freelance-architect",
    prompt: "Scope a freelance sprint for AprilTag moving-deck precision landing on Jetson Orin NX with PX4 offboard control.",
  },
  {
    label: "All-Robotics Compare",
    mode: "all-robotics",
    prompt: "Search robotics knowledge for Nav2, MoveIt 2, Isaac Sim, and Orca4 ROS 2 Humble/Jazzy compatibility.",
  },
  {
    label: "RoboGPT Action Plan",
    mode: "robogpt-planner",
    prompt: "Generate a PX4 ROS 2 offboard Python node and Zenoh QoS config for a multirotor precision inspection mission.",
  },
];

export default function SarisaGptWorkspace() {
  const [dark, setDark] = useState(true);
  const [mode, setMode] = useState<SarisaMode>("all-robotics");
  const [backend, setBackend] = useState<EngineBackend>("instant");
  const [studioTab, setStudioTab] = useState<StudioTab>("voice");
  const [bayVehicle, setBayVehicle] = useState<BayVehicleMode>("multirotor");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  useEffect(() => {
    const draft = sessionStorage.getItem("chat-template");
    if (draft) { setInput(draft); sessionStorage.removeItem("chat-template"); }
  }, []);
  const [isGenerating, setIsGenerating] = useState(false);

  // WebGPU & Cloud Open-Source states
  const [webGpuInfo, setWebGpuInfo] = useState({ supported: false, supportsF16: false, adapterName: "Checking WebGPU..." });
  const [selectedWebGpuModel, setSelectedWebGpuModel] = useState(WEBGPU_MODELS[WEBGPU_MODELS.length - 1].id);
  const [webGpuProgress, setWebGpuProgress] = useState<{ text: string; pct: number } | null>(null);
  const [loadingGpu, setLoadingGpu] = useState(false);
  const [webGpuReadyId, setWebGpuReadyId] = useState<string | null>(null);

  const [cloudProvider, setCloudProvider] = useState<"auto" | "huggingface" | "openrouter" | "groq" | "custom">("auto");
  const [cloudModel, setCloudModel] = useState(CLOUD_OPENSOURCE_MODELS[0].id);
  const [cloudApiKey, setCloudApiKey] = useState("");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [serverProviders, setServerProviders] = useState<Record<string, boolean>>({});

  // OCR + RAG states
  const [ocrDocs, setOcrDocs] = useState<StoredOcrDocument[]>([]);
  const [ocrChunks, setOcrChunks] = useState<OcrDocumentChunk[]>([]);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [enableVectorRag, setEnableVectorRag] = useState(false);
  const [enableCloudVlmOcr, setEnableCloudVlmOcr] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Jarvis Voice Studio states
  const [voiceProfile, setVoiceProfile] = useState<JarvisVoiceProfile>(JARVIS_VOICE_PRESETS[0]);
  const [useKokoroNeural, setUseKokoroNeural] = useState(false);
  const [kokoroStatus, setKokoroStatus] = useState("Web Speech instant mode (toggle Kokoro-82M for studio neural voice)");
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Sync theme with <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }, [dark]);

  // Initial probes (WebGPU, server providers, IndexedDB OCR vault)
  useEffect(() => {
    detectWebGpuSupport().then(info => setWebGpuInfo({...info, supportsF16: !!info.supportsF16}));
    fetch("/api/models")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.serverProviders) setServerProviders(data.serverProviders);
      })
      .catch(() => {});
    loadAllOcrRecords()
      .then(({ documents, chunks }) => {
        setOcrDocs(documents);
        setOcrChunks(chunks);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isGenerating]);

  const staticCount = useMemo(() => getStaticKnowledgeCorpus().length, []);

  const copySnippet = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleOcrFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setOcrError(null);
      setStudioTab("ocr");

      for (const file of list) {
        try {
          const { doc, chunks } = await ingestFileWithOcr({
            file,
            enableVectors: enableVectorRag,
            cloudVlmConfig: {
              enabled: enableCloudVlmOcr,
              provider: cloudProvider === "auto" ? "huggingface" : cloudProvider,
              apiKey: cloudApiKey,
            },
            onProgress: setOcrProgress,
          });
          setOcrDocs((prev) => [doc, ...prev]);
          setOcrChunks((prev) => [...chunks, ...prev]);
          playJarvisHudCue("complete");
        } catch (err) {
          setOcrError(err instanceof Error ? err.message : "OCR ingestion failed");
          playJarvisHudCue("alert");
        }
      }
      setTimeout(() => setOcrProgress(null), 1600);
    },
    [cloudApiKey, cloudProvider, enableCloudVlmOcr, enableVectorRag]
  );

  const handleDeleteOcrDoc = async (docId: string) => {
    await deleteOcrDocument(docId);
    setOcrDocs((prev) => prev.filter((d) => d.docId !== docId));
    setOcrChunks((prev) => prev.filter((c) => c.docId !== docId));
  };

  const sendMessage = useCallback(
    async (rawPrompt?: string, customMode?: SarisaMode) => {
      const query = (rawPrompt ?? input).trim();
      if (!query || isGenerating || loadingGpu) return;
      const activeMode = customMode ?? mode;
      if (customMode) setMode(customMode);

      setInput("");
      stopSpeaking();
      playJarvisHudCue("tool");

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: query,
      };
      const assistantId = `a-${Date.now() + 1}`;
      const historyForModel = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: assistantId,
          role: "assistant",
          content: "Running real-time robotics tools & hybrid RAG...",
          modelLabel:
            backend === "webgpu"
              ? selectedWebGpuModel
              : backend === "cloud"
              ? cloudModel
              : "SARISAGPT Instant Tool Engine",
        },
      ]);
      setIsGenerating(true);

      try {
        // Optional dense vector embedding for query if vector RAG is active
        let queryEmbedding: number[] | undefined;
        if (enableVectorRag && ocrChunks.some((c) => c.embedding?.length)) {
          const embedder = await getBrowserEmbedder();
          if (embedder) queryEmbedding = await embedder(query);
        }

        // Execute pre-grounded real-time tools synchronously
        const planned = selectToolsForPrompt(query, activeMode, ocrChunks);
        const toolResults = planned.map((t) =>
          executeRoboticsTool(t.name, t.args, { ocrChunks, queryEmbedding })
        );

        const bayHit = toolResults.find((t) => t.bayVehicle)?.bayVehicle;
        if (bayHit) setBayVehicle(bayHit);

        let replyText = "";
        let finalTools = toolResults;
        let modelLabel = "SARISAGPT Instant Tool & RAG Engine";
        let citations: RankedSearchResult[] = [];

        if (backend === "webgpu" && webGpuInfo.supported) {
          try {
            const res = await generateWithWebGpuEngine({
              modelId: selectedWebGpuModel,
              messages: historyForModel,
              mode: activeMode,
              preToolResults: toolResults,
              ocrChunks,
              onLoadProgress: (text, pct) => setWebGpuProgress({ text, pct }),
              onToken: (partial) => {
                setMessages((prev) =>
                  prev.map((m) => (m.id === assistantId ? { ...m, content: partial } : m))
                );
              },
            });
            setWebGpuProgress(null);
            setWebGpuReadyId(selectedWebGpuModel);
            replyText = res.reply;
            finalTools = res.toolResults;
            modelLabel = `${selectedWebGpuModel} (Browser WebGPU)`;
            citations = hybridSearchCorpus({
              query,
              chunks: getStaticKnowledgeCorpus(),
              ocrChunks,
              queryEmbedding,
              topK: 4,
            });
          } catch (error) {
            setBackend("instant");
            setWebGpuProgress(null);
            setWebGpuReadyId(null);
            const local = synthesizeZeroWaitReply({query, mode: activeMode, toolResults});
            const cause = error instanceof Error && error.message.includes("timed out")
              ? "WebGPU exceeded 30 seconds." : "WebGPU could not finish the response.";
            replyText = cause + " Using Instant RAG.\n\n" + local.reply;
            citations = local.citations;
          }
        } else if (backend === "cloud") {
          const resp = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messages: historyForModel,
              mode: activeMode,
              provider: cloudProvider,
              model: cloudModel,
              apiKey: cloudApiKey,
              customBaseUrl,
              ocrChunks: ocrChunks.slice(0, 40),
            }),
          });
          if (!resp.ok) throw new Error(`Cloud SSR returned HTTP ${resp.status}`);
          const json = (await resp.json()) as {
            reply: string;
            modelUsed: string;
            toolResults: ToolExecutionResult[];
            citations: RankedSearchResult[];
          };
          replyText = json.reply;
          finalTools = json.toolResults?.length ? json.toolResults : toolResults;
          citations = json.citations || [];
          modelLabel = json.modelUsed;
        } else {
          const synth = synthesizeZeroWaitReply({
            query,
            mode: activeMode,
            toolResults,
          });
          replyText = synth.reply;
          citations = synth.citations;
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: replyText,
                  modelLabel,
                  toolResults: finalTools,
                  citations,
                }
              : m
          )
        );
        playJarvisHudCue("complete");

        if (autoSpeak) {
          void speakWithJarvisVoice({
            text: replyText,
            profile: voiceProfile,
            useKokoroNeural,
            onStart: () => setIsSpeaking(true),
            onEnd: () => setIsSpeaking(false),
            onStatus: setKokoroStatus,
          });
        }
      } catch (err) {
        if (backend === "webgpu") {
          setWebGpuProgress(null);
          setWebGpuReadyId(null);
          setBackend("instant");
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: `Engine error: ${err instanceof Error ? err.message : "Unknown failure"}. Please retry using Instant RAG.`,
                }
              : m
          )
        );
        playJarvisHudCue("alert");
      } finally {
        setIsGenerating(false);
      }
    },
    [
      autoSpeak,
      backend,
      cloudApiKey,
      cloudModel,
      cloudProvider,
      customBaseUrl,
      enableVectorRag,
      input,
      isGenerating,
      loadingGpu,
      messages,
      mode,
      ocrChunks,
      selectedWebGpuModel,
      useKokoroNeural,
      voiceProfile,
      webGpuInfo.supported,
    ]
  );

  // Mic / Wake-Word Speech Recognition
  const toggleListening = useCallback(() => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: "assistant",
          content: "Browser SpeechRecognition API is unavailable in this browser. Type your prompt below or use Chrome/Edge for live Jarvis mic input.",
        },
      ]);
      return;
    }

    stopSpeaking();
    playJarvisHudCue("listen");
    const rec = new SpeechRec();
    rec.continuous = wakeWordEnabled;
    rec.interimResults = true;
    rec.lang = "en-US";

    let receivedSpeech = false;
    let failed = false;
    rec.onresult = (ev) => {
      let finalStr = "";
      let interimStr = "";
      for (let i = ev.resultIndex ?? 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const t = res[0]?.transcript || "";
        if (res.isFinal) finalStr += t + " ";
        else interimStr += t;
      }

      const combined = (finalStr || interimStr).trim();
      if (combined) receivedSpeech = true;
      setInput(combined);

      if (finalStr.trim()) {
        const cleaned = finalStr.trim();
        if (wakeWordEnabled) {
          const wakeMatch = cleaned.match(/(?:hey\s+)?(?:jarvis|sarisa)[,\s]+(.+)/i);
          if (wakeMatch?.[1]) {
            void sendMessage(wakeMatch[1].trim());
          }
        } else {
          rec.stop();
          setIsListening(false);
          void sendMessage(cleaned);
        }
      }
    };

    rec.onerror = ({error}) => {
      failed = true;
      setIsListening(false);
      if (error === "aborted") return;
      setKokoroStatus(error === "not-allowed" ? "Microphone access denied. Allow microphone access in your browser or type a prompt." :
        error === "network" ? "Speech recognition service unavailable. Check your connection or type a prompt." :
        "Microphone input failed (" + (error || "unavailable") + "). Try again or type a prompt.");
      setStudioTab("voice");
    };
    rec.onend = () => {
      setIsListening(false);
      if (!receivedSpeech && !failed) {
        setKokoroStatus("No transcript returned. Try Dictate locally or type a prompt.");
        setStudioTab("voice");
      }
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setStudioTab("voice");
      setKokoroStatus("Unable to start the microphone. Check browser permissions.");
    }
  }, [isListening, sendMessage, wakeWordEnabled]);

  const handleLoadWebGpu = async () => {
    if (loadingGpu || isGenerating) return;
    setLoadingGpu(true);
    setBackend("webgpu");
    try {
      await ensureWebGpuEngine(selectedWebGpuModel, (text, pct) => {
        setWebGpuProgress({ text, pct });
      });
      setWebGpuReadyId(selectedWebGpuModel);
      setWebGpuProgress(null);
      playJarvisHudCue("boot");
    } catch (err) {
      setBackend("instant");
      setWebGpuReadyId(null);
      setWebGpuProgress({
        text: err instanceof Error ? err.message : "Failed to initialize WebGPU model",
        pct: 0,
      });
      playJarvisHudCue("alert");
    } finally {
      setLoadingGpu(false);
    }
  };

  const activeProviderCount = Object.values(serverProviders).filter(Boolean).length;

  return (
    <div
      className="min-h-screen flex flex-col"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) void handleOcrFiles(e.dataTransfer.files);
      }}
    >
      {/* Top Navigation & Mode Bar */}
      <header className="sticky top-0 z-30 border-b border-black/10 bg-[#F4F7FB]/95 px-4 py-2.5 backdrop-blur-xl sm:px-6 dark:border-white/10 dark:bg-[#070B11]/95">
        <div className="mx-auto flex max-w-[1460px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#22D3EE]/30 bg-[#0A1420] text-[#22D3EE]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-[17px] font-bold tracking-[-0.02em]">
                  SARISAGPT<span className="text-[#E8913C]">.</span>
                </h1>
                <span className="hidden sm:inline-block rounded-md border border-slate-500/20 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  RoboGPT · Open-Source
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {DINESH_PROFILE.name} · {staticCount + ocrChunks.length} RAG chunks indexed
              </p>
            </div>
          </div>

          {/* Robotics Knowledge Modes */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all-robotics", label: "All Robotics" },
                { id: "sarisa-uav", label: "SARISA UAV & Defense" },
                { id: "freelance-architect", label: "Freelance Scope" },
                { id: "robogpt-planner", label: "RoboGPT Planner" },
              ] as Array<{ id: SarisaMode; label: string }>
            ).map((item) => {
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[#0F172A] text-white dark:bg-[#22D3EE] dark:text-[#070B11] font-semibold"
                      : "border border-black/10 text-slate-600 hover:border-[#0369A1] dark:border-white/15 dark:text-slate-300 dark:hover:border-[#22D3EE]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStudioTab("models");
              }}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-black/10 px-3 py-1.5 font-mono text-[11px] text-[#0369A1] dark:border-white/15 dark:text-[#22D3EE] cursor-pointer"
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>
                {backend === "webgpu"
                  ? `WebGPU: ${selectedWebGpuModel.split("-q4")[0]}`
                  : backend === "cloud"
                  ? `SSR: ${cloudModel.split("/").pop()?.slice(0, 18)}`
                  : "Engine: Instant Tool+RAG"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/10 dark:border-white/15 cursor-pointer"
            >
              {dark ? <Sun className="h-4 w-4 text-[#E8913C]" /> : <Moon className="h-4 w-4 text-[#0369A1]" />}
            </button>

            <a
              href={DINESH_PROFILE.siteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-[#0F172A] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#B45309] dark:bg-[#F1ECE4] dark:text-[#070B11] dark:hover:bg-[#E8913C]"
            >
              <span>SARISA Hub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </header>

      {/* Drag & Drop OCR Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm">
          <div className="sr-panel-strong rounded-3xl p-8 text-center">
            <Upload className="mx-auto h-10 w-10 text-[#22D3EE]" />
            <p className="mt-3 font-display text-xl font-bold">Drop PDF, Schematic, Image, or URDF/YAML</p>
            <p className="mt-1 text-sm text-slate-400">
              SARISAGPT runs local Tesseract.js + PDF.js OCR and indexes chunks into your Hybrid RAG vault.
            </p>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="mx-auto grid w-full max-w-[1460px] flex-1 grid-cols-1 gap-4 px-4 py-4 sm:px-6 lg:grid-cols-12">
        {/* Left/Center Copilot Thread */}
        <section className="sr-panel flex min-h-[72vh] flex-col rounded-2xl lg:col-span-8">
          <div className="flex items-center justify-between border-b border-black/10 px-4 py-3 dark:border-white/10">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#E8913C]" />
              <span className="font-display text-[13.5px] font-semibold">
                Autonomous Robotics Copilot · 12 Real-Time Tools Active
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="text-xs font-semibold text-[#E8913C]" onClick={() => {
                sessionStorage.removeItem("chat-draft");
                const last = messages.at(-1);
                const prev = messages.at(-2);
                if (!isGenerating && last?.role === "assistant" && prev?.role === "user" && last.content) {
                  sessionStorage.setItem("chat-draft", JSON.stringify({prompt: prev.content, answer: last.content}));
                }
                window.location.assign("/cloud.html");
              }}>Cloud saves</button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    setMessages([]);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] text-slate-500 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Messages */}
          <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
            {messages.length === 0 ? (
              <div className="space-y-6 py-2">
                <div className="space-y-2">
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#22D3EE]">
                    SARISAGPT · AWS AMPLIFY SSR + WEBGPU + OCR RAG
                  </p>
                  <h2 className="font-display text-[24px] font-bold tracking-[-0.025em] sm:text-[28px]">
                    Complete Robotics Intelligence, Tool Execution &amp; Jarvis Voice
                  </h2>
                  <p className="max-w-2xl text-[14px] leading-relaxed text-slate-600 dark:text-slate-300">
                    Grounded in <strong>{DINESH_PROJECTS.length} Dinesh working &amp; field projects</strong> (Arka Aerospace
                    X-Terminator, Elastic Copter, Operation Sindoor, Skye Air BVLOS),{" "}
                    <strong>{SARISA_UAS_STACKS.length} SARISA UAS stacks</strong>,{" "}
                    <strong>{FREELANCE_PACKAGES.length} fixed-scope freelance packages</strong>, and{" "}
                    <strong>191 RoboAtlas robotics stacks</strong> across Ground, Air, Water, Space &amp; Humanoids.
                  </p>
                </div>

                {/* Quick Engineering Prompts */}
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => void sendMessage(q.prompt, q.mode)}
                      className="group rounded-xl border border-black/10 bg-white/60 p-3.5 text-left transition-all hover:border-[#0369A1] dark:border-white/10 dark:bg-[#0B111A]/80 dark:hover:border-[#22D3EE] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[#E8913C]">
                          {q.label}
                        </span>
                        <span className="text-xs text-slate-400 group-hover:text-[#22D3EE]">Run &rarr;</span>
                      </div>
                      <p className="mt-1.5 text-[12.5px] leading-snug text-slate-600 dark:text-slate-300">
                        {q.prompt}
                      </p>
                    </button>
                  ))}
                </div>

                {/* Open-Source Model Tier Summary */}
                <div className="rounded-xl border border-black/10 bg-slate-100/70 p-4 dark:border-white/10 dark:bg-[#0A1019]/80">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#22D3EE]">
                    Max Open-Source Models Verified for AWS Amplify
                  </p>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {AMPLIFY_ARCHITECTURE_LIMITS.summary}
                  </p>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${msg.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[94%] rounded-2xl px-4 py-3 sm:max-w-[88%] ${
                      msg.role === "user"
                        ? "bg-[#0F172A] text-white dark:bg-[#172536] dark:text-[#F1ECE4]"
                        : "sr-panel-strong w-full"
                    }`}
                  >
                    {msg.role === "assistant" && (
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2 dark:border-white/10">
                        <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#22D3EE]">
                          SARISAGPT · {msg.modelLabel || "Tool+RAG"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (isSpeaking) {
                                stopSpeaking();
                                setIsSpeaking(false);
                              } else {
                                void speakWithJarvisVoice({
                                  text: msg.content,
                                  profile: voiceProfile,
                                  useKokoroNeural,
                                  onStart: () => setIsSpeaking(true),
                                  onEnd: () => setIsSpeaking(false),
                                  onStatus: setKokoroStatus,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-slate-400 hover:text-[#22D3EE] cursor-pointer"
                          >
                            {isSpeaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                            <span>{isSpeaking ? "Stop" : "Speak"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copySnippet(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-slate-400 hover:text-[#E8913C] cursor-pointer"
                          >
                            {copiedId === msg.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Real-time Tool Execution Cards */}
                    {msg.toolResults && msg.toolResults.length > 0 && (
                      <div className="mb-3 space-y-1.5">
                        {msg.toolResults.map((tool) => (
                          <details
                            key={tool.id}
                            className="rounded-xl border border-black/10 bg-slate-50/70 px-3 py-2 text-[12px] dark:border-white/10 dark:bg-[#070B11]/75"
                          >
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-mono text-[11px]">
                              <span className="flex items-center gap-1.5 text-[#E8913C]">
                                <Wrench className="h-3 w-3" />
                                <span>{tool.name}</span>
                              </span>
                              <span className="truncate text-slate-500 dark:text-slate-400">
                                {tool.summary} · {tool.durationMs}ms
                              </span>
                            </summary>
                            <pre className="mt-2 max-h-44 overflow-auto rounded-lg bg-[#0A1019] p-2.5 text-[11px] text-slate-200">
                              {JSON.stringify(tool.data, null, 2)}
                            </pre>
                          </details>
                        ))}
                      </div>
                    )}

                    <MarkdownMessage content={msg.content} />

                    {/* Grounded Citations */}
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-black/10 pt-2.5 dark:border-white/10">
                        {msg.citations.slice(0, 4).map((c) => (
                          <span
                            key={c.id}
                            className="inline-flex items-center gap-1 rounded-md border border-black/10 px-2 py-0.5 font-mono text-[10px] text-slate-500 dark:border-white/10 dark:text-slate-300"
                          >
                            <FileText className="h-2.5 w-2.5 text-[#22D3EE]" />
                            {c.title.slice(0, 34)}
                            {c.page ? ` (p.${c.page})` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Bottom Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="border-t border-black/10 p-3 sm:p-4 dark:border-white/10"
          >
            {webGpuProgress && (
              <div className="mb-2.5 rounded-xl border border-[#22D3EE]/30 bg-[#0A1420] px-3 py-2 text-[11.5px] text-[#22D3EE]">
                <div className="flex items-center justify-between font-mono">
                  <span className="truncate">{webGpuProgress.text}</span>
                  <span>{webGpuProgress.pct}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-[#22D3EE] transition-all"
                    style={{ width: `${webGpuProgress.pct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.urdf,.xacro,.yaml,.yml,.params,.log,.py,.cpp,.json"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void handleOcrFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload PDF, diagram image, URDF, or logs for OCR RAG"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/10 text-slate-600 hover:border-[#0369A1] hover:text-[#0369A1] dark:border-white/15 dark:text-slate-300 dark:hover:border-[#22D3EE] dark:hover:text-[#22D3EE] cursor-pointer"
              >
                <Paperclip className="h-4.5 w-4.5" />
              </button>

              <button
                type="button"
                onClick={toggleListening}
                title={isListening ? "Stop Jarvis Mic" : "Speak to SARISAGPT"}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                  isListening
                    ? "border-[#E8913C] bg-[#E8913C]/20 text-[#E8913C]"
                    : "border-black/10 text-slate-600 hover:border-[#0369A1] dark:border-white/15 dark:text-slate-300 dark:hover:border-[#22D3EE]"
                }`}
              >
                {isListening ? <MicOff className="h-4.5 w-4.5" /> : <Mic className="h-4.5 w-4.5" />}
              </button>

              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Ask about Dinesh's projects, UAV sizing, NED<->ENU math, ROS 2 stacks, or uploaded OCR PDFs..."
                className="min-h-[44px] max-h-32 flex-1 resize-none rounded-xl border border-black/10 bg-white/80 px-3.5 py-2.5 text-[13.5px] outline-none focus:border-[#0369A1] dark:border-white/15 dark:bg-[#0B111A]/85 dark:focus:border-[#22D3EE]"
              />

              <button
                type="submit"
                disabled={loadingGpu || isGenerating || !input.trim()}
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 font-display text-[13px] font-semibold text-white transition-colors hover:bg-[#B45309] disabled:opacity-45 dark:bg-[#22D3EE] dark:text-[#070B11] dark:hover:bg-[#E8913C] cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">{isGenerating ? "Running" : "Send"}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Tactical Drawer: Jarvis Voice / OCR RAG / Models & 3D Bay */}
        <aside className="sr-panel flex flex-col rounded-2xl lg:col-span-4">
          <div className="grid grid-cols-3 border-b border-black/10 p-1.5 dark:border-white/10">
            {(
              [
                { id: "voice", label: "Jarvis Voice" },
                { id: "ocr", label: `OCR RAG (${ocrDocs.length})` },
                { id: "models", label: "Models & 3D" },
              ] as Array<{ id: StudioTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStudioTab(t.id)}
                className={`rounded-xl py-2 text-[12px] font-semibold transition-colors cursor-pointer ${
                  studioTab === t.id
                    ? "bg-[#0F172A] text-white dark:bg-[#172536] dark:text-[#22D3EE]"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {/* TAB 1: JARVIS CUSTOMIZABLE VOICE STUDIO */}
            {studioTab === "voice" && (
              <div className="space-y-4">
                <JarvisOrb
                  speaking={isSpeaking}
                  listening={isListening}
                  activeLabel={voiceProfile.label}
                />

                <div className="space-y-2">
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Voice Persona Preset
                  </label>
                  <select
                    value={voiceProfile.id}
                    onChange={(e) => {
                      const found = JARVIS_VOICE_PRESETS.find((p) => p.id === e.target.value);
                      if (found) setVoiceProfile(found);
                    }}
                    className="w-full rounded-xl border border-black/10 bg-white/80 px-3 py-2 text-[13px] dark:border-white/15 dark:bg-[#0B111A]"
                  >
                    {JARVIS_VOICE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    {voiceProfile.description}
                  </p>
                </div>

                {/* Pitch & Speed Sliders */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between font-mono text-[11px]">
                      <span>Pitch</span>
                      <span>{voiceProfile.pitch.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.75"
                      max="1.25"
                      step="0.02"
                      value={voiceProfile.pitch}
                      onChange={(e) =>
                        setVoiceProfile((p) => ({ ...p, pitch: Number(e.target.value) }))
                      }
                      className="mt-1 w-full accent-[#22D3EE]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between font-mono text-[11px]">
                      <span>Speed</span>
                      <span>{voiceProfile.rate.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.80"
                      max="1.35"
                      step="0.02"
                      value={voiceProfile.rate}
                      onChange={(e) =>
                        setVoiceProfile((p) => ({ ...p, rate: Number(e.target.value) }))
                      }
                      className="mt-1 w-full accent-[#E8913C]"
                    />
                  </div>
                </div>

                <LocalDictation disabled={isListening || isGenerating}
                  onText={(text) => setInput(old => old ? old + " " + text : text)} />
                {/* Voice Customization Toggles */}
                <div className="space-y-2 rounded-xl border border-black/10 p-3 text-[12.5px] dark:border-white/10">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Auto-Speak Copilot Replies</span>
                    <input
                      type="checkbox"
                      checked={autoSpeak}
                      onChange={(e) => setAutoSpeak(e.target.checked)}
                      className="accent-[#22D3EE]"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Jarvis HUD Acoustic Filter</span>
                    <input
                      type="checkbox"
                      checked={voiceProfile.jarvisFilter}
                      onChange={(e) =>
                        setVoiceProfile((p) => ({ ...p, jarvisFilter: e.target.checked }))
                      }
                      className="accent-[#22D3EE]"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Wake Word (&ldquo;Jarvis&rdquo; / &ldquo;Sarisa&rdquo;)</span>
                    <input
                      type="checkbox"
                      checked={wakeWordEnabled}
                      onChange={(e) => setWakeWordEnabled(e.target.checked)}
                      className="accent-[#E8913C]"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Kokoro-82M Open Neural TTS</span>
                    <input
                      type="checkbox"
                      checked={useKokoroNeural}
                      onChange={(e) => {
                        setUseKokoroNeural(e.target.checked);
                        if (e.target.checked) void preloadKokoroNeuralTts(setKokoroStatus);
                      }}
                      className="accent-[#22D3EE]"
                    />
                  </label>
                  <p className="font-mono text-[10.5px] text-slate-400">{kokoroStatus}</p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playJarvisHudCue("boot");
                      void speakWithJarvisVoice({
                        text: `SARISAGPT telemetry online. All twelve robotics tools and ${staticCount + ocrChunks.length} knowledge chunks are standing by for Sarisa Sai Dinesh.`,
                        profile: voiceProfile,
                        useKokoroNeural,
                        onStart: () => setIsSpeaking(true),
                        onEnd: () => setIsSpeaking(false),
                        onStatus: setKokoroStatus,
                      });
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] py-2.5 text-[12.5px] font-semibold text-white hover:bg-[#B45309] dark:bg-[#22D3EE] dark:text-[#070B11] dark:hover:bg-[#E8913C] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Test Jarvis Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopSpeaking();
                      setIsSpeaking(false);
                    }}
                    className="inline-flex items-center justify-center rounded-xl border border-black/10 px-3 py-2.5 text-[12.5px] dark:border-white/15 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: BEST OPEN-SOURCE OCR + HYBRID RAG VAULT */}
            {studioTab === "ocr" && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#0369A1]/40 bg-slate-100/60 p-5 text-center transition-colors hover:border-[#22D3EE] dark:border-[#22D3EE]/35 dark:bg-[#0A1019]/75 cursor-pointer"
                >
                  <Upload className="h-6 w-6 text-[#22D3EE]" />
                  <span className="mt-2 font-display text-[13.5px] font-semibold">
                    Upload PDF, Diagram Image, URDF or Log
                  </span>
                  <span className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                    Runs PDF.js + Tesseract.js OCR privately in browser &rarr; IndexedDB Hybrid RAG
                  </span>
                </button>

                {ocrProgress && (
                  <div className="rounded-xl border border-[#22D3EE]/30 bg-[#0A1420] p-3 text-[11.5px] text-[#22D3EE]">
                    <div className="flex justify-between font-mono">
                      <span className="truncate">{ocrProgress.stage}</span>
                      <span>{ocrProgress.progressPct}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-[#22D3EE]"
                        style={{ width: `${ocrProgress.progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {ocrError && (
                  <p className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-2.5 text-[12px] text-rose-300">
                    {ocrError}
                  </p>
                )}

                <div className="space-y-2 rounded-xl border border-black/10 p-3 text-[12px] dark:border-white/10">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span>Transformers.js Dense Vector Embeddings</span>
                    <input
                      type="checkbox"
                      checked={enableVectorRag}
                      onChange={(e) => setEnableVectorRag(e.target.checked)}
                      className="accent-[#22D3EE]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span>Cloud Vision OCR (Qwen2.5-VL-72B if key set)</span>
                    <input
                      type="checkbox"
                      checked={enableCloudVlmOcr}
                      onChange={(e) => setEnableCloudVlmOcr(e.target.checked)}
                      className="accent-[#E8913C]"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                    Indexed Vault ({ocrDocs.length} docs · {ocrChunks.length} chunks)
                  </p>
                  {ocrDocs.length === 0 ? (
                    <p className="text-[12px] text-slate-500 dark:text-slate-400">
                      Preloaded with {staticCount} robotics &amp; project chunks. Drop any schematic, datasheet PDF, or log above to query it immediately.
                    </p>
                  ) : (
                    ocrDocs.map((d) => (
                      <div
                        key={d.docId}
                        className="flex items-start justify-between gap-2 rounded-xl border border-black/10 p-2.5 text-[12px] dark:border-white/10"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{d.filename}</p>
                          <p className="font-mono text-[10.5px] text-[#22D3EE]">
                            {d.ocrEngine} · {d.pageCount}p · {d.avgConfidence}% conf
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOcrDoc(d.docId)}
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                          aria-label={`Delete ${d.filename}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: OPEN-SOURCE MODELS & 3D TELEMETRY BAY */}
            {studioTab === "models" && (
              <div className="space-y-4">
                <TelemetryBay3D vehicle={bayVehicle} />

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "multirotor", label: "Multirotor" },
                      { id: "interceptor", label: "X-Terminator" },
                      { id: "vtol", label: "VTOL" },
                      { id: "fixed_wing", label: "Fixed-Wing" },
                      { id: "amr", label: "Ground AMR" },
                    ] as Array<{ id: BayVehicleMode; label: string }>
                  ).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setBayVehicle(v.id)}
                      className={`rounded-lg px-2.5 py-1 font-mono text-[10.5px] cursor-pointer ${
                        bayVehicle === v.id
                          ? "bg-[#22D3EE] text-[#070B11] font-bold"
                          : "border border-black/10 text-slate-400 dark:border-white/15"
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>

                {/* Compute Tier Selector */}
                <div className="space-y-2">
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-slate-400">
                    Open-Source AI Runtime
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "instant", label: "Instant RAG" },
                        { id: "webgpu", label: "WebGPU LLM" },
                        { id: "cloud", label: "Cloud SSR" },
                      ] as Array<{ id: EngineBackend; label: string }>
                    ).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={loadingGpu || isGenerating}
                        onClick={() => { setBackend(b.id); setWebGpuProgress(null); }}
                        className={`rounded-xl py-2 text-[11.5px] font-semibold cursor-pointer ${
                          backend === b.id
                            ? "bg-[#E8913C] text-[#070B11]"
                            : "border border-black/10 text-slate-400 dark:border-white/15"
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                {backend === "webgpu" && (
                  <div className="space-y-2.5 rounded-xl border border-black/10 p-3 text-[12px] dark:border-white/10">
                    <p className="font-mono text-[10.5px] text-[#22D3EE]">
                      GPU: {webGpuInfo.adapterName}{webGpuInfo.supported && !webGpuInfo.supportsF16 ? " · Compatibility mode" : ""}
                    </p>
                    <p>Slow or unavailable GPU? Replies switch to Instant RAG after 30 seconds of generation.</p>
                    <select
                      disabled={loadingGpu || isGenerating}
                      value={selectedWebGpuModel}
                      onChange={(e) => { setSelectedWebGpuModel(e.target.value); setWebGpuProgress(null); }}
                      className="w-full rounded-lg border border-black/10 bg-white/80 px-2.5 py-2 text-[12px] dark:border-white/15 dark:bg-[#0B111A]"
                    >
                      {WEBGPU_MODELS.filter(m => webGpuInfo.supportsF16 || !m.id.includes("q4f16")).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({(m.vramMb / 1024).toFixed(1)}GB VRAM)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!webGpuInfo.supported || isGenerating || loadingGpu}
                      onClick={handleLoadWebGpu}
                      className="w-full rounded-xl bg-[#0F172A] py-2 text-[12px] font-semibold text-white disabled:opacity-40 dark:bg-[#22D3EE] dark:text-[#070B11] cursor-pointer"
                    >
                      {loadingGpu ? "Preparing model…" : webGpuReadyId === selectedWebGpuModel
                        ? "Model Cached & Loaded in WebGPU"
                        : "Load & Cache Open-Source Weights"}
                    </button>
                  </div>
                )}

                {backend === "cloud" && (
                  <div className="space-y-2.5 rounded-xl border border-black/10 p-3 text-[12px] dark:border-white/10">
                    <p className="font-mono text-[10.5px] text-[#22D3EE]">
                      Server Amplify keys configured: {activeProviderCount} (or supply session key below)
                    </p>
                    <select
                      value={cloudProvider}
                      onChange={(e) =>
                        setCloudProvider(e.target.value as "auto" | "huggingface" | "openrouter" | "groq" | "custom")
                      }
                      className="w-full rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-[12px] dark:border-white/15 dark:bg-[#0B111A]"
                    >
                      <option value="auto">Auto (Use Amplify Env Vars)</option>
                      <option value="huggingface">Hugging Face Router (Qwen3-235B / DeepSeek-V3)</option>
                      <option value="openrouter">OpenRouter (Open-Weights)</option>
                      <option value="groq">Groq LPU (Llama 4 Maverick)</option>
                      <option value="custom">Self-Hosted vLLM / Ollama URL</option>
                    </select>

                    <select
                      value={cloudModel}
                      onChange={(e) => setCloudModel(e.target.value)}
                      className="w-full rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-[12px] dark:border-white/15 dark:bg-[#0B111A]"
                    >
                      {CLOUD_OPENSOURCE_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} · {m.params}
                        </option>
                      ))}
                    </select>

                    {cloudProvider === "custom" && (
                      <input
                        type="url"
                        value={customBaseUrl}
                        onChange={(e) => setCustomBaseUrl(e.target.value)}
                        placeholder="https://your-vllm-or-ollama-host/v1"
                        className="w-full rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-[12px] dark:border-white/15 dark:bg-[#0B111A]"
                      />
                    )}

                    <input
                      type="password"
                      value={cloudApiKey}
                      onChange={(e) => setCloudApiKey(e.target.value)}
                      placeholder="Optional session API key (if not set in Amplify env)"
                      className="w-full rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-[12px] dark:border-white/15 dark:bg-[#0B111A]"
                    />
                  </div>
                )}

                <div className="rounded-xl border border-black/10 p-3 text-[11.5px] text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase text-[#E8913C]">
                    <Layers className="h-3.5 w-3.5" />
                    AWS Amplify SSR Bounds
                  </div>
                  <p className="mt-1">
                    512 MB bundle · 2,048 MB RAM · 60s timeout. Local WebGPU + Tesseract OCR + IndexedDB RAG execute completely inside the client tab with zero server overhead.
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
