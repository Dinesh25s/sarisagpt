# Amplify release checks

The Mumbai Gen 3 app is sarisagpt. Production tracks main and served the robotics site at the start of this release. The original deployment was qmadmgbr9r. Use the verified rebuild deployment d4n2qxkt94 as the rollback target for the GitHub sync. These checks supersede the initial access findings in phase 0.

[Preview login](https://preview-adzj--sarisagpt.amplify.app/login) uses the source-upload branch. Deployment 67ilda0kib applied migrations 001 through 007. A browser sign-in with invalid credentials reached Amplify Auth and returned 401. Guest requests to settings, projects, history and admin returned 403. Use the [preview backend](https://source-upload-e0e229--sarisagpt.backend.amplify.app) for preview OAuth callbacks only.

The sarisa-preview-files S3 integration passed encryption, public access block and CORS checks. A 17-byte test object at checks/preview.txt was retained. Its SHA-256 matched on HEAD and anonymous GET returned 403. Test an authenticated upload, signed download and cross-user denial through the app before release.

Deployment wbxzallwlp reused all seven migrations and added a sensitive preview encryption key. AWS accepted scope ALL for build and runtime. Keep builds trusted and never expose this variable through public Next.js configuration. An unrelated origin received 403 for the upload preflight.

## Production

The owner approved verified re-enrollment. The single unconfirmed Cognito account remains unchanged. Its email was copied directly into sensitive ADMIN_EMAILS in production. Register at [production signup](https://sarisagpt.amplify.app/signup) with that same address and a new password. Follow the verification link, then sign in and check Settings → Admin. No password or verified status was imported.

The production integration sarisa-production-files uses a separate bucket. The retained 20-byte checks/production.txt object passed the SHA-256 and AES256 checks. Anonymous GET and a preview-origin PUT preflight returned 403. The production PUT preflight returned 200. Production has its own sensitive SARISA_MASTER_KEY. Preserve it across deployments.

Keep preview unfunded. Only enable provider keys after verifying production login, admin access and file isolation. Use a dedicated provider project with a hard spending cap where available. Set accurate maximum rates before testing a model. Migration 002 sets the application limit to $5 per UTC month. Preview and production have separate ledgers. Track infrastructure charges separately.

Production deployment d4n2qxkt94 was submitted as a source archive with SHA-256
`76c6a22656464135d4651ee4e627eaf343ce01f8bdfadfc9f72eae8c1e14e80f`.
Amplify automatically deploys pushes to GitHub main. This sync includes the source from the verified archive, plus repository documentation and CI. Check the live deployment commit after each push. Never commit server secrets or provider keys.

Amplify reported success for all seven production migrations, build and deployment, with 100% of production traffic routed to this release. Initial /signup checks failed because the environment roles lacked database token permissions. Both environment roles now have a SarisaGPTDatabaseAndFiles inline policy limited to their exact branch, the Amplify token audience and their bucket's projects and knowledge prefixes. Review it if a branch or bucket changes.

After the permissions fix, /signup returned 200 on both environments. Production Chrome checks passed at 390px and 1360px. Production /chat redirected guests to login. Invalid login reached https://sarisagpt.backend.amplify.app and returned 401. Guest reads of settings, projects, history and admin returned 403. The owner still needs to complete email verification. Authenticated uploads, admin access, provider billing and real inference remain untested.
