import { expect, it } from "vitest";
import { requestSchema } from "../src/lib/chat/input";
it("only accepts a project on a new regular conversation", () => {
  const input = { project: crypto.randomUUID(), prompt: "Start" };
  expect(requestSchema.safeParse(input).success).toBe(true);
  expect(
    requestSchema.safeParse({ ...input, conversation: crypto.randomUUID() })
      .success,
  ).toBe(false);
});
