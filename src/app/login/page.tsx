import Auth from "@/components/Auth";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  return <Auth mode="login" failed={!!params.error} />;
}
