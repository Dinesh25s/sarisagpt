import { it, expect, vi, afterEach } from "vitest";
import { fixtures } from "../src/lib/review";
import { backup, normalize, restore } from "../src/lib/snapshot";
import { NextRequest } from "next/server";
import { POST } from "../src/app/api/projects/route";
const mocks = vi.hoisted(() => ({ verify: vi.fn(), archive: vi.fn() }));
vi.mock("aws-jwt-verify", () => ({
  CognitoJwtVerifier: { create: () => ({ verify: mocks.verify }) },
}));
vi.mock("../src/lib/archive", () => ({ archive: mocks.archive }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
function storage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => map.set(k, v),
    removeItem: (k: string) => map.delete(k),
    clear: () => map.clear(),
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
  } as Storage;
}
it("round trips Indic metadata and screening without private text, project collision or stale approval", () => {
  const local = storage();
  const entry = {
    ...fixtures()[0],
    title: "रोबोट · సెన్సార్",
    notes: "private note",
    body: "unpublished passage",
  };
  local.setItem("sarisa.one.papers", JSON.stringify([entry]));
  local.setItem("sarisa.one.linked", "test");
  local.setItem("sarisa.one.recent", "private chat");
  local.setItem("sarisa.two.papers", "other account");
  const data = backup("Study", "one", local);
  expect(data).not.toMatch(/private|unpublished|other account/);
  const p = restore(data, local);
  expect(p.id).not.toBe("one");
  const item = JSON.parse(local.getItem("sarisa." + p.id + ".papers")!)[0];
  expect(item.title).toBe(entry.title);
  expect(item.body).toBe("");
  expect(item.decision).toBe("Include");
  expect(local.getItem("sarisa." + p.id + ".linked")).toBeNull();
  expect(local.getItem("sarisa.one.linked")).toBe("test");
});
it("rolls back incomplete local restoration and rejects malformed files", () => {
  const local = storage();
  const set = local.setItem;
  local.setItem = (k, v) => {
    if (k.endsWith(".language")) throw Error("quota");
    set(k, v);
  };
  expect(() => restore(backup("Study", "one", local), local)).toThrow(
    "Not enough",
  );
  expect(local.length).toBe(0);
  expect(() => normalize("{}")).toThrow();
  expect(() => normalize("x".repeat(300001))).toThrow();
});
function call(
  action: string,
  params: object = {},
  origin = "https://local.test",
) {
  return POST(
    new NextRequest("https://local.test/api/projects", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        cookie: "__Host-sarisa=test-only",
        authorization: "Bearer test-only",
      },
      body: JSON.stringify({ action, ...params }),
    }),
  );
}
function configure() {
  for (const [name, value] of Object.entries({
    SARISA_ZERO_PREVIEW: "1",
    SARISA_ACCOUNT_SYNC: "1",
    SARISA_ACCOUNT_ORIGIN: "https://local.test",
    SARISA_COGNITO_POOL: "pool",
    SARISA_COGNITO_CLIENT: "client",
    SARISA_PROJECT_TABLE: "test",
  }))
    vi.stubEnv(name, value);
  mocks.verify.mockResolvedValue({
    sub: "verified-owner",
    exp: Math.floor(Date.now() / 1000) + 2400,
  });
  mocks.archive.mockResolvedValue({ saved: true });
}
it("allows authorized archives at zero inference budget, uses verified owner and limits session lifetime", async () => {
  configure();
  const session = await call("session");
  expect(session.status).toBe(200);
  const flags = session.headers.get("set-cookie") || "";
  for (const flag of ["Secure", "HttpOnly", "SameSite=strict", "Max-Age=900"])
    expect(flags.toLowerCase()).toContain(flag.toLowerCase());
  const content = backup("Study", "id", storage());
  const saved = await call("save", {
    owner: "ignored",
    content,
    id: crypto.randomUUID(),
  });
  expect(saved.status).toBe(200);
  expect(mocks.archive.mock.calls[0][0]).toBe("verified-owner");
  expect((await call("logout")).headers.get("set-cookie")).toContain(
    "Max-Age=0",
  );
});
it("fails closed for wrong origin, missing configuration, invalid session and invalid snapshots", async () => {
  vi.stubEnv("SARISA_ACCOUNT_SYNC", "0");
  expect((await call("list")).status).toBe(403);
  configure();
  expect((await call("list", {}, "https://other.test")).status).toBe(403);
  mocks.verify.mockRejectedValueOnce(Error("expired"));
  expect((await call("list")).status).toBe(401);
  expect((await call("save", { content: "{}" })).status).toBe(400);
  expect(mocks.archive).not.toHaveBeenCalled();
});
import { answer } from "../src/lib/pilot";
import { usableDraft } from "../src/lib/transcript";
it("recognizes native decimals without converting a negated or negative measurement into an action", () => {
  for (const q of [
    "४ मीटर नहीं, ० दशमलव ४ मीटर",
    "౪ మీటర్లు కాదు, ౦ పాయింట్ ౪ మీటర్లు",
  ]) {
    const r = answer(q, "en-US", [], 2, 4);
    expect(r.text).toContain("7.84532");
    expect(r.change?.length).toBe(0.4);
  }
  for (const q of ["माइनस ४ मीटर", "మైనస్ ౪ మీటర్లు", "४ मीटर ५ मीटर"])
    expect(answer(q, "en-US", [], 2, 1).change).toBeNull();
});
it("protects the current language and rejects the previous wrong-script and repeated drafts", () => {
  expect(usableDraft("आप वोड़ोड़ोड़ोड़ोड़ोड़ोड़ोड़ो", "hi-IN")).toBe(false);
  expect(usableDraft("Robao Megananda", "te-IN")).toBe(false);
  expect(usableDraft("రోబోట్ వేగం ఎంత", "te-IN")).toBe(true);
  for (const q of ["जी पी एस कितना है", "జీ పీ ఎస్ ఎంత"])
    expect(answer(q, "en-US", [], 2, 0.4).text).toContain("0.85 m");
});
