import { currentUser } from "@/lib/session";
import { store } from "@/lib/router/db";
import { readBody } from "@/lib/router/body";
import { ChatError } from "@/lib/chat/history";
import {
  profile,
  usage,
  save,
  schema,
  pageSchema,
  exportPage,
} from "@/lib/settings/service";
const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return json({ error: "Sign in again." }, 403);
    const url = new URL(req.url);
    if (req.headers.get("x-account") !== user.id)
      return json({ error: "Account changed. Reload the page." }, 403);
    if (req.method === "POST") {
      if (
        req.headers.get("origin") !== url.origin ||
        req.headers.get("content-type") !== "application/json"
      )
        return json({ error: "Forbidden." }, 403);
      const parsed = schema.safeParse(await readBody(req, 12000));
      if (!parsed.success)
        return json(
          { error: "Check the display name, language and instructions." },
          400,
        );
      return json(await save(store, user.id, parsed.data));
    }
    if (url.searchParams.has("section")) {
      const page = pageSchema.safeParse(Object.fromEntries(url.searchParams));
      if (!page.success) return json({ error: "Invalid export section." }, 400);
      return json(await exportPage(store.query, user.id, page.data));
    }
    const [p, u] = await Promise.all([
      profile(store.query, user.id, user.name),
      usage(store.query, user.id),
    ]);
    return json({ owner: user.id, email: user.email, profile: p, usage: u });
  } catch (e) {
    return e instanceof ChatError
      ? json({ error: e.message }, 409)
      : json({ error: "Settings unavailable. Please retry." }, 503);
  }
}
export { handle as GET, handle as POST };
