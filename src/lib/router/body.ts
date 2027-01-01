// Bound streamed bodies as well as requests with a Content-Length header.
export async function readBody(request: Request, maximum: number) {
  const reader = request.body?.getReader();
  if (!reader || Number(request.headers.get("content-length")) > maximum)
    return null;
  const decoder = new TextDecoder();
  let size = 0,
    body = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
