"use client";

import { useMemo } from "react";
import katex from "katex";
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

function renderLatexInsideMarkdown(raw: string): string {
  const placeholders: string[] = [];
  let text = raw.replace(/\$\$([\s\S]+?)\$\$/g, (_, mathExpr: string) => {
    const idx = placeholders.length;
    try {
      placeholders.push(
        `<div class="my-2 overflow-x-auto py-1">${katex.renderToString(mathExpr.trim(), {
          displayMode: true,
          throwOnError: false,
        })}</div>`,
      );
    } catch {
      placeholders.push(`<pre>${mathExpr}</pre>`);
    }
    return `@@KATEX_TOKEN_${idx}@@`;
  });

  text = text.replace(/\$([^\n$]{1,200}?)\$/g, (full, mathExpr: string) => {
    if (/^\d/.test(mathExpr.trim()) && /[\s,]/.test(mathExpr)) return full;
    const idx = placeholders.length;
    try {
      placeholders.push(
        katex.renderToString(mathExpr.trim(), {
          displayMode: false,
          throwOnError: false,
        }),
      );
    } catch {
      return full;
    }
    return `@@KATEX_TOKEN_${idx}@@`;
  });

  const parsed = marked.parse(text, { async: false, gfm: true, breaks: true });
  let html = sanitizeHtml(typeof parsed === "string" ? parsed : "");
  placeholders.forEach((rendered, idx) => {
    html = html.replace(`@@KATEX_TOKEN_${idx}@@`, rendered);
  });
  return html;
}

export default function MarkdownMessage({ content }: MarkdownMessageProps) {
  const html = useMemo(() => renderLatexInsideMarkdown(content), [content]);

  return (
    <div
      className="sgpt-markdown text-[13.5px] sm:text-[14px]"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
