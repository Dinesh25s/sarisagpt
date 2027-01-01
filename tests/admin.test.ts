import { it, expect, vi } from "vitest";
vi.mock("../src/lib/session", () => ({
  currentUser: async () => ({ id: "member", admin: false }),
}));
import { GET, POST } from "../src/app/api/admin/route";
it("denies every admin action to non-admin users", async () => {
  const url = "https://example.test/api/admin";
  expect((await GET(new Request(url))).status).toBe(403);
  for (const action of [
    "add",
    "replace",
    "delete",
    "discover",
    "probe",
    "save",
    "key",
    "personal",
    "model",
    "disable",
    "limits",
    "remove",
  ]) {
    const req = new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: new URL(url).origin,
      },
      body: JSON.stringify({ action }),
    });
    expect((await POST(req)).status).toBe(403);
  }
});
