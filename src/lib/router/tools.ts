import type { Store } from "./db";
// Claim before invoking a tool. An interrupted operation must be reconciled
// explicitly, since the external side effect may already have completed.
export async function runOnce(
  db: Store,
  owner: string,
  reply: string,
  step: number,
  tool: string,
  invoke: () => Promise<unknown>,
) {
  const claim = await db.query(
    `insert into sarisa.tool_steps(reply,step,tool)
 select id,$3,$4 from sarisa.replies where id=$1 and owner_id=$2
 on conflict do nothing returning step`,
    [reply, owner, step, tool],
  );
  if (!claim.length) {
    const [saved] = await db.query(
      `select result from sarisa.tool_steps t join sarisa.replies r on r.id=t.reply
 where r.owner_id=$1 and r.id=$2 and t.step=$3 and t.tool=$4 and t.result is not null`,
      [owner, reply, step, tool],
    );
    if (!saved) throw Error("Tool step unavailable or pending");
    return saved.result;
  }
  const result = await invoke();
  await db.query(
    "update sarisa.tool_steps set result=$3 where reply=$1 and step=$2",
    [reply, step, JSON.stringify(result ?? null)],
  );
  return result;
}
