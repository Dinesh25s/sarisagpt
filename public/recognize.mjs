self.onmessage = async ({ data }) => {
  try {
    const { env, pipeline } = await import("/device/transformers.min.js");
    const hosted = self.location.hostname !== "127.0.0.1" && self.location.hostname !== "localhost";
    const [name,revision] = ({
      te:["John-Elliot/whisper-telugu-small-onnx","9431952306464b6daa8fcbbdd047b44e27d8422c"],
      hi:["onnx-community/whisper-hindi-small-ONNX","af7e93b780198dec2a4867887c03912ac3cbae31"]
    })[data.language] || ["onnx-community/whisper-base","27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c"];
    env.allowLocalModels = !hosted;
    env.allowRemoteModels = hosted;
    env.localModelPath = "/device/";
    env.useBrowserCache = hosted;
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.wasmPaths = self.location.origin + "/device/";
    const model = await pipeline(
      "automatic-speech-recognition",
      hosted ? name : "whisper-base",
      { device: "wasm", dtype: "q8", ...(hosted ? {revision} : {local_files_only:true}) },
    );
    const result = await model(data.samples, {
      language: data.language,
      ...(hosted && data.language === "hi" ? {
        is_multilingual: true,
        lang_to_id: { "<|hi|>": 50276 },
        task_to_id: { transcribe: 50359 },
        no_timestamps_token_id: 50363,
      } : {}),
      task: "transcribe",
      max_new_tokens: 405,
    });
    self.postMessage({ text: result.text.trim() });
  } catch (error) {
    self.postMessage({ error: String(error.message).slice(0, 200) });
  }
};
