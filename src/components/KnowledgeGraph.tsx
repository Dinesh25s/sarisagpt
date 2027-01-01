"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { Note } from "@/lib/knowledge/types";
import { network, colors, links, kind } from "@/lib/knowledge/graph";
import { api } from "@/lib/knowledge/client";
export default function KnowledgeGraph({
  notes,
  open,
}: {
  notes: Note[];
  open: (n: Note) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    box = useRef<HTMLDivElement>(null);
  const [search, find] = useState(""),
    [tag, filter] = useState(""),
    [type, select] = useState(""),
    [flat, toggle] = useState(false),
    [list, show] = useState(false),
    [reset, restart] = useState(0),
    [similar, set] = useState<string[][]>([]),
    [error, report] = useState(""),
    [chosen, pick] = useState<Note>(),
    [preview, display] = useState("");
  const items = useMemo(
    () =>
      notes
        .filter(
          (n) =>
            (!tag || n.tags.includes(tag)) &&
            (!type || kind(n) === type) &&
            n.title.toLowerCase().includes(search.toLowerCase()),
        )
        .slice(0, 500),
    [notes, tag, type, search],
  );
  useEffect(() => {
    let live = true;
    fetch("/api/knowledge?graph", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((rows) => {
        if (live) {
          set(rows);
          report("");
        }
      })
      .catch(() => {
        if (live) report("Semantic links unavailable.");
      });
    return () => {
      live = false;
    };
  }, [notes, reset]);
  useEffect(() => {
    if (!chosen) return;
    let live = true;
    api<{ body: string }>({ action: "read", id: chosen.id })
      .then((r) => {
        if (live) display(r.body.slice(0, 350) || "No extracted text");
      })
      .catch(() => {
        if (live) display("Could not load preview.");
      });
    return () => {
      live = false;
    };
  }, [chosen]);
  useEffect(() => {
    const el = host.current;
    if (!el || list || !items.length) return;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      const t = setTimeout(() => show(true));
      return () => clearTimeout(t);
    }
    const canvas = renderer.domElement;
    el.replaceChildren(canvas);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(48, 1, 0.1, 250);
    const controls = new OrbitControls(camera, canvas);
    controls.enableRotate = !flat;
    controls.minDistance = 1;
    controls.maxDistance = 100;
    const span = Math.max(3, Math.sqrt(items.length) * 0.7);
    const composer = new EffectComposer(renderer);
    const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.72, 0.38, 0.42);
    const output = new OutputPass();
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloom);
    composer.addPass(output);
    function resize() {
      if (!el) return;
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.position.set(0, 0, Math.min(95, (span * 3) / Math.min(1, w / h)));
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const edges = network(items, similar);
    const points = items.map((n, i) => {
      const label = document.createElement("button");
      label.textContent = n.title;
      label.onclick = () => focus(i);
      el.append(label);
      const r = span * Math.sqrt(i / items.length);
      return {
        p: new T.Vector3(
          r * Math.sin(i * 2.4),
          r * Math.cos(i * 2.4),
          flat ? 0 : Math.sin(i * 13) * r * 0.5,
        ),
        v: new T.Vector3(),
        near: new Set<number>(),
        label,
      };
    });
    edges.forEach(({ a, b }) => {
      points[a].near.add(b);
      points[b].near.add(a);
    });
    const nodes = new T.InstancedMesh(
      new T.SphereGeometry(1, 12, 10),
      new T.MeshBasicMaterial(),
      items.length,
    );
    nodes.frustumCulled = false;
    const stars = new T.Points(
      new T.BufferGeometry().setFromPoints(
        Array.from({ length: 1500 }, () =>
          new T.Vector3().randomDirection().multiplyScalar(115),
        ),
      ),
      new T.PointsMaterial({ color: 0x7e98c2, size: 0.12 }),
    );
    const lines = new T.LineSegments(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.48,
      }),
    );
    const paths = edges.map(
      ({ a, b, type }) =>
        new T.QuadraticBezierCurve3(points[a].p, new T.Vector3(), points[b].p),
    );
    const positions = new T.BufferAttribute(
      new Float32Array(edges.length * 48),
      3,
    );
    lines.geometry.setAttribute("position", positions);
    lines.geometry.setAttribute(
      "color",
      new T.Float32BufferAttribute(
        edges.flatMap((e) =>
          Array(16).fill(new T.Color(links[e.type]).toArray()).flat(),
        ),
        3,
      ),
    );
    const dots = new T.Points(
      new T.BufferGeometry(),
      new T.PointsMaterial({ color: 0xffffff, size: 0.065 }),
    );
    const particles = new T.BufferAttribute(
      new Float32Array(edges.length * 3),
      3,
    );
    dots.geometry.setAttribute("position", particles);
    lines.frustumCulled = dots.frustumCulled = false;
    scene.add(stars, nodes, lines, dots);
    let hover = -1,
      frame = 0,
      tick = 0,
      visible = true,
      fly = -1;
    const reduced =
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "reduce";
    const ray = new T.Raycaster(),
      delta = new T.Vector3(),
      matrix = new T.Matrix4();
    function focus(i: number) {
      fly = i;
      display("Loading…");
      pick(items[i]);
    }
    function hit(e: MouseEvent) {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - r.left) * 2) / r.width - 1,
          1 - ((e.clientY - r.top) * 2) / r.height,
        ),
        camera,
      );
      return ray.intersectObject(nodes)[0]?.instanceId ?? -1;
    }
    canvas.onpointermove = (e) => {
      hover = hit(e);
      canvas.style.cursor = hover >= 0 ? "pointer" : "grab";
    };
    canvas.onpointerleave = () => {
      hover = -1;
    };
    canvas.onclick = (e) => {
      const i = hit(e);
      if (i >= 0) focus(i);
    };
    controls.addEventListener("start", () => {
      fly = -1;
    });
    function simulate() {
      points.forEach(({ p, v }, i) => {
        v.addScaledVector(p, -0.004);
        for (let j = 0; j < i; j++) {
          delta
            .subVectors(p, points[j].p)
            .multiplyScalar(0.018 / Math.max(0.08, delta.lengthSq()));
          v.add(delta);
          points[j].v.sub(delta);
        }
      });
      edges.forEach(({ a, b }) => {
        delta.subVectors(points[a].p, points[b].p);
        delta.multiplyScalar(0.025 * (1 - 1.4 / Math.max(0.1, delta.length())));
        points[a].v.sub(delta);
        points[b].v.add(delta);
      });
      points.forEach(({ p, v }) =>
        p.add(v.multiplyScalar(0.72 * (1 - tick / 100))),
      );
      tick++;
    }
    function draw(time: number) {
      frame = requestAnimationFrame(draw);
      if (!visible || document.hidden) return;
      const moving = tick < 90;
      if (moving) {
        do {
          simulate();
        } while (reduced && tick < 90);
        paths.forEach((curve, i) => {
          curve.v1.lerpVectors(curve.v0, curve.v2, 0.5);
          const bend = 0.14 + 0.13 * Object.keys(links).indexOf(edges[i].type);
          curve.v1.x += bend;
          curve.v1.y += bend;
          for (let j = 0; j < 16; j++)
            curve
              .getPoint(Math.ceil(j / 2) / 8, delta)
              .toArray(positions.array, (16 * i + j) * 3);
        });
        positions.needsUpdate = true;
        nodes.computeBoundingSphere();
      }
      dots.visible = !reduced;
      if (!reduced) {
        paths.forEach((path, i) =>
          path
            .getPoint((time / 3700 + i * 0.37) % 1, delta)
            .toArray(particles.array, i * 3),
        );
        particles.needsUpdate = true;
      }
      if (fly >= 0) {
        const target = points[fly].p;
        controls.target.lerp(target, reduced ? 1 : 0.11);
        camera.position.lerp(
          delta.copy(target).add(new T.Vector3(0, 0, 4)),
          reduced ? 1 : 0.11,
        );
        if (camera.position.distanceTo(delta) < 0.01) fly = -1;
      }
      controls.update();
      camera.updateMatrixWorld();
      const occupied: { x: number; y: number }[] = [];
      points.forEach(({ p, near, label }, i) => {
        const active = hover < 0 || hover === i || near.has(hover);
        const size =
          (0.095 + 0.028 * Math.sqrt(near.size)) * (i === hover ? 1.6 : 1);
        nodes.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(p));
        nodes.setColorAt(
          i,
          new T.Color(colors[kind(items[i])]).multiplyScalar(
            active ? 1.35 : 0.16,
          ),
        );
        delta.copy(p).project(camera);
        const x = ((1 + delta.x) * canvas.clientWidth) / 2,
          y = ((1 - delta.y) * canvas.clientHeight) / 2;
        label.hidden =
          !active ||
          Math.abs(delta.z) > 1 ||
          x < 0 ||
          y < 0 ||
          x > canvas.clientWidth ||
          y > canvas.clientHeight ||
          occupied.some(
            (b) => Math.abs(b.x - x) < 122 && Math.abs(b.y - y) < 28,
          );
        if (!label.hidden) {
          occupied.push({ x, y });
          label.style.left = x + "px";
          label.style.top = y + "px";
          label.style.opacity = String(
            Math.min(1, 14 / p.distanceTo(camera.position)),
          );
        }
      });
      nodes.instanceMatrix.needsUpdate = true;
      nodes.instanceColor!.needsUpdate = true;
      if (moving) nodes.computeBoundingSphere();
      composer.render();
    }
    const inView = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    inView.observe(el);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      inView.disconnect();
      controls.dispose();
      [nodes, lines, dots, stars].forEach((o) => {
        o.geometry.dispose();
        o.material.dispose();
      });
      nodes.dispose();
      bloom.dispose();
      output.dispose();
      composer.dispose();
      renderer.dispose();
      el.replaceChildren();
    };
  }, [items, flat, list, similar, reset]);
  return (
    <div className="graph-box" ref={box}>
      <div className="graph-actions">
        <input
          type="search"
          aria-label="Find node"
          placeholder="Find a title"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <select
          aria-label="Type"
          value={type}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All types</option>
          {Object.keys(colors).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Tag"
          value={tag}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All tags</option>
          {Array.from(new Set(notes.flatMap((n) => n.tags))).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <button onClick={() => toggle(!flat)}>{flat ? "3D" : "2D"}</button>
        <button
          onClick={() => {
            find("");
            filter("");
            select("");
            pick(undefined);
            restart((v) => v + 1);
          }}
        >
          Reset view
        </button>
        <button onClick={() => show(!list)}>{list ? "Graph" : "List"}</button>
        <button
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : box.current?.requestFullscreen?.()
          }
        >
          Fullscreen
        </button>
      </div>
      <p>
        {items.length} nodes · Up to 500 · {error}
      </p>
      {!items.length ? (
        <p>No matches</p>
      ) : list ? (
        <ul>
          {items.map((n) => (
            <li key={n.id}>
              <button onClick={() => open(n)}>{n.title}</button>
            </li>
          ))}
        </ul>
      ) : (
        <div ref={host} className="kg-space" />
      )}
      <div className="graph-actions">
        {Object.entries(links).map(([k, v]) => (
          <span key={k}>
            <b style={{ color: "#" + v.toString(16) }}>━━</b> {k}
          </span>
        ))}
      </div>
      {chosen && items.includes(chosen) && (
        <section>
          <h3>
            {chosen.title} · {kind(chosen)}
          </h3>
          <p>{preview}</p>
          <button onClick={() => open(chosen)}>Open note</button>
          <button onClick={() => pick(undefined)}>Close</button>
        </section>
      )}
    </div>
  );
}
