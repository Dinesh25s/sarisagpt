# Phase 3 · Chat

## Setup and verification

Use Node 22.13 or a newer 22.x release and run `npm ci`. The dev, build and Amplify packaging scripts stage the matching PDF.js worker in public. Apply migrations in timestamp order on an isolated Amplify Gen 3 preview. The chat migration puts each earlier single-turn reply in its own conversation and preserves the usage ledger. Review it against existing data before production.

Configure verified sign-in, the server encryption key and a tested model in [the Phase 2 guide](phase-2.md). Every chat request is treated as private. The provider must explicitly permit personal data. Enable tested tool support for tool use and image support for images. The router can only pick models whose configured context fits the request, output allowance and overhead. Larger attachments may need a larger context window.

To try the new UI, sign in and open /chat. Desktop shows recent conversations in the sidebar. Mobile opens them with the clock icon. Use the menu next to a conversation to rename it, delete it or move it to a new or existing project. Deleting a chat removes its turns, attachments and pending tool cards. Independently confirmed resources and usage records remain. Do not treat a chat link as a sharing link. Only its owner has access.

## Message handling

- The server writes the prompt before inference. Responses stream as newline-delimited JSON. Stop keeps partial output when possible. Regenerate creates a new attempt and keeps earlier versions visible. It reuses the message and attachments in automatic tool mode. External searches need a fresh opt-in.
- Search matches conversation titles and the text of messages and replies. History loads in pages of 15 turns. Model context uses up to 16 recent completed turns, within a 24 KB history allowance and the available model context. A prior document contributes at most 8,000 characters in that context. Reattach an image when asking a new question about it.
- Dictation uses the browser speech service and can send audio to that service. Microphone permission and a supported browser on HTTPS or localhost are required. Stop recording, correct the transcript and choose Send. The application does not store microphone audio.
- Use the paperclip, drag and drop or paste an image. A message can include four files. The client limits each file to 5 MB, images to 2 MB each, all extracted text to 40,000 characters and the combined attachment JSON to 3 MB. The API also caps the full request and validates attachments. Use smaller excerpts when needed.
- For PDF, DOCX, XLSX, CSV, Markdown, text and supported code, the browser sends extracted text. Word layout, formula recalculation, images inside documents and OCR are outside this reader. Text PDFs are limited to 80 pages. The server stores extracted text or JPEG, PNG and WebP image data with the turn. This is separate from the later S3 project file manager.
- Markdown supports tables, lists, fenced code with language tags, inline and display math. Raw HTML is skipped. Remote images embedded in Markdown do not load. Only HTTP and HTTPS links are clickable. Code copying never executes code.

## Tools

Automatic mode offers the calculator, local time, private knowledge search, note and memory proposals, and project tools when the chat has a project. No tools disables them. Select a specific tool to require a tool-capable model. Calls are limited to five tool steps and three total provider attempts per turn, including synthesis and failover. The $5 reservation policy applies to each model call.

Review each proposed note, memory or project text file before confirming it. Saving and resolving the proposal share one database transaction. A duplicate project filename fails without overwriting. Search knowledge looks in your saved notes and memories. Search project files looks in the active project's text files. The full file browser and knowledge graph remain in later phases.

External searches are excluded from automatic mode. Choose Search papers or Web search and enter a separate query. Only that user-approved query goes to [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) or [Tavily](https://docs.tavily.com/documentation/api-reference/endpoint/search). Search results can be read by the approved model. Treat them as untrusted. Web search is disabled until an operator adds TAVILY_API_KEY to server secrets. Use a [free plan](https://docs.tavily.com/documentation/api-credits) with paid overages disabled. External service charges are outside the model ledger.

## Release checks

Run the local test suite, lint, type checking, audit and build. Repeat the router tests using the isolated PostgreSQL setup in the Phase 2 guide. On preview, test sign-in, persistence after reload, cancellation, dictation with a physical microphone, supported documents, live tool calls, provider limits and account isolation with two verified users. Never place sample accounts or provider stubs in deployed code.
