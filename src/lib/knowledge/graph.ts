import type { Note } from "./types";
export const colors = {
  Chat: 0x86afff,
  Image: 0xff92ba,
  Document: 0x66edcb,
  Excel: 0xa5f66e,
  PDF: 0xff8368,
  Note: 0xfdd074,
};
export const links = {
  Wiki: 0xffc765,
  Tag: 0xe98eff,
  Folder: 0x80abff,
  Semantic: 0x57ffcc,
};
export function kind(n: Note) {
  const f = n.filename || "";
  return n.origin
    ? "Chat"
    : /\.(png|webp|jpe?g)$/i.test(f)
      ? "Image"
      : /\.(xlsx|csv)$/i.test(f)
        ? "Excel"
        : /\.pdf$/i.test(f)
          ? "PDF"
          : f
            ? "Document"
            : "Note";
}
export function network(notes: Note[], similar: string[][]) {
  const ids = new Map(notes.map((n, i) => [n.id, i])),
    titles = new Map(notes.map((n, i) => [n.title.toLowerCase(), i]));
  const seen = new Set<string>(),
    groups = new Map<string, number>();
  const edges: { a: number; b: number; type: keyof typeof links }[] = [];
  function add(
    a: number | undefined,
    b: number | undefined,
    type: keyof typeof links,
  ) {
    if (a === undefined || b === undefined || a === b) return;
    const key = [Math.min(a, b), Math.max(a, b), type].join("/");
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ a, b, type });
  }
  // A chain represents each group without drawing a complete clique.
  notes.forEach((n, i) => {
    n.links.forEach((t) => add(i, titles.get(t.toLowerCase()), "Wiki"));
    function group(type: "Folder" | "Tag", name: string) {
      if (!name) return;
      const key = type + name.toLowerCase();
      add(i, groups.get(key), type);
      groups.set(key, i);
    }
    group("Folder", n.notebook);
    n.tags.forEach((t) => group("Tag", t));
  });
  similar.forEach(([a, b]) => add(ids.get(a), ids.get(b), "Semantic"));
  return edges;
}
