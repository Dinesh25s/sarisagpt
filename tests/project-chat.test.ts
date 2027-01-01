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
it("requires a conversation and disallows simultaneous retry and continuation", () => {
  const input = { prompt: "Continue", resume: crypto.randomUUID() };
  expect(requestSchema.safeParse(input).success).toBe(false);
  const saved = { ...input, conversation: crypto.randomUUID() };
  expect(requestSchema.safeParse(saved).success).toBe(true);
  expect(
    requestSchema.safeParse({ ...saved, retry: crypto.randomUUID() }).success,
  ).toBe(false);
});
