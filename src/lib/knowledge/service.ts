import { z } from "zod";
import { storage, ChatError } from "../chat/history";
import type { Query, Store } from "../router/db";
import type { Objects } from "../projects/s3";
import { indexBatch, search } from "./search";
import { accepted, type Note } from "./types";
const id = z.uuid(),
  revision = z.number().int().positive();
const clean = z
  .string()
  .trim()
  .max(140)
  .regex(/^[^\x00-\x1f\\]*$/);
const title = clean.refine((s) => !!s && !s.includes("/") && !s.includes("]]"));
const notebook = clean.refine(
  (s) => !s || s.split("/").every((p) => !!p.trim() && p !== ".." && p !== "."),
);
const body = z
  .string()
  .max(500000)
  .refine((s) => !s.includes("\0"));
export const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.optional(),
    revision: revision.optional(),
    title,
    notebook,
    body,
  }),
  z.object({ action: z.literal("delete"), id, revision }),
  z.object({ action: z.literal("read"), id }),
  z.object({ action: z.literal("download"), id }),
  z.object({ action: z.literal("preference"), automatic: z.boolean() }),
  z.object({ action: z.literal("index") }),
  z.object({
    action: z.literal("search"),
    query: z.string().trim().min(1).max(250),
    mode: z.enum(["hybrid", "semantic", "text"]),
  }),
  z.object({
    action: z.literal("prepare"),
    title: title.refine((s) =>
      accepted.split(",").some((ext) => s.toLowerCase().endsWith(ext)),
    ),
    bytes: z.number().int().min(1).max(5000000),
    checksum: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  }),
  z.object({
    action: z.literal("complete"),
    id,
    notebook,
    body,
    error: z.string().max(200),
  }),
  z.object({ action: z.literal("cancel"), id }),
]);
export async function library(q: Query, owner: string, configured: boolean) {
  const notes = await q<Note>(
    `select id,title,notebook,revision,tags,filename,origin,extraction_error,updated_at,
 array(select target from sarisa.note_links where source=r.id and owner_id=$1) links,
 exists(select 1 from sarisa.chunks where owner_id=$1 and note=r.id and embedding is null) pending
 from sarisa.resources r where r.owner_id=$1 and kind='note' order by updated_at desc,id`,
    [owner],
  );
  const [member] = await q<{ save_chats: boolean }>(
    "select save_chats from sarisa.members where owner_id=$1",
    [owner],
  );
  return { notes, automatic: member?.save_chats ?? true, configured };
}
type Ticket = {
  title: string;
  object_key: string;
  bytes: number;
  checksum: string;
};
async function ticket(q: Query, owner: string, id: string, lock = false) {
  const [t] = await q<Ticket>(
    "select title,object_key,bytes,checksum from sarisa.uploads where project is null and owner_id=$1 and id=$2 and expires>now()" +
      (lock ? " for update" : ""),
    [owner, id],
  );
  if (!t) throw new ChatError("Upload expired or unavailable.");
  return t;
}
export async function knowledge(
  db: Store,
  owner: string,
  a: z.infer<typeof action>,
  objects?: Objects,
) {
  const q = db.query;
  if (a.action === "search") {
    if (a.mode !== "text") await indexBatch(q, owner).catch(() => {});
    return search(q, owner, a.query, a.mode);
  }
  if (a.action === "index") return indexBatch(q, owner);
  if (a.action === "preference") {
    await q(
      "insert into sarisa.members(owner_id,save_chats) values($1,$2) on conflict(owner_id) do update set save_chats=excluded.save_chats",
      [owner, a.automatic],
    );
    return { ok: true };
  }
  if (a.action === "read" || a.action === "download") {
    const [row] = await q<{
      body: string;
      revision: number;
      object_key: string;
      filename: string;
    }>(
      "select body,revision,object_key,filename from sarisa.resources where owner_id=$1 and kind='note' and id=$2",
      [owner, a.id],
    );
    if (!row) throw new ChatError("Note unavailable.");
    if (a.action === "read") return { body: row.body, revision: row.revision };
    if (!objects || !row.object_key)
      throw new ChatError("Original unavailable.");
    return { url: await objects.download(row.object_key, row.filename) };
  }
  if (a.action === "cancel") {
    await q(
      "delete from sarisa.uploads where id=$2 and owner_id=$1 and project is null",
      [owner, a.id],
    );
    return { ok: true };
  }
  if (a.action === "prepare") {
    if (!objects) throw new ChatError("Private storage is not connected.");
    const id = crypto.randomUUID(),
      key = "knowledge/" + crypto.randomUUID() + "/" + id;
    await db.transaction(async (tx) => {
      await tx("select singleton from sarisa.limits for update");
      const reserved = a.bytes + Buffer.byteLength(a.title);
      await storage(tx, owner, reserved);
      const [row] = await tx<{ n: number }>(
        "select count(*)::int n from sarisa.uploads where owner_id=$1 and expires>now()",
        [owner],
      );
      if (row.n >= 10)
        throw new ChatError("Wait for pending uploads to finish.");
      await tx(
        "insert into sarisa.uploads(id,owner_id,title,object_key,bytes,checksum,reserved) values($1,$2,$3,$4,$5,$6,$7)",
        [id, owner, a.title, key, a.bytes, a.checksum, reserved],
      );
    });
    try {
      return { id, url: await objects.sign(key, a.bytes, a.checksum) };
    } catch {
      await q("delete from sarisa.uploads where owner_id=$1 and id=$2", [
        owner,
        id,
      ]);
      throw new ChatError("Could not sign upload.");
    }
  }
  if (a.action === "complete") {
    const t = await ticket(q, owner, a.id);
    if (!objects || !(await objects.verify(t.object_key, t.bytes, t.checksum)))
      throw new ChatError("Could not verify upload.");
  }
  return db.transaction(async (tx) => {
    await tx("select singleton from sarisa.limits for update");
    if (a.action === "delete") {
      const deleted = await tx(
        "delete from sarisa.resources where owner_id=$1 and kind='note' and id=$2 and revision=$3 returning id",
        [owner, a.id, a.revision],
      );
      if (!deleted.length) throw new ChatError("Note changed or unavailable.");
      return { ok: true };
    }
    let result;
    if (a.action === "complete") {
      const t = await ticket(tx, owner, a.id, true);
      result = await tx(
        "insert into sarisa.resources(owner_id,kind,title,filename,notebook,body,object_key,bytes,extraction_error) values($1,'note',$2,$2,$3,$4,$5,$6,$7) returning id",
        [
          owner,
          t.title,
          a.notebook,
          a.body,
          t.object_key,
          t.bytes,
          a.error || null,
        ],
      );
      await tx("delete from sarisa.uploads where owner_id=$1 and id=$2", [
        owner,
        a.id,
      ]);
    } else if (a.id) {
      result = await tx(
        "update sarisa.resources set title=$3,notebook=$4,body=$5,revision=revision+1,updated_at=now(),origin=null,extraction_error=case when $5<>'' then null else extraction_error end where owner_id=$1 and id=$2 and kind='note' and revision=$6 returning id",
        [owner, a.id, a.title, a.notebook, a.body, a.revision],
      );
    } else
      result = await tx(
        "insert into sarisa.resources(owner_id,kind,title,notebook,body) values($1,'note',$2,$3,$4) returning id",
        [owner, a.title, a.notebook, a.body],
      );
    if (!result.length)
      throw new ChatError("Note changed or unavailable. Reopen before saving.");
    await storage(tx, owner, 0, true);
    return result[0];
  });
}
