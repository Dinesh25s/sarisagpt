"use client";

import { useMemo } from "react";
import { marked } from "marked";

interface MarkdownMessageProps {
  content: string;
}

function sanitizeHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/\son\w+='[^']*'/gi, "")
    .replace(/javascript:/gi, "");
}

export default function MarkdownMessage({ content }: MarkdownMessageProps) {
  const html = useMemo(() => {
    const rendered = marked.parse(content, { async: false, gfm: true, breaks: true });
    return sanitizeHtml(typeof rendered === "string" ? rendered : "");
  }, [content]);

  return (
    <div
      className="sgpt-markdown text-[13.5px] sm:text-[14px]"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
