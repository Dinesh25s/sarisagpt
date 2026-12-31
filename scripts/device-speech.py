"""Local preview adapter. Requires a separately installed eSpeak NG library."""
import ctypes as c
import io
import sys
import wave

lib = c.CDLL("libespeak-ng.so.1")
rate = lib.espeak_Initialize(2, 0, None, 0)
if rate <= 0 or lib.espeak_SetVoiceByName(sys.argv[1].encode()):
    sys.exit(1)
buffer = io.BytesIO()
with wave.open(buffer, "wb") as out:
    out.setparams((1, 2, rate, 0, "NONE", "not compressed"))

    @c.CFUNCTYPE(c.c_int, c.c_void_p, c.c_int, c.c_void_p)
    def receive(samples, size, events):
        if samples and size:
            out.writeframesraw(c.string_at(samples, size * 2))
        return 0

    lib.espeak_SetSynthCallback(receive)
    text = sys.stdin.buffer.read() + b"\0"
    if lib.espeak_Synth(text, len(text), 0, 1, 0, 1, None, None):
        sys.exit(1)
    lib.espeak_Synchronize()
sys.stdout.buffer.write(buffer.getvalue())
