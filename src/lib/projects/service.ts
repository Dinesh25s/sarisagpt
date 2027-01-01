import { createHash } from "node:crypto";
import type { ToolCard } from "../chat/types";
import { z } from "zod";
import type { Query, Store } from "../router/db";
import { ChatError, storage } from "../chat/history";
import type { Objects } from "./s3";
import {
  MAX_EDIT,
  MAX_FILE,
  textFile,
  type Dashboard,
  type Entry,
  type ProjectInfo,
} from "./types";

const uuid = z.uuid();
const title = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((s) => !/[\x00-\x1f\x7f/\\]/.test(s) && s !== "." && s !== "..");
const base = { project: uuid };
const item = { ...base, id: uuid, revision: z.number().int().positive() };
export const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    title,
    kind: z.enum(["coding", "research"]),
  }),
  z.object({ action: z.literal("rename"), ...base, title }),
  z.object({ action: z.literal("archive"), ...base, archived: z.boolean() }),
  z.object({ action: z.literal("chat"), ...base }),
  z.object({ action: z.literal("delete"), ...base }),
  z.object({
    action: z.literal("folder"),
    ...base,
    title,
    parent: uuid.nullable(),
  }),
  z.object({
    action: z.literal("update"),
    ...item,
    title,
    parent: uuid.nullable(),
  }),
  z.object({ action: z.enum(["remove", "download", "open"]), ...item }),
  z.object({
    action: z.literal("prepare"),
    ...base,
    title,
    parent: uuid.nullable(),
    target: uuid.optional(),
    revision: z.number().int().positive().optional(),
    bytes: z.number().int().min(0).max(MAX_FILE),
    checksum: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  }),
  z.object({
    action: z.literal("complete"),
    confirmation: z.object({ reply: uuid, step: z.number().int() }).optional(),
    ...base,
    id: uuid,
    excerpt: z
      .string()
      .max(40000)
      .refine((s) => !s.includes("\0"))
      .optional(),
  }),
  z.object({ action: z.literal("cancel"), ...base, id: uuid }),
]);
type Command = z.infer<typeof action>;
type Resource = Entry & { body: string; object_key: string | null };
type Pending = {
  id: string;
  project: string;
  object_key: string;
  bytes: number;
  checksum: string;
  title: string;
  parent: string | null;
  target: string | null;
  revision: number | null;
};
function requireBucket(objects?: Objects) {
  if (!objects)
    throw new ChatError(
      "Private storage is not connected. Ask your administrator to configure S3.",
    );
  return objects;
}
async function project(
  q: Query,
  owner: string,
  id: string,
  lock = false,
  allowArchive = false,
) {
  const [row] = await q<ProjectInfo>(
    "select id,title,kind,archived from sarisa.projects where owner_id=$1 and id=$2" +
      (lock ? " for update" : ""),
    [owner, id],
  );
  if (!row) throw new ChatError("Project unavailable.");
  if (row.archived && !allowArchive)
    throw new ChatError("Restore this project before making changes.");
  return row;
}
export async function dashboard(
  q: Query,
  owner: string,
  selected: string | null,
  configured: boolean,
): Promise<Dashboard> {
  const projects = await q<ProjectInfo>(
    `select p.id,p.title,p.kind,p.archived,p.updated_at,
 (select count(*)::int from sarisa.resources r where r.owner_id=$1 and r.project=p.id and not folder) files,
 (select count(*)::int from sarisa.conversations c where c.owner_id=$1 and c.project=p.id) chats
 from sarisa.projects p where p.owner_id=$1 order by p.updated_at desc,p.id`,
    [owner],
  );
  const { used, limit } = await storage(q, owner, 0);
  if (!selected)
    return { projects, entries: [], threads: [], configured, used, limit };
  if (!projects.some((p) => p.id === selected))
    throw new ChatError("Project unavailable.");
  const entries = await q<Entry>(
    `select id,parent,title,folder,coalesce(bytes,octet_length(body)) bytes,editable,revision,updated_at,body<>'' indexed
 from sarisa.resources where owner_id=$1 and project=$2 and kind='file' order by folder desc,lower(title),id`,
    [owner, selected],
  );
  const threads = await q<{ id: string; title: string }>(
    "select id,title from sarisa.conversations where owner_id=$1 and project=$2 order by updated_at desc",
    [owner, selected],
  );
  return { projects, entries, threads, configured, used, limit };
}
async function checkParent(
  q: Query,
  owner: string,
  project: string,
  parent: string | null,
  id?: string,
) {
  if (!parent) return;
  const ancestors = await q<{ id: string }>(
    `with recursive chain as (
 select id,parent from sarisa.resources where owner_id=$1 and project=$2 and id=$3 and folder
 union all select r.id,r.parent from sarisa.resources r join chain on chain.parent=r.id where r.owner_id=$1 and r.project=$2)
 select id from chain`,
    [owner, project, parent],
  );
  if (!ancestors.length) throw new ChatError("Folder unavailable.");
  if (ancestors.some((a) => a.id === id))
    throw new ChatError("A folder cannot contain itself.");
  if (ancestors.length >= 30) throw new ChatError("Choose a shallower folder.");
}
async function resource(
  q: Query,
  owner: string,
  pid: string,
  id: string,
  revision?: number,
) {
  const [row] = await q<Resource>(
    "select * from sarisa.resources where owner_id=$1 and project=$2 and id=$3 and kind='file'",
    [owner, pid, id],
  );
  if (!row || row.revision !== revision)
    throw new ChatError(
      "File changed or unavailable. Refresh before retrying.",
    );
  return row;
}
async function ticket(q: Query, owner: string, pid: string, id: string) {
  const [row] = await q<Pending>(
    "select * from sarisa.uploads where owner_id=$1 and project=$2 and id=$3 and expires>now()",
    [owner, pid, id],
  );
  if (!row) throw new ChatError("Upload unavailable or expired.");
  return row;
}
async function inspect(objects: Objects, t: Pending, excerpt = "") {
  if (!(await objects.verify(t.object_key, t.bytes, t.checksum)))
    throw new ChatError(
      "Upload verification failed. Please upload the original file again.",
    );
  if ((t.target || textFile(t.title)) && t.bytes <= MAX_EDIT) {
    const bytes = await objects.read(t.object_key);
    try {
      const body = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(bytes);
      if (!body.includes("\0")) return { body, editable: true };
    } catch {
      /* Preserve binary originals for download. */
    }
  }
  return {
    body: /\.(pdf|docx|xlsx)$/i.test(t.title) ? excerpt : "",
    editable: false,
  };
}
function inserted(rows: Record<string, unknown>[]) {
  if (!rows.length) throw new ChatError("That name is already in use.");
  return { id: String(rows[0].id) };
}
export async function execute(
  db: Store,
  owner: string,
  a: Command,
  objects?: Objects,
) {
  if (a.action === "open" || a.action === "download") {
    await project(db.query, owner, a.project, false, true);
    const row = await resource(db.query, owner, a.project, a.id, a.revision);
    if (row.folder) throw new ChatError("Select a file.");
    if (a.action === "open") return { body: row.body, editable: row.editable };
    if (!row.object_key) return { body: row.body };
    return {
      url: await requireBucket(objects).download(row.object_key, row.title),
    };
  }
  if (a.action === "cancel") {
    await db.transaction(async (q) => {
      await project(q, owner, a.project, true, true);
      await q(
        "delete from sarisa.uploads where owner_id=$1 and project=$2 and id=$3",
        [owner, a.project, a.id],
      );
    });
    return { ok: true };
  }
  // Never hold the global quota lock across an S3 request.
  const content =
    a.action === "complete"
      ? await inspect(
          requireBucket(objects),
          await ticket(db.query, owner, a.project, a.id),
          a.excerpt,
        )
      : null;
  const result = await db.transaction(async (q) => {
    if (a.action === "create") {
      return inserted(
        await q(
          "insert into sarisa.projects(owner_id,title,kind) values($1,$2,$3) on conflict do nothing returning id",
          [owner, a.title, a.kind],
        ),
      );
    }
    const pid = a.project;
    if (["prepare", "folder", "update", "complete"].includes(a.action))
      await q("select singleton from sarisa.limits for update");
    await project(
      q,
      owner,
      pid,
      true,
      a.action === "archive" || a.action === "delete",
    );
    if (a.action === "delete") {
      await q("delete from sarisa.projects where owner_id=$1 and id=$2", [
        owner,
        pid,
      ]);
      return { ok: true };
    }
    if (a.action === "prepare") {
      requireBucket(objects);
      await checkParent(q, owner, pid, a.parent);
      let credit = 0;
      if (a.target) {
        const current = await resource(q, owner, pid, a.target, a.revision);
        if (
          !current.editable ||
          current.folder ||
          current.parent !== a.parent ||
          current.title !== a.title ||
          a.bytes > MAX_EDIT
        )
          throw new ChatError("Reopen an editable text file before saving.");
        credit = current.bytes ?? Buffer.byteLength(current.body);
      } else if (
        (
          await q(
            "select 1 from sarisa.resources where owner_id=$1 and project=$2 and parent is not distinct from $3 and title=$4",
            [owner, pid, a.parent, a.title],
          )
        ).length
      )
        throw new ChatError("A file or folder with that name already exists.");
      const reserved =
        Math.max(0, a.bytes - credit) +
        (a.target ? 0 : Buffer.byteLength(a.title));
      await storage(q, owner, reserved);
      const [count] = await q<{ n: number }>(
        "select count(*)::int n from sarisa.uploads where owner_id=$1 and expires>now()",
        [owner],
      );
      if (count.n >= 10)
        throw new ChatError("Too many unfinished uploads. Wait and retry.");
      const id = crypto.randomUUID(),
        key = "projects/" + pid + "/" + id;
      await q(
        "insert into sarisa.uploads(id,owner_id,project,parent,target,revision,title,object_key,bytes,checksum,reserved) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          id,
          owner,
          pid,
          a.parent,
          a.target || null,
          a.revision || null,
          a.title,
          key,
          a.bytes,
          a.checksum,
          reserved,
        ],
      );
      return { key, id };
    }
    await q(
      "update sarisa.projects set updated_at=now() where owner_id=$1 and id=$2",
      [owner, pid],
    );
    switch (a.action) {
      case "chat":
        return inserted(
          await q(
            "insert into sarisa.conversations(owner_id,project,title) values($1,$2,'New chat') returning id",
            [owner, pid],
          ),
        );
      case "rename":
        await q(
          "update sarisa.projects set title=$3 where owner_id=$1 and id=$2",
          [owner, pid, a.title],
        );
        break;
      case "archive":
        await q(
          "update sarisa.projects set archived=$3 where owner_id=$1 and id=$2",
          [owner, pid, a.archived],
        );
        break;
      case "folder":
        await checkParent(q, owner, pid, a.parent);
        await storage(q, owner, Buffer.byteLength(a.title));
        return inserted(
          await q(
            "insert into sarisa.resources(owner_id,project,kind,title,parent,folder,body,editable) values($1,$2,'file',$3,$4,true,'',false) on conflict do nothing returning id",
            [owner, pid, a.title, a.parent],
          ),
        );
      case "remove":
      case "update": {
        const old = await resource(q, owner, pid, a.id, a.revision);
        if (a.action === "remove") {
          await q(
            "delete from sarisa.resources where owner_id=$1 and project=$2 and id=$3",
            [owner, pid, a.id],
          );
        } else if (a.action === "update") {
          await checkParent(q, owner, pid, a.parent, a.id);
          await storage(
            q,
            owner,
            Buffer.byteLength(a.title) - Buffer.byteLength(old.title),
          );
          await q(
            "update sarisa.resources set title=$4,parent=$5,updated_at=now(),revision=revision+1 where owner_id=$1 and project=$2 and id=$3",
            [owner, pid, a.id, a.title, a.parent],
          );
        }
        break;
      }
      case "complete": {
        if (!content) throw new ChatError("Verification unavailable.");
        const t = await ticket(q, owner, pid, a.id);
        await checkParent(q, owner, pid, t.parent);
        if (t.target)
          await resource(q, owner, pid, t.target, t.revision ?? undefined);
        if (t.target && !content.editable)
          throw new ChatError("Save a valid UTF-8 text file.");
        if (a.confirmation) {
          const { reply, step } = a.confirmation;
          const [row] = await q<{ result: ToolCard }>(
            `select t.result from sarisa.tool_steps t join sarisa.replies r on r.id=t.reply
 join sarisa.conversations c on c.id=r.conversation where t.reply=$1 and t.step=$2 and r.owner_id=$3 and c.project=$4 for update of t,c`,
            [reply, step, owner, pid],
          );
          const card = row?.result;
          if (
            t.target ||
            t.parent ||
            card?.name !== "add_file_to_project" ||
            card.state !== "confirm" ||
            card.project !== pid ||
            card.title !== t.title ||
            !card.body ||
            createHash("sha256").update(card.body).digest("base64") !==
              t.checksum
          )
            throw new ChatError("File proposal changed or unavailable.");
          await q(
            "update sarisa.tool_steps set result=$1 where reply=$2 and step=$3",
            [
              JSON.stringify({ ...card, state: "done", detail: "Saved" }),
              reply,
              step,
            ],
          );
          content.body = card.body;
          content.editable = true;
        }
        const values = [
          owner,
          pid,
          t.object_key,
          t.bytes,
          content.body,
          content.editable,
        ];
        const saved = inserted(
          t.target
            ? await q(
                "update sarisa.resources set object_key=$3,bytes=$4,body=$5,editable=$6,updated_at=now(),revision=revision+1 where owner_id=$1 and project=$2 and id=$7 returning id",
                [...values, t.target],
              )
            : await q(
                "insert into sarisa.resources(owner_id,project,object_key,bytes,body,editable,title,parent,kind) values($1,$2,$3,$4,$5,$6,$7,$8,'file') on conflict do nothing returning id",
                [...values, t.title, t.parent],
              ),
        );
        await q("delete from sarisa.uploads where owner_id=$1 and id=$2", [
          owner,
          a.id,
        ]);
        await storage(q, owner, 0, true);
        return saved;
      }
    }
    return { ok: true };
  });
  if (a.action === "prepare" && "key" in result && result.key) {
    try {
      return {
        id: result.id,
        url: await requireBucket(objects).sign(result.key, a.bytes, a.checksum),
      };
    } catch {
      await db.query("delete from sarisa.uploads where owner_id=$1 and id=$2", [
        owner,
        result.id,
      ]);
      throw new ChatError("Storage signing failed. Check the S3 integration.");
    }
  }
  return result;
}
