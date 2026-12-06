// Server-side Stream client.
//
// `server-only` makes the build fail if this file is ever imported from a
// client component, so the API secret can't leak into the browser bundle.
import "server-only";
import { StreamClient } from "@stream-io/node-sdk";

let client: StreamClient | undefined;

/** The Stream API key. Safe to send to the browser. */
export function getApiKey(): string {
  const apiKey = process.env.STREAM_API_KEY;
  if (!apiKey) throw new Error("Missing STREAM_API_KEY (see .env.example)");
  return apiKey;
}

/**
 * Returns a singleton `StreamClient` from `@stream-io/node-sdk`.
 * It is authenticated with your API secret, so it has full access:
 * it can sign user tokens and act on behalf of any user (`user_id`).
 */
export function getStreamClient(): StreamClient {
  if (client) return client;
  const secret = process.env.STREAM_API_SECRET;
  if (!secret) throw new Error("Missing STREAM_API_SECRET (see .env.example)");
  client = retrying(new StreamClient(getApiKey(), secret, { timeout: 30_000 }));
  return client;
}

/**
 * Setting up a new visitor sends a burst of requests, and Stream limits how
 * many an app can make (per second, per minute). When Stream answers "too
 * many requests" (error code 9, HTTP 429), the request did nothing, so this
 * waits as long as Stream asks (`retry-after`) and sends it again, up to 4 times.
 * It wraps every call on the client and on `client.feeds`.
 */
function retrying<T extends object>(target: T): T {
  return new Proxy(target, {
    get(obj, key) {
      const value = Reflect.get(obj, key, obj);
      if (key === "feeds" && value && typeof value === "object") return retrying(value);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        const first = value.apply(obj, args);
        if (!(first instanceof Promise)) return first; // e.g. generateUserToken
        return first.catch((err) => retry(err, () => value.apply(obj, args), 1));
      };
    },
  });
}

async function retry(err: unknown, call: () => Promise<unknown>, attempt: number): Promise<unknown> {
  const e = err as { code?: number; metadata?: { responseHeaders?: Headers } };
  if (e?.code !== 9 || attempt > 4) throw err;
  const asked = Number(e.metadata?.responseHeaders?.get?.("retry-after"));
  const wait = Math.min(15, Number.isFinite(asked) && asked > 0 ? asked : 2 ** (attempt - 1)) * 1000;
  await new Promise((resolve) => setTimeout(resolve, wait + Math.random() * 500));
  return call().catch((next) => retry(next, call, attempt + 1));
}
