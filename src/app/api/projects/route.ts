import { NextRequest, NextResponse } from "next/server";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { normalize } from "@/lib/snapshot";
import { archive } from "@/lib/archive";
const cookie = "__Host-sarisa";
const options = {
  secure: true,
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/",
};
const respond = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
function createVerifier(userPoolId: string, clientId: string) {
  return CognitoJwtVerifier.create({
    userPoolId,
    clientId,
    tokenUse: "access",
  });
}
let verifier: ReturnType<typeof createVerifier> | undefined;
export async function POST(req: NextRequest) {
  const {
    SARISA_ACCOUNT_SYNC,
    SARISA_ACCOUNT_ORIGIN: origin,
    SARISA_COGNITO_POOL: pool,
    SARISA_COGNITO_CLIENT: app,
    SARISA_PROJECT_TABLE: table,
  } = process.env;
  if (
    SARISA_ACCOUNT_SYNC !== "1" ||
    !origin?.startsWith("https://") ||
    !pool ||
    !app ||
    !table
  )
    return respond({ error: "Account archives are off." }, 403);
  if (
    req.headers.get("origin") !== origin ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return respond({ error: "Invalid origin or format" }, 403);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string")
    return respond({ error: "Invalid request" }, 400);
  const { action } = body;
  if (action === "logout") {
    const r = respond({ signedOut: true });
    r.cookies.set(cookie, "", { ...options, maxAge: 0 });
    return r;
  }
  const token =
    action === "session"
      ? req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]
      : req.cookies.get(cookie)?.value;
  if (!token) return respond({ error: "Sign in required" }, 401);
  verifier ??= createVerifier(pool, app);
  const identity = await verifier.verify(token).catch(() => null);
  if (!identity?.sub) return respond({ error: "Session expired" }, 401);
  if (action === "session") {
    const r = respond({ ready: true });
    r.cookies.set(cookie, token, {
      ...options,
      maxAge: Math.min(900, identity.exp - Math.floor(Date.now() / 1000)),
    });
    return r;
  }
  try {
    if (action === "save") {
      const clean = normalize(body.content);
      body.content = JSON.stringify(clean);
      body.name = clean.name;
    }
    return respond(await archive(identity.sub, table, action, body));
  } catch {
    return respond(
      {
        error:
          "Archive operation failed. Check snapshot size and account access.",
      },
      400,
    );
  }
}
