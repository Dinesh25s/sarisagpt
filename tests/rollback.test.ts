import { it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
it("rolls back Phase 7 before commit and preserves Phase 6 data on reapplication", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(
      `create role anon;create role authenticated;create schema auth;create table auth."user"(id text primary key,email text);create function auth.uid() returns text language sql stable as $$select 'test'::text$$;insert into auth."user" values('test','local@test');`,
    );
    const files = readdirSync("migrations")
      .filter((f) => /^20261231000[1-6]00_/.test(f))
      .sort();
    for (const f of files)
      await pg.exec(readFileSync("migrations/" + f, "utf8"));
    await pg.exec(
      "insert into public.profiles(display_name) values('Original');update sarisa.members set save_chats=false",
    );
    const migration = readFileSync(
      "migrations/20261231000700_settings.sql",
      "utf8",
    );
    await pg.exec(
      "begin;" +
        migration +
        "update public.profiles set display_name='Changed';rollback;",
    );
    expect(
      (
        await pg.query(
          "select display_name,save_chats from public.profiles join sarisa.members using(owner_id)",
        )
      ).rows,
    ).toEqual([{ display_name: "Original", save_chats: false }]);
    await pg.exec(migration);
    expect(
      (
        await pg.query(
          "select display_name,save_chats,settings_revision from public.profiles join sarisa.members using(owner_id)",
        )
      ).rows,
    ).toEqual([
      { display_name: "Original", save_chats: false, settings_revision: 1 },
    ]);
  } finally {
    await pg.close();
  }
}, 30000);
