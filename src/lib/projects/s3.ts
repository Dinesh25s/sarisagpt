import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Store } from "../router/db";

export interface Objects {
  sign(key: string, bytes: number, checksum: string): Promise<string>;
  verify(key: string, bytes: number, checksum: string): Promise<boolean>;
  read(key: string): Promise<Uint8Array>;
  download(key: string, name: string): Promise<string>;
  remove(key: string): Promise<void>;
}
export function privateBucket(client: S3Client, bucket: string): Objects {
  const params = (Key: string) => ({ Bucket: bucket, Key });
  const timeout = () => ({ abortSignal: AbortSignal.timeout(8000) });
  return {
    sign(key, bytes, checksum) {
      return getSignedUrl(
        client,
        new PutObjectCommand({
          ...params(key),
          ContentLength: bytes,
          ChecksumSHA256: checksum,
          IfNoneMatch: "*",
        }),
        {
          expiresIn: 180,
          unhoistableHeaders: new Set(["x-amz-checksum-sha256"]),
          signableHeaders: new Set(["content-length", "if-none-match"]),
        },
      );
    },
    async verify(key, bytes, checksum) {
      const head = await client.send(
        new HeadObjectCommand({ ...params(key), ChecksumMode: "ENABLED" }),
        timeout(),
      );
      return head.ContentLength === bytes && head.ChecksumSHA256 === checksum;
    },
    async read(key) {
      const result = await client.send(
        new GetObjectCommand(params(key)),
        timeout(),
      );
      if (!result.Body) throw Error("Object unavailable");
      return result.Body.transformToByteArray();
    },
    download(key, name) {
      const safe = encodeURIComponent(name).replace(
        /['()*]/g,
        (s) => "%" + s.charCodeAt(0).toString(16),
      );
      return getSignedUrl(
        client,
        new GetObjectCommand({
          ...params(key),
          ResponseContentType: "application/octet-stream",
          ResponseContentDisposition: "attachment; filename*=UTF-8''" + safe,
          ResponseCacheControl: "private, no-store",
        }),
        { expiresIn: 60 },
      );
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand(params(key)), timeout());
    },
  };
}
let cached: Objects | undefined;
export function bucket() {
  const name = process.env.BUCKET_NAME,
    region = process.env.BUCKET_REGION;
  if (!name || !region) return undefined;
  return (cached ??= privateBucket(
    new S3Client({
      region,
      maxAttempts: 2,
      requestChecksumCalculation: "WHEN_REQUIRED",
    }),
    name,
  ));
}
export async function sweep(db: Store, objects: Objects) {
  await db.query("delete from sarisa.uploads where expires<now()");
  const pending = await db.query<{ object_key: string }>(
    `select object_key from sarisa.object_cleanup where after_at<=now() order by after_at limit 10`,
  );
  const results = await Promise.allSettled(
    pending.map(async ({ object_key: key }) => {
      if (!/^(projects|knowledge)\/[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key))
        throw Error("Invalid object key");
      await objects.remove(key);
      await db.query("delete from sarisa.object_cleanup where object_key=$1", [
        key,
      ]);
    }),
  );
  return {
    removed: results.filter((r) => r.status === "fulfilled").length,
    failed: results.filter((r) => r.status === "rejected").length,
  };
}
