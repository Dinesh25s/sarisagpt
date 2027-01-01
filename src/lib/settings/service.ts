import { z } from "zod";
import type { Store, Query } from "../router/db";
import { storage, ChatError } from "../chat/history";
import {
  datasets,
  type Preferences,
  type ExportRow,
  type Usage,
} from "./types";
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((s) => !s.includes("\0"));
export const schema = z
  .object({
    display_name: text(80).refine(Boolean),
    response_style: z.enum(["Balanced", "Concise", "Detailed"]),
    reply_language: text(48).refine((s) => !s || /^[\p{L} ()-]+$/u.test(s)),
    instructions: text(1000),
    use_name: z.boolean(),
    recall_memory: z.boolean(),
    recall_notes: z.boolean(),
    web_enabled: z.boolean().optional(),
    save_chats: z.boolean(),
    settings_revision: z.number().int().positive(),
  })
  .strict();
export async function profile(q: Query, owner: string, fallback: string) {
  const [p] = await q<Preferences>(
    `select coalesce(p.display_name,$2) display_name,m.response_style,m.reply_language,m.instructions,m.use_name,m.recall_memory,m.recall_notes,m.save_chats,m.web_enabled,m.settings_revision from sarisa.members m left join public.profiles p using(owner_id) where m.owner_id=$1 and not m.disabled`,
    [owner, fallback.slice(0, 80)],
  );
  if (!p) throw new ChatError("Account unavailable.");
  return p;
}
export async function save(db: Store, owner: string, p: Preferences) {
  return db.transaction(async (q) => {
    const changed = await q(
      `update sarisa.members set response_style=$3,reply_language=$4,instructions=$5,use_name=$6,recall_memory=$7,recall_notes=$8,save_chats=$9,web_enabled=coalesce($10,web_enabled) where owner_id=$1 and settings_revision=$2 and not disabled returning owner_id`,
      [
        owner,
        p.settings_revision,
        p.response_style,
        p.reply_language,
        p.instructions,
        p.use_name,
        p.recall_memory,
        p.recall_notes,
        p.save_chats,
        p.web_enabled,
      ],
    );
    if (!changed.length)
      throw new ChatError("Settings changed elsewhere. Reload before saving.");
    await q(
      "insert into public.profiles(owner_id,display_name) values($1,$2) on conflict(owner_id) do update set display_name=excluded.display_name",
      [owner, p.display_name],
    );
    return profile(q, owner, p.display_name);
  });
}
export async function usage(q: Query, owner: string): Promise<Usage> {
  const [row] = await q<Usage>(
    `with day as (select date_trunc('day',now(),'UTC') start_at)
 select daily,rpm,(start_at+interval '24 hours') as reset,
 (select count(distinct reply)::int from sarisa.usage_events where owner_id=$1 and model<>'gemini-3.8-flash-lite-tts' and created_at>=start_at) today,
 (select count(*)::int from sarisa.usage_events where owner_id=$1 and created_at>=start_at) calls,
 (select coalesce(sum(coalesce(input_tokens,0)::bigint+coalesce(output_tokens,0)),0)::float8 from sarisa.usage_events where owner_id=$1 and created_at>=start_at) tokens,
 greatest((select count(*)::int from sarisa.usage_events where owner_id=$1 and created_at>now()-interval '1 minute'),(select count(*)::int from sarisa.replies where owner_id=$1 and created_at>now()-interval '1 minute')) as "minute"
 from sarisa.limits cross join day`,
    [owner],
  );
  return {
    ...row,
    remaining: Math.max(0, row.daily - row.today),
    ...(await storage(q, owner, 0)),
  };
}
const queries = {
  conversations:
    "select id,title,project,updated_at from sarisa.conversations where owner_id=$1",
  replies:
    "select id,conversation,prompt,answer,attachments,status,problem,retry_of,sources,created_at from sarisa.replies where owner_id=$1",
  projects:
    "select id,title,kind,archived,updated_at from sarisa.projects where owner_id=$1",
  resources:
    "select id,kind,project,parent,folder,title,body,created_at,updated_at,revision,bytes,editable,notebook,origin,filename,extraction_error,tags,object_key is not null as original from sarisa.resources where owner_id=$1",
  tools:
    "select r.id,t.step,t.tool,t.result from sarisa.tool_steps t join sarisa.replies r on r.id=t.reply where r.owner_id=$1",
  links: "select source as id,target from sarisa.note_links where owner_id=$1",
  usage:
    "select id,reply,model,input_tokens,output_tokens,outcome,created_at from sarisa.usage_events where owner_id=$1",
};
export const pageSchema = z.object({
  section: z.enum(datasets),
  after: z.uuid().optional(),
});
export async function exportPage(
  q: Query,
  owner: string,
  { section, after }: z.infer<typeof pageSchema>,
) {
  const size = section === "replies" ? 1 : section === "resources" ? 4 : 100;
  const rows = await q<ExportRow>(
    `with records as not materialized (${queries[section]}),page as (select distinct id from records where ($2::uuid is null or id>$2) order by id limit $3) select records.* from records join page using(id) order by id`,
    [owner, after || null, size],
  );
  return {
    rows,
    next: new Set(rows.map((r) => r.id)).size === size ? rows.at(-1)?.id : null,
  };
}
