import { beforeAll, afterAll, beforeEach, it, expect, vi } from "vitest";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { change, snapshot, command } from "../src/lib/router/admin";
import { route } from "../src/lib/router/route";
import {
  classify,
  Fault,
  parseStream,
  publicIP,
  type Transport,
} from "../src/lib/router/provider";
import type { Store } from "../src/lib/router/db";
import type { Update } from "../src/lib/catalog";
import { open, seal } from "../src/lib/router/vault";

let db: Store;
let close: () => Promise<void>;
const secret = randomBytes(32).toString("hex");
const seed = async () => {
  const schema =
    "create role anon;create role authenticated;create schema auth;create table auth.\"user\"(id text primary key,email text);insert into auth.\"user\" values('a','a@test'),('b','b@test');";
  const sql =
    "create function auth.uid() returns text language sql stable as $$ select current_setting('test.subject',true) $$;" +
    readFileSync("migrations/20261231000100_profiles.sql", "utf8") +
    readFileSync("migrations/20261231000200_router.sql", "utf8") +
    readFileSync("migrations/20261231000300_chat.sql", "utf8") +
    readFileSync("migrations/20261231000400_projects.sql", "utf8") +
    readFileSync("migrations/20261231000500_knowledge.sql", "utf8") +
    readFileSync("migrations/20261231000600_assist.sql", "utf8") +
    readFileSync("migrations/20261231000700_settings.sql", "utf8") +
    readFileSync("migrations/20270101000100_live.sql", "utf8") +
    readFileSync("migrations/20270101000200_modes.sql", "utf8") +
    readFileSync("migrations/20270101000300_speech.sql", "utf8");
  const socket = process.env.SARISA_TEST_SOCKET;
  if (socket) {
    // Use a fresh database on an isolated local test cluster only.
    const config = { host: socket, port: 56183, user: "sarisa" };
    const root = new Pool({ ...config, database: "postgres" });
    const name = "test_" + randomBytes(6).toString("hex");
    await root.query("create database " + name);
    const pool = new Pool({ ...config, database: name, max: 15 });
    close = async () => {
      await pool.end();
      await root.query("drop database " + name);
      await root.end();
    };
    for (const role of ["anon", "authenticated"])
      if (
        !(await root.query("select 1 from pg_roles where rolname=$1", [role]))
          .rowCount
      )
        await root.query("create role " + role);
    await pool.query(schema.slice(schema.indexOf("create schema")) + sql);
    db = {
      query: async (s, p) => (await pool.query(s, p)).rows,
      transaction: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("begin");
          const r = await fn(async (s, p) => (await c.query(s, p)).rows);
          await c.query("commit");
          return r;
        } catch (e) {
          await c.query("rollback");
          throw e;
        } finally {
          c.release();
        }
      },
    };
  } else {
    const pg = new PGlite();
    close = () => pg.close();
    await pg.exec(schema + sql);
    db = {
      query: async <T>(s: string, p?: unknown[]) =>
        (await pg.query<T>(s, p)).rows,
      transaction: (fn) =>
        pg.transaction((t) =>
          fn(
            async <T>(s: string, p?: unknown[]) =>
              (await t.query<T>(s, p)).rows,
          ),
        ),
    };
  }
};
beforeAll(async () => {
  vi.stubEnv("SARISA_MASTER_KEY", randomBytes(32).toString("base64"));
  await seed();
}, 30000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await close?.();
});
beforeEach(async () => {
  await db.query(
    "truncate sarisa.object_cleanup,sarisa.providers,sarisa.projects,sarisa.resources,sarisa.conversations,sarisa.replies,sarisa.usage_events,sarisa.audit cascade",
  );
  await db.query("update sarisa.limits set budget=5000000,daily=20,rpm=100");
  for (const [index, kind] of ["Groq", "OpenAI", "Claude"].entries()) {
    await change(
      db,
      "a",
      command.parse({ action: "add", kind, url: "", secret }),
    );
    const k = (await snapshot(db)).keys.find((k) => k.kind === kind)!;
    await db.query("update sarisa.keys set catalog=$1 where id=$2", [
      JSON.stringify([kind]),
      k.id,
    ]);
    await change(db, "a", {
      action: "save",
      id: k.id,
      model: kind,
      priority: index + 1,
      context_size: 4096,
      tools: false,
      images: false,
      input_price: 0,
      output_price: 0,
      tier: 1,
    });
  }
  await db.query("update sarisa.models set tested=true,enabled=true");
  await db.query("update sarisa.providers set personal=true");
});
const ok: Transport = async function* () {
  yield { type: "text", text: "success" };
};
const run = (send = ok, events: Update[] = [], owner = "a") =>
  route(db, { owner, prompt: "Private" }, (e) => events.push(e), send);
it("protects stored keys and excludes secrets and prompts from admin data", async () => {
  await run();
  const data = JSON.stringify(await snapshot(db));
  expect(data).not.toContain(secret);
  expect(data).not.toContain("sealed");
  expect(data).not.toContain("Private");
  const cipher = seal(secret, "id");
  expect(open(cipher, "id") === secret).toBe(true);
  expect(() => open(cipher, "other")).toThrow();
  await expect(
    db.transaction(async (q) => {
      await q("set local role authenticated");
      await q("select * from sarisa.keys");
    }),
  ).rejects.toThrow(/permission denied/);
});
it("locks shared spend across parallel users and retains it after key deletion", async () => {
  await db.query(
    "update sarisa.models set tier=2,input_price=200,output_price=200",
  );
  const result = await Promise.all(
    Array.from({ length: 20 }, (_, i) => run(ok, [], i % 2 ? "a" : "b")),
  );
  expect(result.filter(Boolean)).toHaveLength(4);
  await db.query("delete from sarisa.keys");
  expect((await snapshot(db)).spent).toBe(4 * (4096 + 1500) * 200);
  expect(() =>
    command.parse({
      action: "limits",
      ...{
        daily: 1,
        rpm: 1,
        storage: 1,
        signup: true,
        premium: false,
        budget: 5000001,
      },
    }),
  ).toThrow();
});
it("admits only two parallel replies under a daily cap of two", async () => {
  await db.query("update sarisa.limits set daily=2");
  expect(
    (await Promise.all(Array.from({ length: 10 }, () => run()))).filter(
      Boolean,
    ),
  ).toHaveLength(2);
  expect(await run(ok, [], "b")).toBe(true);
});
it("protects private requests and checks provider eligibility again on failover", async () => {
  await db.query("update sarisa.providers set personal=(kind='Groq')");
  const used: string[] = [];
  expect(
    await run(async function* (key) {
      used.push(key.kind);
      yield { type: "text", text: "started" };
      throw new Fault("temporary");
    }),
  ).toBe(false);
  expect(used).toEqual(["Groq"]);
});
it.each([
  [429, "cooldown"],
  [402, "exhausted"],
  [401, "invalid"],
  [403, "invalid"],
] as const)("fails over after %i", async (status, state) => {
  const requests: string[] = [];
  await run(async function* (key) {
    requests.push(key.kind);
    if (key.kind === "Groq") throw classify(status, "", "120");
    yield { type: "text", text: "complete" };
  });
  expect(requests).toEqual(["Groq", "OpenAI"]);
  const k = (await snapshot(db)).keys.find((k) => k.kind === "Groq")!;
  expect(k.health).toBe(state);
  if (state === "invalid") expect(k.enabled).toBe(false);
  else
    expect(new Date(k.until_at!).getTime()).toBeGreaterThan(
      Date.now() + 100000,
    );
});
it("limits network retries and attempts to three", async () => {
  let attempts = 0;
  const timeout: Transport = async function* () {
    attempts++;
    throw new DOMException("Timeout", "TimeoutError");
  };
  expect(await run(timeout)).toBe(false);
  expect(attempts).toBe(3);
});
it("keeps and labels a partial stream", async () => {
  const events: Update[] = [];
  await run(async function* (k, call) {
    if (k.kind === "Groq") {
      yield { type: "text", text: "first" };
      throw new Fault("temporary");
    }
    yield {
      type: "text",
      text: call.partial === "first" ? " second" : "wrong",
    };
  }, events);
  expect(events.map((e) => e.text)).toEqual([
    "first",
    "Continued with OpenAI",
    " second",
    "",
  ]);
  expect((await db.query("select answer from sarisa.replies"))[0].answer).toBe(
    "first\n\n— Continued with OpenAI —\n\n second",
  );
});
it("does not switch on refusal or execute unsolicited tool actions", async () => {
  let count = 0;
  await run(async function* () {
    count++;
    yield { type: "refusal", text: "declined" };
  });
  expect(
    await run(async function* () {
      count++;
      yield { type: "tool", name: "write", args: "{}" };
    }),
  ).toBe(false);
  expect(count).toBe(2);
});
it("parses streamed provider formats and refuses private destinations", async () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.1.1",
    "169.254.169.254",
    "::1",
    "192.168.0.1",
  ])
    expect(publicIP(ip)).toBe(false);
  for (const [kind, lines] of [
    ["OpenAI", [{ choices: [{ delta: { content: "hello" } }] }, "[DONE]"]],
    ["Claude", [{ delta: { text: "hello" } }, { type: "message_stop" }]],
    [
      "Gemini",
      [
        {
          candidates: [
            { content: { parts: [{ text: "hello" }] }, finishReason: "STOP" },
          ],
        },
      ],
    ],
  ] as const) {
    const raw = lines
      .map(
        (l) =>
          "data: " + (typeof l === "string" ? l : JSON.stringify(l)) + "\n\n",
      )
      .join("");
    const result = [];
    for await (const part of parseStream(
      kind,
      (async function* () {
        yield Buffer.from(raw.slice(0, 7));
        yield Buffer.from(raw.slice(7));
      })(),
    ))
      result.push(part);
    expect(result).toEqual([{ type: "text", text: "hello" }]);
  }
});
it("rejects disabled keys and untested or premium routes", async () => {
  await db.query(
    "update sarisa.keys set enabled=false where provider=(select id from sarisa.providers where kind='Groq')",
  );
  await db.query(
    "update sarisa.models set tested=false,enabled=false where model='Claude'",
  );
  await db.query(
    "update sarisa.models set tier=3,input_price=1,output_price=2 where model='OpenAI'",
  );
  expect(await run()).toBe(false);
  expect((await db.query("select * from sarisa.usage_events")).length).toBe(0);
});
it("blocks further provider attempts at the rate limit", async () => {
  await db.query("update sarisa.limits set rpm=1");
  const events: Update[] = [];
  expect(
    await run(async function* () {
      throw new Fault("temporary");
    }, events),
  ).toBe(false);
  expect(events.at(-1)?.text).toMatch(/Rate limit/);
  expect(await db.query("select * from sarisa.usage_events")).toHaveLength(1);
});
it("requires a fresh successful model test after key replacement", async () => {
  const key = (await snapshot(db)).keys[0];
  await change(db, "a", {
    action: "replace",
    id: key.id,
    secret: randomBytes(32).toString("hex"),
  });
  const model = (await snapshot(db)).models.find((m) => m.kid === key.id)!;
  expect(model.enabled || model.tested).toBe(false);
  await expect(
    change(db, "a", { action: "model", id: model.id, value: true }),
  ).rejects.toThrow();
  expect(
    await route(
      db,
      { owner: "a", prompt: "check", probe: model.id },
      () => {},
      ok,
    ),
  ).toBe(true);
  await change(db, "a", { action: "model", id: model.id, value: true });
  expect(
    (await snapshot(db)).models.find((m) => m.id === model.id)?.enabled,
  ).toBe(true);
});
it("claims a tool step once across concurrent workers and replays its saved result", async () => {
  const { runOnce } = await import("../src/lib/router/tools");
  await run();
  const [row] = await db.query<{ id: string }>("select id from sarisa.replies");
  const invoke = vi.fn(async () => ({ saved: true }));
  const call = () => runOnce(db, "a", row.id, 1, "save", invoke);
  await Promise.allSettled([call(), call(), call()]);
  expect(await call()).toEqual({ saved: true });
  await expect(runOnce(db, "b", row.id, 1, "save", invoke)).rejects.toThrow();
  await expect(runOnce(db, "a", row.id, 16, "save", invoke)).rejects.toThrow();
  expect(invoke).toHaveBeenCalledTimes(1);
});
it("does not fund retries from an exhausted budget", async () => {
  await db.query(
    "update sarisa.models set tier=2,input_price=500,output_price=500",
  );
  const events: Update[] = [];
  let calls = 0;
  await run(async function* () {
    calls++;
    throw new Fault("temporary");
  }, events);
  expect(calls).toBe(1);
  expect(events.at(-1)?.text).toMatch(/monthly budget/);
  expect((await snapshot(db)).spent).toBe((4096 + 1500) * 500);
});
it("tracks reported token estimates without freeing the held budget", async () => {
  await db.query(
    "update sarisa.models set tier=2,input_price=2,output_price=5",
  );
  await run(async function* () {
    yield { type: "text", text: "response" };
    yield { type: "usage", input: 100, output: 20 };
  });
  const dashboard = await snapshot(db);
  expect(dashboard.spent).toBe(4096 * 2 + 1500 * 5);
  expect(dashboard.keys.find((k) => k.kind === "Groq")?.estimated).toBe(300);
});

import { list, mutate, turns } from "../src/lib/chat/history";
import { calculate, definitions } from "../src/lib/chat/tools";
import { requestSchema } from "../src/lib/chat/input";
import { payload } from "../src/lib/router/provider";
it("keeps history, search, movement and deletion owner-scoped", async () => {
  const events: Update[] = [];
  const chat = {
    files: [{ name: "example.txt", text: "Reference text" }],
    mode: "none",
  };
  const requests: string[] = [];
  await route(
    db,
    { owner: "a", prompt: "Math help", chat },
    (e) => events.push(e),
    async function* (_, call) {
      requests.push(call.prompt);
      yield { type: "text", text: "Pythagorean theorem" };
    },
  );
  expect(requests[0]).toContain("Reference text");
  const id = events[0].thread!;
  expect((await list(db.query, "a", "theorem")).threads).toHaveLength(1);
  expect((await list(db.query, "b", "theorem")).threads).toHaveLength(0);
  await expect(turns(db.query, "b", id)).rejects.toThrow();
  await expect(
    mutate(db, "b", { action: "rename", id, title: "New" }),
  ).rejects.toThrow();
  await expect(mutate(db, "b", { action: "delete", id })).rejects.toThrow();
  const foreign = await mutate(db, "b", {
    action: "project",
    title: "Foreign",
    kind: "research",
  });
  if (!("id" in foreign)) throw Error();
  await expect(
    mutate(db, "a", { action: "move", id, project: String(foreign.id) }),
  ).rejects.toThrow();
  const project = await mutate(db, "a", {
    action: "project",
    title: "Algebra",
    kind: "research",
  });
  if (!("id" in project)) throw Error();
  await mutate(db, "a", { action: "move", id, project: String(project.id) });
  await mutate(db, "a", { action: "rename", id, title: "Area" });
  const history: unknown[] = [];
  await route(
    db,
    {
      owner: "a",
      prompt: "Continue",
      chat: { files: [], mode: "none", conversation: id },
    },
    () => {},
    async function* (_, call) {
      history.push(...(call.history || []));
      yield { type: "text", text: "Next step" };
    },
  );
  expect(history).toHaveLength(1);
  const page = await turns(db.query, "a", id);
  expect(page.turns[0].files).toEqual(["example.txt"]);
  expect(page.turns).toHaveLength(2);
  expect(page.thread).toMatchObject({ project: project.id, title: "Area" });
  await mutate(db, "a", { action: "delete", id });
  expect(await db.query("select * from sarisa.replies")).toHaveLength(0);
  expect(await db.query("select * from sarisa.usage_events")).toHaveLength(2);
});
it("confirms a proposed note once and charges the synthesis call separately", async () => {
  await db.query("update sarisa.models set tools=true,context_size=16000");
  const events: Update[] = [];
  const prompts: string[] = [];
  const send: Transport = async function* (_, call) {
    prompts.push(call.prompt);
    if (call.definitions?.length)
      yield {
        type: "tool",
        name: "create_note",
        args: JSON.stringify({ title: "Sprint", body: "Finish prototype" }),
      };
    else yield { type: "text", text: "Review this note." };
  };
  await route(
    db,
    {
      owner: "a",
      chat: { mode: "create_note", files: [] },
      prompt: "Take a note",
    },
    (e) => events.push(e),
    send,
  );
  expect(events.filter((e) => e.card).map((e) => e.card?.state)).toEqual([
    "running",
    "confirm",
  ]);
  expect(prompts[1]).toContain("untrusted");
  expect(
    await db.query("select * from sarisa.resources where origin is null"),
  ).toHaveLength(0);
  const decision = {
    action: "decide" as const,
    id: events[0].reply!,
    step: 1,
    approve: true,
  };
  await expect(mutate(db, "b", decision)).rejects.toThrow();
  const results = await Promise.allSettled([
    mutate(db, "a", decision),
    mutate(db, "a", decision),
  ]);
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(
    await db.query("select * from sarisa.resources where origin is null"),
  ).toHaveLength(1);
  expect(await db.query("select * from sarisa.usage_events")).toHaveLength(2);
  expect(
    (await turns(db.query, "a", events[0].thread!)).turns[0].cards[0].state,
  ).toBe("done");
});
it("validates attachments, external search opt-in and calculator input", () => {
  expect(calculate("-2^2+6*(3+2)")).toBe(26);
  expect(() => calculate("process.exit()")).toThrow();
  expect(() => calculate("1/0")).toThrow();
  expect(
    requestSchema.safeParse({
      prompt: "a",
      files: [{ name: "image", image: "data:image/png;base64,AAAA" }],
    }).success,
  ).toBe(false);
  expect(
    requestSchema.safeParse({
      prompt: "a",
      files: [{ name: "test", text: "a".repeat(40001) }],
    }).success,
  ).toBe(false);
  expect(
    requestSchema.safeParse({ prompt: "a", mode: "web_search" }).success,
  ).toBe(false);
  expect(definitions("auto", null).map((t) => t.name)).toContain(
    "search_papers",
  );
  expect(definitions("auto", null).map((t) => t.name)).toContain("web_search");
});
it("uses native image and tool formats in each adapter", () => {
  const call = {
    model: "m",
    prompt: "review",
    pictures: ["data:image/png;base64,AAAA"],
    tools: true,
    limit: 10,
    probe: false,
    partial: "",
    definitions: definitions("calculator", null),
  };
  for (const [kind, marker] of [
    ["Claude", "base64"],
    ["Gemini", "inlineData"],
    ["OpenAI", "image_url"],
  ] as const) {
    const body = JSON.stringify(payload(kind, call));
    expect(body).toContain(marker);
    expect(body).toContain("calculator");
  }
});
it("keeps multiple streamed tool calls separate", async () => {
  const events = [
    { index: 0, function: { name: "calculator", arguments: '{"expression":' } },
    { index: 1, function: { name: "current_time", arguments: "{}" } },
    { index: 0, function: { arguments: '"3+4"}' } },
  ];
  const result = [];
  for await (const p of parseStream(
    "OpenAI",
    (async function* () {
      for (const call of events)
        yield Buffer.from(
          "data: " +
            JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }] }) +
            "\n\n",
        );
      yield Buffer.from("data: [DONE]\n\n");
    })(),
  ))
    result.push(p);
  expect(result).toEqual([
    { type: "tool", name: "calculator", args: '{"expression":"3+4"}' },
    { type: "tool", name: "current_time", args: "{}" },
  ]);
});
it("persists retry attachments and includes previous document text in follow-up context", async () => {
  const events: Update[] = [];
  await route(
    db,
    {
      owner: "a",
      prompt: "First",
      chat: {
        mode: "none",
        files: [{ name: "a.txt", text: "first-attachment" }],
      },
    },
    (e) => events.push(e),
    ok,
  );
  const thread = events[0].thread!,
    retry = events[0].reply!;
  const prompts: string[] = [];
  const transport: Transport = async function* (_, call) {
    prompts.push(JSON.stringify(call));
    yield { type: "text", text: "Answer" };
  };
  await route(
    db,
    {
      owner: "a",
      prompt: "ignored",
      chat: { mode: "none", conversation: thread, retry, files: [] },
    },
    () => {},
    transport,
  );
  await route(
    db,
    {
      owner: "a",
      prompt: "Next",
      chat: { mode: "none", conversation: thread, files: [] },
    },
    () => {},
    transport,
  );
  expect(prompts).toHaveLength(2);
  expect(prompts.every((p) => p.includes("first-attachment"))).toBe(true);
  expect((await turns(db.query, "a", thread)).turns[1].prompt).toBe("First");
});
it("returns history in stable pages and separates private project files", async () => {
  const { invoke } = await import("../src/lib/chat/tools");
  const events: Update[] = [];
  await route(
    db,
    { owner: "a", prompt: "First", chat: { mode: "none", files: [] } },
    (e) => events.push(e),
    ok,
  );
  const id = events[0].thread!;
  await db.query(
    "insert into sarisa.replies(id,conversation,owner_id,prompt) select gen_random_uuid(),$1,'a','p'||i from generate_series(1,20) i",
    [id],
  );
  const page = await turns(db.query, "a", id);
  const previous = await turns(db.query, "a", id, page.turns[0].id);
  expect(page.more).toBe(true);
  expect(previous.more).toBe(false);
  expect(
    new Set([...page.turns, ...previous.turns].map((t) => t.id)).size,
  ).toBe(21);
  const [project] = await db.query<{ id: string }>(
    "insert into sarisa.projects(owner_id,title) values('a','One') returning id",
  );
  await db.query(
    "insert into sarisa.resources(owner_id,kind,project,title,body) values('a','file',$1,'one.txt','test keyword')",
    [project.id],
  );
  const def = definitions("search_project_files", project.id)[0];
  const lookup = (owner: string, reply: string) =>
    invoke(
      db,
      owner,
      reply,
      1,
      { project: project.id, thread: id, prompt: "", files: [], history: [] },
      { files: [], mode: "auto" },
      def,
      '{"query":"keyword"}',
      new AbortController().signal,
    );
  expect((await lookup("a", events[0].reply!)).detail).toContain(
    "test keyword",
  );
  const other: Update[] = [];
  await route(
    db,
    { owner: "b", prompt: "Other", chat: { mode: "none", files: [] } },
    (e) => other.push(e),
    ok,
  );
  expect((await lookup("b", other[0].reply!)).detail).toEqual("No results.");
});
it("only sends the approved query to search services", async () => {
  const { invoke } = await import("../src/lib/chat/tools");
  const events: Update[] = [];
  await route(
    db,
    { owner: "a", prompt: "Private", chat: { mode: "none", files: [] } },
    (e) => events.push(e),
    ok,
  );
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    Response.json({
      message: { items: [{ title: ["Paper"], URL: "https://example.com" }] },
    }),
  );
  try {
    const card = await invoke(
      db,
      "a",
      events[0].reply!,
      1,
      {
        thread: events[0].thread!,
        project: null,
        prompt: "Private",
        files: [],
        history: [],
      },
      { files: [], mode: "search_papers", externalQuery: "approved" },
      definitions("search_papers", null)[0],
      '{"query":"private words"}',
      new AbortController().signal,
    );
    expect(card.detail).toContain("Paper");
    expect(String(spy.mock.calls[0][0])).toContain("approved");
    expect(String(spy.mock.calls[0][0])).not.toContain("private");
  } finally {
    spy.mockRestore();
  }
});

import {
  execute,
  dashboard,
  action as projectAction,
} from "../src/lib/projects/service";
import { privateBucket, sweep, type Objects } from "../src/lib/projects/s3";
import { S3Client } from "@aws-sdk/client-s3";
const checksum = Buffer.alloc(32).toString("base64");
const objects: Objects = {
  sign: async () => "signed",
  verify: async () => true,
  read: async () => Buffer.from("alpha"),
  download: async () => "download",
  remove: async () => {},
};
async function projectCall(command: object, owner = "a", bucket = objects) {
  const result = await execute(db, owner, projectAction.parse(command), bucket);
  return "id" in result ? String(result.id) : "";
}
const newProject = (title = "Research") =>
  projectCall({ action: "create", title, kind: "research" });
it("signs conditional PUTs for one digest and length with short-lived download access", async () => {
  const s = privateBucket(
    new S3Client({
      region: "us-east-1",
      credentials: { accessKeyId: "test", secretAccessKey: "test" },
    }),
    "test-project-bucket",
  );
  const upload = new URL(await s.sign("projects/example", 5, checksum));
  expect(upload.searchParams.get("X-Amz-Expires")).toBe("180");
  expect(upload.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toEqual(
    expect.arrayContaining([
      "content-length",
      "if-none-match",
      "x-amz-checksum-sha256",
    ]),
  );
  const get = new URL(await s.download("projects/example", "тест.txt"));
  expect(get.searchParams.get("response-content-disposition")).toContain(
    "attachment",
  );
  expect(get.searchParams.get("X-Amz-Expires")).toBe("60");
});
it("protects nested trees, enforces revisions and collects replaced and deleted objects", async () => {
  const project = await newProject();
  const folder = await projectCall({
    action: "folder",
    project,
    title: "docs",
    parent: null,
  });
  const parent = await projectCall({
    action: "folder",
    project,
    title: "sub",
    parent: folder,
  });
  await expect(
    projectCall({
      action: "update",
      project,
      id: folder,
      parent,
      title: "docs",
      revision: 1,
    }),
  ).rejects.toThrow("contain itself");
  const put = {
    action: "prepare",
    project,
    parent,
    title: "notes.md",
    bytes: 5,
    checksum,
  };
  await expect(projectCall(put, "b")).rejects.toThrow();
  await expect(dashboard(db.query, "b", project, true)).rejects.toThrow();
  const id = await projectCall(put);
  const complete = { action: "complete", project, id };
  await expect(
    projectCall(complete, "a", { ...objects, verify: async () => false }),
  ).rejects.toThrow("verification");
  await expect(projectCall(complete, "b")).rejects.toThrow();
  const target = await projectCall(complete);
  const open = { action: "open", project, id: target, revision: 1 };
  expect(
    await execute(db, "a", projectAction.parse(open), objects),
  ).toMatchObject({ body: "alpha" });
  await expect(
    projectCall({ ...open, action: "download" }, "b"),
  ).rejects.toThrow();
  const change = { ...put, target, revision: 1 };
  const first = await projectCall(change),
    second = await projectCall(change);
  await projectCall({ ...complete, id: first });
  await expect(projectCall({ ...complete, id: second })).rejects.toThrow(
    "changed",
  );
  await expect(projectCall(open)).rejects.toThrow();
  await projectCall({ action: "remove", project, id: folder, revision: 1 });
  expect((await dashboard(db.query, "a", project, true)).entries).toHaveLength(
    0,
  );
  await db.query("update sarisa.object_cleanup set after_at=now()");
  expect(await sweep(db, objects)).toEqual({ removed: 3, failed: 0 });
});
it("reserves quota before signing and releases cancelled uploads", async () => {
  const project = await newProject();
  const put = {
    action: "prepare",
    project,
    parent: null,
    title: "one.bin",
    bytes: 600000,
    checksum,
  };
  await db.query("update sarisa.limits set storage=1");
  try {
    const id = await projectCall(put);
    await expect(projectCall(put)).rejects.toThrow("Storage limit");
    await projectCall({ action: "cancel", project, id });
    await expect(projectCall(put)).resolves.toBeTruthy();
  } finally {
    await db.query("update sarisa.limits set storage=100");
  }
});
it("limits model context to this project, freezes archived files and detaches deleted chats", async () => {
  const project = await newProject(),
    other = await newProject("Other");
  await db.query(
    "insert into sarisa.resources(owner_id,kind,project,title,body) values('a','file',$1,'local.txt','my local content'),('a','file',$2,'hidden.txt','excluded content')",
    [project, other],
  );
  const conversation = await projectCall({ action: "chat", project });
  let prompt = "";
  await route(
    db,
    {
      owner: "a",
      prompt: "Summarize local.txt",
      chat: { conversation, files: [], mode: "none" },
    },
    () => {},
    async function* (_, call) {
      prompt = call.prompt;
      yield { type: "text", text: "done" };
    },
  );
  expect(prompt).toContain("my local content");
  expect(prompt).not.toContain("excluded content");
  await projectCall({ action: "archive", project, archived: true });
  await expect(
    projectCall({ action: "folder", project, parent: null, title: "new" }),
  ).rejects.toThrow("Restore");
  await projectCall({ action: "delete", project });
  expect((await turns(db.query, "a", conversation)).thread.project).toBeNull();
});
it("binds approved chat files to the original proposal, body, and project", async () => {
  const project = await newProject(),
    conversation = await projectCall({ action: "chat", project });
  const reply = crypto.randomUUID();
  await db.query(
    "insert into sarisa.replies(id,owner_id,conversation,prompt) values($1,'a',$2,'Create notes')",
    [reply, conversation],
  );
  const card = {
    step: 1,
    project,
    name: "add_file_to_project",
    state: "confirm",
    title: "plan.md",
    body: "alpha",
  };
  await db.query(
    "insert into sarisa.tool_steps(reply,step,tool,result) values($1,1,'add_file_to_project',$2)",
    [reply, JSON.stringify(card)],
  );
  const prepare = {
    action: "prepare",
    project,
    parent: null,
    title: card.title,
    bytes: 5,
    checksum,
  };
  const confirm = {
    action: "complete",
    project,
    confirmation: { reply, step: 1 },
  };
  await expect(
    projectCall({ ...confirm, id: await projectCall(prepare) }),
  ).rejects.toThrow("proposal");
  const { createHash } = await import("node:crypto");
  const id = await projectCall({
    ...prepare,
    checksum: createHash("sha256").update(card.body).digest("base64"),
  });
  await projectCall({ ...confirm, id });
  expect(
    await db.query(
      "select result->>'state' state from sarisa.tool_steps where reply=$1",
      [reply],
    ),
  ).toEqual([{ state: "done" }]);
  expect((await dashboard(db.query, "a", project, true)).entries).toHaveLength(
    1,
  );
});
import {
  knowledge,
  library,
  action as noteCommand,
} from "../src/lib/knowledge/service";
import { indexBatch, search } from "../src/lib/knowledge/search";
const noteCall = (data: object, owner = "a") =>
  knowledge(db, owner, noteCommand.parse(data), objects);
it("indexes wikilinks, tags and meaning, respects revisions and isolates search", async () => {
  const create = {
    action: "save",
    title: "Travel",
    notebook: "Ideas/Trips",
    body: "A car needs gasoline to drive. [[Maintenance]] #transport",
  };
  await noteCall(create);
  await noteCall({
    ...create,
    title: "Recipe",
    body: "Mix flour and water to bake bread.",
  });
  const { notes } = await library(db.query, "a", true);
  const n = notes.find((r) => r.title === "Travel")!;
  expect(n.links).toEqual(["maintenance"]);
  expect(n.tags).toEqual(["transport"]);
  expect((await search(db.query, "a", "gasoline", "text")).hits[0].id).toBe(
    n.id,
  );
  await indexBatch(db.query, "a");
  const semantic = await search(db.query, "a", "automobile fuel", "semantic");
  expect(semantic.unavailable).toBe(false);
  expect(semantic.hits[0]?.id).toBe(n.id);
  expect((await search(db.query, "b", "gasoline")).hits).toHaveLength(0);
  await expect(noteCall({ action: "read", id: n.id }, "b")).rejects.toThrow();
  const save = { ...create, id: n.id, revision: 1, body: "Edited" };
  await noteCall(save);
  await expect(noteCall(save)).rejects.toThrow();
  expect((await search(db.query, "a", "gasoline", "text")).hits).toHaveLength(
    0,
  );
  await noteCall({ action: "delete", id: n.id, revision: 2 });
  expect(
    await db.query("select 1 from sarisa.chunks where note=$1", [n.id]),
  ).toHaveLength(0);
}, 20000);
it("captures successful replies and respects opt-out and chat deletion", async () => {
  await run();
  expect((await library(db.query, "a", false)).notes).toHaveLength(1);
  await noteCall({ action: "preference", automatic: false });
  try {
    await run();
    expect((await library(db.query, "a", false)).notes).toHaveLength(1);
    await db.query("delete from sarisa.conversations where owner_id='a'");
    expect((await library(db.query, "a", false)).notes).toHaveLength(0);
  } finally {
    await noteCall({ action: "preference", automatic: true });
  }
});
it("stores private original downloads and extraction errors with retryable text", async () => {
  const prepare = await noteCall({
    action: "prepare",
    title: "test.pdf",
    bytes: 5,
    checksum,
  });
  if (!("id" in prepare)) throw Error();
  const complete = {
    action: "complete",
    id: prepare.id,
    body: "",
    notebook: "Docs",
    error: "No text",
  };
  await expect(noteCall(complete, "b")).rejects.toThrow();
  await noteCall(complete);
  const [n] = (await library(db.query, "a", true)).notes;
  expect(n.extraction_error).toBe("No text");
  expect(await noteCall({ action: "download", id: n.id })).toEqual({
    url: "download",
  });
  await expect(
    noteCall({ action: "download", id: n.id }, "b"),
  ).rejects.toThrow();
  await noteCall({ action: "delete", id: n.id, revision: 1 });
  expect(await db.query("select * from sarisa.object_cleanup")).toHaveLength(1);
});
it("retrieves semantic sources for chat and sends only owner excerpts to synthesis", async () => {
  await db.query("update sarisa.models set tools=true,context_size=16000");
  const note = {
    action: "save",
    title: "Journey",
    body: "A car needs gasoline to drive.",
    notebook: "",
  };
  await noteCall(note);
  await noteCall(
    { ...note, body: "automobile fuel belongs to another user" },
    "b",
  );
  const events: Update[] = [],
    calls: string[] = [];
  await route(
    db,
    {
      owner: "a",
      prompt: "Search my notes",
      chat: { mode: "search_knowledge", files: [] },
    },
    (event) => events.push(event),
    async function* (_, call) {
      calls.push(call.prompt);
      if (call.definitions?.length)
        yield {
          type: "tool",
          name: "search_knowledge",
          args: JSON.stringify({ query: "automobile fuel" }),
        };
      else yield { type: "text", text: "Journey" };
    },
  );
  expect(calls[1]).toContain("gasoline");
  expect(calls[1]).not.toContain("another user");
  expect(
    events.find((e) => e.card?.state === "done")?.card?.sources?.[0]?.title,
  ).toBe("Journey");
});

import { changeMemory, memories } from "../src/lib/assist/memory";
it("grounds Assist in private sources and records only labels in the transcript", async () => {
  const project = await newProject();
  await db.query(
    "insert into sarisa.resources(owner_id,kind,project,title,body) values('a','file',$1,'plan.md','Orchid schedule')",
    [project],
  );
  await noteCall({
    action: "save",
    title: "Orchid",
    notebook: "",
    body: "Orchid study",
  });
  await noteCall(
    { action: "save", title: "Orchid", notebook: "", body: "Hidden content" },
    "b",
  );
  await changeMemory(db, "a", {
    action: "create",
    title: "Orchid",
    body: "Orchid preference",
  });
  await changeMemory(db, "b", {
    action: "create",
    title: "Orchid",
    body: "Other private memory",
  });
  await db.query(
    "update sarisa.providers set personal=false where kind='Groq'",
  );
  await changeMemory(db, "a", {
    action: "create",
    title: "Unrelated",
    body: "Keep this private",
  });
  const events: Update[] = [];
  const chat = { assist: true, project, mode: "auto", files: [] };
  let sent = "";
  const success = await route(
    db,
    { owner: "a", prompt: "Orchid", chat, personal: false },
    (e) => events.push(e),
    async function* (key, call) {
      expect(key.kind).not.toBe("Groq");
      expect(call.system).toContain("Never invent");
      sent = call.prompt;
      yield { type: "text", text: "Done" };
    },
  );
  expect(success).toBe(true);
  expect(sent).toContain("Orchid preference");
  expect(sent).toContain("Orchid study");
  expect(sent).toContain("Orchid schedule");
  expect(sent).not.toMatch(
    /Hidden content|Other private memory|Keep this private/,
  );
  const labels = events.find((e) => e.type === "sources")?.sources;
  expect(labels?.map((s) => s.kind).sort()).toEqual([
    "Memory",
    "Note",
    "Project",
  ]);
  expect(JSON.stringify(labels)).not.toContain("preference");
  expect(
    (await turns(db.query, "a", events[0].thread!)).turns[0].sources,
  ).toEqual(labels);
  expect(
    await route(db, { owner: "b", prompt: "Read", chat }, () => {}, ok),
  ).toBe(false);
  expect(
    await route(
      db,
      {
        owner: "a",
        prompt: "Read",
        chat: { ...chat, project: undefined, conversation: events[0].thread },
      },
      () => {},
      ok,
    ),
  ).toBe(false);
});
it("keeps Assist memory saves pending and rejects unauthorized or stale edits", async () => {
  await db.query("update sarisa.models set tools=true,context_size=16000");
  const events: Update[] = [];
  await route(
    db,
    {
      owner: "a",
      chat: { assist: true, files: [], mode: "save_memory" },
      prompt: "Remember green",
    },
    (e) => events.push(e),
    async function* (_, call) {
      if (call.definitions?.length)
        yield {
          type: "tool",
          name: "save_memory",
          args: JSON.stringify({ title: "Color", body: "green" }),
        };
      else yield { type: "text", text: "Review the proposal." };
    },
  );
  expect((await memories(db, "a")).memories).toHaveLength(0);
  const decision = {
    action: "decide" as const,
    id: events[0].reply!,
    step: 1,
    approve: true,
  };
  await expect(mutate(db, "b", decision)).rejects.toThrow();
  await mutate(db, "a", decision);
  const [m] = (await memories(db, "a")).memories;
  const edit = {
    action: "edit" as const,
    id: String(m.id),
    revision: 1,
    title: "Color",
    body: "blue",
  };
  await expect(changeMemory(db, "b", edit)).rejects.toThrow();
  await changeMemory(db, "a", edit);
  await expect(changeMemory(db, "a", edit)).rejects.toThrow();
  await changeMemory(db, "a", { action: "delete", id: edit.id, revision: 2 });
  expect((await memories(db, "a")).memories).toHaveLength(0);
});

import {
  save,
  profile,
  usage,
  exportPage,
  schema,
} from "../src/lib/settings/service";
import { datasets } from "../src/lib/settings/types";
it("saves user preferences, applies them to private replies and rejects stale changes", async () => {
  const original = await profile(db.query, "a", "Alice");
  const next = {
    ...original,
    display_name: "Ava",
    instructions: "Use metric units",
    reply_language: "French",
    use_name: true,
    save_chats: false,
    recall_memory: false,
    recall_notes: false,
  };
  expect(schema.safeParse({ ...next, admin: true }).success).toBe(false);
  try {
    await save(db, "a", next);
    await expect(save(db, "a", next)).rejects.toThrow("changed");
    expect((await profile(db.query, "b", "Ben")).display_name).toBe("Ben");
    await changeMemory(db, "a", {
      action: "create",
      title: "Orchid",
      body: "Do not share this memory",
    });
    await noteCall({
      action: "save",
      title: "Orchid",
      notebook: "",
      body: "Do not share this note",
    });
    let prompt = "";
    await route(
      db,
      {
        owner: "a",
        prompt: "Orchid",
        chat: { assist: true, mode: "auto", files: [] },
      },
      () => {},
      async function* (_, call) {
        prompt = call.prompt;
        yield { type: "text", text: "OK" };
      },
    );
    expect(prompt).toContain("Ava");
    expect(prompt).toContain("metric units");
    expect(prompt).toContain("French");
    expect(prompt).not.toContain("Do not share");
    expect((await library(db.query, "a", false)).notes).toHaveLength(1);
  } finally {
    await save(db, "a", {
      ...original,
      settings_revision: (await profile(db.query, "a", "Alice"))
        .settings_revision,
    });
  }
});
it("counts distinct replies on the UTC ledger and exports only owned records", async () => {
  await run();
  await run();
  await run(ok, [], "b");
  await db.query(
    "insert into sarisa.usage_events(owner_id,reply,kid,model,micros) select owner_id,reply,kid,model,0 from sarisa.usage_events where owner_id='a' limit 1",
  );
  await db.query(
    "insert into sarisa.usage_events(owner_id,reply,kid,model,micros,created_at) values('a',gen_random_uuid(),gen_random_uuid(),'yesterday',0,now()-interval '1 day')",
  );
  expect(await usage(db.query, "a")).toMatchObject({
    today: 2,
    remaining: 18,
    calls: 3,
  });
  expect(await usage(db.query, "b")).toMatchObject({
    today: 1,
    remaining: 19,
    calls: 1,
  });
  await noteCall({
    action: "save",
    title: "Own",
    body: "[[linked]]",
    notebook: "",
  });
  await noteCall(
    { action: "save", title: "Other owner", body: "secret", notebook: "" },
    "b",
  );
  const first = await exportPage(db.query, "a", { section: "replies" });
  const second = await exportPage(db.query, "a", {
    section: "replies",
    after: first.next!,
  });
  expect(first.rows[0].id).not.toEqual(second.rows[0].id);
  for (const section of datasets) {
    const page = await exportPage(db.query, "a", { section });
    expect(JSON.stringify(page)).not.toMatch(
      /Other owner|object_key|sealed|"kid"|secret/,
    );
    if (section === "usage") expect(page.rows).toHaveLength(4);
    if (section === "links") expect(page.rows).toHaveLength(1);
  }
});
it("rolls back a failed settings transaction and cascades account deletion without removing spend", async () => {
  const who = "disposable";
  await db.query('insert into auth."user"(id,email) values($1,$2)', [
    who,
    "local@test",
  ]);
  await db.query("insert into sarisa.members(owner_id) values($1)", [who]);
  const initial = await profile(db.query, who, "Test");
  await expect(
    save(db, who, {
      ...initial,
      display_name: "",
      instructions: "rolled back",
    }),
  ).rejects.toThrow();
  expect(await profile(db.query, who, "Test")).toEqual(initial);
  await save(db, who, initial);
  await run(ok, [], who);
  await changeMemory(db, who, { action: "create", title: "One", body: "Text" });
  const project = await projectCall(
    { action: "create", title: "Disposable", kind: "coding" },
    who,
  );
  const id = await projectCall(
    {
      action: "prepare",
      project,
      parent: null,
      title: "x.txt",
      bytes: 5,
      checksum,
    },
    who,
  );
  await projectCall({ action: "complete", project, id }, who);
  await db.query('delete from auth."user" where id=$1', [who]);
  for (const table of [
    "public.profiles",
    "sarisa.members",
    "sarisa.resources",
    "sarisa.chunks",
    "sarisa.projects",
    "sarisa.conversations",
    "sarisa.replies",
    "sarisa.uploads",
  ]) {
    expect(
      await db.query("select 1 from " + table + " where owner_id=$1", [who]),
    ).toHaveLength(0);
  }
  expect(
    await db.query("select 1 from sarisa.usage_events where owner_id is null"),
  ).toHaveLength(1);
  expect(await db.query("select 1 from sarisa.object_cleanup")).toHaveLength(1);
  expect(
    await db.query("select 1 from sarisa.members where owner_id='b'"),
  ).toHaveLength(1);
});
it("uses a local clock and supports three automatic tool rounds", async () => {
  await db.query("update sarisa.models set tools=true,context_size=16000");
  let calls = 0;
  const events: Update[] = [];
  const done = await route(
    db,
    {
      owner: "a",
      prompt: "calculate",
      chat: { mode: "auto", files: [], zone: "Asia/Kolkata" },
    },
    (e) => events.push(e),
    async function* (_, call) {
      expect(call.system).toContain("Local time");
      expect(call.system).toContain("web search is off");
      if (++calls <= 3)
        yield {
          type: "tool",
          name: "calculator",
          args: JSON.stringify({ expression: calls + "+1" }),
        };
      else yield { type: "text", text: "4" };
    },
  );
  expect(done).toBe(true);
  expect(calls).toBe(4);
});
it("honors assigned modes and route output ceilings", async () => {
  await db.query("update sarisa.models set max_output=2048");
  const req = {
    owner: "a",
    prompt: "test",
    chat: { mode: "none", files: [], answerMode: "Coding" as const },
  };
  expect(await route(db, req, () => {}, ok)).toBe(false);
  await db.query(
    `update sarisa.models set modes='{"Coding":1}',context_size=32000`,
  );
  let limit = 0;
  expect(
    await route(
      db,
      req,
      () => {},
      async function* (_, c) {
        limit = c.limit;
        yield { type: "text", text: "ok" };
      },
    ),
  ).toBe(true);
  expect(limit).toBe(2048);
});
