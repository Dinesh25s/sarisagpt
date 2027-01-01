import { it, expect } from "vitest";
import { clock, publicAddress, publicQuery } from "../src/lib/chat/live";
it("rejects local, translated, private and special addresses", () => {
  for (const host of [
    "::1",
    "127.0.0.1",
    "169.254.169.254",
    "::ffff:10.0.0.1",
    "192.168.1.1",
    "fc00::1",
    "100.64.1.1",
  ])
    expect(publicAddress(host)).toBe(false);
  expect(publicAddress("8.8.8.8")).toBe(true);
});
it("does not export words from private context", () => {
  expect(() => publicQuery("secret project", "weather")).toThrow();
  expect(publicQuery("Delhi weather", "weather Delhi")).toBe("Delhi weather");
  expect(clock("bad timezone")).toContain("GMT");
});
