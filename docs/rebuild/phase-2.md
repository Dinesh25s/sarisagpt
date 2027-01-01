# Phase 2 · Administration and routing

## Before using real credentials

1. Confirm the Gen 3 environment and its existing users before deployment. Review both migrations. The router uses the official Amplify database connector, the environment's database connection settings and a server role with backend access. It does not read a user-supplied database URL. The application checks ownership because this connection is privileged.
2. In the server runtime set ADMIN_EMAILS to the verified administrator addresses. Provide SARISA_MASTER_KEY through server secret storage. Generate 32 random bytes and base64-encode them in your secret manager. Keep the same secret for the lifetime of the encrypted records. Never put it in frontend variables, the repository or a chat. Replacing it without re-encrypting all keys will make them unreadable. Preview and production need separate secrets, databases and provider budgets.
3. Optionally configure TURNSTILE_SITE_KEY and TURNSTILE_SECRET together and register the exact frontend host with Cloudflare. New users then verify when joining after authentication. The admin switch closes the sign-up page and stops new workspace memberships. These app checks do not block the public Amplify authentication service itself or revoke existing Amplify sessions. Use backend controls for an auth-wide shutdown. Admin accounts can still join.
4. Verify the dashboard in an isolated preview. Use a provider account with hard billing restrictions. The model check performs real inference. Do not enable paid routes without approval and verified provider-side restrictions. No provider balance is synchronized automatically.
5. Open Settings → Admin → Providers. Add a key and expand the row. Choose **Test key & list models**. This contacts the catalog endpoint. Configure a listed model using its actual context length, maximum input and output rates per million tokens, capabilities and priority. Free routes require zero prices and should have billing disabled at the host. Save, test the stream, then enable the route. With Tools selected, the test requires a streamed structured call to router_check. It performs no external action. Image support is a capability flag for later attachment handling.
6. Approve personal data only after reviewing every key, tier and endpoint for the provider. All user prompts are private by default. Provider approval applies to the endpoint, including newly added keys. Separate free and paid accounts when their data agreements differ. Leave the provider blocked if any route has incompatible terms.
7. Replace compromised or invalid keys. Replacement clears the catalog and disables routes pending a successful test. Disable keys to stop new dispatches. Deletion removes their models and encrypted material while retaining the usage ledger. Revocation at the provider remains separate.

## What the numbers mean

The hard application ceiling is 5,000,000 microdollars per UTC calendar month and may be lowered. All server instances sharing a database lock the same limits row before checking usage and writing each reservation. One reservation covers the full configured context at the input rate plus 1,024 output tokens at the output rate (256 for probes), rounded up. Paid dispatch stops in the last minute of a month. Each retry, continuation and model probe requires another reservation. A logical reply counts once against the daily allowance, including a failed dispatch. The per-minute call limit counts each attempt. Submission and storage checks also apply before saving messages.

Reservations stay charged against the limit until rollover, including uncertain or failed calls. Provider-reported token estimates are displayed separately when available. They never replenish the allowance. These figures are estimates, not invoice reconciliation. The ceiling depends on correct maximum pricing, accurate model limits, zero-cost free routes, provider compliance with output caps and no other charges. Avoid automatic top-ups, fixed fees and unbounded reasoning charges. Separate deployments and requests made outside the router do not share a ledger. Configure a provider hard cap wherever available. An AWS billing alert monitors cloud spending separately.

The dashboard displays budget warnings at 50%, 80% and 100%. Model health and key state persist in Postgres. Quota exhaustion with no reset stays blocked pending operator review. A temporary failure gets one quick retry before switching, within three total attempts and a 48-second provider deadline. A 429 respects Retry-After. Explicit refusal ends the request. A partial reply stays on screen with a continuation label or a regenerate option. The minimal chat client sends a single prompt per request. Chat history, actual user tools, attachments and multi-turn context belong to later phases. The tool-step helper claims at most five distinct steps per reply and never retries an uncertain side effect automatically.

## Privacy review

Every provider starts blocked for personal data. No account-specific contracts were available. Check these sources and the selected region before changing a permission.

| Provider | Review before approval |
|---|---|
| [Gemini and Gemma](https://ai.google.dev/gemini-api/docs/pricing) | Free services may use content for product improvement. Keep private data off those routes. |
| [OpenAI](https://developers.openai.com/api/docs/guides/your-data) | API chat content is not used for training by default. Review abuse retention and endpoint exceptions. |
| [Claude](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) | Standard API deletion within 30 days has policy and contractual exceptions. |
| [Groq](https://console.groq.com/docs/your-data) | Check inference retention exceptions and data controls. |
| [Qwen](https://www.alibabacloud.com/help/en/model-studio/data-retention-policy) | Confirm the applicable service and region. Encrypted temporary caching and stateful storage have different windows. |
| [OpenRouter](https://openrouter.ai/docs/api/reference/overview) | Review both the intermediary and upstream provider. The adapter requests no data collection and disables upstream fallbacks. |
| [DeepSeek](https://api-docs.deepseek.com/), [Kimi](https://platform.moonshot.ai/docs/guide/start-using-kimi-api), [xAI](https://docs.x.ai/developers/models) | API compatibility does not establish acceptable retention or training terms. These remain unverified. |
| Custom | Review the operator, contract, sub-processors and billing. HTTPS on the default port with a public IPv4 DNS result is required. Redirects are refused. |

## Verification

Run npm test for local PGlite and simulated provider tests. For real concurrency, set SARISA_TEST_SOCKET to a private Unix socket directory on an isolated disposable PostgreSQL cluster on port 56183 with role sarisa and database postgres. The suite creates a random test database and creates missing anon and authenticated roles. Use only a disposable cluster. It drops the generated database on completion. No test requires a production key.

Before rollout, validate migrations, auth callbacks, admin access and session revocation on preview. Check live discovery, actual model pricing and streaming with approved provider accounts, including quota and billing controls. Confirm the hosting proxy streams responses. Configure AWS and storage monitoring externally. The application does not provision AWS resources or create billing alerts.
