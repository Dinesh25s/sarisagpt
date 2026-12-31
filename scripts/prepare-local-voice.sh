#!/bin/bash
set -eu
target=public/device/whisper-base
mkdir -p "$target/onnx"
for name in config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json onnx/decoder_model_merged_quantized.onnx onnx/encoder_model_quantized.onnx;do
curl -fLsS --retry 2 --max-time 120 "https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c/$name" -o "$target/$name.tmp"
mv "$target/$name.tmp" "$target/$name"
done
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.{mjs,wasm} public/device/
cp node_modules/@huggingface/transformers/dist/transformers.min.js public/device/
