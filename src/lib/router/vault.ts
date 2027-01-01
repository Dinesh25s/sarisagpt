import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
function master() {
  const key = Buffer.from(process.env.SARISA_MASTER_KEY || "", "base64");
  if (key.length !== 32) throw Error("Missing encryption configuration");
  return key;
}
export function seal(secret: string, binding: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", master(), iv);
  cipher.setAAD(Buffer.from(binding));
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function open(sealed: string, binding: string) {
  const data = Buffer.from(sealed, "base64");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    master(),
    data.subarray(0, 12),
  );
  cipher.setAAD(Buffer.from(binding));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
