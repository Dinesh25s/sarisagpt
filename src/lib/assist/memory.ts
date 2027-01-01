import { z } from "zod";
import type { Store } from "../router/db";
import { ChatError, storage } from "../chat/history";
const item = { id: z.uuid(), revision: z.number().int().positive() };
const fields = {
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(8000),
};
export const action = z
  .discriminatedUnion("action", [
    z.object({ action: z.literal("create"), ...fields }),
    z.object({ action: z.literal("edit"), ...item, ...fields }),
    z.object({ action: z.literal("delete"), ...item }),
  ])
  .refine((a) => a.action === "delete" || !(a.title + a.body).includes("\0"));
export async function memories(db: Store, owner: string, projectsOnly = false) {
  const memories = projectsOnly
    ? []
    : await db.query(
        "select id,title,body,revision from sarisa.resources where owner_id=$1 and kind='memory' order by updated_at desc",
        [owner],
      );
  const projects = await db.query(
    "select id,title from sarisa.projects where owner_id=$1 and not archived order by title",
    [owner],
  );
  return { memories, projects };
}
export async function changeMemory(
  db: Store,
  owner: string,
  a: z.infer<typeof action>,
) {
  return db.transaction(async (q) => {
    await q("select singleton from sarisa.limits for update");
    const rows =
      a.action === "create"
        ? await q(
            "insert into sarisa.resources(owner_id,kind,title,body) values($1,'memory',$2,$3) returning id",
            [owner, a.title, a.body],
          )
        : a.action === "edit"
          ? await q(
              "update sarisa.resources set title=$4,body=$5,updated_at=now(),revision=revision+1 where owner_id=$1 and id=$2 and revision=$3 and kind='memory' returning id",
              [owner, a.id, a.revision, a.title, a.body],
            )
          : await q(
              "delete from sarisa.resources where owner_id=$1 and id=$2 and revision=$3 and kind='memory' returning id",
              [owner, a.id, a.revision],
            );
    if (!rows.length)
      throw new ChatError(
        "Memory changed or unavailable. Reopen before retrying.",
      );
    if (a.action !== "delete") await storage(q, owner, 0, true);
    return rows[0];
  });
}
