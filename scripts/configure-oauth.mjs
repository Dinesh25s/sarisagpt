// Writes public client IDs and references only. Secrets belong to the Amplify backend.
import { readFileSync, writeFileSync } from "node:fs";
const env = process.argv[2];
if (!["preview", "production", "local"].includes(env))
  throw Error("Choose local, preview or production.");
const config = JSON.parse(readFileSync("amplify.jsonc", "utf8"));
const auth = (env === "local" ? config : config.env[env]).backend.auth;
const google = process.env.GOOGLE_CLIENT_ID;
const github = process.env.GITHUB_CLIENT_ID;
if (
  !google?.endsWith(".apps.googleusercontent.com") ||
  !github?.match(/^[A-Za-z0-9_.-]+$/)
)
  throw Error("Supply GOOGLE_CLIENT_ID and GITHUB_CLIENT_ID.");
auth.socialProviders = {
  google: { clientId: google, clientSecret: "${env:GOOGLE_CLIENT_SECRET}" },
  github: { clientId: github, clientSecret: "${env:GITHUB_CLIENT_SECRET}" },
};
writeFileSync("amplify.jsonc", JSON.stringify(config, null, 2) + "\n");
