"use client";
import { choices } from "@/lib/chat/modes";
import { useState, useEffect, type FormEvent } from "react";
import {
  KeyRound,
  Plus,
  RefreshCw,
  ChevronRight,
  ShieldCheck,
  Activity,
} from "lucide-react";
import {
  providers,
  type Dashboard,
  type KeyInfo,
  type Model,
  type Limits,
} from "@/lib/catalog";
import "./admin.css";
type Action = (command: Record<string, unknown>) => Promise<boolean>;
const currency = (n: number) =>
  "$" +
  (n / 1e6).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
const tabs = ["Providers", "Routes", "Limits", "Users", "Audit log"];
function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (b: boolean) => void;
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
function KeyForm({
  run,
  item,
  close,
}: {
  run: Action;
  item?: KeyInfo;
  close: () => void;
}) {
  const [kind, setKind] = useState("Gemini");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const field = e.currentTarget.elements.namedItem(
      "secret",
    ) as HTMLInputElement;
    field.value = "";
    const secret = f.get("secret");
    if (
      await run(
        item
          ? { action: "replace", id: item.id, secret }
          : { action: "add", kind, url: f.get("url") || "", secret },
      )
    )
      close();
  }
  return (
    <form className="box stack" onSubmit={submit}>
      <h2>{item ? "Replace " + item.kind + " key" : "Add a provider key"}</h2>
      {!item && (
        <label>
          Provider
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.keys(providers).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      )}
      {!item && kind === "Custom" && (
        <label>
          Public HTTPS API base URL
          <input
            required
            name="url"
            type="url"
            placeholder="https://provider.example/v1"
          />
        </label>
      )}
      <label>
        API key
        <input
          type="password"
          name="secret"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={4096}
        />
      </label>
      <small>
        Only the last four characters are shown after saving.{" "}
        {item &&
          "Replacing a key disables its routes until you test them again."}
      </small>
      <div className="actions">
        <button className="blue">Save key</button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function ModelForm({
  item,
  run,
  existing,
  close,
}: {
  item: KeyInfo;
  run: Action;
  existing?: Model;
  close: () => void;
}) {
  const [tier, setTier] = useState(existing?.tier || 1);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (
      await run({
        action: "save",
        max_output: Number(f.get("max_output")),
        modes: Object.fromEntries(
          choices.filter((k) => f.get(k)).map((k) => [k, Number(f.get(k))]),
        ),
        id: item.id,
        model: f.get("model"),
        tier,
        priority: Number(f.get("priority")),
        context_size: Number(f.get("context_size")),
        input_price: Number(f.get("input")),
        output_price: Number(f.get("output")),
        tools: f.has("tools"),
        images: f.has("images"),
      })
    )
      close();
  }
  return (
    <form className="box stack" onSubmit={submit}>
      <h2>Configure route</h2>
      <fieldset>
        <legend>Mode priorities · blank disables</legend>
        <div className="cols">
          {choices.map((k) => (
            <label key={k}>
              {k}
              <input
                type="number"
                min={1}
                max={9999}
                name={k}
                defaultValue={
                  existing?.modes?.[k] ??
                  (!existing && k === "Instant" ? 1 : "")
                }
              />
            </label>
          ))}
        </div>
        <label>
          Verified model output ceiling (tokens)
          <input
            type="number"
            min={256}
            max={128000}
            name="max_output"
            required
            defaultValue={existing?.max_output ?? 1500}
          />
        </label>
      </fieldset>
      <label>
        Model
        <select name="model" defaultValue={existing?.model} required>
          {item.catalog.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <div className="cols">
        <label>
          Tier
          <select value={tier} onChange={(e) => setTier(+e.target.value)}>
            <option value="1">1 · Free</option>
            <option value="2">2 · Paid</option>
            <option value="3">3 · Premium</option>
          </select>
        </label>
        <label>
          Priority
          <input
            name="priority"
            type="number"
            min={1}
            max={9999}
            required
            defaultValue={existing?.priority || 1}
          />
        </label>
        <label>
          Context window (tokens)
          <input
            name="context_size"
            type="number"
            min={1024}
            max={10000000}
            defaultValue={existing?.context_size}
            required
          />
        </label>
        {tier > 1 &&
          (["input", "output"] as const).map((n) => (
            <label key={n}>
              USD per million {n} tokens
              <input
                name={n}
                type="number"
                required
                min=".000001"
                step=".000001"
                defaultValue={
                  existing?.[n === "input" ? "input_price" : "output_price"]
                }
              />
            </label>
          ))}
      </div>
      <div className="actions">
        <label className="toggle">
          <input
            name="tools"
            type="checkbox"
            defaultChecked={existing?.tools}
          />
          Tools
        </label>
        <label className="toggle">
          <input
            name="images"
            type="checkbox"
            defaultChecked={existing?.images}
          />
          Images
        </label>
      </div>
      <small>
        {tier === 1
          ? "Only use a free route when billing is disabled at the provider."
          : "Enter maximum rates including reasoning tokens. The router reserves the full context plus output. Avoid models with extra fees."}{" "}
        Saving resets test status.
      </small>
      <div className="actions">
        <button className="blue">Save route</button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function Provider({
  item: k,
  models,
  run,
}: {
  item: KeyInfo;
  models: Model[];
  run: Action;
}) {
  const [editing, setEdit] = useState<"key" | "model" | Model>();
  const close = () => setEdit(undefined);
  const id = k.id;
  return (
    <details className="box provider">
      <summary>
        <ChevronRight size={18} />
        <span>
          <b>{k.kind}</b> ····{k.suffix}
          <small>
            {k.calls} calls · {currency(k.micros)} reserved
          </small>
        </span>
        <span className={"pill " + k.health}>
          {k.health === "invalid"
            ? "Invalid"
            : k.enabled
              ? k.health
              : "Disabled"}
        </span>
      </summary>
      <p>{k.endpoint}</p>
      <small>
        Estimated cost from token counts ·{" "}
        {k.reported ? currency(k.estimated) : "Unavailable"} ({k.reported} of{" "}
        {k.calls} calls reported)
      </small>
      {k.reason && (
        <p role="status">
          Last issue · {k.reason}{" "}
          {k.until_at &&
            " · Retry after " + new Date(k.until_at).toLocaleString()}
        </p>
      )}
      <Toggle
        label="Enabled"
        checked={k.enabled}
        onChange={(value) => run({ action: "key", id, value })}
      />
      {k.kind === "Gemini" && (
        <Toggle
          label="Use for speech (I verified paid billing and personal data permission)"
          checked={k.tts_paid}
          onChange={(value) => run({ action: "tts", id, value })}
        />
      )}
      <Toggle
        label="Allow personal data for all keys on this provider"
        checked={k.personal}
        onChange={(value) => {
          if (
            !value ||
            confirm(
              "Confirm that every enabled model and tier on this provider meets your privacy requirements.",
            )
          )
            run({ action: "personal", id: k.provider, value });
        }}
      />
      <div className="actions">
        <button
          disabled={!k.enabled}
          onClick={() => run({ action: "discover", id })}
        >
          Test key & list models
        </button>
        <button onClick={() => setEdit("key")}>Replace</button>
        <button
          onClick={() => {
            if (confirm("Delete this key and its routes? Usage will remain."))
              run({ action: "delete", id });
          }}
        >
          Delete
        </button>
        {k.catalog.length > 0 && (
          <button className="blue" onClick={() => setEdit("model")}>
            Add route
          </button>
        )}
      </div>
      {editing === "key" ? (
        <KeyForm item={k} run={run} close={close} />
      ) : (
        editing && (
          <ModelForm
            key={typeof editing === "string" ? editing : editing.id}
            item={k}
            run={run}
            existing={typeof editing === "string" ? undefined : editing}
            close={close}
          />
        )
      )}
      {models.map((m) => (
        <div key={m.id} className="route">
          <b>{m.model}</b>
          <small>
            {Object.entries(m.modes || {})
              .map(([k, v]) => k + " #" + v)
              .join(", ") || "No modes"}{" "}
            · Tier {m.tier} · Priority {m.priority} ·{" "}
            {m.context_size.toLocaleString()} tokens ·{" "}
            {m.tested ? "Test passed" : "Test required"}
          </small>
          <div className="actions">
            <button onClick={() => setEdit(m)}>Edit</button>
            <button
              disabled={!k.enabled}
              onClick={() => {
                if (
                  m.tier === 1 ||
                  confirm(
                    "Run a paid streaming check? This reserves up to " +
                      currency(
                        Math.ceil(
                          +m.input_price * m.context_size +
                            256 * +m.output_price,
                        ),
                      ) +
                      " from the shared budget.",
                  )
                )
                  run({ action: "probe", id: m.id });
              }}
            >
              Test stream{m.tools ? " & tools" : ""}
            </button>
            <button
              disabled={!m.tested}
              onClick={() =>
                run({ action: "model", id: m.id, value: !m.enabled })
              }
            >
              {m.enabled ? "Disable" : "Enable"}
            </button>
            <button
              onClick={() => {
                if (confirm("Remove this route?"))
                  run({ action: "remove", id: m.id });
              }}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
    </details>
  );
}
function Settings({ limits: l, run }: { limits: Limits; run: Action }) {
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run({
      action: "limits",
      budget: Math.round(Number(f.get("budget")) * 1e6),
      daily: Number(f.get("daily")),
      rpm: Number(f.get("rpm")),
      storage: Number(f.get("storage")),
      premium: f.has("premium"),
      signup: f.has("signup"),
    });
  }
  return (
    <form className="box stack" onSubmit={save}>
      <h2>Workspace limits</h2>
      <div className="cols">
        <label>
          Monthly budget (USD)
          <input
            name="budget"
            type="number"
            required
            min="0"
            step=".01"
            max="5"
            defaultValue={l.budget / 1e6}
          />
        </label>
        <label>
          Daily replies per user
          <input
            name="daily"
            type="number"
            required
            min="1"
            max="1000"
            defaultValue={l.daily}
          />
        </label>
        <label>
          Calls per user per minute
          <input
            name="rpm"
            type="number"
            required
            min="1"
            max="120"
            defaultValue={l.rpm}
          />
        </label>
        <label>
          Storage per user (MB)
          <input
            name="storage"
            type="number"
            required
            min="1"
            max="10000"
            defaultValue={l.storage}
          />
        </label>
      </div>
      <label className="toggle">
        <input type="checkbox" name="signup" defaultChecked={l.signup} />
        Allow new workspace members
      </label>
      <label className="toggle">
        <input type="checkbox" name="premium" defaultChecked={l.premium} />
        Allow premium routes
      </label>
      <small>
        Limits reset at midnight UTC. Storage includes saved messages.
        Membership controls access to this app. Amplify accounts are managed
        separately.
      </small>
      <button className="blue">Save limits</button>
    </form>
  );
}
async function read() {
  const response = await fetch("/api/admin", { cache: "no-store" });
  if (!response.ok) throw Error();
  return (await response.json()) as Dashboard;
}
export default function Admin({ owner }: { owner: string }) {
  const [data, setData] = useState<Dashboard>();
  const [tab, select] = useState(tabs[0]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    let active = true;
    read()
      .then((d) => {
        if (active) setData(d);
      })
      .catch(() => {
        if (active)
          setNote("Dashboard unavailable. Check the database connection.");
      });
    return () => {
      active = false;
    };
  }, []);
  const run: Action = async (body) => {
    setBusy(true);
    setNote("");
    try {
      const res = body.action
        ? await fetch("/api/admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        : null;
      const message = res ? (await res.json()).error : "";
      setData(await read());
      setNote(message || (res ? "Changes applied." : "Updated."));
      return !message;
    } catch {
      setNote("Unable to verify changes. Refresh before trying again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const pct = data?.limits.budget
    ? Math.floor((100 * data.spent) / data.limits.budget)
    : 0;
  return (
    <section className="admin">
      <div className="heading">
        <h1>Administration</h1>
        <button aria-label="Refresh" disabled={busy} onClick={() => run({})}>
          <RefreshCw size={16} />
        </button>
      </div>
      <p>Provider access, routing and workspace limits</p>
      <div role="status">
        {busy ? "Updating…" : note || (!data ? "Loading dashboard…" : "")}
      </div>
      {data && (
        <fieldset disabled={busy}>
          <div className="metrics">
            <article>
              <span>Monthly reservations</span>
              <strong>
                {currency(data.spent)}{" "}
                <small>/ {currency(data.limits.budget)}</small>
              </strong>
              <progress max={100} value={Math.min(pct, 100)} />
            </article>
            <article>
              <span>
                <KeyRound size={16} /> Enabled keys
              </span>
              <strong>{data.keys.filter((k) => k.enabled).length}</strong>
            </article>
            <article>
              <span>
                <Activity size={16} /> Daily replies per user
              </span>
              <strong>{data.limits.daily}</strong>
            </article>
          </div>
          {pct >= 50 && (
            <p className="notice">
              {pct >= 100
                ? "Budget reached"
                : pct >= 80
                  ? "Budget warning"
                  : "Half of the budget reserved"}{" "}
              · {pct}% reserved this month.
            </p>
          )}
          {data.keys.some((k) => k.health === "invalid") && (
            <p className="notice">
              An invalid key was disabled. Replace it to resume routing.
            </p>
          )}
          <div className="tabs">
            {tabs.map((t) => (
              <button
                aria-pressed={t === tab}
                key={t}
                onClick={() => {
                  select(t);
                  setNote("");
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "Providers" && (
            <div className="stack">
              <div className="heading">
                <h2>API keys</h2>
                <details>
                  <summary>Web search: {data.web ? "on" : "off"}</summary>
                  <form
                    className="stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      if (
                        await run({
                          action: "searchKey",
                          secret: new FormData(form).get("token"),
                        })
                      )
                        form.reset();
                    }}
                  >
                    <label>
                      Tavily key
                      <input
                        name="token"
                        type="password"
                        required
                        minLength={12}
                        autoComplete="new-password"
                      />
                    </label>
                    <button>Save encrypted key</button>
                    <button
                      type="button"
                      onClick={() => run({ action: "searchKey", secret: "" })}
                    >
                      Clear saved key and use environment fallback
                    </button>
                  </form>
                </details>
                <button className="blue" onClick={() => setAdding(true)}>
                  <Plus size={16} />
                  Add key
                </button>
              </div>
              {adding && <KeyForm run={run} close={() => setAdding(false)} />}
              {!data.keys.length && !adding && (
                <div className="box empty">
                  <ShieldCheck size={30} />
                  <h2>No keys configured</h2>
                  <p>
                    Add a key, discover its models and test a route. Personal
                    data is blocked by default.
                  </p>
                </div>
              )}
              {data.keys.map((k) => (
                <Provider
                  key={k.id}
                  item={k}
                  models={data.models.filter((m) => m.kid === k.id)}
                  run={run}
                />
              ))}
            </div>
          )}
          {tab === "Routes" && (
            <div className="stack">
              <h2>Routing order</h2>
              <p>
                Free routes run first. Lower priority numbers run earlier within
                each tier. Edit routes under Providers.
              </p>
              {!data.models.length && <p>No routes configured.</p>}
              {data.models.map((m) => {
                const k = data.keys.find((k) => k.id === m.kid);
                return (
                  <div key={m.id} className="box">
                    <b>{m.model}</b> · {k?.kind} ····{k?.suffix}
                    <small>
                      {Object.entries(m.modes || {})
                        .map(([k, v]) => k + " #" + v)
                        .join(", ") || "No modes"}{" "}
                      · Tier {m.tier} · Priority {m.priority} ·{" "}
                      {m.enabled ? "Enabled" : "Disabled"} ·{" "}
                      {k?.personal
                        ? "Private prompts allowed"
                        : "Private prompts blocked"}
                    </small>
                    <small>
                      USD per million tokens · {+m.input_price} input /{" "}
                      {+m.output_price} output
                    </small>
                  </div>
                );
              })}
            </div>
          )}
          {tab === "Limits" && (
            <Settings
              key={JSON.stringify(data.limits)}
              run={run}
              limits={data.limits}
            />
          )}
          {tab === "Users" &&
            data.members.map((u) => (
              <div key={u.id} className="route heading">
                <span>
                  {u.email}
                  <small>
                    {u.calls} calls · {currency(u.micros)} reserved
                  </small>
                </span>
                {owner !== u.id && (
                  <button
                    onClick={() =>
                      run({ action: "disable", id: u.id, value: !u.disabled })
                    }
                  >
                    {u.disabled ? "Re-enable" : "Disable"}
                  </button>
                )}
              </div>
            ))}
          {tab === "Audit log" &&
            (!data.audit.length ? (
              <p>No admin changes yet.</p>
            ) : (
              data.audit.map((a, i) => (
                <div key={i} className="route">
                  <b>{a.action}</b> · {a.target}
                  <small>
                    {new Date(a.created_at).toLocaleString()} ·{" "}
                    {data.members.find((u) => u.id === a.actor)?.email ||
                      a.actor}
                  </small>
                </div>
              ))
            ))}
        </fieldset>
      )}
    </section>
  );
}
