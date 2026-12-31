# Sarisa review build

This is a local release candidate based on GitHub main at 953570d and the supplied Sarisa kit. Production approval is outstanding. No AWS resources or app deployments are required to inspect it.

## Run on this computer

Open http://127.0.0.1:43139/#projects and create a project before adding sources. Reopening the app starts as Guest. Choose Projects and open the saved project to resume. Projects are scoped to one browser profile and origin. Other people using that same profile can see these projects. Guest work is in memory. Deleting a project clears its project storage and document database. Downloaded files, other copies and separately created account snapshots are independent. Use one editing tab at a time.

The Discover panel can search a typed query online after confirmation. Try Load fictional examples for a fully local demonstration. Inspect A v1 and B, then replace B with E in Compare. In Read, verify an included record's locator, tag frame and units before mapping a value such as 40 mm. The value is a user-confirmed assumption. It does not become a measured fact. Review the configuration again in Run. The original 45 mm defaults reproduce the kit. Export a standalone replay script from a completed report and run it with Node 22 to verify the recorded rows.

The local microphone makes a draft. Review names, units, numbers and signs before asking a question. Use the editable text fallback if recognition is wrong. Browser mic is separate and may use an external service. The voice pilot answers a limited set of research, navigation and engineering questions. It is not general translation. Consent is required to activate either microphone. No raw recordings are written by the local workflow. eSpeak NG is synthetic, not a trained custom voice.

## Rebuild from the source archive

Use Node 22, npm, Python 3, curl, bash and a system installation of libespeak-ng.so.1 on Linux. The optional microphone and OCR assets are already staged in this workspace. To keep the source archive small, it includes download scripts and a checksum manifest instead of distributing third-party weights and runtime binaries. The scripts use the public ONNX Community Whisper Base revision 27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c and tessdata_fast 4.1.0. They perform network downloads during setup. Keep these files out of production pending license, localization, size and hosting review.

```sh
ONNXRUNTIME_NODE_INSTALL=skip ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci
bash scripts/prepare-local-voice.sh
bash scripts/prepare-ocr.sh
sha256sum -c scripts/device.sha256
node scripts/replay.mjs
npm test
npm run lint
npm run typecheck
npm run build
SARISA_ZERO_PREVIEW=1 SARISA_LOOPBACK_SPEECH=1 ./node_modules/.bin/next start -H 127.0.0.1 -p 43139
```

The QA folder in the bundle includes browser checks for a separate Chrome test profile. Install Playwright in that folder, run from the QA directory with the local server already running, and use only synthetic inputs. The ASR check compares synthesized audio and raw recognition output. It is a diagnostic and does not qualify languages.

## Optional integrations kept off

The account archive handler uses the Cognito token verifier, an HTTP-only short-lived cookie and owner-based DynamoDB keys. It supports listing, saving, downloading and deleting private snapshots. It is separate from local projects. It requires SARISA_ACCOUNT_ORIGIN, SARISA_COGNITO_POOL, SARISA_COGNITO_CLIENT, SARISA_PROJECT_TABLE, the UI flag NEXT_PUBLIC_SARISA_ARCHIVES and a scoped service role. The table uses session_id and timestamp keys. Configure TTL on expires before any release. Reads filter expired items at 30 days. Physical deletion is asynchronous. Keep it disabled until real two-account and sign-out testing is approved. The legacy Cloud Saves page uses session storage for its own separate login. A full migration remains outstanding.

SARISA_LOCAL_INDIC_TRANSLATOR is an optional absolute path to a separately reviewed local program. The contract is one JSON object with source, target and text on stdin and translated plain text on stdout. Source and target are script tags. The app checks protected values before showing a result. No approved IndicTrans2 runtime or gated model files were available here. The application retains the original when the adapter is missing.

The preview flags are for local review. They do not replace production-wide account authorization, metering, private-network policy, data retention or release controls. Do not use confidential or operational data in this preview.
