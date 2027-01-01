import { createClient } from "@aws-amplifygen3/backend-client-js";
function connect() {
  const url = process.env.NEXT_PUBLIC_BACKEND_URL;
  const key = process.env.NEXT_PUBLIC_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { sessionStore: "cookie" } });
}
let instance: ReturnType<typeof connect>;
export function backend() {
  if (typeof window === "undefined") return null;
  return (instance ??= connect());
}
