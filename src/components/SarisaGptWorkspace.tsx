"use client";

import { Desk, type Input } from "./Desk";
import { Projects, guest, useSaved, type Project } from "./Projects";
import { answer, interrupt, say } from "@/lib/pilot";
import Study from "./Study";
import ArmLab from "./ArmLab";
import {
  PanelLeft,
  Plus,
  ArrowUp,
  ArrowUpRight,
  Brain,
  Box,
  Orbit,
  Search as Find,
  Trash2 as RemoveChat,
  SlidersHorizontal,
} from "lucide-react";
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
  onresult:
    | ((ev: {
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >;
      }) => void)
    | null;
  onerror: ((ev?: { error?: string }) => void) | null;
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
    prompt:
      "Summarize Sarisa Sai Dinesh's robotics projects, SARISA UAS autonomy stacks, and freelance packages.",
  },
  {
    label: "AMRs & Nav2 ROS 2",
    mode: "all-robotics",
    routing: "robotics_lab",
    prompt:
      "Recommend the best AMR SLAM + Nav2 + Jetson Orin ROS 2 stack and verify kinematics & safety checks.",
  },
  {
    label: "6-DOF Manipulator IK",
    mode: "robogpt-planner",
    routing: "mathematics",
    prompt:
      "Derive forward kinematics and Jacobian singularity conditions for a planar/6-DOF robotic manipulator.",
  },
];

export default function SarisaGptWorkspace() {
  const [project, choose] = useState(guest);
  const [rev, reset] = useState(0);
  function open(p: Project) {
    history.replaceState(null, "", p.id ? "#desk" : "#projects");
    choose(p);
    reset((n) => n + 1);
  }
  return <Workspace key={rev} active={project} open={open} />;
}
function Workspace({
  active,
  open,
}: {
  active: Project;
  open: (p: Project) => void;
}) {
  const scope = active.id;
  const [library, browse] = useState(true);
  const [linked, map] = useSaved<Input | null>(scope, "linked", null);
  const [draft, edit] = useState("");
  const [notice, notify] = useState("");
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (
        scope &&
        e.key === "sarisa.workspace.projects" &&
        !JSON.parse(e.newValue || "[]").some((p: Project) => p.id === scope)
      ) {
        location.replace("/#projects");
        location.reload();
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [scope]);
  const [voiceIssue, issue] = useState("");

  useEffect(() => {
    const navigate = () => {
      if (location.hash === "#projects") setSection("projects");
      if (["#desk", "#study", "#voice"].includes(location.hash)) {
        browse(location.hash !== "#study");
        setSection("research");
      }
      if (location.hash === "#arm") setSection("robotics");
    };
    navigate();
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const [section, setSection] = useState<LabSection>("chat");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const pythonConnected = false;

  // Chat & Sarisa Core routing state
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [collapsed, collapse] = useState(false);
  const [drone, setDrone] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [recent, setRecent] = useState<
    { id: string; messages: ChatMessage[] }[]
  >([]);
  const [storageWarning, warn] = useState(false);
  useEffect(() => {
    try {
      if (scope)
        setRecent(
          JSON.parse(
            localStorage.getItem("sarisa." + scope + ".recent") || "[]",
          ),
        );
    } catch {
      warn(true);
    }
  }, [scope]);
  function remember(next: typeof recent) {
    setRecent(next);
    try {
      if (scope)
        localStorage.setItem(
          "sarisa." + scope + ".recent",
          JSON.stringify(next),
        );
    } catch {
      warn(true);
    }
  }
  useEffect(() => {
    if (messages.length && !isSending) {
      const id = messages[0].id;
      const next = [
        { id, messages },
        ...recent.filter((r) => r.id !== id),
      ].slice(0, 20);
      remember(next);
    }
    // Only update the archive when a conversation changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, isSending]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<SarisaMode>("all-robotics");
  const [routingMode, setRoutingMode] = useState<CoreRoutingMode>("auto");
  const [language, languageChange] = useSaved(scope, "language", "en-US");
  const [backend, setBackend] = useState<EngineBackend>("instant");
  const [openTraceIds, setOpenTraceIds] = useState<Record<string, boolean>>({});
  const [showTelemetryDrawer, setShowTelemetryDrawer] = useState(false);

  // Cloud & WebGPU state
  const [cloudProvider, setCloudProvider] = useState<
    "auto" | "openrouter" | "huggingface" | "groq" | "custom"
  >("auto");
  const [cloudModel, setCloudModel] = useState("Qwen/Qwen4-35B-A3B");
  const [apiKey, setApiKey] = useState("");
  const [allowRestricted, setAllowRestricted] = useState(false);

  const [webGpuReady, setWebGpuReady] = useState<{
    supported: boolean;
    adapterName: string;
    supportsF16?: boolean;
  }>({
    supported: false,
    adapterName: "Checking WebGPU...",
    supportsF16: false,
  });
  const [selectedWebGpuModel, setSelectedWebGpuModel] = useState(
    WEBGPU_MODELS[4].id,
  );
  const [webGpuLoadedId, setWebGpuLoadedId] = useState<string | null>(null);
  const [webGpuLoadPct, setWebGpuLoadPct] = useState(0);
  const [webGpuStatus, setWebGpuStatus] = useState(
    "Idle (Load local WebGPU weights on demand)",
  );

  // Sarisa voice Studio & STT
  const [voiceProfile, setVoiceProfile] = useState<JarvisVoiceProfile>(
    JARVIS_VOICE_PRESETS[0],
  );
  const [useKokoroNeural, setUseKokoroNeural] = useState(false);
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
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(
    null,
  );
  const [ragSearchQuery, setRagSearchQuery] = useState("");
  const [ragSearchResults, setRagSearchResults] = useState<
    RankedSearchResult[]
  >([]);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Telemetry & Projects state
  const [bayVehicle, setBayVehicle] = useState<BayVehicleMode>("multirotor");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const staticCorpus = useMemo(() => getStaticKnowledgeCorpus(), []);
  const landing =
    section === "chat" &&
    messages.length === 0 &&
    !advanced &&
    !showTelemetryDrawer;
  function openChat(history: ChatMessage[] = []) {
    if (isSending) return;
    setSection("chat");
    setInput("");
    setMessages(history);
    setShowTelemetryDrawer(false);
    setAdvanced(false);
    setMobileNavOpen(false);
    if (!history.length) setRoutingMode("auto");
  }
  // Theme sync
  useEffect(() => {
    const html = document.documentElement;
    if (darkMode) html.classList.add("dark");
    else html.classList.remove("dark");
  }, [darkMode]);

  const refreshOcrStore = useCallback(async () => {
    if (!scope) return;
    const store = await loadAllOcrRecords(scope).catch(() => ({
      documents: [],
      chunks: [],
    }));
    setOcrDocs(store.documents);
    setAllOcrChunks(store.chunks);
  }, [scope]);

  // Initial capability & project probe
  useEffect(() => {
    void detectWebGpuSupport().then(setWebGpuReady);
    void refreshOcrStore();
    const fail = () => warn(true);
    window.addEventListener("sarisa-storage-error", fail);
    return () => window.removeEventListener("sarisa-storage-error", fail);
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
      setWebGpuStatus(
        err instanceof Error ? err.message : "WebGPU init failed",
      );
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    setUploadError("");
    let indexed = allOcrChunks;
    for (const file of Array.from(fileList)) {
      const check = validateUploadMetadata(file.name, file.size);
      if (!check.ok) {
        setUploadError(check.reason);
        continue;
      }
      try {
        const res = await ingestFileWithOcr({
          file,
          languages:
            language === "te-IN"
              ? "tel+eng"
              : language === "hi-IN"
                ? "hin+eng"
                : "eng",
          enableVectors: false,
          onProgress: setOcrProgress,
        });
        if (res.doc.ocrEngine.includes("No text"))
          setUploadError(res.doc.filename + " · " + res.doc.ocrEngine);
        const stampedChunks = res.chunks.map((c) => ({
          ...c,
          collection: ragCollection === "all" ? "default" : ragCollection,
        }));
        const dedup = deduplicateAndVersionChunks(indexed, stampedChunks);
        if (dedup.duplicateSkipped) {
          setOcrProgress(null);
          setUploadError(
            `Skipped duplicate content already indexed for ${file.name}.`,
          );
          continue;
        }
        const versionedChunks = stampedChunks.map((c) => ({
          ...c,
          version: dedup.assignedVersion,
        }));
        if (scope) await saveOcrDocument(res.doc, versionedChunks, scope);
        else {
          setOcrDocs((d) => [...d, res.doc]);
          setAllOcrChunks(dedup.merged);
        }
        indexed = dedup.merged;
        await refreshOcrStore();
        setOcrProgress(null);
      } catch (err) {
        setOcrProgress(null);
        setUploadError(
          err instanceof Error ? err.message : `OCR failed for ${file.name}`,
        );
      }
    }
  };

  const handleDeleteOcrDoc = async (docId: string) => {
    setRagSearchResults([]);
    if (!scope) {
      setOcrDocs((d) => d.filter((c) => c.docId !== docId));
      setAllOcrChunks((c) => c.filter((x) => x.docId !== docId));
      return;
    }
    await deleteOcrDocument(docId, scope);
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
    const json = exportOcrChunksAsJson(
      allOcrChunks,
      ragCollection === "all" ? undefined : ragCollection,
    );
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sarisa-rag-${ragCollection}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const speakReply = useCallback(
    async (text: string) => {
      if (!useKokoroNeural || !language.startsWith("en")) {
        setIsSpeaking(true);
        await say(text, language, (s) => {
          setKokoroStatus(s);
          if (s === "Finished" || s.includes("unavailable"))
            setIsSpeaking(false);
        });
        return;
      }
      await speakWithJarvisVoice({
        text,
        profile: voiceProfile,
        useKokoroNeural,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onStatus: setKokoroStatus,
      });
    },
    [voiceProfile, useKokoroNeural, language],
  );

  useEffect(() => {
    const stop = () => {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      }
      stopSpeaking();
      interrupt();
      setIsSpeaking(false);
      setIsListening(false);
    };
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
  }, [section, library, language]);
  const toggleMic = () => {
    issue("");
    interrupt();
    stopSpeaking();
    setIsSpeaking(false);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstance;
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert(
        "Dictation is unavailable in this browser. You can type your question.",
      );
      return;
    }
    if (routingMode === "local_private") {
      issue(
        "Browser dictation may use external services. Private mode keeps typing available.",
      );
      return;
    }
    if (
      !confirm(
        "Your browser may send audio to its speech provider. Allow dictation for this message? Review the transcript before sending.",
      )
    )
      return;
    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = language;
    rec.onresult = (ev) => {
      let transcript = "";
      for (let i = 0; i < ev.results.length; i++) {
        transcript += ev.results[i][0].transcript;
      }
      if (rec !== recognitionRef.current || !transcript.trim()) return;
      if (section === "research") edit(transcript);
      else setInput(transcript);
    };
    rec.onend = () => {
      if (rec === recognitionRef.current) {
        setIsListening(false);
        recognitionRef.current = null;
      }
    };
    rec.onerror = (ev) => {
      issue(
        "Dictation unavailable · " +
          (ev?.error || "microphone error") +
          ". Edit the text or try again.",
      );
      setIsListening(false);
    };
    recognitionRef.current = rec;
    playJarvisHudCue("listen");
    try {
      rec.start();
      setIsListening(true);
    } catch {
      issue("Could not start dictation. Use editable text.");
    }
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
    const localOnly =
      backend === "webgpu" ||
      (backend !== "instant" && activeRouting === "local_private");
    if (
      backend === "cloud" &&
      ["127.0.0.1", "localhost"].includes(location.hostname)
    ) {
      alert("Cloud chat is disabled in this preview.");
      return;
    }
    if (localOnly && !webGpuLoadedId) {
      setAdvanced(true);
      setShowTelemetryDrawer(true);
      setWebGpuStatus(
        "Load a local model to continue. Your message was not sent.",
      );
      if (overridePrompt) setInput(overridePrompt);
      return;
    }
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

    const scoped = allOcrChunks.filter(
      (c) =>
        ragCollection === "all" ||
        (c.collection || "default") === ragCollection,
    );
    const relevant = new Set(
      hybridSearchCorpus({
        query: promptText,
        chunks: [],
        ocrChunks: scoped,
        topK: 8,
      }).map((h) => h.id),
    );
    try {
      const planned = selectToolsForPrompt(promptText, activeMode, scoped);
      const preToolResults = planned.map((t) =>
        executeRoboticsTool(t.name, t.args, { ocrChunks: scoped }),
      );

      if (/(vtol)/i.test(promptText)) setBayVehicle("vtol");
      else if (/(fixed.?wing)/i.test(promptText)) setBayVehicle("fixed_wing");
      else if (/(interceptor)/i.test(promptText)) setBayVehicle("interceptor");
      else if (/(amr|rover|slam|nav2)/i.test(promptText)) setBayVehicle("amr");
      else setBayVehicle("multirotor");

      if (localOnly && webGpuLoadedId) {
        const res = await generateWithWebGpuEngine({
          modelId: webGpuLoadedId,
          messages: nextHistory
            .slice(-6)
            .map((m) => ({ role: m.role, content: m.content })),
          mode: activeMode,
          preToolResults,
          ocrChunks: scoped,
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
      } else if (backend === "instant") {
        const synth = synthesizeZeroWaitReply({
          query: promptText,
          mode: activeMode,
          toolResults: preToolResults,
        });
        if (
          /(GPS.*noise|GPS.*ఎంత|GPS.*विचलन|టార్క్|समीकरण|మీటర్లు)/i.test(
            promptText,
          ) &&
          /(telugu|hindi|[\u0c00-\u0c7f\u0900-\u097f])/i.test(promptText)
        ) {
          const pilot = answer(promptText, language, [], 2, 0.4);
          synth.reply =
            pilot.text +
            "\n\n*Local example · confirm assumptions in Research → Voice.*";
          synth.citations = [];
          languageChange(pilot.lang);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: "a-" + Date.now(),
            role: "assistant",
            modelLabel: "Sarisa · Local tools",
            content: synth.reply,
            toolResults: preToolResults,
            citations: synth.citations,
          },
        ]);
        if (autoSpeak) void speakReply(synth.reply);
      } else {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: nextHistory
              .slice(-10)
              .map((m) => ({ role: m.role, content: m.content })),
            mode: activeMode,
            routingMode: activeRouting,
            provider: cloudProvider,
            model: backend === "cloud" ? cloudModel : undefined,
            apiKey:
              backend === "cloud" && apiKey.trim() ? apiKey.trim() : undefined,
            allowRestricted,
            ocrChunks: scoped.filter((chunk) => relevant.has(chunk.id)),stream:true,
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
      const planned = selectToolsForPrompt(promptText, activeMode, scoped);
      const toolResults = planned.map((t) =>
        executeRoboticsTool(t.name, t.args, { ocrChunks: scoped }),
      );
      const synth = synthesizeZeroWaitReply({
        query: promptText,
        mode: activeMode,
        toolResults,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          modelLabel: "Sarisa Offline Fallback",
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
        className={`rail ${collapsed ? "lg:hidden" : ""} fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface-strong)] p-3.5 flex flex-col transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="word">
          <span className="atom" />
          Sarisa
          <button
            className="hidden lg:block ml-auto"
            aria-label="Collapse navigation"
            onClick={() => collapse(true)}
          >
            <PanelLeft size={19} />
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 text-[var(--text-muted)]"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button className="new" disabled={isSending} onClick={() => openChat()}>
          <Plus size={19} />
          New chat
        </button>
        <nav
          className="mt-3 flex-1 space-y-0.5 overflow-y-auto pr-1"
          aria-label="Laboratory workspaces"
        >
          {["chat", "research", "code", "robotics", "experiments", "projects"]
            .map((id) => NAV_ITEMS.find((n) => n.id === id)!)
            .map((item) => {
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
                  <span>
                    {
                      (
                        {
                          chat: "Chats",
                          research: "Research",
                          code: "Code",
                          robotics: "Robotics",
                          experiments: "Lab",
                          projects: "Projects",
                        } as Record<string, string>
                      )[item.id]
                    }
                  </span>
                </button>
              );
            })}
          <details>
            <summary>
              <SlidersHorizontal size={16} />
              More tools
              <ChevronDown size={15} />
            </summary>
            {NAV_ITEMS.filter(
              (n) =>
                ![
                  "chat",
                  "research",
                  "code",
                  "robotics",
                  "experiments",
                  "projects",
                ].includes(n.id),
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => {
                  setSection(id);
                  setMobileNavOpen(false);
                }}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </details>
          <div className="recent">
            <h3>Recent chats</h3>
            {!recent.length && <p>New conversations appear here</p>}
            {storageWarning && <p>Browser storage unavailable</p>}
            {recent.map((r) => (
              <div className="flex items-center" key={r.id}>
                <button
                  disabled={isSending}
                  onClick={() => openChat(r.messages)}
                  className="truncate flex-1 text-left"
                >
                  {r.messages[0].content}
                </button>
                <button
                  disabled={isSending}
                  aria-label="Delete chat"
                  onClick={() => {
                    remember(recent.filter((x) => x.id !== r.id));
                    if (messages[0]?.id === r.id) openChat();
                  }}
                >
                  <RemoveChat size={14} />
                </button>
              </div>
            ))}
          </div>
        </nav>

        <div className="mt-3 border-t border-[var(--border-subtle)] pt-3 space-y-2 text-[11px]">
          <div className="flex items-center justify-between px-1">
            <span className="text-[var(--text-muted)]">Lab Theme</span>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="sr-panel inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs"
            >
              {darkMode ? (
                <Sun className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
              {darkMode ? "Light" : "Dark"}
            </button>
          </div>
          <button
            className="profile"
            onClick={() => {
              setSection("settings");
              setMobileNavOpen(false);
            }}
          >
            <b>SG</b>
            <span>
              Sarisa<small>Personal workspace</small>
            </span>
            <Settings2 size={17} />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 backdrop-blur-xl">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                window.innerWidth >= 1024
                  ? collapse(false)
                  : setMobileNavOpen(true)
              }
              className={collapsed ? "p-1.5" : "lg:hidden p-1.5"}
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              className="flex items-center gap-2 text-sm font-medium"
              onClick={() => setSection("projects")}
            >
              <Layers size={18} />{" "}
              {scope
                ? active.name
                : section === "chat"
                  ? "Guest workspace"
                  : NAV_ITEMS.find((i) => i.id === section)?.label}
              <ChevronDown size={15} />
            </button>
          </div>
          {landing ? (
            <div className="flex items-center gap-3 text-xs">
              <span className="text-[var(--text-muted)]">
                {pythonConnected ? "Python online" : "Sarisa Core"}
              </span>
              <button
                title="Chat controls and voice studio"
                onClick={() => {
                  setAdvanced(true);
                  setShowTelemetryDrawer(true);
                }}
              >
                <SlidersHorizontal size={17} />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <a
                href="/cloud.html"
                onClick={(e) => {
                  if (["127.0.0.1", "localhost"].includes(location.hostname)) {
                    e.preventDefault();
                    alert("Cloud saves are disabled in the local preview.");
                  }
                }}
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
                  {showTelemetryDrawer
                    ? "Hide Voice & 3D Bay"
                    : "Show Voice & 3D Bay"}
                </button>
              )}
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-5 max-w-[1460px] w-full mx-auto">
          {notice && (
            <button
              className="banner"
              onClick={() => {
                setSection("research");
                browse(false);
                notify("");
              }}
            >
              {notice} →
            </button>
          )}
          {voiceIssue && (
            <button role="alert" className="banner" onClick={() => issue("")}>
              {voiceIssue} ×
            </button>
          )}
          {section === "home" && (
            <HomePanel
              onNavigate={setSection}
              pythonConnected={pythonConnected}
              onLaunchFlagshipChat={() => {
                setSection("chat");
                void sendMessage(
                  QUICK_PROMPTS[0].prompt,
                  "sarisa-uav",
                  "robotics_lab",
                );
              }}
            />
          )}

          <div hidden={section !== "research"}>
            <div className="research-switch">
              <button aria-pressed={library} onClick={() => browse(true)}>
                Library & voice
              </button>
              <button aria-pressed={!library} onClick={() => browse(false)}>
                Landing study
              </button>
            </div>
            {uploadError && <p role="alert">{uploadError}</p>}
            {ocrProgress && <p>{ocrProgress.stage}</p>}
            <div hidden={!library}>
              <Desk
                visible={library && section === "research"}
                scope={scope}
                language={language}
                change={languageChange}
                mic={toggleMic}
                listening={isListening}
                draft={draft}
                edit={edit}
                chunks={allOcrChunks}
                upload={handleUploadFiles}
                linked={linked}
                map={map}
                study={() => browse(false)}
                privateMode={routingMode === "local_private"}
              />
            </div>
            <div hidden={library}>
              <Study
                key={JSON.stringify(linked)}
                scope={scope}
                linked={linked}
                notify={notify}
                chunks={allOcrChunks.filter(
                  (c) =>
                    ragCollection === "all" ||
                    (c.collection || "default") === ragCollection,
                )}
              />
            </div>
          </div>
          {section === "code" && <CodingWorkspacePanel />}
          {section === "math" && <MathematicsPanel />}
          {section === "physics" && <PhysicsPanel />}
          {section === "robotics" && (
            <>
              <div className="tabs">
                <button aria-pressed={!drone} onClick={() => setDrone(false)}>
                  Robotic arm
                </button>
                <button aria-pressed={drone} onClick={() => setDrone(true)}>
                  Drone EKF
                </button>
              </div>
              {drone ? <RoboticsEkfLabPanel /> : <ArmLab scope={scope} />}
            </>
          )}
          {section === "experiments" && <SarisaBenchExperimentsPanel />}
          {section === "projects" && <Projects active={active} open={open} />}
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
                      Client-private PDF.js + Tesseract.js OCR with
                      content-fingerprint deduplication, versioning, collection
                      filtering, and prompt-injection guards.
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
                      <option value="manipulator">
                        Collection: manipulator
                      </option>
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
                    Drop or click to OCR &amp; index PDF datasheets,
                    URDF/YAML/Python files, or diagrams (max 25 MB)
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
                {uploadError && (
                  <p className="text-xs text-rose-400">{uploadError}</p>
                )}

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
                      <div
                        key={hit.id}
                        className="sr-panel-strong rounded-xl p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{hit.title}</span>
                          <span className="font-mono text-[10px] text-[var(--accent-cyan)]">
                            {hit.matchedBy} · {hit.score}
                          </span>
                        </div>
                        <p className="text-[var(--text-muted)] line-clamp-3">
                          {hit.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Indexed Documents ({ocrDocs.length})
                  </h3>
                  {ocrDocs.map((doc) => (
                    <div
                      key={doc.docId}
                      className="sr-panel-strong rounded-xl p-3 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                          {doc.filename}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {doc.pageCount} page(s) · {doc.ocrEngine} ·{" "}
                          {doc.avgConfidence}% conf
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

          {landing && (
            <div className="welcome">
              <span className="atom" />
              <h1>What are we engineering today?</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
              >
                <textarea
                  aria-label="Message Sarisa"
                  placeholder="Ask a question or upload a project..."
                  rows={3}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      void sendMessage();
                    }
                  }}
                />
                <div className="tools">
                  <label title="Upload to knowledge base">
                    <Paperclip />
                    <input
                      className="sr-only"
                      aria-label="Upload documents"
                      type="file"
                      multiple
                      onChange={(e) => {
                        void handleUploadFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <label>
                    <Orbit />
                    <select
                      aria-label="Intelligence mode"
                      value={routingMode}
                      onChange={(e) =>
                        setRoutingMode(e.target.value as CoreRoutingMode)
                      }
                    >
                      {CORE_ROUTING_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label.split(" (")[0]}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} />
                  </label>
                  <button
                    type="button"
                    onClick={toggleMic}
                    aria-label={
                      isListening ? "Stop voice input" : "Voice input"
                    }
                  >
                    {isListening ? <MicOff /> : <Mic />}
                  </button>
                  <label title="Dictation and scan language">
                    <select
                      aria-label="Dictation and scan language"
                      value={language}
                      onChange={(e) => languageChange(e.target.value)}
                    >
                      <option value="en-US">EN</option>
                      <option value="te-IN">తెలుగు</option>
                      <option value="hi-IN">हिन्दी</option>
                    </select>
                    <ChevronDown size={14} />
                  </label>
                  <button
                    aria-label="Send message"
                    disabled={!input.trim() || isSending || !!ocrProgress}
                  >
                    <ArrowUp />
                  </button>
                </div>
                {uploadError || ocrProgress || ocrDocs.length ? (
                  <button
                    type="button"
                    className="text-xs"
                    onClick={() => setSection("knowledge")}
                  >
                    {uploadError ||
                      (ocrProgress
                        ? "Indexing…"
                        : ocrDocs.length + " indexed documents")}
                  </button>
                ) : null}
              </form>
              <div className="shortcuts">
                <button
                  onClick={() => {
                    setRoutingMode("deep_think");
                    document.querySelector("textarea")?.focus();
                  }}
                >
                  <Brain />
                  Deep thinking
                </button>
                <button
                  onClick={() => {
                    browse(true);
                    setSection("research");
                  }}
                >
                  <Find />
                  Research
                </button>
                <button onClick={() => setSection("robotics")}>
                  <Box />
                  Simulation
                </button>
              </div>
              <button
                className="study-open"
                onClick={() => {
                  browse(false);
                  setSection("research");
                }}
              >
                Open landing study →
              </button>
              <h2>Explore examples</h2>
              <div className="examples">
                {[
                  [
                    "Robotics",
                    "Design and evaluate an EKF for a mobile robot",
                    "robotics_lab",
                  ],
                  [
                    "Mathematics",
                    "Find the gradient of a polynomial function",
                    "mathematics",
                  ],
                  [
                    "Physics",
                    "Calculate the torque on a robotic joint",
                    "physics",
                  ],
                ].map(([title, text, route], i) => (
                  <button
                    key={title}
                    onClick={() => {
                      setInput(
                        [
                          text,
                          text + " f(x,y) = x^2 + 3*x*y + y^2",
                          text + " with a 2 kg load on a horizontal 0.4 m link",
                        ][i],
                      );
                      setRoutingMode(route as CoreRoutingMode);
                      document.querySelector("textarea")?.focus();
                    }}
                  >
                    <span
                      style={{ backgroundImage: "url(/lab/" + i + ".svg)" }}
                    />
                    <ArrowUpRight />
                    <strong>{title}</strong>
                    {text}
                  </button>
                ))}
              </div>
            </div>
          )}
          {section === "chat" && !landing && (
            <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-12">
              <div
                className={`${showTelemetryDrawer ? "xl:col-span-8" : "xl:col-span-12"} conversation min-w-0 flex flex-col gap-3`}
              >
                <details open={advanced || undefined}>
                  <summary className="text-sm font-medium mb-3">
                    Chat controls &amp; quick prompts
                  </summary>
                  {/* Routing & Backend Control Bar */}
                  <div className="sr-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={routingMode}
                        onChange={(e) =>
                          setRoutingMode(e.target.value as CoreRoutingMode)
                        }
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
                        <option value="all-robotics">
                          Domain: All Robotics
                        </option>
                        <option value="sarisa-uav">Domain: Aerial / UAV</option>
                        <option value="freelance-architect">
                          Domain: Dinesh &amp; Freelance
                        </option>
                        <option value="robogpt-planner">
                          Domain: Robotics &amp; Kinematics
                        </option>
                      </select>

                      <select
                        value={backend}
                        onChange={(e) =>
                          setBackend(e.target.value as EngineBackend)
                        }
                        className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-xs"
                        aria-label="Execution engine"
                      >
                        <option value="instant">
                          Engine: Sarisa Core Gateway
                        </option>
                        <option value="cloud">
                          Engine: Explicit Cloud LLM
                        </option>
                        <option value="webgpu">
                          Engine: Browser WebGPU (
                          {webGpuLoadedId ? "Ready" : "Load Required"})
                        </option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setAutoSpeak((s) => !s)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs ${
                        autoSpeak
                          ? "bg-cyan-500/20 text-[var(--accent-cyan)]"
                          : "sr-panel-strong"
                      }`}
                    >
                      {autoSpeak ? (
                        <Volume2 className="h-3.5 w-3.5" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5" />
                      )}
                      Auto-Voice
                    </button>
                  </div>

                  {/* Quick Laboratory Prompts */}
                  <div className="flex flex-wrap gap-2">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp.label}
                        type="button"
                        onClick={() =>
                          void sendMessage(qp.prompt, qp.mode, qp.routing)
                        }
                        className="sr-panel rounded-xl px-3 py-1.5 text-[11px] font-medium hover:border-cyan-500/40"
                      >
                        <Sparkles className="mr-1 inline h-3 w-3 text-[var(--accent-cyan)]" />
                        {qp.label}
                      </button>
                    ))}
                  </div>
                </details>
                {(backend === "webgpu" || routingMode === "local_private") &&
                  !webGpuLoadedId && (
                    <p role="status" className="text-sm">
                      Load a model in the WebGPU panel to use local chat. Your
                      message stays on this device.
                    </p>
                  )}
                {/* Message Feed */}
                <div className="feed rounded-2xl space-y-4 overflow-y-auto">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3.5 ${
                        m.role === "user"
                          ? "ml-auto max-w-[86%] w-fit bg-violet-500/10"
                          : "mr-auto max-w-full"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                        <span className="font-semibold">
                          {m.role === "user"
                            ? "Engineer"
                            : m.modelLabel || "Sarisa"}
                        </span>
                        <div className="flex items-center gap-2">
                          {m.role === "assistant" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  isSpeaking
                                    ? (interrupt(),
                                      stopSpeaking(),
                                      setIsSpeaking(false))
                                    : void speakReply(m.content)
                                }
                                className="hover:text-[var(--accent-cyan)]"
                                title="Speak with Sarisa voice"
                              >
                                {isSpeaking ? (
                                  <Square className="h-3.5 w-3.5" />
                                ) : (
                                  <Volume2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(
                                    m.content,
                                  );
                                  setCopiedId(m.id);
                                  setTimeout(() => setCopiedId(null), 1200);
                                }}
                                className="hover:text-[var(--accent-cyan)]"
                                title="Copy message"
                              >
                                {copiedId === m.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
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
                              setOpenTraceIds((prev) => ({
                                ...prev,
                                [m.id]: !prev[m.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-cyan)]"
                          >
                            {openTraceIds[m.id] ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            12-Step Observable Workflow &amp; Mode Trace (
                            {m.routingDecision?.resolvedMode})
                          </button>
                          {openTraceIds[m.id] && (
                            <div className="mt-2 space-y-1 text-[11px]">
                              {m.reasoningTrace.map((st) => (
                                <div
                                  key={st.stepNumber}
                                  className="flex gap-2 text-[var(--text-muted)]"
                                >
                                  <span className="font-mono text-cyan-400">
                                    #{st.stepNumber}
                                  </span>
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
                        isListening
                          ? "bg-rose-500 text-white"
                          : "sr-panel-strong text-[var(--text-muted)]"
                      }`}
                      title="Voice Input (Speech-to-Text)"
                    >
                      {isListening ? (
                        <MicOff className="h-4 w-4" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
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
                      placeholder={
                        messages.length ? "Ask a follow-up…" : "Ask a question…"
                      }
                      className="min-w-0 flex-1 resize-none rounded-xl px-3.5 py-2 text-sm outline-none focus:border-cyan-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => void sendMessage()}
                      disabled={isSending || !input.trim()}
                      aria-label="Send follow-up"
                      className="rounded-full bg-violet-600 p-3 text-white disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Sarisa voice Studio + 3D Telemetry + WebGPU Quick Controls */}
              {showTelemetryDrawer && (
                <div className="xl:col-span-4 space-y-4">
                  <div className="sr-panel rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold">
                        Sarisa voice Studio
                      </h3>
                      <button
                        type="button"
                        onClick={() => setUseKokoroNeural((v) => !v)}
                        className="font-mono text-[10px] text-[var(--accent-cyan)] hover:underline"
                      >
                        {useKokoroNeural
                          ? kokoroReady
                            ? "Kokoro-82M ON"
                            : "Kokoro Neural"
                          : "Web Speech"}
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
                          const found = JARVIS_VOICE_PRESETS.find(
                            (v) => v.id === e.target.value,
                          );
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
                          onClick={() =>
                            void speakReply(
                              "I’m Sarisa. The simulation workspace is ready.",
                            )
                          }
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
                      {kokoroStatus && (
                        <p className="text-[10px] text-[var(--text-muted)]">
                          {kokoroStatus}
                        </p>
                      )}
                      <div className="border-t border-[var(--border-subtle)] pt-2">
                        <LocalDictation
                          disabled={isSending}
                          onText={(spoken) =>
                            setInput((prev) =>
                              prev ? `${prev} ${spoken}` : spoken,
                            )
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className="sr-panel rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-display font-bold">
                        Browser WebGPU Local Engine
                      </span>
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
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {webGpuStatus}
                    </p>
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
