"use client";
import { useState, useRef, memo, type ReactNode } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import math from "remark-math";
import katex from "rehype-katex";
import highlight from "rehype-highlight";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import { Check, Copy } from "lucide-react";
export function CopyText({
  read,
  label,
}: {
  read: () => string;
  label: string;
}) {
  const [status, setStatus] = useState("");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(read());
          setStatus("Copied");
        } catch {
          setStatus("Select and copy manually");
        }
        setTimeout(() => setStatus(""), 1800);
      }}
    >
      {status === "Copied" ? <Check size={15} /> : <Copy size={15} />}
      <span className="copy-toast" role="status">
        {status}
      </span>
    </button>
  );
}
function Code({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  return (
    <div className="code-block">
      <CopyText label="Copy code" read={() => ref.current?.textContent || ""} />
      <button
        type="button"
        onClick={() => {
          const el = ref.current;
          const a = document.createElement("a");
          const lang =
            el
              ?.querySelector("code")
              ?.className.match(/language-([a-z0-9]+)/i)?.[1] || "txt";
          const ext: Record<string, string> = {
            javascript: "js",
            typescript: "ts",
            python: "py",
            bash: "sh",
          };
          a.download = "snippet." + (ext[lang] || lang);
          a.href = URL.createObjectURL(
            new Blob([el?.textContent || ""], { type: "text/plain" }),
          );
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }}
      >
        Download code
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}
export const RichText = memo(function RichText({
  value,
  wiki,
}: {
  value: string;
  wiki?: (name: string) => void;
}) {
  // Preserve literal delimiters inside code. Accept both TeX and dollar delimiters.
  const normalized = value
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) =>
      i % 2
        ? part
        : (wiki
            ? part.replace(
                /\[\[([^\]\n]+)\]\]/g,
                (_, name) =>
                  "[" +
                  name.replace(/[\[\]]/g, "") +
                  "](#wiki-" +
                  encodeURIComponent(name) +
                  ")",
              )
            : part
          )
            .replace(/\\\[([\s\S]*?)\\\]/g, (_, s) => "\n$$\n" + s + "\n$$\n")
            .replace(/\\\((.+?)\\\)/g, (_, s) => "$" + s + "$"),
    )
    .join("");
  return (
    <div className="rich">
      <Markdown
        skipHtml
        remarkPlugins={[gfm, math]}
        rehypePlugins={[
          [
            katex,
            { trust: false, maxExpand: 300, maxSize: 15, strict: "ignore" },
          ],
          [highlight, { detect: false }],
        ]}
        components={{
          pre: Code,
          a: ({ href, children }) =>
            wiki && href?.startsWith("#wiki-") ? (
              <button
                className="kg-link"
                onClick={() => {
                  try {
                    wiki(decodeURIComponent(href.slice(6)));
                  } catch {
                    wiki(href.slice(6));
                  }
                }}
              >
                {children}
              </button>
            ) : href && /^https?:\/\//i.test(href) ? (
              <a href={href} rel="noopener noreferrer" target="_blank">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          img: ({ alt }) => <span>{alt || "Image omitted"}</span>,
          table: ({ children }) => (
            <div className="wide">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {normalized}
      </Markdown>
    </div>
  );
});
