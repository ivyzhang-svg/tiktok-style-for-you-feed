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
 * many requests" (HTTP 429), the request did nothing, so this waits as long as
 * Stream asks (`retry-after`) and sends it again: up to 4 times and about 20
 * seconds in all, well inside a route's time limit. It wraps every call on
 * the client and on `client.feeds`.
 */
function retrying<T extends object>(target: T): T {
  const wrapped = new Map<PropertyKey, unknown>();
  return new Proxy(target, {
    get(obj, key) {
      if (wrapped.has(key)) return wrapped.get(key);
      const value = Reflect.get(obj, key, obj);
      let out: unknown = value;
      if (key === "feeds" && value && typeof value === "object") out = retrying(value);
      else if (typeof value === "function")
        out = (...args: unknown[]) => {
          const first = value.apply(obj, args);
          if (!(first instanceof Promise)) return first; // e.g. generateUserToken
          return first.catch((err) => retry(err, () => value.apply(obj, args), 1, Date.now() + 20_000));
        };
      else return value;
      wrapped.set(key, out);
      return out;
    },
  });
}

async function retry(err: unknown, call: () => Promise<unknown>, attempt: number, giveUpAt: number): Promise<unknown> {
  const e = err as { code?: number; metadata?: { responseCode?: number; responseHeaders?: Headers } };
  const tooMany = e?.code === 9 || e?.metadata?.responseCode === 429;
  const asked = Number(e?.metadata?.responseHeaders?.get?.("retry-after"));
  const wait = (Number.isFinite(asked) && asked > 0 ? asked : 2 ** (attempt - 1)) * 1000 + Math.random() * 500;
  if (!tooMany || attempt > 4 || Date.now() + wait > giveUpAt) throw err;
  await new Promise((resolve) => setTimeout(resolve, wait));
  return call().catch((next) => retry(next, call, attempt + 1, giveUpAt));
}
