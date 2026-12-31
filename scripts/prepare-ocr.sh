#!/bin/bash
set -eu
target=public/device/ocr
mkdir -p "$target"
cp node_modules/tesseract.js/dist/worker.min.js "$target/"
cp node_modules/tesseract.js-core/tesseract-core*-lstm.wasm.js "$target/"
for lang in eng hin tel;do
curl -fsSL --max-time 90 --retry 2 "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/$lang.traineddata" -o "$target/$lang.traineddata.tmp"
mv "$target/$lang.traineddata.tmp" "$target/$lang.traineddata"
done
