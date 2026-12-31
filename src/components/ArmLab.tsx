import { useState, useEffect, useRef } from "react";
import {
  Plus,
  Minus,
  Grid2X2,
  Save,
  RotateCcw,
  Orbit,
  Trash2,
} from "lucide-react";
import { home, limits, inverse, tip } from "./arm/model";
type Renderer = ReturnType<typeof import("./arm/scene").scene>;
const coords = (q: number[]) => tip(q).map((x) => x.toFixed(3));
export default function ArmLab({ scope = "" }: { scope?: string }) {
  const host = useRef<HTMLDivElement>(null),
    robot = useRef<Renderer | null>(null);
  const [q, setQ] = useState(home),
    [xyz, setXyz] = useState(coords(home)),
    [warning, setWarning] = useState(""),
    [poses, setPoses] = useState<number[][]>([]),
    [fallback, setFallback] = useState(false);
  useEffect(() => {
    try {
      if (scope)
        setPoses(
          JSON.parse(
            localStorage.getItem("sarisa." + scope + ".poses") || "[]",
          ),
        );
    } catch {}
    let active = true;
    import("./arm/scene")
      .then(({ scene }) => {
        if (active && host.current) {
          robot.current = scene(host.current);
          robot.current.pose(home);
        }
      })
      .catch(() => setFallback(true));
    return () => {
      active = false;
      robot.current?.dispose();
      robot.current = null;
    };
  }, [scope]);
  useEffect(() => {
    robot.current?.pose(q);
  }, [q]);
  function move(v: number[]) {
    setQ(v);
    setXyz(coords(v));
    setWarning(tip(v)[2] < 0 ? "Below ground" : "");
  }
  function save(v: number[][]) {
    setPoses(v);
    try {
      if (scope)
        localStorage.setItem("sarisa." + scope + ".poses", JSON.stringify(v));
    } catch {
      setWarning("Storage unavailable");
    }
  }
  function solve() {
    const target = xyz.map((x) => (x.trim() ? Number(x) : NaN));
    const v = inverse(target);
    if (!v) return setWarning("Check the target coordinates and joint limits.");
    move(v);
    if (target[2] >= 0)
      setWarning(
        "Residual " +
          Math.hypot(...tip(v).map((x, i) => x - target[i])).toExponential(2) +
          " mm",
      );
  }
  return (
    <div className="arm">
      <div>
        <button
          onClick={() => {
            move(home);
            robot.current?.reset();
          }}
        >
          <RotateCcw /> Reset
        </button>
        <button onClick={() => save([...poses, q])}>
          <Save /> Save pose
        </button>
      </div>
      <div className="viewport">
        <div ref={host} className="absolute inset-0" />
        <small>3 DOF · Kinematics only</small>
        {fallback ? (
          <p className="relative m-auto">
            WebGL 2 unavailable. Numerical controls remain active.
          </p>
        ) : (
          <div className="zoom">
            <button
              aria-label="Zoom in"
              onClick={() => robot.current?.zoom(1.25)}
            >
              <Plus />
            </button>
            <button
              aria-label="Zoom out"
              onClick={() => robot.current?.zoom(0.8)}
            >
              <Minus />
            </button>
            <button
              aria-label="Toggle grid"
              onClick={() => robot.current?.grid()}
            >
              <Grid2X2 />
            </button>
          </div>
        )}
      </div>
      <div className="joints">
        {limits.map(([min, max], i) => (
          <label key={i}>
            {["Base", "Shoulder", "Elbow"][i]}{" "}
            <output>{q[i].toFixed(1)}°</output>
            <input
              type="range"
              min={min}
              max={max}
              value={q[i]}
              step={0.01}
              onChange={(e) =>
                move(q.map((a, j) => (j === i ? +e.target.value : a)))
              }
            />
          </label>
        ))}
      </div>
      <div>
        XYZ (mm)
        {xyz.map((v, i) => (
          <input
            key={i}
            type="number"
            aria-label={"XYZ"[i]}
            value={v}
            onChange={(e) =>
              setXyz(xyz.map((x, j) => (j === i ? e.target.value : x)))
            }
          />
        ))}
        <button onClick={solve}>
          <Orbit /> Solve IK
        </button>
      </div>
      <p role="status">
        {warning} · Simulation only · no collision or hardware checks
      </p>
      <div>
        {poses.map((pose, i) => (
          <span className="flex" key={i}>
            <button onClick={() => move(pose)}>Pose {i + 1}</button>
            <button
              aria-label={"Delete pose " + (i + 1)}
              onClick={() => save(poses.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
