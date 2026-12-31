"use client";
import type { Input } from "./Desk";
import { useSaved } from "./Projects";
import { useRef, useState, useEffect } from "react";
import { runEkfPrecisionLandingTs } from "@/lib/ekf-precision-landing";
import { type OcrDocumentChunk } from "@/lib/hybrid-rag";
import reference from "@/data/landing.json";
import { ArrowRight, FlaskConical, Download, Monitor } from "lucide-react";
const steps = ["Ask", "Read", "Compare", "Run", "Report"];
const defaults = [
  "Simulator default · 45 mm",
  "Fixture A v1 · p. 27 · 40 mm",
  "Fixture A v2 · p. 29 · 50 mm",
];
function save(name: string, value: string) {
  const link = document.createElement("a");
  link.download = "landing." + name;
  link.href = URL.createObjectURL(
    new Blob([value], { type: "text/plain;charset=utf-8" }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
type Receipt = {
  rows: number[][];
  config: ReturnType<typeof runEkfPrecisionLandingTs>["config"];
  at: string;
  id: string;
  sourceLabel: string;
  approvedAt: string;
  costUsd: number;
  engine: string;
  matched: boolean;
  evidenceId: string;
};
export default function Study({
  chunks,
  scope,
  linked,
  notify,
}: {
  chunks: OcrDocumentChunk[];
  scope: string;
  linked: Input | null;
  notify: (s: string) => void;
}) {
  const sources = linked ? [...defaults, linked.label] : defaults;
  const [runs, archive] = useSaved<Receipt[]>(scope, "runs", []);
  const [sub, subscribe] = useState(false);
  const [step, go] = useState(linked ? 3 : 0),
    [source, pick] = useState(linked ? 3 : 0),
    [matched, match] = useState(false),
    [result, set] = useState<Receipt>(),
    [progress, update] = useState(0),
    [query, search] = useState(""),
    [error, warn] = useState("");
  const stop = useRef(false);
  const running = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const rows = result?.rows ?? reference;
  const mean = (i: number) =>
    (rows.reduce((a, r) => a + r[i], 0) / rows.length).toFixed(4);
  const exceptions = rows.filter((r) => r[1] >= r[2]).map((r) => r[0]);
  const noise =
    source === 3 && linked ? linked.value : [45, 40, 50][source] / 1000;
  const schedule = matched ? "Matched updates" : "Original updates";
  const summary =
    "EKF had lower 3D position RMSE in " +
    (30 - exceptions.length) +
    " of 30 simulated landings.";
  const caveat =
    result && matched
      ? "Both filters receive the same sensor updates. Gains and estimation methods differ."
      : "The filters receive different sensor updates. This comparison cannot isolate the effect of the algorithm.";
  const findings = chunks.filter((c) =>
    c.text.toLowerCase().includes(query.trim().toLowerCase()),
  );
  async function run() {
    if (running.current) return;
    const approvedAt = new Date().toISOString();
    running.current = true;
    stop.current = false;
    set(undefined);
    warn("");
    update(1);
    const batch: number[][] = [];
    try {
      for (let seed = 1; seed <= 30; seed++) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        if (stop.current) {
          subscribe(false);
          warn("Cancelled. No partial results saved.");
          return;
        }
        const r = runEkfPrecisionLandingTs(
          { seed, tagNoiseStdM: noise },
          matched,
        );
        batch.push([seed, r.ekfRmseM, r.complementaryRmseM, r.rawGpsRmseM]);
        update(seed);
        if (seed === 30) {
          const receipt = {
            sourceLabel: sources[source],
            approvedAt,
            costUsd: 0,
            engine: "landing-ts-v2",
            matched,
            evidenceId: source === 3 ? linked?.id || "" : "",
            rows: batch,
            at: new Date().toISOString(),
            config: r.config,
            id: crypto.randomUUID(),
          };
          set(receipt);
          archive([receipt, ...runs]);
          if (sub) {
            notify("Landing run finished · Open report");
            subscribe(false);
          }
          go(4);
        }
      }
    } catch {
      if (sub) {
        notify("Run failed · Review inputs");
        subscribe(false);
      }
      warn("Run interrupted. No partial results were published.");
    } finally {
      running.current = false;
      update(0);
    }
  }
  const report = [
    "# Landing accuracy",
    summary,
    "Mean per-run RMSE in metres — EKF " +
      mean(1) +
      ", complementary " +
      mean(2) +
      ", GPS XY + barometer Z " +
      mean(3) +
      ".",
    "Seeds with no EKF improvement — " + (exceptions.join(", ") || "none"),
    schedule,
    caveat,
    sources[source] +
      " mapped to tag position standard deviation. Fixtures are fictional.",
    "Seeds 1–30. 16 seconds per run, 50 ms steps. Tag dropout 6–9 seconds. Simulation only. No flight safety conclusion.",
    result?.at,
    result?.id,
  ].join("\n\n");
  return (
    <section className="study">
      <header>
        <span>
          <FlaskConical size={16} /> SIMULATION STUDY
        </span>
        <small>
          <Monitor size={15} /> Local session
        </small>
      </header>
      <h1>Landing accuracy</h1>
      <nav>
        {steps.map((s, i) => (
          <button
            key={s}
            disabled={!!progress}
            aria-pressed={step === i}
            onClick={() => go(i)}
          >
            {s}
          </button>
        ))}
      </nav>
      {step === 0 && (
        <article>
          <h2>Which filter tracks the landing more accurately?</h2>
          <p>
            Compare an extended Kalman filter (EKF) with a complementary filter
            during a three-second loss of the visual tag.
          </p>
          <button className="cta" onClick={() => go(1)}>
            Review evidence <ArrowRight size={16} />
          </button>
        </article>
      )}
      {step === 1 && (
        <article>
          <h2>Read the source material</h2>
          <p>
            Fictional examples from the acceptance plan. The revised value
            replaces 40 mm with 50 mm. Neither is measured flight data.
          </p>
          {sources.map((s, i) => (
            <label key={s}>
              <input
                type="radio"
                checked={source === i}
                onChange={() => {
                  pick(i);
                  set(undefined);
                }}
              />
              {s}
            </label>
          ))}
          <p>
            Assumption for this study — map position noise to tag standard
            deviation. Changing the source clears the run.
          </p>
          <input
            type="search"
            placeholder="Search passages from your library"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {!chunks.length ? (
            <p>Add documents in Knowledge to search your own passages here.</p>
          ) : (
            <details open={!!query}>
              <summary>{findings.length} indexed passages</summary>
              {findings.map((c) => (
                <p key={c.id}>
                  <strong>
                    {c.filename} · v{c.version ?? 1} · p. {c.page}
                  </strong>
                  <br />
                  {c.text}
                </p>
              ))}
            </details>
          )}
          <button className="cta" onClick={() => go(2)}>
            Compare metrics →
          </button>
        </article>
      )}
      {step === 2 && (
        <article>
          <h2>Can we compare these figures?</h2>
          <p>Fictional test cases · same nominal method and dataset</p>
          <label>
            A v1 · p. 28 — 3D trajectory RMSE of 0.20 m over 30 runs
          </label>
          <label>B — 2D final position error of 12 cm</label>
          <p>
            <strong>Incomparable.</strong> B measures only the endpoint in two
            dimensions. Converting 12 cm to 0.12 m does not make it a trajectory
            measurement. Neither figure enters the simulation.
          </p>
          <button className="cta" onClick={() => go(3)}>
            Configure run →
          </button>
        </article>
      )}
      {step === 3 && (
        <article>
          <h2>Review simulation inputs</h2>
          <p>
            {sources[source]} · Tag σ = {noise.toFixed(3)} m · Variance ={" "}
            {(noise * noise).toFixed(6)} m²
          </p>
          <p>
            Seeds 1–30 · 16 s each · 50 ms steps · Tag dropout 6–9 s · GPS σ =
            0.85 m
          </p>
          {[
            "Original updates — reproduce the kit with default noise",
            "Matched updates — same barometer, GPS and tag timing",
          ].map((s, i) => (
            <label key={s}>
              <input
                type="radio"
                disabled={!!progress}
                checked={matched === !!i}
                onChange={() => {
                  match(!!i);
                  set(undefined);
                }}
              />
              {s}
            </label>
          ))}
          <p>Browser only · $0 · No hardware commands or cloud inference</p>
          <label>
            <input
              type="checkbox"
              checked={sub}
              disabled={!!progress}
              onChange={(e) => subscribe(e.target.checked)}
            />
            Notify me here when this run finishes
          </label>
          {progress ? (
            <button
              className="cta"
              style={{ width: 185 }}
              onClick={() => (stop.current = true)}
            >
              Cancel · {progress}/30
            </button>
          ) : (
            <button className="cta" onClick={run}>
              Confirm &amp; run 30 seeds
            </button>
          )}
          {error}
        </article>
      )}
      {step === 4 && !result && (
        <article>
          <h2>No completed run</h2>
          <p>Review and approve the inputs before exporting a report.</p>
          <button className="cta" onClick={() => go(3)}>
            Review inputs →
          </button>
        </article>
      )}
      {(step === 0 || (step === 4 && result)) && (
        <article>
          <small>
            {result
              ? schedule + " · " + sources[source]
              : "Kit reference · Original updates · 45 mm"}
          </small>
          <h2>{summary}</h2>
          <p>Mean trajectory RMSE · lower is better</p>
          {["EKF", "Complementary", "GPS + barometer"].map((s, i) => (
            <div className="measure" key={s}>
              {s}
              <div>
                <div
                  style={{
                    width:
                      (100 * Number(mean(i + 1))) /
                        Math.max(...[1, 2, 3].map((j) => Number(mean(j)))) +
                      "%",
                    background: ["#6748ec", "#13978e", "#a3acc1"][i],
                  }}
                />
              </div>
              <strong>{mean(i + 1)} m</strong>
            </div>
          ))}
          <p>
            {caveat} Simulation only. These results do not establish flight
            safety.
          </p>
          <details>
            <summary>Inspect all 30 pairs</summary>
            <p>
              Seeds with no EKF improvement — {exceptions.join(", ") || "none"}
            </p>
            <table>
              <thead>
                <tr>
                  {["Seed", "EKF", "Comp.", "GPS + baro"].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r[0]}>
                    {r.map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          {result && (
            <footer>
              <button
                onClick={async () => {
                  try {
                    const response = await fetch("/landing-engine.txt");
                    if (!response.ok) throw Error();
                    const engine = await response.text();
                    save(
                      "cjs",
                      engine +
                        "\nconst manifest=" +
                        JSON.stringify(result) +
                        ";\n" +
                        'for(const [seed,...expected] of manifest.rows){const r=module.exports.runEkfPrecisionLandingTs({...manifest.config,seed},manifest.matched);require("node:assert/strict").deepEqual([r.ekfRmseM,r.complementaryRmseM,r.rawGpsRmseM],expected)} console.log("Verified",manifest.rows.length,"rows")',
                    );
                  } catch {
                    alert("Replay engine unavailable.");
                  }
                }}
              >
                Replay script
              </button>
              <button className="cta" onClick={() => save("md", report)}>
                <Download size={16} /> Report
              </button>
              <button
                onClick={() =>
                  save(
                    "csv",
                    "seed,ekf_rmse_m,complementary_rmse_m,gps_xy_baro_z_rmse_m\n" +
                      rows.map((r) => r.join(",")).join("\n"),
                  )
                }
              >
                CSV
              </button>
              <button
                onClick={() =>
                  save(
                    "json",
                    JSON.stringify(
                      {
                        ...result,
                        matched,
                        source: sources[source],
                        seeds: rows.map((r) => r[0]),
                        report,
                      },
                      null,
                      2,
                    ),
                  )
                }
              >
                Run record
              </button>
            </footer>
          )}
        </article>
      )}
      {step === 4 && runs.length > 0 && (
        <article>
          <h2>Run history · {runs.length}</h2>
          {runs.map((r) => {
            const i = sources.indexOf(r.sourceLabel);
            const stale =
              i < 0 || (!!r.evidenceId && linked?.id !== r.evidenceId);
            return (
              <button
                className="paperrow"
                key={r.id}
                disabled={stale}
                onClick={() => {
                  pick(i);
                  match(r.matched);
                  set(r);
                }}
              >
                {r.sourceLabel} · {r.matched ? "Matched" : "Original"}
                <small>
                  {r.at} ·{" "}
                  {stale ? "Source changed · review required" : "Open report"}
                </small>
              </button>
            );
          })}
        </article>
      )}
    </section>
  );
}
