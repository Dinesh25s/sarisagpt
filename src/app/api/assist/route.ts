import { currentUser } from "@/lib/session";
import { store } from "@/lib/router/db";
import { readBody } from "@/lib/router/body";
import { ChatError } from "@/lib/chat/history";
import { action, memories, changeMemory } from "@/lib/assist/memory";
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return json({ error: "Sign in again." }, 403);
    const url = new URL(req.url);
    if (req.method === "POST") {
      if (
        req.headers.get("origin") !== url.origin ||
        req.headers.get("content-type") !== "application/json"
      )
        return json({ error: "Forbidden" }, 403);
      const parsed = action.safeParse(await readBody(req, 52000));
      if (!parsed.success) return json({ error: "Invalid selection." }, 400);
      return json(await changeMemory(store, user.id, parsed.data));
    }
    return json(
      await memories(store, user.id, url.searchParams.has("projects")),
    );
  } catch (e) {
    return e instanceof ChatError
      ? json({ error: e.message }, 400)
      : json({ error: "Unable to access memories." }, 503);
  }
}
export { handle as GET, handle as POST };
