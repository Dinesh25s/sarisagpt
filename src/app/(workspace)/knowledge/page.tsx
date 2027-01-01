import Knowledge from "@/components/Knowledge";
import { requireUser } from "@/lib/session";
export default async function Page() {
  await requireUser();
  return <Knowledge />;
}
