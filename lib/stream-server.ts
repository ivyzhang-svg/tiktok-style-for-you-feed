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
  client = new StreamClient(getApiKey(), secret, { timeout: 10_000 });
  return client;
}
