import { redirect } from "next/navigation";
import Callback from "@/components/Callback";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const params = await searchParams;
  if (params.amplifygen3_code || params.amplifygen3_resume) return <Callback />;
  redirect("/chat");
}
