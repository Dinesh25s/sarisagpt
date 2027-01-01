import Auth from "@/components/Auth";
import { verifiedUser } from "@/lib/session";
import { admitted, signupsOpen, store } from "@/lib/router/db";
import Script from "next/script";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Brand } from "@/components/Brand";
import { Logout } from "@/components/Shell";

async function join(form: FormData) {
  "use server";
  const user = await verifiedUser();
  const token = form.get("cf-turnstile-response");
  const secret = process.env.TURNSTILE_SECRET;
  if (
    !user ||
    !secret ||
    typeof token !== "string" ||
    !token ||
    token.length > 2048
  )
    redirect("/signup?access=1&error=challenge");
  const result = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(6000),
    },
  )
    .then((r) => r.json())
    .catch(() => null);
  const host = (await headers()).get("host")?.split(":")[0];
  if (
    !host ||
    !result?.success ||
    result.hostname !== host ||
    result.action !== "join" ||
    !(await admitted(user.id, user.admin, true))
  )
    redirect("/signup?access=1&error=challenge");
  redirect("/chat");
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; access?: string }>;
}) {
  const params = await searchParams;
  const configured = !!process.env.AMPLIFY_BACKEND_URL;
  const open = !configured || (await signupsOpen());
  if (!params.access && open)
    return <Auth mode="signup" failed={!!params.error} />;
  const user = await verifiedUser();
  const key = process.env.TURNSTILE_SITE_KEY;
  const disabled =
    user &&
    (
      await store.query(
        "select 1 from sarisa.members where owner_id=$1 and disabled",
        [user.id],
      )
    ).length > 0;
  const challenge =
    user && open && !disabled && key && process.env.TURNSTILE_SECRET;
  return (
    <main className="area">
      <section className="center">
        <Brand />
        <h1>
          {challenge
            ? "Verify your access"
            : disabled
              ? "Account disabled"
              : open
                ? "Access unavailable"
                : "Sign-ups paused"}
        </h1>
        {challenge ? (
          <form action={join}>
            <Script
              src="https://challenges.cloudflare.com/turnstile/v0/api.js"
              strategy="afterInteractive"
            />
            <div
              className="cf-turnstile"
              data-sitekey={key}
              data-action="join"
            />
            {params.error && (
              <p role="alert">
                Verification failed. Reload this page and try again.
              </p>
            )}
            <button className="primary">Join workspace</button>
          </form>
        ) : (
          <p>Contact your workspace administrator for access.</p>
        )}
        {user ? <Logout /> : <Link href="/login">Back to sign in</Link>}
      </section>
    </main>
  );
}
