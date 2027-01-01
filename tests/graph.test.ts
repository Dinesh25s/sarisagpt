import { it, expect } from "vitest";
import { network } from "../src/lib/knowledge/graph";
import type { Note } from "../src/lib/knowledge/types";
it("preserves typed links and deduplicates reciprocal similarity without linking filtered notes", () => {
  const notes = ["a", "b"].map(
    (id) =>
      ({
        id,
        title: id,
        notebook: "One",
        tags: ["Both"],
        links: ["A"],
      }) as Note,
  );
  expect(
    network(notes, [
      ["a", "b"],
      ["b", "a"],
      ["other", "b"],
    ])
      .map((e) => e.type)
      .sort(),
  ).toEqual(["Folder", "Semantic", "Tag", "Wiki"]);
});
