import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,

} from "@aws-sdk/lib-dynamodb";
const client = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: "ap-south-1" }),
);
export async function archive(
  subject: string,
  table: string,
  action: string,
  body: { id?: string; name?: string; content?: string; after?: string },
  store = client,
) {
  if (!subject || !table) throw Error("Missing identity or table");
  const session_id = "research:" + subject;
  const base = { TableName: table, ConsistentRead: true };
  const now = Math.floor(Date.now() / 1000);
  const valid = (id?: string) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
  if (action === "list") {
    const result = await store.send(
      new QueryCommand({
        ...base,
        KeyConditionExpression: "session_id = :owner",
        ExpressionAttributeValues: { ":owner": session_id },
        ExclusiveStartKey: valid(body.after)
          ? { session_id, timestamp: body.after }
          : undefined,
        ProjectionExpression: "#t,#n,expires,created",
        ExpressionAttributeNames: { "#t": "timestamp", "#n": "name" },
      }),
    );
    return {
      items: result.Items?.filter((x) => x.expires > now) ?? [],
      after: result.LastEvaluatedKey?.timestamp,
    };
  }
  if (!valid(body.id)) throw Error("Invalid ID");
  const Key = { session_id, timestamp: body.id };
  if (action === "delete") {
    await store.send(new PutCommand({ TableName: table, Item:{...Key, expires:now-1}, ConditionExpression:"attribute_exists(session_id)" }));
    return { deleted: true };
  }
  if (action === "save") {
    if (
      typeof body.content !== "string" ||
      typeof body.name !== "string" ||
      !body.name.trim() ||
      body.name.length > 70 ||
      Buffer.byteLength(body.content) > 300000
    )
      throw Error("Invalid snapshot");
    JSON.parse(body.content);
    try {
      await store.send(
        new PutCommand({
          TableName: table,
          Item: {
            ...Key,
            name: body.name,
            content: body.content,
            expires: now + 2592000,
            created: now,
          },
          ConditionExpression: "attribute_not_exists(session_id)",
        }),
      );
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.name !== "ConditionalCheckFailedException"
      )
        throw error;
      const check = await store.send(new GetCommand({ ...base, Key }));
      if (
        check.Item?.content !== body.content ||
        check.Item?.name !== body.name
      )
        throw Error("Revision conflict");
    }
    return { saved: true };
  }
  if (action !== "read") throw Error("Unsupported operation");
  const item = (await store.send(new GetCommand({ ...base, Key }))).Item;
  if (!item || item.expires <= now) return { missing: true };
  return { content: item.content };
}
