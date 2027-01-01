import { requireUser } from "@/lib/session";
import Shell from "@/components/Shell";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  return <Shell admin={user.admin}>{children}</Shell>;
}
