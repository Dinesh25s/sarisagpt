# Sarisa GPT · v4 preview

See the [v4 preview guide](docs/rebuild/v4.md) for migrations, routing, voice privacy and acceptance checks.
Next.js 16 and Amplify Gen 3. This branch replaces the legacy application. The archived source is available at commit 8b969e3 and local tag v2-archive. Review [the baseline](docs/rebuild/phase-0.md) and [retired files](docs/rebuild/cleanup.md).

## Run locally

Use Node 22.13 or newer on the 22 line. Run `npm ci`, then `npm run dev`. Open [login](http://localhost:43128/login). Without an Amplify backend you can preview the forms and animation. No demonstration user or bypass is built in. The workspace routes require a verified session. Admin and [multi-turn chat](docs/rebuild/phase-3.md) are available after configuration. Chat can create and search private notes and project text files. [Projects and private S3 setup](docs/rebuild/phase-4.md) cover folders, file editing and project conversations. [Knowledge Base setup](docs/rebuild/phase-5.md) covers document imports, automatic chat notes, local embeddings, search, graph and export. [Assist](docs/rebuild/phase-6.md) adds push-to-talk, hands-free speech, source labels and memory management. [Settings and release checks](docs/rebuild/phase-7.md) cover profile preferences, usage, private export, account deletion and rollback.

For actual sign-in, use an isolated Gen 3 development backend. With Docker and an AWS CLI that includes amplifygen3, run `aws amplifygen3 local run` from the project folder. Use the local endpoint and publishable key it reports in .env.local, following .env.example. Use the same hostname for both local services. Restart Next after changing these values. Check verification and reset links in the local mail viewer. Migrations run on backend startup. Never apply these instructions to an existing production database without first reviewing the migration history.

## Configuration

- AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY come from the backend. Next inlines these two public values at build time. Use the matching branch during build and runtime.
- ADMIN_EMAILS is a comma-separated server runtime variable. The server matches a verified email exactly after trimming and lowercasing. No role is stored on the editable profile.
- Read [Phase 2 setup, spending controls and provider privacy](docs/rebuild/phase-2.md) before adding keys. Keep production inference disabled until preview tests and billing controls are verified.
- Account removal calls the server admin SDK for the current verified identity only. It needs the environment's IAM permission to connect to the backend. Test on a disposable development account. A foreign key cascades deletion to its profile.
- Browser sign-in uses the Amplify SDK cookie session store so Next can verify the user. The cross-host token cookie is script-readable. Keep untrusted scripts out of the app.

## Google and GitHub

Repeat the following separately for preview and production. Use distinct registrations so client IDs and secrets cannot cross environments. Confirm the serving backend, region, legacy Cognito user count and migration plan before enabling real signups.

1. Find the exact **backend** endpoint of the target environment. Use its origin without a trailing slash in place of BACKEND below. The web app hostname normally differs.
2. In Google Cloud Console, create or select the environment's project. Open Google Auth Platform. Configure Branding, support email, authorized domains, Audience and the basic openid, email and profile scopes. Add test users while testing. Under Clients create a Web application client. Add BACKEND/auth/callback/google as an authorized redirect URI. Save the client ID and secret separately. For production publish the external audience to production and complete any required verification.
3. In GitHub Settings → Developer settings → OAuth Apps, register a new OAuth app. Set the homepage to that environment's frontend URL and its authorization callback to BACKEND/auth/callback/github. Generate the secret. Keep secrets out of Git and shell history.
4. Set the public GOOGLE_CLIENT_ID and GITHUB_CLIENT_ID in your shell. Run `node scripts/configure-oauth.mjs preview` or replace preview with production or local. Review amplify.jsonc. The script writes client IDs and secret references only. Store GOOGLE_CLIENT_SECRET and GITHUB_CLIENT_SECRET as secret BACKEND variables in the matching Amplify environment. For local development use .secrets/client_secrets.env.
5. Confirm the applied auth configuration after an approved preview deployment. Test both providers, password registration, resend, password reset and logout. Confirm matching verified emails resolve to one user. Never exempt a provider from verification. See [Amplify account linking](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-social.html).

## Checks and release

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm audit` and `npm run build`. The migration tests use PGlite with a test-only auth schema, role and current-user function. Repeat under real authenticated Data API sessions in preview. The better-auth patch override addresses the dependency audit. Recheck compatibility when updating the Amplify SDK.

Verify the sign-in callbacks, RLS, server role, email delivery and account deletion in preview before release. See the [live release checks](docs/rebuild/release.md) for the preview status and remaining production steps. Keep the previous deployment available. Roll back by restoring the prior known-good deployment after approval, keeping model keys unset. A frontend rollback does not revert applied migrations. Preserve user data and correct migrations with forward changes.
