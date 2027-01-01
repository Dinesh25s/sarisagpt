import Reply from "@/components/Reply";
import { requireUser } from "@/lib/session";
export default async function Page() {
  await requireUser();
  return <Reply />;
}
