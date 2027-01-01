import Projects from "@/components/Projects";
import { requireUser } from "@/lib/session";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ p?: string }>;
}) {
  await requireUser();
  const { p = "" } = await searchParams;
  return <Projects key={p} project={p} />;
}
