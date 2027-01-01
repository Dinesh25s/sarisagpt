import { readBody } from "@/lib/router/body";
import { currentUser } from "@/lib/session";
import { store } from "@/lib/router/db";
import { AdminError, change, command, snapshot } from "@/lib/router/admin";
export const maxDuration = 60;
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function handle(req: Request) {
  try {
    const user = await currentUser();
    if (!user?.admin) return reply({ error: "Forbidden" }, 403);
    if (req.method === "POST") {
      if (
        req.headers.get("origin") !== new URL(req.url).origin ||
        !req.headers.get("content-type")?.startsWith("application/json")
      )
        return reply({ error: "Forbidden" }, 403);
      const result = command.safeParse(await readBody(req, 16384));
      if (!result.success)
        return reply(
          { error: "Invalid settings. Check the fields and try again." },
          400,
        );
      await change(store, user.id, result.data);
      return reply({ ok: true });
    }
    return reply(await snapshot(store));
  } catch (e) {
    return e instanceof AdminError
      ? reply({ error: e.message }, 400)
      : reply(
          {
            error:
              "Service unavailable. Check database migrations and server configuration.",
          },
          503,
        );
  }
}
export { handle as GET, handle as POST };
