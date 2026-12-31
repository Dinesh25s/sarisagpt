export interface DiffResult {
  path: string;
  unifiedDiff: string;
  addedLines: number;
  removedLines: number;
}

export function buildUnifiedDiff(path: string, oldText: string, newText: string): DiffResult {
  const oldLines = oldText === "" ? [] : oldText.split("\n");
  const newLines = newText === "" ? [] : newText.split("\n");

  const header = [`--- a/${path}`, `+++ b/${path}`, `@@ -1,${oldLines.length} +1,${newLines.length} @@`];
  const body: string[] = [];
  let addedLines = 0;
  let removedLines = 0;

  const maxLen = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLen; i++) {
    const o = oldLines[i];
    const n = newLines[i];
    if (o === n) {
      if (o !== undefined) body.push(` ${o}`);
    } else {
      if (o !== undefined) {
        body.push(`-${o}`);
        removedLines += 1;
      }
      if (n !== undefined) {
        body.push(`+${n}`);
        addedLines += 1;
      }
    }
  }

  return {
    path,
    unifiedDiff: [...header, ...body].join("\n"),
    addedLines,
    removedLines,
  };
}

export function validateCodeSyntaxStatic(filename: string, code: string): {
  valid: boolean;
  language: string;
  diagnostics: string[];
} {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const diagnostics: string[] = [];

  if (ext === "json") {
    try {
      JSON.parse(code);
      return { valid: true, language: "json", diagnostics: [] };
    } catch (e) {
      return {
        valid: false,
        language: "json",
        diagnostics: [e instanceof Error ? e.message : "Invalid JSON"],
      };
    }
  }

  // Structural bracket & balance verification for C++, Python, TS, YAML/URDF
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const closeToOpen: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  const stack: Array<{ ch: string; line: number }> = [];
  const lines = code.split("\n");

  for (let ln = 0; ln < lines.length; ln++) {
    const text = lines[ln];
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (pairs[ch]) stack.push({ ch, line: ln + 1 });
        else if (closeToOpen[ch]) {
          const top = stack.pop();
          if (!top || top.ch !== closeToOpen[ch]) {
            diagnostics.push(`Unmatched '${ch}' at line ${ln + 1}`);
          }
        }
      }
    }
  }
  for (const rem of stack) {
    diagnostics.push(`Unclosed '${rem.ch}' opened at line ${rem.line}`);
  }

  if ((ext === "urdf" || ext === "xacro" || ext === "xml") && !code.includes("<robot")) {
    diagnostics.push("URDF/Xacro file missing <robot> root element.");
  }

  return {
    valid: diagnostics.length === 0,
    language: ext || "text",
    diagnostics,
  };
}
