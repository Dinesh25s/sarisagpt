"use client";
import { useEffect, useRef } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Note } from "@/lib/knowledge/types";
export default function KnowledgeGraph({
  notes,
  open,
}: {
  notes: Note[];
  open: (note: Note) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      el.textContent = "3D needs WebGL. Open a note from the list.";
      return;
    }
    const camera = new T.PerspectiveCamera(47, 1, 0.1, 100);
    camera.position.set(0, 0, 9);
    const scene = new T.Scene();
    el.replaceChildren(renderer.domElement);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.minDistance = 2;
    controls.maxDistance = 19;
    controls.enablePan = false;
    const geometry = new T.SphereGeometry(0.115, 18, 16);
    const blue = new T.MeshStandardMaterial({
        color: 0x78bdff,
        roughness: 0.29,
      }),
      violet = new T.MeshStandardMaterial({ color: 0xb799ff });
    const lamp = new T.DirectionalLight(0xffffff, 3);
    lamp.position.set(3, 5, 5);
    scene.add(lamp, new T.AmbientLight(0xffffff, 1.2));
    const points = notes.map((n, i) => {
      const node = new T.Mesh(geometry, n.filename ? violet : blue);
      const y = 1 - (2 * (i + 0.5)) / notes.length,
        r = Math.sqrt(1 - y * y);
      if (notes.length > 1)
        node.position
          .set(r * Math.cos(i * 2.4), y, r * Math.sin(i * 2.4))
          .multiplyScalar(2.55);
      const label = document.createElement("button");
      label.textContent = n.title;
      label.title = n.title;
      label.onclick = () => open(n);
      el.append(label);
      scene.add(node);
      return { node, label };
    });
    const ids = new Map(
      notes.map((n, i) => [n.title.toLowerCase(), i] as const).reverse(),
    );
    const edges: T.Vector3[] = [];
    notes.forEach((n, i) =>
      n.links.forEach((link) => {
        const to = ids.get(link);
        if (to !== undefined)
          edges.push(points[i].node.position, points[to].node.position);
      }),
    );
    const lines = new T.LineSegments(
      new T.BufferGeometry().setFromPoints(edges),
      new T.LineBasicMaterial({
        color: 0x89bfff,
        opacity: 0.6,
        transparent: true,
      }),
    );
    scene.add(lines);
    function draw() {
      renderer.render(scene, camera);
      for (const { node, label } of points) {
        const p = node.position.clone().project(camera);
        label.hidden = p.z > 1 || p.z < 0;
        label.style.left = (p.x + 1) * 50 + "%";
        label.style.top = (1 - p.y) * 50 + "%";
      }
    }
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      draw();
    });
    observer.observe(el);
    controls.addEventListener("change", draw);
    return () => {
      observer.disconnect();
      controls.dispose();
      geometry.dispose();
      blue.dispose();
      violet.dispose();
      lines.geometry.dispose();
      lines.material.dispose();
      renderer.dispose();
      el.replaceChildren();
    };
  }, [notes, open]);
  return (
    <>
      <div className="kg-space" ref={host} />
      <small>
        Drag to rotate · Scroll or pinch to zoom · Select a title to open
      </small>
    </>
  );
}
