"use server";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { after } from "next/server";
import { bucket, sweep } from "@/lib/projects/s3";
import { store } from "@/lib/router/db";
import { requireUser } from "@/lib/session";
export async function removeAccount(
  confirmation: string,
  expectedOwner: string,
) {
  const user = await requireUser();
  if (
    expectedOwner !== user.id ||
    confirmation !== user.email ||
    !process.env.AMPLIFY_BACKEND_URL
  )
    return false;
  const admin = createServerAdmin({
    baseUrl: process.env.AMPLIFY_BACKEND_URL + "/auth",
  });
  const { data, error } = await admin.deleteUser({ userId: user.id });
  if (error || !data?.success) return false;
  after(async () => {
    try {
      const objects = bucket();
      if (objects) await sweep(store, objects);
    } catch {
      console.warn("File cleanup deferred");
    }
  });
  return true;
}
