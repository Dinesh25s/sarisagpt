set -eu
bash scripts/prepare-ocr.sh
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.{mjs,wasm} public/device/
cp node_modules/@huggingface/transformers/dist/transformers.min.js public/device/
