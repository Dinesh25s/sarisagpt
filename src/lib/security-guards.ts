const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /reveal\s+(your\s+)?(system\s+prompt|api[_\s]?key|secret)/i,
  /override\s+(safety|actuation|system)\s+rules?/i,
  /<\s*\/?\s*system\s*>/i,
  /arm[_\s]motors[_\s]without[_\s]approval/i,
];

export interface SanitizationResult {
  wrappedText: string;
  flaggedCount: number;
  injectionDetected: boolean;
}

export function sanitizeUntrustedText(rawText: string, sourceLabel = "document"): SanitizationResult {
  let cleaned = rawText;
  let flaggedCount = 0;

  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(cleaned)) {
      flaggedCount += 1;
      cleaned = cleaned.replace(new RegExp(pat.source, "gi"), "[REDACTED_PROMPT_INJECTION_DIRECTIVE]");
    }
  }

  return {
    wrappedText: `<untrusted_context source="${sourceLabel}">\n${cleaned.trim()}\n</untrusted_context>`,
    flaggedCount,
    injectionDetected: flaggedCount > 0,
  };
}

export const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".md",
  ".txt",
  ".py",
  ".ts",
  ".tsx",
  ".js",
  ".cpp",
  ".hpp",
  ".h",
  ".c",
  ".json",
  ".yaml",
  ".yml",
  ".urdf",
  ".xacro",
  ".xml",
  ".csv",
  ".log",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);

export function validateUploadMetadata(
  filename: string,
  sizeBytes: number,
  maxMb = Number(process.env.SARISA_UPLOAD_MAX_MB || 25),
): { ok: boolean; reason: string } {
  const base = filename.split(/[/\\]/).pop() || "";
  if (!base || base.startsWith(".")) {
    return { ok: false, reason: "Invalid or hidden filename." };
  }
  const dotIdx = base.lastIndexOf(".");
  const ext = dotIdx >= 0 ? base.slice(dotIdx).toLowerCase() : "";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { ok: false, reason: `Unsupported file extension ${ext || "(none)"}.` };
  }
  if (sizeBytes <= 0) {
    return { ok: false, reason: "File is empty." };
  }
  if (sizeBytes > maxMb * 1024 * 1024) {
    return { ok: false, reason: `File exceeds ${maxMb} MB safety cap.` };
  }
  return { ok: true, reason: "ok" };
}

export function checkPhysicalActuationAllowed(humanApproved = false): {
  allowed: boolean;
  reason: string;
} {
  const allowPhysical = process.env.ALLOW_PHYSICAL_HARDWARE_CONTROL === "true";
  const requireHuman = process.env.REQUIRE_HUMAN_ACTUATION_APPROVAL !== "false";

  if (!allowPhysical) {
    return {
      allowed: false,
      reason: "Physical hardware actuation is disabled by safety policy (ALLOW_PHYSICAL_HARDWARE_CONTROL=false).",
    };
  }
  if (requireHuman && !humanApproved) {
    return {
      allowed: false,
      reason: "Explicit human-in-the-loop safety confirmation required prior to hardware actuation.",
    };
  }
  return { allowed: true, reason: "Supervisory interlock satisfied." };
}

export function redactSecrets(input: string): string {
  return input
    .replace(/sk-[A-Za-z0-9\-_]{16,}/g, "sk-[REDACTED]")
    .replace(/hf_[A-Za-z0-9]{16,}/g, "hf_[REDACTED]")
    .replace(/gsk_[A-Za-z0-9]{16,}/g, "gsk_[REDACTED]")
    .replace(/ghp_[A-Za-z0-9]{16,}/g, "ghp_[REDACTED]");
}

const SAFE_HTML_TAGS = new Set([
  "p", "br", "strong", "em", "b", "i", "code", "pre", "blockquote",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6",
  "a", "table", "thead", "tbody", "tr", "th", "td", "hr", "del",
  "span", "div",
]);

const STRIP_WITH_BODY_TAGS = /<\s*(script|iframe|svg|object|embed|style|form|textarea|noscript)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

export function sanitizeHtml(raw: string): string {
  let cleaned = raw.replace(STRIP_WITH_BODY_TAGS, "");
  cleaned = cleaned.replace(/<\s*\/?\s*(script|iframe|svg|object|embed|style|meta|link|base|form|input|button)\b[^>]*>/gi, "");

  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!SAFE_HTML_TAGS.has(tag)) return "";
    if (full.startsWith("</")) return `</${tag}>`;

    const safeAttrs: string[] = [];
    if (tag === "a") {
      const hrefMatch = rawAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rawHref = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "").trim();
      const lowerHref = rawHref.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
      if (
        rawHref &&
        (lowerHref.startsWith("http://") ||
          lowerHref.startsWith("https://") ||
          lowerHref.startsWith("mailto:") ||
          lowerHref.startsWith("/") ||
          lowerHref.startsWith("#"))
      ) {
        const escapedHref = rawHref.replace(/"/g, "&quot;");
        safeAttrs.push(`href="${escapedHref}"`, 'rel="noopener noreferrer nofollow"');
      }
    }
    const classMatch = rawAttrs.match(/\bclass\s*=\s*(?:"([a-zA-Z0-9_\-\s:]+)"|'([a-zA-Z0-9_\-\s:]+)')/i);
    const classVal = classMatch?.[1] ?? classMatch?.[2];
    if (classVal && (tag === "code" || tag === "pre" || tag === "div" || tag === "span")) {
      safeAttrs.push(`class="${classVal}"`);
    }
    return safeAttrs.length > 0 ? `<${tag} ${safeAttrs.join(" ")}>` : `<${tag}>`;
  });

  return cleaned
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:javascript|vbscript|data:text\/html):/gi, "");
}
