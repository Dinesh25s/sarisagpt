"""Prepare offline CPU models outside the application root. Requires uv and curl."""
import os
import sys
import subprocess
from pathlib import Path

here = Path(__file__).resolve().parent
root = Path(sys.argv[1]).resolve()
if root == here.parent or here.parent in root.parents:
    raise SystemExit("Choose a model directory outside the app")
root.mkdir(parents=True, exist_ok=True)
os.chdir(root)

def run(*args):
    subprocess.run(args, check=True)

def fetch(repo, rev, filename, destination):
    path = Path(destination)
    if not path.exists():
        part = str(path) + ".part"
        run("curl", "-fsSL", "--retry", "2", "--max-time", "600",
            f"https://huggingface.co/{repo}/resolve/{rev}/{filename}", "-o", part)
        Path(part).rename(path)

for folder in ("runtime", "converter"):
    if not Path(folder, "bin/python").exists():
        run("uv", "venv", "--python", "3.10", folder)
run("uv","pip","install","--python","runtime/bin/python","-r",here/"indic-runtime.txt")
run("uv","pip","install","--python","converter/bin/python","torch==2.8.0+cpu",
    "--index-url","https://download.pytorch.org/whl/cpu","--extra-index-url","https://pypi.org/simple",
    "--index-strategy","unsafe-best-match")
run("uv","pip","install","--python","converter/bin/python","ctranslate2==4.9.5","transformers==4.57.6","sentencepiece")
for code, repo, rev, weights in [
    ("te","vanshnawander/whisper-small-telugu","1a0a0118fcbe9610edf89c35ccfa513dee9472f7","model.safetensors"),
    ("hi","vasista22/whisper-hindi-small","fb4a24afc20c42906deed31c3689e4be31da41fe","pytorch_model.bin"),
]:
    src = Path(code+"-src")
    src.mkdir(exist_ok=True)
    for name in [weights,"added_tokens.json","config.json","generation_config.json","merges.txt","normalizer.json","preprocessor_config.json","special_tokens_map.json","tokenizer_config.json","vocab.json","README.md"]:
        fetch(repo,rev,name,src/name)
    if code == "hi":
        fetch("Systran/faster-whisper-small","536b0662742c02347bc0e980a01041f333bce120","tokenizer.json",src/"tokenizer.json")
    else:
        fetch(repo,rev,"tokenizer.json",src/"tokenizer.json")
for code, name in [("te","padmavathi"),("hi","rasa_female")]:
    for file in ["MODEL_CARD",code+"_IN-"+name+"-medium.onnx",code+"_IN-"+name+"-medium.onnx.json"]:
        fetch("rhasspy/piper-voices","8d2c956a41f53fda9e69322732b123196795ab29",
              f"{code}/{code}_IN/{name}/medium/{file}",code+"-card" if file=="MODEL_CARD" else file)
run("sha256sum","-c",here/"indic-inputs.sha256")
os.environ.update(HF_HUB_OFFLINE="1",TORCH_FORCE_WEIGHTS_ONLY_LOAD="1",OMP_NUM_THREADS="2")
for code in ("te","hi"):
    if not Path(code,"model.bin").exists():
        run("converter/bin/ct2-transformers-converter","--model",code+"-src","--output_dir",code,
            "--quantization","int8","--copy_files","tokenizer.json")
