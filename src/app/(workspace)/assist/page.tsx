import Assist from "@/components/assist/Assist";
import { requireUser } from "@/lib/session";
export default async function Page() {
  const user = await requireUser();
  return <Assist owner={user.id} />;
}
