import { expect, it, vi } from "vitest";
const { remove, query } = vi.hoisted(() => ({
  remove: vi.fn(),
  query: vi.fn(),
}));
vi.mock("../src/lib/session", () => ({
  currentUser: async () => ({
    id: "owner",
    email: "owner@test.example",
    name: "Owner",
  }),
  requireUser: async () => ({ id: "owner", email: "owner@test.example" }),
}));
vi.mock("../src/lib/router/db", () => ({ store: { query } }));
vi.mock("@aws-amplifygen3/auth-js/server", () => ({
  createServerAdmin: () => ({ deleteUser: remove }),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
import { GET, POST } from "../src/app/api/settings/route";
import { removeAccount } from "../src/app/(workspace)/settings/actions";
it("blocks cross-account exports and cross-origin preference changes before accessing records", async () => {
  const url = "https://local.test/api/settings";
  expect(
    (
      await GET(
        new Request(url + "?section=replies", {
          headers: { "x-account": "other" },
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await GET(
        new Request(url + "?section=keys", {
          headers: { "x-account": "owner" },
        }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        new Request(url, {
          method: "POST",
          headers: {
            "x-account": "owner",
            origin: "https://other.test",
            "Content-Type": "application/json",
          },
          body: "{}",
        }),
      )
    ).status,
  ).toBe(403);
  expect(query).not.toHaveBeenCalled();
});
it("requires matching confirmation and session identity for the Amplify deletion call", async () => {
  vi.stubEnv("AMPLIFY_BACKEND_URL", "https://local.test");
  try {
    expect(await removeAccount("owner@test.example", "another")).toBe(false);
    expect(await removeAccount("wrong", "owner")).toBe(false);
    expect(remove).not.toHaveBeenCalled();
    remove.mockResolvedValueOnce({ error: null, data: { success: true } });
    expect(await removeAccount("owner@test.example", "owner")).toBe(true);
    expect(remove).toHaveBeenCalledWith({ userId: "owner" });
  } finally {
    vi.unstubAllEnvs();
  }
});
