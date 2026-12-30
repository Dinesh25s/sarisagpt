"use client";

import { useEffect, useRef } from "react";
import { getAudioFrequencyData } from "@/lib/voice-studio";

interface JarvisOrbProps {
  speaking: boolean;
  listening: boolean;
  activeLabel: string;
}

export default function JarvisOrb({ speaking, listening, activeLabel }: JarvisOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const freqBins = new Uint8Array(new ArrayBuffer(32));

    const draw = () => {
      phase += speaking ? 0.09 : listening ? 0.065 : 0.025;
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);

      let energy = 0.08;
      if (speaking && getAudioFrequencyData(freqBins)) {
        const avg = freqBins.reduce((a, b) => a + b, 0) / Math.max(1, freqBins.length);
        energy = Math.max(0.15, Math.min(1, avg / 140));
      } else if (listening) {
        energy = 0.35 + 0.15 * Math.sin(phase * 2.2);
      } else if (speaking) {
        energy = 0.42 + 0.18 * Math.sin(phase * 3.1);
      }

      const ringColor = listening ? "#E8913C" : "#22D3EE";

      // Outer segmented telemetry ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * 0.45);
      ctx.strokeStyle = ringColor;
      ctx.globalAlpha = 0.35 + energy * 0.35;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const start = (i * Math.PI) / 3 + 0.14;
        const end = ((i + 1) * Math.PI) / 3 - 0.14;
        ctx.beginPath();
        ctx.arc(0, 0, 56 + energy * 5, start, end);
        ctx.stroke();
      }
      ctx.restore();

      // Dynamic acoustic bars ring
      const barCount = 32;
      for (let i = 0; i < barCount; i++) {
        const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
        const binVal = speaking && freqBins[i] ? freqBins[i] / 255 : 0.12 + 0.12 * Math.sin(phase * 2 + i * 0.6);
        const len = 5 + binVal * (18 + energy * 14);
        const r1 = 34;
        const r2 = r1 + len;
        ctx.beginPath();
        ctx.strokeStyle = i % 4 === 0 ? "#E8913C" : "#22D3EE";
        ctx.globalAlpha = 0.6 + binVal * 0.4;
        ctx.lineWidth = 2;
        ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
        ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
        ctx.stroke();
      }

      // Inner core sphere
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 30);
      grad.addColorStop(0, listening ? "rgba(232,145,60,0.85)" : "rgba(34,211,238,0.85)");
      grad.addColorStop(0.6, listening ? "rgba(232,145,60,0.22)" : "rgba(34,211,238,0.22)");
      grad.addColorStop(1, "rgba(7,11,17,0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.fill();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [speaking, listening]);

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-black/10 bg-[#0A1019] px-4 py-3 text-center dark:border-white/10">
      <canvas ref={canvasRef} width={150} height={150} className="h-[136px] w-[136px]" aria-hidden="true" />
      <p className="mt-1 font-mono text-[11px] tracking-[0.14em] uppercase text-[#22D3EE]">
        {listening ? "LISTENING · MIC LIVE" : speaking ? "TRANSMITTING VOICE" : "JARVIS STANDBY"}
      </p>
      <p className="mt-0.5 text-[11.5px] text-slate-400">{activeLabel}</p>
    </div>
  );
}
