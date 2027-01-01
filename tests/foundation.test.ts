import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { identity } from "../src/lib/identity";

it("requires a verified email and exact server allowlist membership", () => {
  const user = { id: "1", email: "Alice@example.org", admin: true };
  expect(identity(null)).toBeNull();
  expect(identity(user, user.email)).toBeNull();
  const verified = { ...user, emailVerified: true };
  expect(identity(verified, "other@example.org")?.admin).toBe(false);
  expect(identity(verified, "alice@example.org.invalid")?.admin).toBe(false);
  expect(identity(verified, "one@example.org, ALICE@example.org ")?.admin).toBe(
    true,
  );
});
it("enforces profile ownership on creation, read, update and account deletion", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated; create role anon;
   create schema auth; grant usage on schema auth to authenticated;
   create table auth."user"(id text primary key);
   insert into auth."user" values ('alice'),('bob');
   create function auth.uid() returns text language sql stable as
   $$ select current_setting('test.subject') $$;`);
    await db.exec(
      readFileSync("migrations/20261231000100_profiles.sql", "utf8"),
    );
    await db.exec("set role anon");
    await expect(db.query("select * from profiles")).rejects.toThrow();
    await db.exec("reset role;set role authenticated;set test.subject='alice'");
    const save =
      "insert into profiles(display_name) values ($1) on conflict(owner_id) do update set display_name=excluded.display_name returning display_name";
    await db.query(save, ["Alice"]);
    await db.query(save, ["Ali"]);
    await db.exec("set test.subject='bob'");
    expect((await db.query("select * from profiles")).rows).toEqual([]);
    expect(
      (
        await db.query(
          "update profiles set display_name='Bob' where owner_id='alice' returning *",
        )
      ).rows,
    ).toEqual([]);
    await expect(
      db.query(
        "insert into profiles(owner_id,display_name) values('alice','Bob')",
      ),
    ).rejects.toThrow(/permission denied/);
    await db.query(save, ["Bob"]);
    expect((await db.query("select display_name from profiles")).rows).toEqual([
      { display_name: "Bob" },
    ]);
    await db.exec("reset role;delete from auth.\"user\" where id='bob'");
    expect((await db.query("select display_name from profiles")).rows).toEqual([
      { display_name: "Ali" },
    ]);
  } finally {
    await db.close();
  }
}, 20000);
