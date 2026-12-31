"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { BayVehicleMode } from "@/lib/tools";

interface TelemetryBay3DProps {
  vehicle: BayVehicleMode;
}

function render2DFallback(el: HTMLDivElement, vehicle: BayVehicleMode): () => void {
  const canvas = document.createElement("canvas");
  canvas.width = el.clientWidth || 320;
  canvas.height = 210;
  canvas.style.width = "100%";
  canvas.style.height = "210px";
  el.innerHTML = "";
  el.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  let rafId = 0;
  let angle = 0;
  const draw = () => {
    angle += 0.02;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2 + 6;
    ctx.clearRect(0, 0, w, h);

    // Polar reference ellipse
    ctx.strokeStyle = "rgba(34,211,238,0.28)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, 86, 28, 0, 0, Math.PI * 2);
    ctx.stroke();

    const project = (x: number, y: number, z: number) => {
      const rx = x * Math.cos(angle) - z * Math.sin(angle);
      const rz = x * Math.sin(angle) + z * Math.cos(angle);
      return { px: cx + rx * 48, py: cy - y * 48 + rz * 18 };
    };

    const line = (a: [number, number, number], b: [number, number, number], color: string, width = 2) => {
      const p1 = project(...a);
      const p2 = project(...b);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p2.px, p2.py);
      ctx.stroke();
    };

    if (vehicle === "fixed_wing" || vehicle === "vtol") {
      line([0, 0, -1.1], [0, 0, 1.1], "#22D3EE", 3);
      line([-1.3, 0, 0.1], [1.3, 0, 0.1], "#22D3EE", 3);
      line([-0.45, 0.12, -0.95], [0.45, 0.12, -0.95], "#E8913C", 2.5);
    } else if (vehicle === "amr") {
      line([-0.6, -0.1, -0.8], [0.6, -0.1, -0.8], "#22D3EE", 2.5);
      line([0.6, -0.1, -0.8], [0.6, -0.1, 0.8], "#22D3EE", 2.5);
      line([0.6, -0.1, 0.8], [-0.6, -0.1, 0.8], "#22D3EE", 2.5);
      line([-0.6, -0.1, 0.8], [-0.6, -0.1, -0.8], "#22D3EE", 2.5);
      line([0, -0.1, 0.2], [0, 0.35, 0.2], "#E8913C", 3);
    } else {
      const accent = vehicle === "interceptor" ? "#E8913C" : "#22D3EE";
      line([-0.8, 0, -0.8], [0.8, 0, 0.8], accent, 2.5);
      line([-0.8, 0, 0.8], [0.8, 0, -0.8], accent, 2.5);
      for (const [rx, rz] of [[-0.8, -0.8], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8]]) {
        const p = project(rx, 0.08, rz);
        ctx.strokeStyle = "#E8913C";
        ctx.beginPath();
        ctx.ellipse(p.px, p.py, 18, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    rafId = requestAnimationFrame(draw);
  };
  rafId = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(rafId);
}

export default function TelemetryBay3D({ vehicle }: TelemetryBay3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let fallbackCleanup: (() => void) | null = null;

    try {
      const probe = document.createElement("canvas");
      const hasWebGl = Boolean(probe.getContext("webgl2") || probe.getContext("webgl"));
      if (!hasWebGl) {
        fallbackCleanup = render2DFallback(el, vehicle);
        return () => {
          if (fallbackCleanup) fallbackCleanup();
        };
      }
      const width = el.clientWidth || 320;
      const height = 210;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.set(3.2, 2.2, 3.6);
      camera.lookAt(0, 0.15, 0);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      el.innerHTML = "";
      el.appendChild(renderer.domElement);

      const ambient = new THREE.AmbientLight(0xffffff, 0.75);
      const dir = new THREE.DirectionalLight(0x22d3ee, 1.4);
      dir.position.set(4, 6, 4);
      const warm = new THREE.DirectionalLight(0xe8913c, 0.9);
      warm.position.set(-4, 2, -3);
      scene.add(ambient, dir, warm);

      const ringGeo = new THREE.RingGeometry(1.45, 1.48, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.3,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.35;
      scene.add(ring);

      const axes = new THREE.AxesHelper(0.9);
      axes.position.set(-1.3, -0.3, -1.1);
      scene.add(axes);

      const craft = new THREE.Group();
      const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.25 });
      const cyanMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.35 });
      const amberMat = new THREE.MeshStandardMaterial({ color: 0xe8913c, emissive: 0xb45309, emissiveIntensity: 0.35 });

      const rotors: THREE.Mesh[] = [];

      if (vehicle === "fixed_wing" || vehicle === "vtol") {
        const fuse = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 1.65), hullMat);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 0.38), cyanMat);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.22), amberMat);
        tail.position.set(0, 0.08, -0.75);
        craft.add(fuse, wing, tail);

        if (vehicle === "vtol") {
          for (const [x, z] of [[-0.75, 0.45], [0.75, 0.45], [-0.75, -0.45], [0.75, -0.45]]) {
            const boom = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.1), hullMat);
            boom.position.set(x, 0, 0);
            const r = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 20), amberMat);
            r.position.set(x, 0.09, z);
            craft.add(boom, r);
            rotors.push(r);
          }
        }
      } else if (vehicle === "amr") {
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 1.4), hullMat);
        const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 24), cyanMat);
        lidar.position.set(0, 0.23, 0.25);
        craft.add(chassis, lidar);
        for (const [x, z] of [[-0.62, 0.45], [0.62, 0.45], [-0.62, -0.45], [0.62, -0.45]]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 20), amberMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(x, -0.1, z);
          craft.add(wheel);
        }
      } else {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.18, 0.52),
          vehicle === "interceptor" ? amberMat : hullMat
        );
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), cyanMat);
        dome.position.set(0, 0.12, 0.12);
        craft.add(body, dome);

        const armAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
        for (const ang of armAngles) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.06), hullMat);
          arm.rotation.y = ang;
          const x = Math.cos(ang) * 0.72;
          const z = Math.sin(ang) * 0.72;
          const rotor = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.28, 0.015, 24),
            vehicle === "interceptor" ? amberMat : cyanMat
          );
          rotor.position.set(x, 0.08, z);
          craft.add(arm, rotor);
          rotors.push(rotor);
        }
      }

      scene.add(craft);

      let t = 0;
      const activeRenderer = renderer;
      const animate = () => {
        t += 0.018;
        craft.rotation.y = t * 0.45;
        if (vehicle !== "amr") {
          craft.position.y = Math.sin(t * 1.6) * 0.08;
          craft.rotation.z = Math.sin(t * 1.1) * 0.04;
        }
        for (const r of rotors) r.rotation.y += 0.35;
        activeRenderer.render(scene, camera);
        rafId = requestAnimationFrame(animate);
      };
      rafId = requestAnimationFrame(animate);
    } catch {
      fallbackCleanup = render2DFallback(el, vehicle);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (renderer) renderer.dispose();
      if (fallbackCleanup) fallbackCleanup();
    };
  }, [vehicle]);

  const labels: Record<BayVehicleMode, string> = {
    multirotor: "UAS Multi-Rotor · ENU/FLU Bridge",
    vtol: "QuadPlane Hybrid VTOL · 15 m/s Gate",
    fixed_wing: "Fixed-Wing Corridor · L1/TECS",
    interceptor: "X-Terminator Counter-UAS · B-Spline",
    amr: "Ground AMR · Nav2 + 3D LiDAR",
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-black/10 bg-[#0A1019] dark:border-white/10">
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#22D3EE]">
          3D Telemetry Bay
        </span>
        <span className="font-mono text-[10.5px] text-[#E8913C]">{labels[vehicle]}</span>
      </div>
      <div ref={containerRef} className="h-[210px] w-full" />
    </div>
  );
}
