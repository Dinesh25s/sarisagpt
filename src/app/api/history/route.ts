import { currentUser } from "@/lib/session";
import { store } from "@/lib/router/db";
import { readBody } from "@/lib/router/body";
import { action, ChatError, list, mutate, turns } from "@/lib/chat/history";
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
      const parsed = action.safeParse(await readBody(req, 4096));
      if (!parsed.success) return json({ error: "Invalid selection." }, 400);
      return json(await mutate(store, user.id, parsed.data));
    }
    const file = url.searchParams.get("file");
    if (file) {
      const index = Number(url.searchParams.get("index"));
      if (!Number.isInteger(index) || index < 0 || index >= 4)
        return json({ error: "Invalid index." }, 400);
      const [row] = await store.query(
        "select attachments->$3::int as file from sarisa.replies where id=$1 and owner_id=$2",
        [file, user.id, index],
      );
      return row?.file
        ? json(row.file)
        : json({ error: "File unavailable." }, 404);
    }
    const id = url.searchParams.get("id");
    return json(
      id
        ? await turns(
            store.query,
            user.id,
            id,
            url.searchParams.get("before") || undefined,
          )
        : await list(
            store.query,
            user.id,
            (url.searchParams.get("q") || "").slice(0, 150),
          ),
    );
  } catch (e) {
    return e instanceof ChatError
      ? json({ error: e.message }, 400)
      : json({ error: "Unable to access chat history." }, 503);
  }
}
export { handle as GET, handle as POST };
