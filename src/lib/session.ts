import { admitted } from "./router/db";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { identity } from "./identity";

export const verifiedUser = cache(async () => {
  const jar = await cookies();
  const url = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  const auth = createServerAuth({
    baseUrl: url + "/auth",
    publishableKey,
    cookies: jar,
  });
  const { data, error } = await auth.getUser();
  return error ? null : identity(data.user, process.env.ADMIN_EMAILS);
});
export const currentUser = cache(async () => {
  const user = await verifiedUser();
  if (!user) return null;
  return (await admitted(user.id, user.admin)) ? user : null;
});
export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect((await verifiedUser()) ? "/signup?access=1" : "/login");
  return user;
}
