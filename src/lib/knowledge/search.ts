import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import type { Query } from "../router/db";
async function load() {
  const ort = await import("onnxruntime-node");
  const dir = join(process.cwd(), ".models");
  const json = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const tokenizer = new Tokenizer(
    json("tokenizer.json"),
    json("tokenizer_config.json"),
  );
  const session = await ort.InferenceSession.create(
    join(dir, "model_quantized.onnx"),
    { intraOpNumThreads: 1, interOpNumThreads: 1 },
  );
  return { ort, session, tokenizer };
}
let model: ReturnType<typeof load> | undefined;
export async function embed(text: string) {
  const { ort, session, tokenizer } = await (model ??= load().catch((e) => {
    model = undefined;
    throw e;
  }));
  const ids = tokenizer.encode(text).ids;
  if (ids.length > 256) {
    ids.length = 256;
    ids[255] = 102;
  }
  const tensor = (values: number[]) =>
    new ort.Tensor("int64", BigInt64Array.from(values.map(BigInt)), [
      1,
      ids.length,
    ]);
  const { last_hidden_state: output } = await session.run({
    input_ids: tensor(ids),
    attention_mask: tensor(ids.map(() => 1)),
    token_type_ids: tensor(ids.map(() => 0)),
  });
  const result = new Float32Array(384);
  const values = output.data as Float32Array;
  for (let i = 0; i < values.length; i++) result[i % 384] += values[i];
  const norm = Math.hypot(...result) || 1;
  return Buffer.alloc(384).map((_, i) => Math.round((result[i] * 127) / norm));
}
function cosine(a: Uint8Array, b: Uint8Array) {
  let dot = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < 384; i++) {
    const u = (a[i] << 24) >> 24,
      v = (b[i] << 24) >> 24;
    dot += u * v;
    x += u * u;
    y += v * v;
  }
  return dot / (Math.sqrt(x * y) || 1);
}
export async function indexBatch(q: Query, owner: string) {
  const rows = await q<{
    note: string;
    ordinal: number;
    title: string;
    content: string;
    revision: number;
  }>(
    `select c.note,c.ordinal,r.title,c.content,r.revision from sarisa.chunks c join sarisa.resources r on r.id=c.note and r.owner_id=c.owner_id where c.owner_id=$1 and c.embedding is null order by r.updated_at desc,c.ordinal limit 12`,
    [owner],
  );
  for (const row of rows) {
    const bytes = await embed(row.title + "\n" + row.content);
    await q(
      "update sarisa.chunks c set embedding=$4 where owner_id=$1 and note=$2 and ordinal=$3 and embedding is null and exists(select 1 from sarisa.resources r where r.id=c.note and r.owner_id=$1 and revision=$5)",
      [owner, row.note, row.ordinal, bytes, row.revision],
    );
  }
  return { more: rows.length === 12 };
}
export type Hit = { id: string; title: string; body: string; method: string };
export async function search(
  q: Query,
  owner: string,
  query: string,
  mode = "hybrid",
  excludeChats = false,
) {
  const hits = new Map<string, Hit>();
  if (mode !== "semantic") {
    const rows = await q<Hit>(
      `select id,title,body,method from (select distinct on(c.note) c.note id,r.title,c.content body,'Text' as method,ts_rank(c.terms,term) score,r.updated_at from sarisa.chunks c join sarisa.resources r on r.id=c.note and r.owner_id=c.owner_id,websearch_to_tsquery('simple',$2) term
 where c.owner_id=$1 and (not $3::boolean or r.origin is null) and (c.terms@@term or strpos(lower(r.title),lower($2))>0)
 order by c.note,score desc,c.ordinal) ranked order by score desc,updated_at desc limit 150`,
      [owner, query, excludeChats],
    );
    for (const row of rows) if (!hits.has(row.id)) hits.set(row.id, row);
  }
  let unavailable = false;
  if (mode !== "text") {
    try {
      const vector = await embed(query);
      type Candidate = { note: string; ordinal: number; embedding: Uint8Array };
      let cursor: Candidate | undefined;
      const top = new Map<string, { score: number; ordinal: number }>();
      for (;;) {
        const rows: Candidate[] = await q<Candidate>(
          `select note,ordinal,embedding from sarisa.chunks where owner_id=$1 and (not $4::boolean or exists(select 1 from sarisa.resources r where r.id=note and r.owner_id=$1 and r.origin is null)) and embedding is not null and (note,ordinal)>($2::uuid,$3::int) order by note,ordinal limit 2048`,
          [
            owner,
            cursor?.note || "00000000-0000-0000-0000-000000000000",
            cursor?.ordinal ?? -1,
            excludeChats,
          ],
        );
        for (const row of rows) {
          if (hits.has(row.note)) continue;
          const score = cosine(vector, row.embedding);
          if (score >= 0.29 && score > (top.get(row.note)?.score ?? 0))
            top.set(row.note, { score, ordinal: row.ordinal });
        }
        if (rows.length < 2048) break;
        cursor = rows.at(-1);
      }
      const best = new Map(
        [...top]
          .sort((a, b) => b[1].score - a[1].score)
          .slice(0, 25)
          .map(([id, v]) => [id, v.ordinal]),
      );
      if (best.size) {
        const matches = await q<Hit>(
          `select c.note id,r.title,c.content body,'Semantic' as method from sarisa.chunks c join sarisa.resources r on r.id=c.note and r.owner_id=c.owner_id
 where c.owner_id=$1 and c.note=any($2::uuid[]) and c.ordinal=($3::jsonb->>c.note::text)::int order by array_position($2::uuid[],c.note)`,
          [owner, [...best.keys()], JSON.stringify(Object.fromEntries(best))],
        );
        for (const r of matches) hits.set(r.id, r);
      }
    } catch {
      unavailable = true;
    }
  }
  return { hits: [...hits.values()], unavailable };
}

// One indexed opening passage per note keeps the graph query bounded.
export async function related(q: Query, owner: string) {
  const rows = await q<{ id: string; embedding: Uint8Array }>(
    `select r.id,c.embedding from sarisa.resources r join sarisa.chunks c on c.owner_id=r.owner_id and c.note=r.id and c.ordinal=0 where r.owner_id=$1 and r.kind='note' and c.embedding is not null order by r.updated_at desc,r.id limit 500`,
    [owner],
  );
  const matches = rows.map(() => [] as { id: string; score: number }[]);
  rows.forEach((a, i) => {
    for (let j = 0; j < i; j++) {
      const score = cosine(a.embedding, rows[j].embedding);
      if (score > 0.68) {
        matches[i].push({ id: rows[j].id, score });
        matches[j].push({ id: a.id, score });
      }
    }
  });
  return rows.flatMap((row, i) =>
    matches[i]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((m) => [row.id, m.id]),
  );
}
