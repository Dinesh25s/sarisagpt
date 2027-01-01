import { requestSchema } from "@/lib/chat/input";
import { readBody } from "@/lib/router/body";
import { currentUser } from "@/lib/session";
import { store } from "@/lib/router/db";
import { route } from "@/lib/router/route";
import type { Update } from "@/lib/catalog";
export const maxDuration = 60;
export async function POST(req: Request) {
  const user = await currentUser();
  if (
    !user ||
    req.headers.get("origin") !== new URL(req.url).origin ||
    req.headers.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 403 });
  const result = requestSchema.safeParse(await readBody(req, 3200000));
  if (!result.success) return new Response(null, { status: 400 });
  const body = result.data;
  const abort = new AbortController();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: Update) => {
        if (!abort.signal.aborted)
          controller.enqueue(
            new TextEncoder().encode(JSON.stringify(event) + "\n"),
          );
      };
      try {
        await route(
          store,
          {
            owner: user.id,
            prompt: body.prompt,
            chat: body,
            signal: AbortSignal.any([abort.signal, req.signal]),
          },
          emit,
        );
      } catch {
        emit({
          type: "error",
          text: "Unable to complete this reply. Try again.",
        });
      } finally {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson",
      "cache-control": "no-store, no-transform",
    },
  });
}
