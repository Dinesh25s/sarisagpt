import { lookup } from "node:dns/promises";
import { get } from "node:https";
import ip from "ipaddr.js";
import { open } from "../router/vault";
import type { Query } from "../router/db";

export async function searchKey(q: Query) {
  const [row] = await q<{ search_secret: string | null }>(
    "select search_secret from sarisa.limits",
  );
  return row?.search_secret
    ? open(row.search_secret, "tavily")
    : process.env.TAVILY_API_KEY;
}
export function clock(zone?: string) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: zone || "UTC",
      dateStyle: "full",
      timeStyle: "long",
    }).format();
  } catch {
    return new Date().toUTCString();
  }
}
// Only forward words from this turn and a small public vocabulary. No generated
// URLs, history, tool results, personal identifiers or document excerpts.
export function publicQuery(query: string, prompt: string) {
  const words = (s: string) =>
    s.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) || [];
  const allowed = new Set(
    words(
      prompt +
        " latest news current today this week weather forecast research paper site " +
        new Date().getUTCFullYear(),
    ),
  );
  if (
    !query.trim() ||
    query.length > 160 ||
    /[^\p{L}\p{M}\p{N} ,'-]|\d{6}|[\w-]{32}/u.test(query) ||
    !words(query).length ||
    words(query).some((w) => !allowed.has(w))
  )
    throw Error();
  return query.trim();
}
export function publicAddress(value: string) {
  const a = ip.process(value);
  return (
    a.range() === "unicast" &&
    (a.kind() === "ipv4" || a.match(ip.parse("2000::") as ip.IPv6, 3))
  );
}
export async function readPage(link: string, parent: AbortSignal) {
  const url = new URL(link);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hostname.includes(":") ||
    url.hostname.endsWith(".local")
  )
    throw Error();
  const signal = AbortSignal.any([parent, AbortSignal.timeout(5500)]);
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw Error();
  const { address, family } = addresses[0];
  return new Promise<string>((resolve, reject) => {
    get(
      url,
      {
        signal,
        agent: false,
        family,
        lookup: (_h, _o, cb) => cb(null, address, family),
        headers: { Accept: "text/html,text/plain" },
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          !/^text\/(html|plain)\b/i.test(res.headers["content-type"] || "")
        ) {
          res.destroy();
          reject(Error());
          return;
        }
        let data = "";
        res.setEncoding("utf8");
        res
          .on("error", reject)
          .on("data", (chunk) => {
            data += chunk;
            if (data.length > 500000) res.destroy(Error());
          })
          .on("end", () =>
            resolve(
              url.href +
                " " +
                data
                  .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
                  .replace(/<[^>]{0,2000}>/g, " ")
                  .replace(/\s+/g, " ")
                  .slice(0, 4000),
            ),
          );
      },
    ).on("error", reject);
  });
}
export async function weather(city: string, parent: AbortSignal) {
  if (process.env.OPEN_METEO_NONCOMMERCIAL !== "true") throw Error();
  const signal = AbortSignal.any([parent, AbortSignal.timeout(5500)]);
  async function json(url: string) {
    const r = await fetch(url, {
      signal,
      redirect: "error",
      cache: "no-store",
    });
    if (!r.ok) throw Error();
    return r.json();
  }
  const [place] =
    (
      await json(
        "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" +
          encodeURIComponent(city),
      )
    ).results || [];
  if (!place) throw Error();
  const data = await json(
    "https://api.open-meteo.com/v1/forecast?current=temperature_2m,wind_speed_10m,precipitation&timezone=auto&latitude=" +
      Number(place.latitude) +
      "&longitude=" +
      Number(place.longitude),
  );
  return JSON.stringify({
    city: place.name,
    country: place.country,
    timezone: data.timezone,
    current: data.current,
    units: data.current_units,
    source: "https://open-meteo.com/",
  });
}
