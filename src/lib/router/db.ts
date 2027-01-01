import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import { Pool } from "pg";
export type Query = <T = Record<string, unknown>>(
  sql: string,
  values?: unknown[],
) => Promise<T[]>;
export type Store = {
  query: Query;
  transaction: <T>(fn: (q: Query) => Promise<T>) => Promise<T>;
};
let pool: Promise<Pool> | undefined;
function connect() {
  return (pool ??= createDatabaseConnector()
    .pgConfig()
    .then((config) => {
      const db = new Pool({
        ...config,
        max: 4,
        connectionTimeoutMillis: 3000,
        statement_timeout: 4000,
      });
      db.on("error", () => {
        console.error("Database connection closed");
      });
      return db;
    })
    .catch((e) => {
      pool = undefined;
      throw e;
    }));
}
export const store: Store = {
  async query(sql, values) {
    return (await (await connect()).query(sql, values)).rows;
  },
  async transaction(fn) {
    const client = await (await connect()).connect();
    try {
      await client.query("begin");
      const result = await fn(
        async (sql, values) => (await client.query(sql, values)).rows,
      );
      await client.query("commit");
      return result;
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  },
};
export async function signupsOpen() {
  return (
    await store.query<{ signup: boolean }>("select signup from sarisa.limits")
  )[0].signup;
}
export async function admitted(
  id: string,
  admin: boolean,
  verifiedBotCheck = false,
) {
  const [row] = await store.query<{ disabled: boolean }>(
    "select disabled from sarisa.members where owner_id=$1",
    [id],
  );
  if (row) return !row.disabled;
  if (
    !admin &&
    !verifiedBotCheck &&
    (process.env.TURNSTILE_SECRET || process.env.TURNSTILE_SITE_KEY)
  )
    return false;
  const [added] = await store.query(
    "insert into sarisa.members(owner_id) select $1 from sarisa.limits where signup or $2 on conflict do nothing returning owner_id",
    [id, admin],
  );
  return (
    !!added ||
    !!(
      await store.query(
        "select 1 from sarisa.members where owner_id=$1 and not disabled",
        [id],
      )
    )[0]
  );
}
