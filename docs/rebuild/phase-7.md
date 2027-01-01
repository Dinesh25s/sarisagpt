# Phase 7 · Settings and release checks

## Settings

Apply the numbered migrations through 20261231000700_settings.sql before starting this version. Back up the target database first. The application requires a server role that can read and write public.profiles and the private sarisa schema. Keep browser roles restricted. The profile remains protected by RLS. Profile and assistant changes commit together. A revision protects against another browser or the Knowledge screen overwriting a newer preference.

- Profile shows the verified account email and supports an editable display name. Sharing that name with a provider is off by default. Response style, language and custom instructions apply to new Chat and Assist requests. Avoid putting secrets in preferences.
- Assist recall switches control automatic memory and note retrieval for new voice assistant turns. They do not remove prior messages or prevent an explicitly chosen project from supplying context. Review conversations separately when removing sensitive material. The chat-to-note preference also appears in Knowledge.
- Voice and appearance uses the same per-account browser preferences as Assist. Theme and reduced motion apply to the current browser. System reduced motion remains effective. The Memory tab uses the same owner checks, revision guard and confirmations as Assist.
- Usage counts distinct reply IDs with a provider reservation since midnight UTC. Retries and tool rounds count as separate calls for rate limiting. The per-minute meter reports the larger of message submissions and provider calls in the last minute. Token totals include reported values only. Storage includes pending reservations. Refresh the meter to reload current limits. Only verified administrators see the Admin link.

## Export and deletion

The Data & privacy tab builds a ZIP in the browser. The archive includes account.json, paginated JSON for conversations, replies including attachment payloads, tools, projects, resources, links and usage, plus originals under resource IDs. Project and Knowledge downloads use short-lived signed URLs. Do not share the ZIP. Large exports need memory proportional to the account size. Avoid changing files during an export. The pages are read separately, without a global snapshot. The export excludes authentication credentials, provider secrets, internal object keys, derived indexes and other users' records.

Account deletion requires the verified session, matching owner ID and exact email confirmation. The server admin SDK removes only that identity. Foreign keys cascade to private records. Usage stays in the shared budget ledger with the account link cleared. Administrative audits remain. Deleting an account cannot revoke files already downloaded, erase provider-side copies or immediately invalidate every previously issued signed link.

Original objects enter the durable cleanup queue on deletion. The server attempts a sweep after account removal. Recent objects wait for signed PUTs to expire. Subsequent authenticated project and knowledge requests drain up to ten eligible objects per request. Monitor sarisa.object_cleanup, including after large deletions and during idle periods. Check the IAM and bucket configuration in [Phase 4](phase-4.md) and [Phase 5](phase-5.md). An idle deployment needs a scheduled sweep for a guaranteed cleanup deadline.

## Verification and rollout

Run npm test, npm run typecheck, npm run lint, npm audit and npm run amplify:package with the target Node 22 runtime. The adapter builds locally and emits .amplify/deployment-manifest.json, compute and static bundles. A package built without the target backend URL and publishable key is for local verification only. Rebuild in the correct environment before release.

The rollback test applies Phase 7 in a transaction against a disposable Phase 6 schema, rolls back before commit, verifies prior user data and reapplies the migration. For an already committed migration, roll back the application to a compatible known-good artifact and retain additive columns and queued cleanup. Do not delete data or restore a stale database over live writes. Use a reviewed forward migration for database corrections.

Production remains on hold under the [Phase 0 release decision](phase-0.md). Verify Amplify generation, branch, identity permissions and billing before any rollout. In isolated preview, test all three login methods, ordinary and admin sessions, paid limits with approved provider access, actual browser speech, signed S3 imports and downloads, export and deletion of a disposable account. Verify queue drainage and rehearse restoring the prior deployment before switching live traffic.
