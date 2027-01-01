"use client";
import { useRef, useEffect } from "react";
import { Mark } from "./Brand";
export default function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const media = matchMedia(
      "(min-width: 851px) and (prefers-reduced-motion: no-preference)",
    );
    let cleanup: (() => void) | undefined;
    let version = 0;
    function update() {
      const run = ++version;
      cleanup?.();
      if (
        !media.matches ||
        document.documentElement.dataset.motion === "reduce"
      )
        return;
      import("./scene")
        .then(({ mount }) => {
          if (run === version) cleanup = mount(node);
        })
        .catch(() => {});
    }
    update();
    media.addEventListener("change", update);
    return () => {
      version++;
      cleanup?.();
      media.removeEventListener("change", update);
    };
  }, []);
  return (
    <div className="instrument" aria-hidden="true" ref={ref}>
      <div className="orbit" />
      <div className="ticks" />
      <div className="ring" />
      <Mark />
    </div>
  );
}
