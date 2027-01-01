"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ArrowUpRight,
  Download,
  Shield,
  Trash2,
  RefreshCw,
  Check,
  UserRound,
  AudioLines,
  Brain,
  LockKeyhole,
} from "lucide-react";
import { backend } from "@/lib/client";
import { removeAccount } from "@/app/(workspace)/settings/actions";
import { Logout } from "./Shell";
import Memory from "./assist/Memory";
import VoiceFields from "./assist/VoiceFields";
import type { Preferences as Voice } from "@/lib/assist/session";
import type { Account, Preferences } from "@/lib/settings/types";
import { settings, archive } from "@/lib/settings/client";
import { size } from "@/lib/projects/types";
import "./settings.css";
const sections = [
  ["Profile", UserRound],
  ["Voice & appearance", AudioLines],
  ["Memory", Brain],
  ["Data & privacy", LockKeyhole],
] as const;
function Meter({
  name,
  value,
  max,
  children,
}: {
  name: string;
  value: number;
  max: number;
  children: ReactNode;
}) {
  return (
    <div className="st-meter">
      <span>{name}</span>
      <strong>{children}</strong>
      <progress aria-label={name} max={max || 1} value={Math.min(value, max)} />
    </div>
  );
}
function Device({ owner }: { owner: string }) {
  const [theme, setTheme] = useState(""),
    [motion, setMotion] = useState(false),
    [voices, list] = useState<SpeechSynthesisVoice[]>([]),
    [error, warn] = useState(""),
    [output, enable] = useState(false);
  const [s, set] = useState<Voice>({
    voice: "",
    spoken: true,
    review: false,
    rate: 1,
    language: "",
  });
  const key = "sarisa.voice." + owner;
  useEffect(() => {
    const root = document.documentElement,
      synth = window.speechSynthesis;
    const refresh = () => list(synth?.getVoices() || []);
    const sync = () => setTheme(root.dataset.theme || "");
    const timer = setTimeout(() => {
      refresh();
      sync();
      enable(!!synth && !!window.SpeechSynthesisUtterance);
      setMotion(root.dataset.motion === "reduce");
      try {
        const v = JSON.parse(localStorage.getItem(key) || "{}");
        set({
          voice: typeof v.voice === "string" ? v.voice : "",
          language: v.language || navigator.language,
          spoken: !!synth && v.spoken !== false,
          review: v.review === true,
          rate: v.rate >= 0.6 && v.rate <= 1.6 ? Number(v.rate) : 1,
        });
      } catch {
        warn("Browser preferences unavailable.");
      }
    }, 0);
    window.addEventListener("sarisa-theme", sync);
    synth?.addEventListener("voiceschanged", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("sarisa-theme", sync);
      synth?.removeEventListener("voiceschanged", refresh);
    };
  }, [key]);
  function remember(name: string, value: string) {
    try {
      localStorage.setItem(name, value);
    } catch {
      warn("These changes could not be saved in your browser.");
    }
  }
  return (
    <>
      <h2>Appearance</h2>
      <p>
        Changes apply immediately on this browser. System accessibility settings
        still apply.
      </p>
      <label>
        Color theme
        <select
          value={theme}
          onChange={(e) => {
            setTheme(e.target.value);
            document.documentElement.dataset.theme = e.target.value;
            remember("theme", e.target.value);
          }}
        >
          <option value="">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={motion}
          onChange={(e) => {
            setMotion(e.target.checked);
            const value = e.target.checked ? "reduce" : "";
            document.documentElement.dataset.motion = value;
            remember("motion", value);
          }}
        />{" "}
        Reduce motion
      </label>
      <hr />
      <h2>Assist voice</h2>
      <p>
        Voices depend on your device. Speech services may process audio and text
        remotely.
      </p>
      <VoiceFields
        s={s}
        voices={voices}
        output={output}
        preference={(patch) => {
          const next = { ...s, ...patch };
          set(next);
          remember(key, JSON.stringify(next));
        }}
      />
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function Privacy({ owner, email }: { owner: string; email: string }) {
  const [confirmation, type] = useState(""),
    [pending, work] = useState(false),
    [busy, exporting] = useState(false),
    [status, notify] = useState(""),
    [failure, warn] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function download() {
    const task = new AbortController();
    controller.current = task;
    exporting(true);
    warn("");
    try {
      await archive(owner, notify, task.signal);
      notify("ZIP prepared. Check your browser downloads.");
    } catch (e) {
      notify("");
      warn(
        task.signal.aborted
          ? "Export cancelled."
          : e instanceof Error
            ? e.message
            : "Export failed. Try again.",
      );
    } finally {
      exporting(false);
    }
  }
  async function remove() {
    if (pending || busy || confirmation !== email) return;
    work(true);
    warn("");
    try {
      if (!(await removeAccount(confirmation, owner))) throw Error();
      try {
        localStorage.removeItem("sarisa.voice." + owner);
        sessionStorage.removeItem("knowledge-question");
      } catch {}
      await backend()
        ?.auth.signOut()
        .catch(() => {});
      location.replace("/login");
    } catch {
      work(false);
      warn(
        "Deletion could not be confirmed. Check your session and try again.",
      );
    }
  }
  return (
    <>
      <h2>Export your data</h2>
      <p>
        Download a private ZIP containing your profile, preferences,
        conversations and attachments, projects, notes, memories, usage and
        original uploads. Large exports need enough browser memory.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => (busy ? controller.current?.abort() : download())}
      >
        <Download />
        {busy ? "Cancel export" : "Download ZIP"}
      </button>
      {status && <p role="status">{status}</p>}
      <hr />
      <h2>Session</h2>
      <p>Sign out of SarisaGPT on this device.</p>
      <Logout />
      <hr />
      <details>
        <summary>
          <Trash2 />
          Delete account
        </summary>
        <p>
          This permanently removes your account, chats, projects, notes,
          memories and settings. Originals are queued for deletion. Usage
          records without an account link and administrative audit records
          remain. This cannot be undone.
        </p>
        <label>
          Type {email} to confirm
          <input
            type="email"
            autoComplete="off"
            value={confirmation}
            disabled={pending}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="st-delete"
          disabled={pending || busy || confirmation !== email}
          onClick={remove}
        >
          {pending ? "Deleting…" : "Permanently delete my account"}
        </button>
      </details>
      {failure && <p role="alert">{failure}</p>}
    </>
  );
}
export default function Profile({
  owner,
  email,
  admin,
}: {
  owner: string;
  email: string;
  admin: boolean;
}) {
  const [data, set] = useState<Account>(),
    [draft, edit] = useState<Preferences>(),
    [tab, select] = useState(0),
    [error, warn] = useState(""),
    [message, notify] = useState(""),
    [saving, saveBusy] = useState(false),
    [revision, refresh] = useState(0),
    [loading, load] = useState(true);
  useEffect(() => {
    const c = new AbortController();
    settings<Account>(owner, "", undefined, c.signal)
      .then((r) => {
        if (!c.signal.aborted) {
          set(r);
          edit(r.profile);
          warn("");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) warn(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) load(false);
      });
    return () => c.abort();
  }, [owner, revision]);
  function update(p: Partial<Preferences>) {
    if (draft) edit({ ...draft, ...p });
    notify("");
  }
  async function save() {
    if (!draft || !data || saving) return;
    saveBusy(true);
    warn("");
    notify("");
    try {
      const profile = await settings<Preferences>(owner, "", draft);
      edit(profile);
      set({ ...data, profile });
      notify("Changes saved.");
    } catch (e) {
      warn((e as Error).message);
    } finally {
      saveBusy(false);
    }
  }
  const u = data?.usage,
    dirty =
      draft && data && JSON.stringify(draft) !== JSON.stringify(data.profile);
  useEffect(() => {
    if (!dirty) return;
    function protect(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  return (
    <section className="st">
      <header>
        <div>
          <h1>Settings</h1>
          <p>{email}</p>
        </div>
        {admin && (
          <a href="/settings/admin">
            <Shield />
            Admin
            <ArrowUpRight />
          </a>
        )}
      </header>
      <div className="st-usage">
        <div className="st-line">
          <h2>Usage today</h2>
          <button
            aria-label="Refresh usage"
            disabled={loading || saving || !!dirty}
            onClick={() => {
              load(true);
              refresh((n) => n + 1);
            }}
          >
            <RefreshCw />
          </button>
        </div>
        {u ? (
          <>
            <div className="st-meters">
              <Meter name="Daily replies" value={u.today} max={u.daily}>
                {u.remaining} of {u.daily} left
              </Meter>
              <Meter name="Past minute" value={u.minute} max={u.rpm}>
                {u.minute} of {u.rpm} used
              </Meter>
              <Meter name="Account storage" value={u.used} max={u.limit}>
                {size(u.used)} / {size(u.limit)}
              </Meter>
            </div>
            <p>
              {u.calls} model calls · {Number(u.tokens).toLocaleString()}{" "}
              reported tokens · Daily reset{" "}
              {new Date(u.reset).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              local time
            </p>
          </>
        ) : (
          <p>{loading ? "Loading usage…" : "Usage unavailable."}</p>
        )}
      </div>
      <div className="st-tabs">
        {sections.map(([name, Icon], i) => (
          <button
            key={name}
            aria-pressed={tab === i}
            onClick={() => {
              if (tab === 0 && dirty && i !== 0) {
                if (!confirm("Discard unsaved profile changes?")) return;
                edit(data?.profile);
                notify("");
              }
              select(i);
            }}
          >
            <Icon />
            {name}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="st-body">
        {tab === 0 && draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={saving || loading}>
              <h2>Profile</h2>
              <label>
                Display name
                <input
                  value={draft.display_name}
                  required
                  maxLength={80}
                  onChange={(e) => update({ display_name: e.target.value })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.use_name}
                  onChange={(e) => update({ use_name: e.target.checked })}
                />{" "}
                Share my name with Chat and Assist
              </label>
              <hr />
              <h2>Assistant preferences</h2>
              <p>
                Style, language and instructions accompany new messages to your
                AI provider.
              </p>
              <div className="st-fields">
                <label>
                  Response style
                  <select
                    value={draft.response_style}
                    onChange={(e) =>
                      update({
                        response_style: e.target
                          .value as Preferences["response_style"],
                      })
                    }
                  >
                    {["Balanced", "Concise", "Detailed"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Reply language
                  <input
                    maxLength={48}
                    value={draft.reply_language}
                    placeholder="Match my message"
                    onChange={(e) => update({ reply_language: e.target.value })}
                  />
                </label>
              </div>
              <label>
                Custom instructions
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={draft.instructions}
                  placeholder="How would you like Sarisa to respond?"
                  onChange={(e) => update({ instructions: e.target.value })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.recall_memory}
                  onChange={(e) => update({ recall_memory: e.target.checked })}
                />{" "}
                Let Assist recall saved memories
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.recall_notes}
                  onChange={(e) => update({ recall_notes: e.target.checked })}
                />{" "}
                Let Assist search my notes and documents
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.web_enabled !== false}
                  onChange={(e) => update({ web_enabled: e.target.checked })}
                />{" "}
                Allow web search, papers, weather and public pages
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.save_chats}
                  onChange={(e) => update({ save_chats: e.target.checked })}
                />{" "}
                Save new chat replies in Knowledge
              </label>
            </fieldset>
            <div className="st-line st-save">
              <span role="status">{dirty ? "Unsaved changes" : message}</span>
              <button
                className="st-primary"
                disabled={
                  saving || loading || !dirty || !draft.display_name.trim()
                }
              >
                <Check />
                {saving ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        )}
        {tab === 0 && !draft && (
          <p>
            {loading ? "Loading settings…" : "Refresh to load your profile."}
          </p>
        )}
        {tab === 1 && <Device owner={owner} />}
        {tab === 2 && (
          <>
            <h2>Saved memories</h2>
            <Memory selected="" />
          </>
        )}
        {tab === 3 && <Privacy owner={owner} email={email} />}
      </div>
    </section>
  );
}
