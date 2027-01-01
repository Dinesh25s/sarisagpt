import Admin from "@/components/Admin";
import { requireUser } from "@/lib/session";
import { notFound } from "next/navigation";
export default async function Page() {
  const user = await requireUser();
  if (!user.admin) notFound();
  return <Admin owner={user.id} />;
}
