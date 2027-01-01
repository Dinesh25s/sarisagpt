import { choices } from "../chat/modes";
import { z } from "zod";
import { providers, type Kind, type Dashboard } from "../catalog";
import type { Store, Query } from "./db";
import { seal } from "./vault";
import { catalog, endpoint, Fault, type Credential } from "./provider";
import { route, month, health } from "./route";
const id = z.uuid(),
  secret = z
    .string()
    .trim()
    .min(12)
    .max(4096)
    .regex(/^[!-~]+$/);
const integer = (max: number, min = 1) => z.number().int().min(min).max(max);
const price = z.number().nonnegative().max(99999).multipleOf(0.000001);
export const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("searchKey"),
    secret: secret.or(z.literal("")),
  }),
  z.object({
    action: z.literal("add"),
    kind: z.enum(Object.keys(providers) as Kind[]),
    url: z.string().max(500),
    secret,
  }),
  z.object({ action: z.literal("replace"), id, secret }),
  z.object({ action: z.enum(["delete", "discover", "probe", "remove"]), id }),
  z.object({
    action: z.enum(["tts", "key", "personal", "model", "disable"]),
    id: z.string().min(1).max(255),
    value: z.boolean(),
  }),
  z.object({
    action: z.literal("limits"),
    budget: integer(5000000, 0),
    daily: integer(1000),
    rpm: integer(120),
    storage: integer(10000),
    premium: z.boolean(),
    signup: z.boolean(),
  }),
  z.object({
    action: z.literal("save"),
    modes: z.partialRecord(z.enum(choices), integer(9999)).optional(),
    max_output: integer(128000, 256).optional(),
    id,
    model: z.string().min(1).max(181),
    tier: integer(3),
    priority: integer(9999),
    context_size: integer(10000000, 1024),
    input_price: price,
    output_price: price,
    images: z.boolean(),
    tools: z.boolean(),
  }),
]);
export class AdminError extends Error {}
function check(rows: unknown[]) {
  if (!rows.length)
    throw new AdminError(
      "Change unavailable. Refresh the dashboard and check the settings.",
    );
}
export async function snapshot(db: Store): Promise<Dashboard> {
  const q = db.query;
  const [limits] = await q<Dashboard["limits"]>(
    "select budget,daily,rpm,storage,premium,signup from sarisa.limits",
  );
  const keys = await q<
    Dashboard["keys"][number]
  >(`select k.id,k.provider,p.kind,p.endpoint,p.personal,k.tts_paid,k.suffix,k.enabled,k.health,k.reason,k.until_at,k.catalog,
 count(e.id)::int calls,coalesce(sum(e.micros),0)::int micros,count(e.estimated_micros)::int reported,coalesce(sum(e.estimated_micros),0)::float8 estimated
 from sarisa.keys k join sarisa.providers p on k.provider=p.id left join sarisa.usage_events e on e.kid=k.id and e.created_at>=${month}
 group by k.id,p.id order by p.kind,k.id`);
  const models = await q<Dashboard["models"][number]>(
    "select * from sarisa.models order by tier,priority",
  );
  const members = await q<
    Dashboard["members"][number]
  >(`select u.id,u.email,coalesce(b.disabled,false) disabled,count(e.id)::int calls,coalesce(sum(e.micros),0)::int micros
 from auth."user" u left join sarisa.members b on b.owner_id=u.id left join sarisa.usage_events e on e.owner_id=u.id and e.created_at>=${month}
 group by u.id,u.email,b.disabled order by u.email`);
  const audit = await q<Dashboard["audit"][number]>(
    "select actor,action,target,created_at from sarisa.audit order by id desc limit 100",
  );
  const [{ spent }] = await q<{ spent: number }>(
    `select coalesce(sum(micros),0)::int spent from sarisa.usage_events where created_at>=${month}`,
  );
  return {
    web:
      !!process.env.TAVILY_API_KEY ||
      !!(await q("select 1 from sarisa.limits where search_secret is not null"))
        .length,
    limits,
    keys,
    models,
    members,
    audit,
    spent,
  };
}
export async function change(
  db: Store,
  user: string,
  c: z.infer<typeof command>,
) {
  const log = (q: Query, target: string) =>
    q("insert into sarisa.audit(actor,action,target) values($1,$2,$3)", [
      user,
      c.action + ("value" in c ? " " + c.value : ""),
      target,
    ]);
  if (c.action === "searchKey") {
    await db.transaction(async (q) => {
      await q("update sarisa.limits set search_secret=$1", [
        c.secret ? seal(c.secret, "tavily") : null,
      ]);
      await log(q, "Tavily");
    });
    return;
  }
  if (c.action === "probe") {
    await log(db.query, c.id);
    if (
      !(await route(
        db,
        { owner: user, prompt: "Provider capability check", probe: c.id },
        () => {},
      ))
    )
      throw new AdminError(
        "Model check failed. Check health, limits and capability settings.",
      );
    return;
  }
  if (c.action === "discover") {
    const [key] = await db.query<Credential & { revision: number }>(
      `select k.id kid,k.revision,k.sealed,p.endpoint,p.kind from sarisa.keys k join sarisa.providers p on p.id=k.provider where k.id=$1 and k.enabled and (k.until_at is null or k.until_at<=now()) and not (k.health='exhausted' and k.until_at is null)`,
      [c.id],
    );
    check([key].filter(Boolean));
    await log(db.query, c.id);
    try {
      const names = await catalog(key);
      if (!names.length) throw new Fault("rejected");
      await db.transaction(async (q) => {
        check(
          await q(
            "update sarisa.keys set catalog=$2 where id=$1 and revision=$3 returning id",
            [c.id, JSON.stringify(names), key.revision],
          ),
        );
        await health(q, key.kid, key.revision);
      });
    } catch (e) {
      await health(
        db.query,
        key.kid,
        key.revision,
        e instanceof Fault ? e : new Fault("temporary"),
      );
      throw new AdminError(
        "Model discovery failed. Check the key and provider status.",
      );
    }
    return;
  }
  await db.transaction(async (q) => {
    let target = "id" in c ? c.id : "global";
    switch (c.action) {
      case "add": {
        let base: string;
        try {
          base = endpoint(c.kind, c.url);
        } catch {
          throw new AdminError(
            "Use a public HTTPS API base URL without a port, query or credentials.",
          );
        }
        const [p] = await q<{ id: string; kind: string }>(
          "insert into sarisa.providers(kind,endpoint) values($1,$2) on conflict(endpoint) do update set endpoint=excluded.endpoint returning id,kind",
          [c.kind, base],
        );
        if (p.kind !== c.kind)
          throw new AdminError("Use the built-in provider for this URL.");
        target = crypto.randomUUID();
        await q(
          "insert into sarisa.keys(id,provider,sealed,suffix) values($1,$2,$3,$4)",
          [target, p.id, seal(c.secret, target + base), c.secret.slice(-4)],
        );
        break;
      }
      case "replace": {
        const [p] = await q<{ endpoint: string }>(
          "select endpoint from sarisa.providers p join sarisa.keys k on k.provider=p.id where k.id=$1 for update",
          [c.id],
        );
        check(
          await q(
            `update sarisa.keys set tts_paid=false,sealed=$2,suffix=$3,catalog='[]',health='untested',until_at=null,reason=null,revision=revision+1 where id=$1 returning id`,
            [c.id, seal(c.secret, c.id + p.endpoint), c.secret.slice(-4)],
          ),
        );
        await q(
          "update sarisa.models set enabled=false,tested=false,revision=revision+1 where kid=$1",
          [c.id],
        );
        break;
      }
      case "delete":
        check(
          await q("delete from sarisa.keys where id=$1 returning id", [c.id]),
        );
        break;
      case "remove":
        check(
          await q("delete from sarisa.models where id=$1 returning id", [c.id]),
        );
        break;
      case "tts":
        check(
          await q(
            "update sarisa.keys set tts_paid=$2 where id=$1 returning id",
            [c.id, c.value],
          ),
        );
        break;
      case "key":
        check(
          await q(
            "update sarisa.keys set enabled=$2 where id=$1 and (not $2 or health<>'invalid') returning id",
            [c.id, c.value],
          ),
        );
        break;
      case "personal":
        check(
          await q(
            "update sarisa.providers set personal=$2 where id=$1 returning id",
            [c.id, c.value],
          ),
        );
        break;
      case "disable":
        if (c.id === user)
          throw new AdminError("Cannot disable your own account.");
        check(
          await q(
            "insert into sarisa.members(owner_id,disabled) values($1,$2) on conflict(owner_id) do update set disabled=$2 returning owner_id",
            [c.id, c.value],
          ),
        );
        break;
      case "model":
        check(
          await q(
            "update sarisa.models set enabled=$2 where id=$1 and (tested or not $2) returning id",
            [c.id, c.value],
          ),
        );
        break;
      case "save":
        if (
          c.tier === 1
            ? c.input_price || c.output_price
            : !c.input_price || !c.output_price
        )
          throw new AdminError(
            "Set both prices to zero for free routes and positive rates for paid routes.",
          );
        check(
          await q(
            `insert into sarisa.models(kid,model,tier,priority,context_size,input_price,output_price,tools,images,modes,max_output)
 select id,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11 from sarisa.keys where id=$1 and catalog ? $2
 on conflict(kid,model) do update set tier=$3,priority=$4,context_size=$5,input_price=$6,output_price=$7,tools=$8,images=$9,modes=$10::jsonb,max_output=$11,revision=sarisa.models.revision+1,enabled=false,tested=false returning id`,
            [
              c.id,
              c.model,
              c.tier,
              c.priority,
              c.context_size,
              c.input_price,
              c.output_price,
              c.tools,
              c.images,
              JSON.stringify(c.modes || { Instant: c.priority }),
              c.max_output || 1500,
            ],
          ),
        );
        target += " / " + c.model;
        break;
      case "limits":
        await q(
          "update sarisa.limits set budget=$1,daily=$2,rpm=$3,storage=$4,premium=$5,signup=$6",
          [c.budget, c.daily, c.rpm, c.storage, c.premium, c.signup],
        );
        target = JSON.stringify(c);
        break;
    }
    await log(q, target);
  });
}
