import { requireUser } from "@/lib/session";
import Profile from "@/components/Profile";
export default async function Settings() {
  const user = await requireUser();
  return <Profile email={user.email} owner={user.id} admin={user.admin} />;
}
