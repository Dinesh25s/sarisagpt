"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { backend } from "@/lib/client";
import { Brand } from "./Brand";
import Hero from "./Hero";

type Mode = "login" | "signup" | "reset-password";
function ProviderIcon({ google }: { google: boolean }) {
  return google ? (
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285f4"
        d="M23 12q0-1-.2-2H12v4.5h6.2q-.5 2-2.4 3.3v3h3.8Q23 17.7 23 12"
      />
      <path
        fill="#34a853"
        d="M12 23.5q4.6 0 7.6-2.7l-3.8-3q-1.5 1.1-3.8 1.1-4.5 0-6.4-4.7H1.7v3Q5.1 23.5 12 23.5"
      />
      <path
        fill="#fbbc05"
        d="M5.6 14.2a7 7 0 0 1 0-4.4v-3H1.7a11.5 11.5 0 0 0 0 10.4Z"
      />
      <path
        fill="#ea4335"
        d="M12 .5q-7 0-10.3 6.3l3.9 3Q7.4 5.1 12 5.1q2.6 0 4.5 1.8l3.4-3.4Q16.7.5 12 .5"
      />
    </svg>
  ) : (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .6a11.7 11.7 0 0 0-3.7 22.8c.6.1.8-.3.8-.6v-2.3c-3.3.7-4-1.4-4-1.4-.5-1.3-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.4-1.3-5.4-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11 11 0 0 1 5.9 0C17.4 4.7 18.4 5 18.4 5c.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.4 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A11.7 11.7 0 0 0 12 .6" />
    </svg>
  );
}
import { Theme } from "./Theme";
export default function Auth({
  mode,
  token,
  failed,
}: {
  mode: Mode;
  token?: string;
  failed?: boolean;
}) {
  const login = mode === "login",
    signup = mode === "signup",
    reset = mode === "reset-password";
  const [show, toggle] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState(
    failed ? "That link could not be used. Please try again." : "",
  );
  const [pending, setPending] = useState(false);
  const [verify, setVerify] = useState(false);
  const [done, setDone] = useState(false);
  const title = login
    ? "Welcome back"
    : signup
      ? "Create your account"
      : token
        ? "Set a new password"
        : "Reset your password";
  const subtitle = login
    ? "Sign in to your Sarisa GPT workspace."
    : signup
      ? "Get started with Sarisa GPT for free."
      : token
        ? "Use at least 10 characters."
        : "Enter your email to get a password reset link.";
  async function run(
    action: Mode | "google" | "github" | "resend",
    form?: FormData,
  ) {
    setPending(true);
    setMessage("");
    try {
      const client = backend();
      if (!client) {
        setMessage(
          "Sign-in is unavailable. This installation needs an Amplify backend.",
        );
        return;
      }
      const auth = client.auth;
      const callbackURL = location.origin + "/chat";
      const password = String(form?.get("password") || "");
      const address = email.trim();
      if (action === "google" || action === "github") {
        const { data, error } = await auth.signIn.social({
          provider: action,
          callbackURL,
        });
        if (!error && data.url) {
          location.assign(data.url);
          return;
        }
        throw error;
      }
      if (action === "login") {
        const { data, error } = await auth.signIn.email({
          email: address,
          password,
        });
        if (error) throw error;
        if (data.session?.user.emailVerified !== true) {
          setVerify(true);
          setMessage("Verify your email before signing in.");
          return;
        }
        location.replace("/chat");
        return;
      }
      if (action === "reset-password") {
        const { error } = token
          ? await auth.resetPassword({ token, newPassword: password })
          : await auth.requestPasswordReset({
              email: address,
              redirectTo: location.origin + "/reset-password",
            });
        if (error) throw error;
        setMessage(
          token
            ? "Password saved. You can now sign in."
            : "If your account exists, check your inbox for a reset link.",
        );
        setDone(true);
        return;
      }
      const { error } =
        action === "resend"
          ? await auth.resendVerificationEmail({ email: address, callbackURL })
          : await auth.signUp.email({
              email: address,
              password,
              name: String(form?.get("name")).trim(),
              callbackURL,
            });
      if (error) throw error;
      setVerify(true);
      setMessage(
        "Check your email for a verification link. Wait a minute before requesting another.",
      );
    } catch (err) {
      const e = err as { code?: string; status?: number };
      if (e?.code === "EMAIL_NOT_VERIFIED") setVerify(true);
      const messages: Record<string, string> = {
        INVALID_EMAIL_OR_PASSWORD:
          "Check your email and password and try again.",
        EMAIL_NOT_VERIFIED: "Verify your email to continue. Check your inbox.",
        PROVIDER_NOT_FOUND: "This sign-in provider is not configured yet.",
        INVALID_TOKEN: "This link is invalid or expired. Request a new link.",
        USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
          "Unable to create an account. Try signing in.",
      };
      setMessage(
        e?.status === 429
          ? "Too many attempts. Try again in a minute."
          : messages[e?.code || ""] ||
              "Unable to complete your request. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(mode, new FormData(event.currentTarget));
  }
  return (
    <main className="access">
      <section className="visual">
        <Brand />
        <Hero />
        <div className="caption">
          <h2>Think, build, discover.</h2>
          <p>Your chats, projects, and knowledge in one place.</p>
        </div>
      </section>
      <section className="panel">
        <Theme />
        <div className="form">
          <h1>{title}</h1>
          <p>{subtitle}</p>
          {!done && (
            <form onSubmit={submit}>
              {!reset && process.env.NEXT_PUBLIC_SOCIAL_LOGIN === "on" && (
                <>
                  <div className="social">
                    {(["google", "github"] as const).map((provider) => (
                      <button
                        type="button"
                        disabled={pending}
                        key={provider}
                        onClick={() => run(provider)}
                      >
                        <ProviderIcon google={provider === "google"} />
                        {provider === "google" ? "Google" : "GitHub"}
                      </button>
                    ))}
                  </div>
                  <div className="divider">or continue with email</div>
                </>
              )}
              {signup && (
                <label>
                  Full name
                  <input
                    required
                    name="name"
                    autoComplete="name"
                    placeholder="Your name"
                    pattern=".*\S.*"
                    maxLength={80}
                  />
                </label>
              )}
              {!token && (
                <label>
                  Email address
                  <input
                    required
                    name="email"
                    autoComplete="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setVerify(false);
                    }}
                  />
                </label>
              )}
              {(!reset || token) && (
                <div className="field">
                  <div className="row">
                    <label htmlFor="password">
                      {token ? "New password" : "Password"}
                    </label>
                    {login && (
                      <Link href="/reset-password">Forgot password?</Link>
                    )}
                  </div>
                  <div className="password">
                    <input
                      id="password"
                      required
                      name="password"
                      minLength={login ? 1 : 10}
                      maxLength={128}
                      type={show ? "text" : "password"}
                      autoComplete={login ? "current-password" : "new-password"}
                      placeholder={
                        login ? "Enter your password" : "At least 10 characters"
                      }
                    />
                    <button
                      className="icon"
                      type="button"
                      aria-label={show ? "Hide password" : "Show password"}
                      onClick={() => toggle(!show)}
                    >
                      {show ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                  {!login && (
                    <small>
                      Use 10–128 characters. Choose a unique password.
                    </small>
                  )}
                </div>
              )}
              <button className="primary" disabled={pending}>
                {login
                  ? "Sign in"
                  : signup
                    ? "Create account"
                    : token
                      ? "Save password"
                      : "Send reset link"}
                {pending ? <LoaderCircle className="spin" /> : <ArrowRight />}
              </button>
            </form>
          )}
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          {verify && (
            <button
              className="link"
              disabled={pending}
              onClick={() => run("resend")}
            >
              Resend verification email
            </button>
          )}
          <p className="switch">
            {login
              ? "Don’t have an account? "
              : signup
                ? "Already have an account? "
                : ""}
            <Link href={login ? "/signup" : "/login"}>
              {login ? "Sign up" : signup ? "Sign in" : "Back to sign in"}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
