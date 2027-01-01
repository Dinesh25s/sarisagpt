import { currentUser } from "@/lib/session";
import { store } from "@/lib/router/db";
import { readBody } from "@/lib/router/body";
import { ChatError } from "@/lib/chat/history";
import { action, execute, dashboard } from "@/lib/projects/service";
import { bucket, sweep } from "@/lib/projects/s3";
import { after } from "next/server";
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
    const objects = bucket();
    if (objects)
      after(async () => {
        try {
          await sweep(store, objects);
        } catch {
          console.warn("Project cleanup deferred");
        }
      });
    if (req.method === "POST") {
      if (
        req.headers.get("origin") !== url.origin ||
        req.headers.get("content-type") !== "application/json"
      )
        return json({ error: "Forbidden" }, 403);
      const parsed = action.safeParse(await readBody(req, 280000));
      if (!parsed.success) return json({ error: "Invalid selection." }, 400);
      return json(await execute(store, user.id, parsed.data, objects));
    }
    return json(
      await dashboard(
        store.query,
        user.id,
        url.searchParams.get("project"),
        !!objects,
      ),
    );
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === "23505")
      return json({ error: "That name is already in use." }, 409);
    return e instanceof ChatError
      ? json({ error: e.message }, 400)
      : json(
          { error: "Project request failed. Check storage and try again." },
          503,
        );
  }
}
export { handle as GET, handle as POST };
