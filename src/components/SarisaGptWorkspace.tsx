"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Compass,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Home,
  Layers,
  Menu,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Play,
  Send,
  Settings2,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from "lucide-react";
import JarvisOrb from "./JarvisOrb";
import LocalDictation from "./LocalDictation";
import MarkdownMessage from "./MarkdownMessage";
import TelemetryBay3D from "./TelemetryBay3D";
import {
  CodingWorkspacePanel,
  DeepResearchPanel,
  HomePanel,
} from "./panels/ResearchAndCodePanels";
import {
  MathematicsPanel,
  PhysicsPanel,
  RoboticsEkfLabPanel,
  SarisaBenchExperimentsPanel,
} from "./panels/StemAndRoboticsPanels";
import {
  ModelsManagementPanel,
  ProjectsPanel,
  SettingsPanel,
  UsageCostAnalyticsPanel,
} from "./panels/PlatformAdminPanels";
import type { LabSection } from "./panels/types";
import {
  deduplicateAndVersionChunks,
  exportOcrChunksAsJson,
  hybridSearchCorpus,
  type OcrDocumentChunk,
  type RankedSearchResult,
} from "@/lib/hybrid-rag";
import { getStaticKnowledgeCorpus } from "@/lib/knowledge-base";
import {
  deleteOcrDocument,
  loadAllOcrRecords,
  saveOcrDocument,
  type StoredOcrDocument,
} from "@/lib/indexeddb-rag";
import { WEBGPU_MODELS } from "@/lib/models-config";
import { ingestFileWithOcr, type OcrProgressUpdate } from "@/lib/ocr-client";
import { synthesizeZeroWaitReply } from "@/lib/response-synthesizer";
import {
  CORE_ROUTING_MODES,
  type CoreRoutingDecision,
  type CoreRoutingMode,
  type ObservableStepSummary,
} from "@/lib/sarisa-core";
import { validateUploadMetadata } from "@/lib/security-guards";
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

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelLabel?: string;
  routingDecision?: CoreRoutingDecision;
  reasoningTrace?: ObservableStepSummary[];
  toolResults?: ToolExecutionResult[];
  citations?: RankedSearchResult[];
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const NAV_ITEMS: Array<{ id: LabSection; label: string; icon: typeof Home }> = [
  { id: "home", label: "Home", icon: Home },
  { id: "chat", label: "Chat Workspace", icon: Bot },
  { id: "research", label: "Deep Research", icon: BookOpen },
  { id: "code", label: "Coding Workspace", icon: Code2 },
  { id: "math", label: "Mathematics", icon: Calculator },
  { id: "physics", label: "Physics", icon: Activity },
  { id: "robotics", label: "Robotics Lab", icon: Compass },
  { id: "experiments", label: "SarisaBench", icon: Award },
  { id: "knowledge", label: "Knowledge Base", icon: Layers },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "models", label: "Models", icon: Cpu },
  { id: "analytics", label: "Usage & Cost", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings2 },
];

const QUICK_PROMPTS: Array<{
  label: string;
  mode: SarisaMode;
  routing: CoreRoutingMode;
  prompt: string;
}> = [
  {
    label: "Flagship EKF Landing",
    mode: "sarisa-uav",
    routing: "robotics_lab",
    prompt:
      "Research, design and implement an Extended Kalman Filter-based sensor fusion system for autonomous drone precision landing",
  },
  {
    label: "My Projects & Stacks",
    mode: "freelance-architect",
    routing: "think",
    prompt: "Summarize Sarisa Sai Dinesh's robotics projects, SARISA UAS autonomy stacks, and freelance packages.",
  },
  {
    label: "AMRs & Nav2 ROS 2",
    mode: "all-robotics",
    routing: "robotics_lab",
    prompt: "Recommend the best AMR SLAM + Nav2 + Jetson Orin ROS 2 stack and verify kinematics & safety checks.",
  },
  {
    label: "6-DOF Manipulator IK",
    mode: "robogpt-planner",
    routing: "mathematics",
    prompt: "Derive forward kinematics and Jacobian singularity conditions for a planar/6-DOF robotic manipulator.",
  },
];

export default function SarisaGptWorkspace() {
  const [section, setSection] = useState<LabSection>("chat");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const [pythonConnected, setPythonConnected] = useState(false);

  // Chat & Sarisa Core routing state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      modelLabel: "Sarisa Core v2.0 (11-Mode Laboratory)",
      content:
        "### SARISAGPT Laboratory Ready\n\nI route tasks across **Sarisa Core (11 modes)**, run real scholarly discovery (**arXiv / OpenAlex / Crossref / Semantic Scholar**), compute symbolic & numerical **Math / Physics / 9-State Joseph EKF drone simulations**, parse **PDF & schematic OCR into Hybrid RAG**, and speak through your customizable **Jarvis Voice Studio**.\n\nTry the quick prompts below or explore **Deep Research**, **Mathematics**, **Physics**, **Robotics Lab (EKF)**, **Coding Workspace**, and **SarisaBench** in the left rail.",
    },
  ]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<SarisaMode>("all-robotics");
  const [routingMode, setRoutingMode] = useState<CoreRoutingMode>("auto");
  const [backend, setBackend] = useState<EngineBackend>("instant");
  const [isSending, setIsSending] = useState(false);
  const [openTraceIds, setOpenTraceIds] = useState<Record<string, boolean>>({});
  const [showTelemetryDrawer, setShowTelemetryDrawer] = useState(true);

  // Cloud & WebGPU state
  const [cloudProvider, setCloudProvider] = useState<"auto" | "openrouter" | "huggingface" | "groq" | "custom">("auto");
  const [cloudModel, setCloudModel] = useState("Qwen/Qwen4-35B-A3B");
  const [apiKey, setApiKey] = useState("");
  const [allowRestricted, setAllowRestricted] = useState(false);

  const [webGpuReady, setWebGpuReady] = useState<{ supported: boolean; adapterName: string; supportsF16?: boolean }>({
    supported: false,
    adapterName: "Checking WebGPU...",
    supportsF16: false,
  });
  const [selectedWebGpuModel, setSelectedWebGpuModel] = useState(WEBGPU_MODELS[4].id);
  const [webGpuLoadedId, setWebGpuLoadedId] = useState<string | null>(null);
  const [webGpuLoadPct, setWebGpuLoadPct] = useState(0);
  const [webGpuStatus, setWebGpuStatus] = useState("Idle (Load local WebGPU weights on demand)");

  // Jarvis Voice Studio & STT
  const [voiceProfile, setVoiceProfile] = useState<JarvisVoiceProfile>(JARVIS_VOICE_PRESETS[0]);
  const [useKokoroNeural, setUseKokoroNeural] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [kokoroStatus, setKokoroStatus] = useState("");
  const [kokoroReady, setKokoroReady] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // OCR & Knowledge Base v2 state
  const [ocrDocs, setOcrDocs] = useState<StoredOcrDocument[]>([]);
  const [allOcrChunks, setAllOcrChunks] = useState<OcrDocumentChunk[]>([]);
  const [ragCollection, setRagCollection] = useState("default");
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(null);
  const [ragSearchQuery, setRagSearchQuery] = useState("");
  const [ragSearchResults, setRagSearchResults] = useState<RankedSearchResult[]>([]);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Telemetry & Projects state
  const [bayVehicle, setBayVehicle] = useState<BayVehicleMode>("multirotor");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [projectsList, setProjectsList] = useState<
    Array<{ id: string; name: string; pinnedModel: string | null }>
  >([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const staticCorpus = useMemo(() => getStaticKnowledgeCorpus(), []);
  const activeProject = useMemo(
    () => projectsList.find((p) => p.id === selectedProjectId) ?? null,
    [projectsList, selectedProjectId],
  );

  // Theme sync
  useEffect(() => {
    const html = document.documentElement;
    if (darkMode) html.classList.add("dark");
    else html.classList.remove("dark");
  }, [darkMode]);

  const refreshOcrStore = useCallback(async () => {
    const store = await loadAllOcrRecords().catch(() => ({ documents: [], chunks: [] }));
    setOcrDocs(store.documents);
    setAllOcrChunks(store.chunks);
  }, []);

  // Initial capability & project probe
  useEffect(() => {
    void detectWebGpuSupport().then(setWebGpuReady);
    void refreshOcrStore();
    void fetch("/api/gateway")
      .then((r) => r.json())
      .then((d: { pythonWorkerConnected?: boolean }) => setPythonConnected(Boolean(d.pythonWorkerConnected)))
      .catch(() => {});
    void fetch("/api/projects")
      .then((r) => r.json())
      .then((d: { projects?: Array<{ id: string; name: string; pinnedModel: string | null }> }) => {
        if (Array.isArray(d.projects)) {
          setProjectsList(d.projects);
        }
      })
      .catch(() => {});
  }, [refreshOcrStore]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const handleLoadWebGpu = async () => {
    try {
      setWebGpuStatus("Initializing WebGPU shader kernels & weights...");
      await ensureWebGpuEngine(selectedWebGpuModel, (text, pct) => {
        setWebGpuLoadPct(pct);
        setWebGpuStatus(text);
      });
      setWebGpuLoadedId(selectedWebGpuModel);
      setBackend("webgpu");
      setWebGpuStatus(`Loaded ${selectedWebGpuModel} locally in GPU VRAM.`);
    } catch (err) {
      setWebGpuStatus(err instanceof Error ? err.message : "WebGPU init failed");
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    setUploadError("");
    for (const file of Array.from(fileList)) {
      const check = validateUploadMetadata(file.name, file.size);
      if (!check.ok) {
        setUploadError(check.reason);
        continue;
      }
      try {
        const res = await ingestFileWithOcr({
          file,
          enableVectors: true,
          onProgress: setOcrProgress,
        });
        const stampedChunks = res.chunks.map((c) => ({ ...c, collection: ragCollection }));
        const dedup = deduplicateAndVersionChunks(allOcrChunks, stampedChunks);
        if (dedup.duplicateSkipped) {
          setUploadError(`Skipped duplicate content already indexed for ${file.name}.`);
          continue;
        }
        const versionedChunks = stampedChunks.map((c) => ({ ...c, version: dedup.assignedVersion }));
        await saveOcrDocument(res.doc, versionedChunks);
        void fetch("/api/rag", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "ingest",
            filename: file.name,
            collection: ragCollection,
            sizeBytes: file.size,
            pages: res.chunks.map((c) => ({ page: c.page, text: c.text })),
          }),
        }).catch(() => undefined);
        await refreshOcrStore();
        setOcrProgress(null);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : `OCR failed for ${file.name}`);
      }
    }
  };

  const handleDeleteOcrDoc = async (docId: string) => {
    await deleteOcrDocument(docId);
    void fetch(`/api/rag?docId=${encodeURIComponent(docId)}`, { method: "DELETE" }).catch(() => undefined);
    await refreshOcrStore();
  };

  const handleRagSearch = () => {
    if (!ragSearchQuery.trim()) return;
    const hits = hybridSearchCorpus({
      query: ragSearchQuery,
      chunks: staticCorpus,
      ocrChunks: allOcrChunks,
      collectionFilter: ragCollection === "all" ? undefined : ragCollection,
      topK: 8,
    });
    setRagSearchResults(hits);
  };

  const handleExportRagJson = () => {
    const json = exportOcrChunksAsJson(allOcrChunks, ragCollection === "all" ? undefined : ragCollection);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sarisagpt-rag-${ragCollection}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const speakReply = useCallback(
    async (text: string) => {
      await speakWithJarvisVoice({
        text,
        profile: voiceProfile,
        useKokoroNeural,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onStatus: setKokoroStatus,
      });
    },
    [voiceProfile, useKokoroNeural],
  );

  const toggleMic = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;
    if (!SpeechRec) return;
    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (ev) => {
      let transcript = "";
      for (let i = 0; i < ev.results.length; i++) {
        transcript += ev.results[i][0].transcript;
      }
      setInput(transcript);
    };
    rec.onend = () => setIsListening(false);
    rec.onerror = () => setIsListening(false);
    recognitionRef.current = rec;
    playJarvisHudCue("listen");
    rec.start();
    setIsListening(true);
  };

  const sendMessage = async (
    overridePrompt?: string,
    overrideMode?: SarisaMode,
    overrideRouting?: CoreRoutingMode,
  ) => {
    const promptText = (overridePrompt ?? input).trim();
    if (!promptText || isSending) return;

    const activeMode = overrideMode ?? mode;
    const activeRouting = overrideRouting ?? routingMode;
    if (!overridePrompt) setInput("");

    if (voiceProfile.jarvisFilter) playJarvisHudCue("tool");

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: promptText,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setIsSending(true);

    try {
      const planned = selectToolsForPrompt(promptText, activeMode, allOcrChunks);
      const preToolResults = planned.map((t) =>
        executeRoboticsTool(t.name, t.args, { ocrChunks: allOcrChunks }),
      );

      if (/(vtol)/i.test(promptText)) setBayVehicle("vtol");
      else if (/(fixed.?wing)/i.test(promptText)) setBayVehicle("fixed_wing");
      else if (/(interceptor)/i.test(promptText)) setBayVehicle("interceptor");
      else if (/(amr|rover|slam|nav2)/i.test(promptText)) setBayVehicle("amr");
      else setBayVehicle("multirotor");

      if (backend === "webgpu" && webGpuLoadedId) {
        const res = await generateWithWebGpuEngine({
          modelId: webGpuLoadedId,
          messages: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          mode: activeMode,
          preToolResults,
          ocrChunks: allOcrChunks,
          onLoadProgress: (text, pct) => {
            setWebGpuLoadPct(pct);
            setWebGpuStatus(text);
          },
          onToken: () => {},
        });
        const botMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: "assistant",
          modelLabel: `WebGPU (${webGpuLoadedId})`,
          content: res.reply,
          toolResults: res.toolResults,
        };
        setMessages((prev) => [...prev, botMsg]);
        if (autoSpeak) void speakReply(res.reply);
      } else {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: nextHistory.slice(-10).map((m) => ({ role: m.role, content: m.content })),
            mode: activeMode,
            routingMode: activeRouting,
            pinnedModel: activeProject?.pinnedModel ?? undefined,
            provider: backend === "instant" ? "auto" : cloudProvider,
            model: backend === "cloud" ? cloudModel : undefined,
            apiKey: backend === "cloud" && apiKey.trim() ? apiKey.trim() : undefined,
            allowRestricted,
            ocrChunks: allOcrChunks.slice(0, 40),
            stream: true,
          }),
        });

        const ctype = res.headers.get("content-type") || "";
        if (ctype.includes("text/event-stream") && res.body) {
          const msgId = `a-${Date.now()}`;
          let streamedText = "";
          let donePayload: {
            reply?: string;
            modelUsed?: string;
            routingDecision?: CoreRoutingDecision;
            reasoningTrace?: ObservableStepSummary[];
            toolResults?: ToolExecutionResult[];
            citations?: RankedSearchResult[];
          } = {};
          setMessages((prev) => [
            ...prev,
            {
              id: msgId,
              role: "assistant",
              modelLabel: "Sarisa Core Streaming...",
              content: "",
              toolResults: preToolResults,
            },
          ]);

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let currentEvent = "message";

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const rawLine of lines) {
              const line = rawLine.trimEnd();
              if (line.startsWith("event:")) {
                currentEvent = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                const jsonStr = line.slice(5).trim();
                if (!jsonStr) continue;
                try {
                  const evt = JSON.parse(jsonStr) as Record<string, unknown>;
                  if (currentEvent === "meta") {
                    setMessages((prev) =>
                      prev.map((m) =>
                        m.id === msgId
                          ? {
                              ...m,
                              modelLabel: String(evt.modelUsed || m.modelLabel),
                              routingDecision: (evt.routingDecision as CoreRoutingDecision) ?? m.routingDecision,
                              toolResults: (evt.toolResults as ToolExecutionResult[]) ?? m.toolResults,
                            }
                          : m,
                      ),
                    );
                  } else if (currentEvent === "token") {
                    streamedText += String(evt.delta || "");
                    setMessages((prev) =>
                      prev.map((m) => (m.id === msgId ? { ...m, content: streamedText } : m)),
                    );
                  } else if (currentEvent === "done") {
                    donePayload = evt as typeof donePayload;
                  }
                } catch {
                  continue;
                }
              }
            }
          }

          const finalText =
            donePayload.reply ||
            streamedText ||
            synthesizeZeroWaitReply({ query: promptText, mode: activeMode, toolResults: preToolResults }).reply;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    modelLabel: donePayload.modelUsed || m.modelLabel || "Sarisa Core",
                    content: finalText,
                    routingDecision: donePayload.routingDecision ?? m.routingDecision,
                    reasoningTrace: donePayload.reasoningTrace ?? m.reasoningTrace,
                    toolResults: donePayload.toolResults || m.toolResults || preToolResults,
                    citations: donePayload.citations ?? m.citations,
                  }
                : m,
            ),
          );
          if (autoSpeak) void speakReply(finalText);
        } else {
          const data = (await res.json()) as {
            reply?: string;
            modelUsed?: string;
            routingDecision?: CoreRoutingDecision;
            reasoningTrace?: ObservableStepSummary[];
            toolResults?: ToolExecutionResult[];
            citations?: RankedSearchResult[];
          };

          const finalText =
            data.reply ||
            synthesizeZeroWaitReply({ query: promptText, mode: activeMode, toolResults: preToolResults }).reply;
          const botMsg: ChatMessage = {
            id: `a-${Date.now()}`,
            role: "assistant",
            modelLabel: data.modelUsed || "Sarisa Core Deterministic",
            content: finalText,
            routingDecision: data.routingDecision,
            reasoningTrace: data.reasoningTrace,
            toolResults: data.toolResults || preToolResults,
            citations: data.citations,
          };
          setMessages((prev) => [...prev, botMsg]);
          if (autoSpeak) void speakReply(finalText);
        }
      }
    } catch {
      const planned = selectToolsForPrompt(promptText, activeMode, allOcrChunks);
      const toolResults = planned.map((t) => executeRoboticsTool(t.name, t.args, { ocrChunks: allOcrChunks }));
      const synth = synthesizeZeroWaitReply({ query: promptText, mode: activeMode, toolResults });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          modelLabel: "SARISAGPT Offline Fallback",
          content: synth.reply,
          toolResults,
          citations: synth.citations,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface-strong)] p-3.5 flex flex-col transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-1.5 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-cyan-400 to-amber-400 flex items-center justify-center text-slate-950 font-bold text-sm">
              S
            </div>
            <div>
              <div className="font-display text-sm font-bold tracking-tight">SARISAGPT</div>
              <div className="text-[10px] font-mono text-[var(--text-muted)]">v2.0 Research Lab</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 text-[var(--text-muted)]"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="mt-3 flex-1 space-y-0.5 overflow-y-auto pr-1" aria-label="Laboratory workspaces">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileNavOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-cyan-500/15 text-[var(--accent-cyan)] border border-cyan-500/30"
                    : "text-[var(--text-muted)] hover:bg-slate-500/10 hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-3 border-t border-[var(--border-subtle)] pt-3 space-y-2 text-[11px]">
          <div className="flex items-center justify-between px-1">
            <span className="text-[var(--text-muted)]">Lab Theme</span>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="sr-panel inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5" />}
              {darkMode ? "Light" : "Dark"}
            </button>
          </div>
          <div className="px-1 font-mono text-[10px] text-[var(--text-muted)]">
            {pythonConnected ? "Python SymPy/SciPy: ONLINE" : "Amplify Serverless + WebGPU"}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 backdrop-blur-xl">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-lg p-1.5 sr-panel-strong"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="font-display text-sm font-semibold">
              {NAV_ITEMS.find((i) => i.id === section)?.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href="/cloud.html"
              className="sr-panel-strong inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] hover:border-cyan-500/40"
            >
              Cloud Saves &amp; Templates
            </a>
            <a
              href="https://sarisarobotics.pages.dev"
              target="_blank"
              rel="noreferrer"
              className="sr-panel-strong inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] hover:border-cyan-500/40"
            >
              SARISA Hub <ExternalLink className="h-3 w-3" />
            </a>
            {section === "chat" && (
              <button
                type="button"
                onClick={() => setShowTelemetryDrawer((v) => !v)}
                className="sr-panel-strong rounded-lg px-2.5 py-1 text-[11px]"
              >
                {showTelemetryDrawer ? "Hide Voice & 3D Bay" : "Show Voice & 3D Bay"}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-5 max-w-[1460px] w-full mx-auto">
          {section === "home" && (
            <HomePanel
              onNavigate={setSection}
              pythonConnected={pythonConnected}
              onLaunchFlagshipChat={() => {
                setSection("chat");
                void sendMessage(QUICK_PROMPTS[0].prompt, "sarisa-uav", "robotics_lab");
              }}
            />
          )}

          {section === "research" && <DeepResearchPanel />}
          {section === "code" && <CodingWorkspacePanel />}
          {section === "math" && <MathematicsPanel />}
          {section === "physics" && <PhysicsPanel />}
          {section === "robotics" && <RoboticsEkfLabPanel />}
          {section === "experiments" && <SarisaBenchExperimentsPanel />}
          {section === "projects" && <ProjectsPanel />}
          {section === "models" && <ModelsManagementPanel />}
          {section === "analytics" && <UsageCostAnalyticsPanel />}
          {section === "settings" && (
            <SettingsPanel
              provider={cloudProvider}
              setProvider={setCloudProvider}
              cloudModel={cloudModel}
              setCloudModel={setCloudModel}
              apiKey={apiKey}
              setApiKey={setApiKey}
              allowRestricted={allowRestricted}
              setAllowRestricted={setAllowRestricted}
            />
          )}

          {section === "knowledge" && (
            <div className="space-y-4">
              <div className="sr-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold flex items-center gap-2">
                      <Layers className="h-5 w-5 text-[var(--accent-cyan)]" />
                      Knowledge Base &amp; OCR Hybrid RAG v2
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Client-private PDF.js + Tesseract.js OCR with content-fingerprint deduplication, versioning, collection filtering, and prompt-injection guards.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={ragCollection}
                      onChange={(e) => setRagCollection(e.target.value)}
                      className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <option value="default">Collection: default</option>
                      <option value="uav">Collection: uav</option>
                      <option value="amr">Collection: amr</option>
                      <option value="manipulator">Collection: manipulator</option>
                      <option value="research">Collection: research</option>
                      <option value="all">All Collections</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleExportRagJson}
                      className="sr-panel-strong inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" /> Export JSON
                    </button>
                  </div>
                </div>

                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border border-dashed border-cyan-500/40 bg-cyan-500/5 p-6 text-center hover:bg-cyan-500/10"
                >
                  <Upload className="mx-auto h-6 w-6 text-[var(--accent-cyan)]" />
                  <p className="mt-2 text-xs font-medium">
                    Drop or click to OCR &amp; index PDF datasheets, URDF/YAML/Python files, or diagrams (max 25 MB)
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleUploadFiles(e.target.files)}
                  />
                </div>

                {ocrProgress && (
                  <div className="rounded-lg bg-cyan-500/10 px-3 py-2 text-xs text-cyan-300">
                    {ocrProgress.stage} · {ocrProgress.progressPct}%
                  </div>
                )}
                {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}

                <div className="flex gap-2">
                  <input
                    value={ragSearchQuery}
                    onChange={(e) => setRagSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleRagSearch()}
                    placeholder="Test Hybrid RRF Search across RoboAtlas + uploaded OCR chunks..."
                    className="sr-panel-strong flex-1 rounded-xl px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleRagSearch}
                    className="rounded-xl bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950"
                  >
                    Query RAG
                  </button>
                </div>

                {ragSearchResults.length > 0 && (
                  <div className="space-y-2">
                    {ragSearchResults.map((hit) => (
                      <div key={hit.id} className="sr-panel-strong rounded-xl p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between font-semibold">
                          <span>{hit.title}</span>
                          <span className="font-mono text-[10px] text-[var(--accent-cyan)]">
                            {hit.matchedBy} · {hit.score}
                          </span>
                        </div>
                        <p className="text-[var(--text-muted)] line-clamp-3">{hit.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Indexed Documents ({ocrDocs.length})
                  </h3>
                  {ocrDocs.map((doc) => (
                    <div key={doc.docId} className="sr-panel-strong rounded-xl p-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                          {doc.filename}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {doc.pageCount} page(s) · {doc.ocrEngine} · {doc.avgConfidence}% conf
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteOcrDoc(doc.docId)}
                        className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                        aria-label={`Delete ${doc.filename}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === "chat" && (
            <div className="grid gap-4 xl:grid-cols-12">
              <div className={`${showTelemetryDrawer ? "xl:col-span-8" : "xl:col-span-12"} flex flex-col gap-3`}>
                {/* Routing & Backend Control Bar */}
                <div className="sr-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={routingMode}
                      onChange={(e) => setRoutingMode(e.target.value as CoreRoutingMode)}
                      className="sr-panel-strong rounded-lg px-2.5 py-1.5 font-medium text-xs"
                      aria-label="Sarisa Core routing mode"
                    >
                      {CORE_ROUTING_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          Mode: {m.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={mode}
                      onChange={(e) => setMode(e.target.value as SarisaMode)}
                      className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-xs"
                      aria-label="Robotics domain specialization"
                    >
                      <option value="all-robotics">Domain: All Robotics</option>
                      <option value="sarisa-uav">Domain: Aerial / UAV</option>
                      <option value="freelance-architect">Domain: Dinesh &amp; Freelance</option>
                      <option value="robogpt-planner">Domain: RoboGPT &amp; Kinematics</option>
                    </select>

                    <select
                      value={backend}
                      onChange={(e) => setBackend(e.target.value as EngineBackend)}
                      className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-xs"
                      aria-label="Execution engine"
                    >
                      <option value="instant">Engine: Sarisa Core Gateway</option>
                      <option value="cloud">Engine: Explicit Cloud LLM</option>
                      <option value="webgpu">Engine: Browser WebGPU ({webGpuLoadedId ? "Ready" : "Load Required"})</option>
                    </select>

                    {projectsList.length > 0 && (
                      <select
                        value={selectedProjectId}
                        onChange={(e) => setSelectedProjectId(e.target.value)}
                        className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-xs"
                        aria-label="Active workspace project"
                      >
                        <option value="">Project: Unassigned</option>
                        {projectsList.map((proj) => (
                          <option key={proj.id} value={proj.id}>
                            {proj.name}{proj.pinnedModel ? ` [Pin: ${proj.pinnedModel.split("/").pop()}]` : ""}
                          </option>
                        ))}
                      </select>
                    )}

                    {activeProject?.pinnedModel && (
                      <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 font-mono text-[10px] text-[var(--accent-cyan)]">
                        Pinned: {activeProject.pinnedModel}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAutoSpeak((s) => !s)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs ${
                      autoSpeak ? "bg-cyan-500/20 text-[var(--accent-cyan)]" : "sr-panel-strong"
                    }`}
                  >
                    {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    Auto-Voice
                  </button>
                </div>

                {/* Quick Laboratory Prompts */}
                <div className="flex flex-wrap gap-2">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp.label}
                      type="button"
                      onClick={() => void sendMessage(qp.prompt, qp.mode, qp.routing)}
                      className="sr-panel rounded-xl px-3 py-1.5 text-[11px] font-medium hover:border-cyan-500/40"
                    >
                      <Sparkles className="mr-1 inline h-3 w-3 text-[var(--accent-cyan)]" />
                      {qp.label}
                    </button>
                  ))}
                </div>

                {/* Message Feed */}
                <div className="sr-panel rounded-2xl p-4 space-y-4 min-h-[420px] max-h-[600px] overflow-y-auto">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3.5 ${
                        m.role === "user"
                          ? "ml-auto max-w-[86%] bg-cyan-500/15 border border-cyan-500/30"
                          : "mr-auto max-w-[94%] sr-panel-strong"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                        <span className="font-semibold">
                          {m.role === "user" ? "Engineer" : m.modelLabel || "SARISAGPT"}
                        </span>
                        <div className="flex items-center gap-2">
                          {m.role === "assistant" && (
                            <>
                              <button
                                type="button"
                                onClick={() => (isSpeaking ? stopSpeaking() : void speakReply(m.content))}
                                className="hover:text-[var(--accent-cyan)]"
                                title="Speak with Jarvis Voice"
                              >
                                {isSpeaking ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(m.content);
                                  setCopiedId(m.id);
                                  setTimeout(() => setCopiedId(null), 1200);
                                }}
                                className="hover:text-[var(--accent-cyan)]"
                                title="Copy message"
                              >
                                {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <MarkdownMessage content={m.content} />

                      {m.reasoningTrace && m.reasoningTrace.length > 0 && (
                        <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenTraceIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-cyan)]"
                          >
                            {openTraceIds[m.id] ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            12-Step Observable Workflow &amp; Mode Trace ({m.routingDecision?.resolvedMode})
                          </button>
                          {openTraceIds[m.id] && (
                            <div className="mt-2 space-y-1 text-[11px]">
                              {m.reasoningTrace.map((st) => (
                                <div key={st.stepNumber} className="flex gap-2 text-[var(--text-muted)]">
                                  <span className="font-mono text-cyan-400">#{st.stepNumber}</span>
                                  <span>
                                    <strong>{st.name}:</strong> {st.summary}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {m.toolResults && m.toolResults.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {m.toolResults.map((tr, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 rounded-md bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-300"
                            >
                              <Wrench className="h-3 w-3" /> {tr.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {isSending && (
                    <div className="sr-panel-strong rounded-2xl p-3 text-xs text-[var(--accent-cyan)]">
                      Executing Sarisa Core routing &amp; domain tools...
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Chat Composer */}
                <div className="sr-panel rounded-2xl p-3 flex flex-col gap-2">
                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSection("knowledge")}
                      className="sr-panel-strong rounded-xl p-2.5 text-[var(--text-muted)] hover:text-[var(--accent-cyan)]"
                      title="Open Knowledge Base & OCR Upload"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleMic}
                      className={`rounded-xl p-2.5 ${
                        isListening ? "bg-rose-500 text-white" : "sr-panel-strong text-[var(--text-muted)]"
                      }`}
                      title="Voice Input (Speech-to-Text)"
                    >
                      {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </button>
                    <textarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void sendMessage();
                        }
                      }}
                      rows={2}
                      placeholder="Ask SarisaGPT about UAV EKF, ROS 2 code, Math/Physics derivations, OCR docs, or Dinesh's stacks..."
                      className="sr-panel-strong flex-1 resize-none rounded-xl px-3.5 py-2 text-sm outline-none focus:border-cyan-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => void sendMessage()}
                      disabled={isSending || !input.trim()}
                      className="rounded-xl bg-[var(--accent-cyan)] px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Jarvis Voice Studio + 3D Telemetry + WebGPU Quick Controls */}
              {showTelemetryDrawer && (
                <div className="xl:col-span-4 space-y-4">
                  <div className="sr-panel rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold">Jarvis Voice Studio</h3>
                      <button
                        type="button"
                        onClick={() => setUseKokoroNeural((v) => !v)}
                        className="font-mono text-[10px] text-[var(--accent-cyan)] hover:underline"
                      >
                        {useKokoroNeural ? (kokoroReady ? "Kokoro-82M ON" : "Kokoro Neural") : "Web Speech"}
                      </button>
                    </div>
                    <JarvisOrb
                      speaking={isSpeaking}
                      listening={isListening}
                      activeLabel={voiceProfile.label}
                    />
                    <div className="grid gap-2 text-xs">
                      <select
                        value={voiceProfile.id}
                        onChange={(e) => {
                          const found = JARVIS_VOICE_PRESETS.find((v) => v.id === e.target.value);
                          if (found) setVoiceProfile(found);
                        }}
                        className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        {JARVIS_VOICE_PRESETS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void speakReply("Sarisa Robotics flight systems online.")}
                          className="sr-panel-strong flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium inline-flex items-center justify-center gap-1"
                        >
                          <Play className="h-3 w-3" /> Test Voice
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await preloadKokoroNeuralTts(setKokoroStatus);
                            setKokoroReady(true);
                          }}
                          className="sr-panel-strong flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium"
                        >
                          Preload Kokoro-82M
                        </button>
                      </div>
                      {kokoroStatus && <p className="text-[10px] text-[var(--text-muted)]">{kokoroStatus}</p>}
                      <div className="border-t border-[var(--border-subtle)] pt-2">
                        <LocalDictation
                          disabled={isSending}
                          onText={(spoken) => setInput((prev) => (prev ? `${prev} ${spoken}` : spoken))}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="sr-panel rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-display font-bold">Browser WebGPU Local Engine</span>
                      <span className="font-mono text-[10px] text-[var(--accent-cyan)]">
                        {webGpuReady.supported
                          ? webGpuReady.supportsF16
                            ? "WebGPU + f16 OK"
                            : "WebGPU (No f16 · Use SmolLM2)"
                          : "No WebGPU"}
                      </span>
                    </div>
                    <select
                      value={selectedWebGpuModel}
                      onChange={(e) => setSelectedWebGpuModel(e.target.value)}
                      className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      {WEBGPU_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.params})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!webGpuReady.supported}
                      onClick={() => void handleLoadWebGpu()}
                      className="w-full rounded-lg bg-[var(--accent-cyan)] px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-40"
                    >
                      {webGpuLoadedId === selectedWebGpuModel
                        ? "WebGPU Active"
                        : webGpuLoadPct > 0 && webGpuLoadPct < 100
                          ? `Loading ${webGpuLoadPct}%...`
                          : "Load Local WebGPU Model"}
                    </button>
                    <p className="text-[10px] text-[var(--text-muted)]">{webGpuStatus}</p>
                  </div>

                  <div className="sr-panel rounded-2xl p-3">
                    <TelemetryBay3D vehicle={bayVehicle} />
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
