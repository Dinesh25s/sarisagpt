"""Loopback preview only. No audio files, cloud calls or transcript logs."""
import io
import json
import os
from pathlib import Path
import sys
import wave

mode, lang = sys.argv[1:]
if lang not in ("hi", "te"):
    sys.exit(2)
root = Path(os.environ["SARISA_VOICE_DIR"])
if mode == "recognize":
    import numpy as np
    from faster_whisper import WhisperModel
    samples = np.frombuffer(sys.stdin.buffer.read(960001), dtype="<f4")
    if not (3200 <= len(samples) <= 240000 and np.isfinite(samples).all()):
        sys.exit(3)
    peak = np.max(np.abs(samples))
    if peak < 0.012 or peak > 2:
        sys.exit(4)
    samples = np.pad(samples * min(4.0, 0.9 / peak), (3200, 6400))
    voice = WhisperModel(str(root / lang), device="cpu", compute_type="int8",
                         cpu_threads=3, local_files_only=True)
    segments, _ = voice.transcribe(samples, language=lang, temperature=0,
        beam_size=2, condition_on_previous_text=False, without_timestamps=True,
        no_repeat_ngram_size=0, max_new_tokens=405)
    parts = list(segments)
    if not parts or any(p.no_speech_prob > .65 or p.avg_logprob < -0.9 or
                        p.compression_ratio > 2.4 for p in parts):
        sys.exit(5)
    print(json.dumps({"text": " ".join(p.text.strip() for p in parts)}))
elif mode == "speak":
    from piper_tts import PiperVoice
    name = {"te": "te_IN-padmavathi-medium", "hi": "hi_IN-rasa_female-medium"}[lang]
    voice = PiperVoice.load(root / (name + ".onnx"))
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        voice.synthesize_wav(sys.stdin.read(900), wav)
    sys.stdout.buffer.write(out.getvalue())
else:
    sys.exit(2)
