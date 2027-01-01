# SarisaGPT rebuild · Phase 0

Local baseline 8b969e3, tag v2-archive, branch rebuild/v3. [File, dependency and environment inventory](inventory.md) · [Animated logo](logo.svg)

## Release decision

Hold production changes. The [public homepage](https://sarisagpt.amplify.app/) returned HTTP 200 with the robotics laboratory title. Only the public homepage was checked. No model requests, account changes or production writes were made.

The checkout targets Gen 3 through amplify.jsonc and the Next.js adapter. It also contains an older amplify.yml targeting .next. The connected AWS account denied ListApps access. The serving generation, branch, region, production environment names, presence of model keys, old Cognito user count and billing plan remain unconfirmed. Empty env blocks in source do not establish what is deployed.

Before rollout, match the app domain and deployment revision in Amplify. Obtain a names-only configuration inventory and the existing pool's user count. Keep production inference keys unset until verified login and spend enforcement are active. If legacy hosting serves this domain, keep it intact, stage Gen 3 separately, validate streaming and auth on preview, plan verified user migration if needed, then switch traffic only after approval with the old deployment available for rollback.

## Code review

- The chat handler starts with a preview flag and body parsing. Require a verified server session before inference. Retire the code route that reads local files. Avoid testing these routes on production.
- Replace process-local usage accounting with transactional reservations covering concurrent requests, retries and tool rounds. Enforce the global cap before dispatch. A router cannot cap charges from keys used elsewhere.
- Move browser records into owner-scoped Postgres tables with row policies and private S3 objects. Offer an explicit local import. Keep old data until checked.
- npm audit reported five high and one moderate finding across Next, PostCSS, sharp, tar, kokoro-js and @huggingface/transformers. Remove obsolete local inference packages, upgrade Next 15.5.31 and its lint configuration together, regenerate the lockfile and repeat checks.
- Retire the dashboard, specialist labs, portfolio, model and usage screens, speech studio and sample content. Split the workspace. Preserve useful rendering, OCR, retrieval, research and tool logic after review. The inventory marks mixed files for review. No deletion is authorized by this list.

## Monthly planning estimate

[Amplify pricing](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html) lists 5 vCPU-hours including builds on Basic. At 10 users × 20 replies × 30 days, 6,000 replies at an assumed 1 CPU-second each consume 1.67 vCPU-hours before builds and other work. Ten full 100 MB allowances imply 1 GB of objects before versions and extraction. Estimate $0 hosting within Basic allowances plus $0–5 model usage once capped, **excluding** S3, transfer, email and existing services. This is not a total AWS ceiling. Confirm regional availability, database, request, email and idle limits and existing charges before provisioning. Do not assume credits cover any service.

## Provider review

Default personal-data permission is off for every row pending approval. Zero assumed quota means no dependable free capacity has been established. Verify actual account quotas, terms, model IDs and pricing before enabling. Never treat a trial as recurring capacity.

| Provider | Free capacity for planning | Data decision |
|---|---|---|
| [Gemini and Gemma](https://ai.google.dev/gemini-api/docs/pricing) | Model and project dependent | Free content may improve products. Exclude private context. |
| [Groq](https://console.groq.com/docs/rate-limits) | Check model and organization limits | [Inference generally has no default content retention](https://console.groq.com/docs/your-data). Check exceptions and controls. |
| [OpenRouter](https://openrouter.ai/docs/faq) | 50 free requests/day below the $10 purchase threshold | Require an approved upstream endpoint and retention policy. |
| [OpenAI](https://developers.openai.com/api/docs/guides/your-data) | Assume zero | Chat completions have no default training and normally up to 30 days of abuse logs. |
| [Anthropic](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) | Assume zero | Standard API deletion within 30 days with exceptions. |
| [Qwen](https://www.alibabacloud.com/help/en/model-studio/new-free-quota) | Singapore introductory quotas can roll into paid usage | Block automatic paid fallback. Retention unresolved. |
| [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing) | Assume zero | Retention and training unresolved. |
| [Kimi](https://platform.moonshot.ai/docs/pricing/chat) | Assume zero | Retention and training unresolved. |
| xAI | Assume zero | Terms and limits unconfirmed. |
| Custom endpoints | Assume zero | Review each operator and contract separately. |

## Proposed design

Use Inter for controls and headings, system monospace for code and usage figures. Light canvas #F8FAFC, ink #111214, slate #606879 and action blue #1957C8. Dark canvas #10141B, ink #F6F7FA and action blue #91BBFF. Keep the mark monochrome. Play its joining motion once on entry, with a static reduced-motion version.

| Route | Desktop | Mobile |
|---|---|---|
| /login, /signup, /reset-password | Logo and lab animation beside a focused form | Logo above form |
| / → /chat | History rail, thread, pinned composer | History drawer, full-width thread |
| /projects | File tree beside editor and chat | Drill into file, switch to chat |
| /knowledge | Folders, note, backlinks and optional graph | Searchable list into note, optional graph |
| /assist | Voice core, transcript, microphone and interrupt | Core above reachable controls |
| /settings | Section navigation beside profile, usage, preferences and data controls | Stacked sections and logout |
| /settings/admin | Server-gated provider table, limits and audit | Expandable rows with masked key suffixes |

Use keyboard-visible focus and labelled controls. Lazy-load 3D only on login, graph and Assist. Pause hidden scenes and provide static fallbacks. Test empty, pending and error states before release.
