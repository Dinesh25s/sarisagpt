self.onmessage = async ({ data }) => {
  try {
    const { env, pipeline } = await import("/device/transformers.min.js");
    env.allowLocalModels = true;
    env.allowRemoteModels = false;
    env.localModelPath = "/device/";
    env.useBrowserCache = false;
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.wasmPaths = self.location.origin + "/device/";
    const model = await pipeline(
      "automatic-speech-recognition",
      "whisper-base",
      { device: "wasm", dtype: "q8", local_files_only: true },
    );
    const result = await model(data.samples, {
      language: data.language,
      task: "transcribe",
      max_new_tokens: 96,
    });
    self.postMessage({ text: result.text.trim() });
  } catch (error) {
    self.postMessage({ error: String(error.message).slice(0, 200) });
  }
};
