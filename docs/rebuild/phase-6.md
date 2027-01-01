# Phase 6 · Assist

## Running Assist

Use the [Knowledge Base setup](phase-5.md) and apply migrations in order through 20261231000600_assist.sql. Both chat and Assist read the new sources column. Keep it if reverting to the Phase 5 application. A verified session and an enabled model permitted to handle personal data are required. Explicit save proposals need a tool-capable model. Project file confirmations also need the private bucket configured in [Phase 4](phase-4.md).

Open /assist on localhost or HTTPS. No microphone starts on page load. Hold the microphone button or hold Space or Enter with the button focused. Release to send a finalized transcript. Enable review in Voice to edit before sending. Unfinished recognition remains editable. Hands-free sends finalized speech automatically, pauses input while waiting for a reply and restarts after playback. Three silent recognition cycles pause hands-free. The browser may end recognition earlier. Stop, Escape, switching tabs or leaving the page ends the active interaction. Holding the microphone during speech interrupts it and starts a new utterance. This is turn-based voice input. The microphone stays off during playback, so interruption uses controls.

Voice settings select the recognition language, speech output, playback voice, speed and manual transcript review. They are saved per user in this browser. Available recognition services and voices depend on the device. Text input and transcripts remain usable without speech support. The app uses the [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API). Browser speech services may process audio or spoken text remotely. The application sends the transcript to the chat API and does not record audio files.

## Sources and memory

- Each session uses a saved conversation. Switching projects starts another conversation. Open chat returns to the text history. The Knowledge Base chat-save preference applies to completed Assist turns.
- Assist looks up matching saved memory terms, or recent memories for explicit general recall. It searches user-authored notes and imported text using full-text and local semantic retrieval. Automatic chat copies are excluded from note retrieval. A selected project adds ranked file excerpts. The prompt can include up to three from each category as space permits. Earlier messages from the same conversation can also supply context.
- Context sent shows the labels of excerpts included across inference attempts. These labels remain in history. They indicate what was supplied, not proof that every excerpt influenced the answer. Deleting a source does not erase existing conversation content. The system instruction requires evidence for personal facts, but AI answers can still be wrong.
- The router keeps the personal-data restriction, provider ordering, budget and failover checks. Model tools can propose a note, memory or project file. A proposal pauses hands-free and requires explicit confirmation. The Memory dialog also supports manually adding, editing and deleting memories. Concurrent edits are checked by revision.
- The Three.js visualization uses distinct idle, listening, thinking and speaking states. Reduced motion follows the operating system setting. It does not sample microphone volume. The logo and text status remain available when WebGL is unavailable.

## Release checks

Run npm test, npm run typecheck, npm run lint and npm run build. Use disposable preview accounts to check login, microphone permission denial, audio output and interruption on target desktop and mobile browsers. Verify hands-free never captures its own playback, a pending save stays uncommitted, and source links open only the caller's data. Check real provider handling, billing and private S3 configuration before release. Automated recognition and provider simulations do not verify physical microphones or live model behavior.
