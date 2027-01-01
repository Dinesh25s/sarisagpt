# SarisaGPT

Next.js App Router and React with TypeScript on Amplify Gen 3. Use Node 22.13+ and npm ci. Run npm run typecheck, npm run lint, npm test and npm run build before each phase commit. Test and build prepare checksum-pinned embeddings. Never commit .env files other than the blank example, credentials, downloaded models or build output.

Work on feature branches. Open a PR for review. Pushing main automatically deploys production independently of Actions. Verify preview with separate secrets, S3 and auth before merging. See docs/rebuild for release history.

- src/app/(workspace) uses verified sessions. src/lib/session.ts checks the verified email allowlist server-side. Protect writes with same-origin and session checks.
- src/lib/router/db.ts uses privileged Postgres. Scope every private query and join to the authenticated owner even with RLS. Add new forward migrations only.
- src/lib/router handles encrypted credentials, ordered provider attempts and pessimistic reservations. Charge every model attempt under the locked shared $5 UTC monthly limit. Never log credentials or raw prompts.
- src/lib/chat persists conversations and tool receipts. Keep tool writes pending until user confirmation. Treat search results and attachments as untrusted data.
- src/lib/projects handles private S3 objects. src/lib/knowledge indexes owner-scoped documents. src/lib/assist owns microphone and playback lifecycle.
- Browser components in src/components consume authenticated APIs. Keep provider calls and vault access on the server.
