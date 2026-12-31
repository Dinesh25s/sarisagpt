"use client";

import { useMemo } from "react";
import katex from "katex";

interface KatexBlockProps {
  tex: string;
  displayMode?: boolean;
  className?: string;
}

export default function KatexBlock({ tex, displayMode = true, className = "" }: KatexBlockProps) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { displayMode, throwOnError: false });
    } catch {
      return tex;
    }
  }, [tex, displayMode]);

  return (
    <div
      className={`overflow-x-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
