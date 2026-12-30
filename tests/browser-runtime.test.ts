import { afterEach, expect, it, vi } from "vitest";
import { detectWebGpuSupport, ensureWebGpuEngine } from "../src/lib/webgpu-engine";
import { WEBGPU_MODELS } from "../src/lib/models-config";
import { speakWithJarvisVoice, JARVIS_VOICE_PRESETS } from "../src/lib/voice-studio";

afterEach(() => vi.unstubAllGlobals());
it("blocks incompatible downloads before loading an f16 model", async () => {
  vi.stubGlobal("navigator", {gpu:{requestAdapter: async () => ({features:new Set()})}});
  expect((await detectWebGpuSupport()).supportsF16).toBe(false);
  await expect(ensureWebGpuEngine(WEBGPU_MODELS[0].id, vi.fn())).rejects.toThrow("shader-f16");
  expect(WEBGPU_MODELS.some(model=>model.id.includes("q4f32"))).toBe(true);
});
it("detects native half precision and handles a missing adapter",async()=>{
  const requestAdapter=vi.fn().mockResolvedValueOnce({features:new Set(["shader-f16"])}).mockResolvedValueOnce(null);
  vi.stubGlobal("navigator",{gpu:{requestAdapter}});
  expect((await detectWebGpuSupport()).supportsF16).toBe(true);
  expect((await detectWebGpuSupport()).supported).toBe(false);
});
it("explains how to recover when the OS has no speech voice",async()=>{
  vi.stubGlobal("window",{speechSynthesis:{cancel:vi.fn(),getVoices:()=>[],speak:(u:SpeechSynthesisUtterance)=>u.onerror?.call(u,{error:"synthesis-failed"} as SpeechSynthesisErrorEvent)}});
  vi.stubGlobal("SpeechSynthesisUtterance",class {});
  const status=vi.fn(), end=vi.fn();
  await speakWithJarvisVoice({text:"Test",profile:JARVIS_VOICE_PRESETS[0],useKokoroNeural:false,onStatus:status,onEnd:end});
  expect(status).toHaveBeenCalledWith(expect.stringContaining("Kokoro"));
  expect(end).toHaveBeenCalledOnce();
});
