import Reply from "@/components/Reply";
import { requireUser } from "@/lib/session";
import { store } from "@/lib/router/db";
export default async function Page() {
  const user = await requireUser();
  const available = await store.query<{ mode: string }>(
    `select distinct mode from sarisa.models m join sarisa.keys k on k.id=m.kid join sarisa.providers p on p.id=k.provider cross join sarisa.limits l cross join lateral jsonb_object_keys(m.modes) mode where m.enabled and m.tested and k.enabled and p.personal and (m.tier<3 or l.premium) and k.health<>'invalid' and (k.health<>'exhausted' or k.until_at<=now())`,
  );
  return <Reply owner={user.id} available={available.map((r) => r.mode)} />;
}
