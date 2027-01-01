"use client";
import { Moon, Sun } from "lucide-react";
export function Theme() {
  return (
    <button
      className="icon theme"
      aria-label="Toggle color theme"
      onClick={() => {
        const root = document.documentElement;
        root.dataset.theme =
          getComputedStyle(root).colorScheme === "dark" ? "light" : "dark";
        window.dispatchEvent(new Event("sarisa-theme"));
        try {
          localStorage.setItem("theme", root.dataset.theme);
        } catch {}
      }}
    >
      <Moon />
      <Sun />
    </button>
  );
}
