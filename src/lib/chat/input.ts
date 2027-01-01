import { choices } from "./modes";
import { z } from "zod";
import { names, type Mode } from "./types";
const filename = z.string().trim().min(1).max(180);
const attachment = z.union([
  z.object({ name: filename, text: z.string().trim().min(1).max(40000) }),
  z.object({
    name: filename,
    image: z
      .string()
      .max(2800000)
      .regex(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/)
      .refine((s) => {
        const [mime, bytes] = s.split(",");
        const buf = Buffer.from(bytes || "", "base64");
        return mime.includes("png")
          ? buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
          : mime.includes("jpeg")
            ? buf.subarray(0, 3).toString("hex") === "ffd8ff"
            : buf.subarray(0, 4).toString() === "RIFF" &&
              buf.subarray(8, 12).toString() === "WEBP";
      }),
  }),
]);
export const requestSchema = z
  .object({
    answerMode: z.enum(choices).optional(),
    assist: z.boolean().optional(),
    project: z.uuid().optional(),
    prompt: z.string().trim().min(1).max(12000),
    conversation: z.uuid().optional(),
    retry: z.uuid().optional(),
    resume: z.uuid().optional(),
    files: z.array(attachment).max(4).default([]),
    mode: z.enum(Object.keys(names) as Mode[]).default("auto"),
    zone: z.string().max(80).optional(),
    externalQuery: z.string().trim().min(1).max(300).optional(),
  })
  .refine(
    (x) =>
      !JSON.stringify(x).includes("\\u0000") &&
      x.files.reduce((a, f) => a + ("text" in f ? f.text.length : 0), 0) <=
        40000 &&
      (!["web_search", "search_papers"].includes(x.mode) ||
        !!x.externalQuery) &&
      (!x.retry || !!x.conversation) &&
      (!x.resume || (!!x.conversation && !x.retry)) &&
      (!x.project || !x.conversation || x.assist) &&
      (!x.assist ||
        (!x.retry &&
          !x.files.length &&
          [
            "auto",
            "create_note",
            "save_memory",
            "add_file_to_project",
          ].includes(x.mode))),
  );
