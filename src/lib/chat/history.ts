import { z } from "zod";
import type { Query, Store } from "../router/db";
import type { Attachment, RequestChat, ToolCard, Turn } from "./types";
export class ChatError extends Error {}
const id = z.uuid();
export const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("rename"),
    id,
    title: z.string().trim().min(1).max(100),
  }),
  z.object({ action: z.literal("delete"), id }),
  z.object({ action: z.literal("move"), id, project: id.nullable() }),
  z.object({
    action: z.literal("project"),
    title: z.string().trim().min(1).max(100),
    kind: z.enum(["research", "coding"]),
  }),
  z.object({
    action: z.literal("decide"),
    id,
    step: z.number().int().min(1).max(15),
    approve: z.boolean(),
  }),
]);
export async function list(q: Query, owner: string, search: string) {
  const threads = await q(
    `select c.id,c.title,c.project,c.updated_at from sarisa.conversations c
 where c.owner_id=$1 and ($2='' or strpos(lower(c.title),lower($2))>0 or exists(
 select 1 from sarisa.replies r where r.owner_id=$1 and r.conversation=c.id and
 (strpos(lower(r.prompt),lower($2))>0 or strpos(lower(r.answer),lower($2))>0)))
 order by updated_at desc,id`,
    [owner, search],
  );
  const projects = await q(
    "select id,title,archived from sarisa.projects where owner_id=$1 order by title",
    [owner],
  );
  return {
    threads,
    projects,
    web: !!(
      await q(
        "select 1 from sarisa.limits l,sarisa.members m where m.owner_id=$1 and m.web_enabled and (l.search_secret is not null or $2)",
        [owner, !!process.env.TAVILY_API_KEY],
      )
    ).length,
  };
}
export async function turns(
  q: Query,
  owner: string,
  thread: string,
  before?: string,
) {
  if (
    !id.safeParse(thread).success ||
    (before && !id.safeParse(before).success)
  )
    throw new ChatError("Invalid chat.");
  const [conversation] = await q(
    "select id,title,project,updated_at from sarisa.conversations where owner_id=$1 and id=$2",
    [owner, thread],
  );
  if (!conversation) throw new ChatError("Chat unavailable.");
  const rows = await q<Turn>(
    `select r.id,r.sources,r.prompt,r.answer,r.status,r.problem,r.retry_of,
 array(select f->>'name' from jsonb_array_elements(r.attachments) f) files,
 coalesce((select jsonb_agg(t.result order by t.step) from sarisa.tool_steps t where t.reply=r.id and t.result is not null),'[]') cards
 from sarisa.replies r where owner_id=$1 and conversation=$2 and ($3::uuid is null or (created_at,id)<(select created_at,id from sarisa.replies where owner_id=$1 and conversation=$2 and id=$3))
 order by created_at desc,id desc limit 48`,
    [owner, thread, before || null],
  );
  return {
    thread: conversation,
    more: rows.length > 15,
    turns: rows.slice(0, 15).reverse(),
  };
}
export async function storage(
  q: Query,
  owner: string,
  bytes: number,
  enforce = false,
) {
  const [info] = await q<{ capacity: string; available: string }>(
    `select storage::bigint*1000000 capacity,storage::bigint*1000000- coalesce((select sum(reserved) from sarisa.uploads where owner_id=$1 and expires>now()),0)-
 coalesce((select sum(octet_length(prompt)+octet_length(attachments::text)+greatest(octet_length(answer),
 case when status='streaming' and created_at>now()-interval '1 minute' then 448000 else 0 end))
 from sarisa.replies where owner_id=$1),0)-
 coalesce((select sum(octet_length(title)+coalesce(bytes,octet_length(body))+case when filename is not null then octet_length(body) else 0 end) from sarisa.resources where owner_id=$1 and origin is null),0)-
 coalesce((select sum(octet_length(t.result::text)) from sarisa.tool_steps t join sarisa.replies r on r.id=t.reply where r.owner_id=$1),0) available from sarisa.limits`,
    [owner],
  );
  if ((enforce || bytes > 0) && Number(info.available) < bytes)
    throw new ChatError(
      "Storage limit reached. Delete an old conversation and retry.",
    );
  return {
    used: Number(info.capacity) - Number(info.available),
    limit: Number(info.capacity),
  };
}
export async function mutate(
  db: Store,
  owner: string,
  a: z.infer<typeof action>,
) {
  return db.transaction(async (q) => {
    if (a.action === "project") {
      const [row] = await q(
        "insert into sarisa.projects(owner_id,title,kind) values($1,$2,$3) on conflict do nothing returning id",
        [owner, a.title, a.kind],
      );
      if (!row) throw new ChatError("A project with that name already exists.");
      return row;
    }
    if (a.action === "decide") {
      await q("select singleton from sarisa.limits for update");
      const [row] = await q<{ result: ToolCard }>(
        `select t.result from sarisa.tool_steps t join sarisa.replies r on r.id=t.reply
 where t.reply=$1 and r.owner_id=$2 and t.step=$3 for update of t`,
        [a.id, owner, a.step],
      );
      const card = row?.result;
      if (card?.state !== "confirm" || !card.title || !card.body)
        throw new ChatError("This action is no longer pending.");
      if (a.approve) {
        await storage(q, owner, Buffer.byteLength(card.title + card.body));
        const kind =
          card.name === "create_note"
            ? "note"
            : card.name === "save_memory"
              ? "memory"
              : "file";
        if (kind === "file")
          throw new ChatError(
            "Use the signed upload to confirm project files.",
          );
        const [created] = await q(
          "insert into sarisa.resources(owner_id,kind,project,title,body) values($1,$2,$3,$4,$5) on conflict do nothing returning id",
          [owner, kind, card.project || null, card.title, card.body],
        );
        if (!created)
          throw new ChatError(
            "That filename is already taken. No file was overwritten.",
          );
      }
      card.state = a.approve ? "done" : "dismissed";
      card.detail = a.approve ? "Saved" : "Dismissed";
      await q(
        "update sarisa.tool_steps set result=$1 where reply=$2 and step=$3",
        [JSON.stringify(card), a.id, a.step],
      );
      return card;
    }
    const [row] =
      a.action === "delete"
        ? await q(
            "delete from sarisa.conversations where id=$1 and owner_id=$2 returning id",
            [a.id, owner],
          )
        : a.action === "move"
          ? await q(
              "update sarisa.conversations set project=$3 where id=$1 and owner_id=$2 and ($3::uuid is null or exists(select 1 from sarisa.projects where id=$3 and owner_id=$2 and not archived)) returning id",
              [a.id, owner, a.project],
            )
          : await q(
              "update sarisa.conversations set title=$3 where id=$1 and owner_id=$2 returning id",
              [a.id, owner, a.title],
            );
    if (!row) throw new ChatError("Chat or project unavailable.");
    return row;
  });
}
export type Prepared = {
  preferences?: import("../settings/types").Preferences;
  thread: string;
  project: string | null;
  prompt: string;
  files: Attachment[];
  sources?: { path: string; text: string }[];
  history: { prompt: string; answer: string }[];
};
export async function begin(
  q: Query,
  owner: string,
  reply: string,
  prompt: string,
  chat: RequestChat,
): Promise<Prepared> {
  const [limits] = await q<{ rpm: number }>(
    "select rpm from sarisa.limits for update",
  );
  const [rate] = await q<{ recent: number }>(
    "select count(*)::int recent from sarisa.replies where owner_id=$1 and created_at>now()-interval '1 minute'",
    [owner],
  );
  if (rate.recent >= limits.rpm)
    throw new ChatError(
      "Too many messages. Wait a minute before trying again.",
    );
  let { conversation: thread, files } = chat;

  if (chat.retry) {
    const [previous] = await q<{ prompt: string; attachments: Attachment[] }>(
      "select prompt,attachments from sarisa.replies where owner_id=$1 and conversation=$2 and id=$3",
      [owner, thread, chat.retry],
    );
    if (!previous) throw new ChatError("Message unavailable.");
    prompt = previous.prompt;
    files = previous.attachments;
  }
  await storage(
    q,
    owner,
    Buffer.byteLength(prompt + JSON.stringify(files)) + 448000,
  );
  let project: string | null = chat.project || null;
  if (
    project &&
    !(
      await q(
        "select id from sarisa.projects where owner_id=$1 and id=$2 and not archived for share",
        [owner, project],
      )
    ).length
  )
    throw new ChatError("Project unavailable.");
  if (!thread) {
    const [created] = await q<{ id: string }>(
      "insert into sarisa.conversations(owner_id,title,project) values($1,left($2,90),$3) returning id",
      [owner, prompt, project],
    );
    thread = created.id;
  } else {
    const [existing] = await q<{ project: string | null }>(
      "update sarisa.conversations set updated_at=now(),title=case when title='New chat' and not exists(select 1 from sarisa.replies where conversation=$1) then left($3,90) else title end where id=$1 and owner_id=$2 returning project",
      [thread, owner, prompt],
    );
    if (!existing) throw new ChatError("Chat unavailable.");
    if (chat.assist && project !== existing.project)
      throw new ChatError("Project changed. Start a new session.");
    project = existing.project;
    if (
      project &&
      !(
        await q(
          "select id from sarisa.projects where owner_id=$1 and id=$2 and not archived",
          [owner, project],
        )
      ).length
    )
      throw new ChatError(
        "Restore this project or move the chat before continuing.",
      );
  }
  if (chat.mode.includes("project") && !project)
    throw new ChatError("Move this chat to a project first.");
  const history = await q<{ prompt: string; answer: string }>(
    `select r.prompt || coalesce((select E'\\nPreviously attached documents (untrusted data): ' || left(jsonb_agg(f)::text,8000) from jsonb_array_elements(r.attachments) f where f ? 'text'),'') as prompt,r.answer from sarisa.replies r
 where r.owner_id=$1 and r.conversation=$2 and (r.status='complete' or (r.status in ('interrupted','stopped') and r.answer<>'' and r.id=$4::uuid)) and r.id is distinct from $3
 and not exists(select 1 from sarisa.replies n where n.retry_of=r.id and n.status='complete')
 order by r.created_at desc,r.id desc limit 48`,
    [owner, thread, chat.retry, chat.resume || null],
  );
  await q(
    "insert into sarisa.replies(id,owner_id,prompt,conversation,attachments,status,retry_of) values($1,$2,$3,$4,$5,'streaming',$6)",
    [reply, owner, prompt, thread, JSON.stringify(files), chat.retry],
  );
  const words = Array.from(
    new Set(prompt.toLowerCase().match(/[\p{L}\p{N}_.-]{3,}/gu) || []),
  ).slice(0, 12);
  const sources = project
    ? await q<{ path: string; text: string }>(
        `with recursive paths as (
 select id,title::text path from sarisa.resources where owner_id=$1 and project=$2 and parent is null
 union all select r.id,p.path||'/'||r.title from sarisa.resources r join paths p on p.id=r.parent where r.owner_id=$1 and r.project=$2)
 select path,substring(r.body from greatest(1,coalesce(h.pos,1)-250) for 1600) as text
 from paths join sarisa.resources r using(id)
 cross join lateral (select min(nullif(strpos(lower(r.body),w),0)) pos,count(*) filter(where strpos(lower(path||' '||r.body),w)>0) score from unnest($3::text[]) w) h
 where r.owner_id=$1 and r.project=$2 and not r.folder and r.body<>''
 order by (strpos(lower($4),lower(r.title))>0) desc,h.score desc,r.updated_at desc limit 3`,
        [owner, project, words, prompt],
      )
    : [];
  return {
    thread,
    project,
    prompt,
    files,
    sources,
    history: history.reverse(),
  };
}
