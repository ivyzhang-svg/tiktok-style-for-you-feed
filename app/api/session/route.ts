// GET /api/session
//
// Logs the visitor in as their own demo user (no signup) and returns what the
// browser needs to connect to Stream Feeds: the public API key and the user.
// The token itself comes from /api/token so the client can refresh it.
import { NextResponse } from "next/server";
import { getApiKey } from "@/lib/stream-server";
import { ensureDemoUser, getOrIssueDemoUserId } from "@/lib/demo-user";
import { FAKE_USERS } from "@/lib/demo-data";

// A brand-new visitor's demo is seeded on the first request (a few seconds).
export const maxDuration = 60;

export async function GET() {
  // Read the cookie first, outside the try: Next.js uses it to know this
  // route is dynamic, and that signal must not be caught below.
  const { id, isNew } = await getOrIssueDemoUserId();
  try {
    const user = await ensureDemoUser(id, isNew);
    // The cast is public demo data; the Following tab suggests them as people to follow.
    return NextResponse.json({ apiKey: getApiKey(), user, cast: FAKE_USERS });
  } catch (err) {
    // Show a fix on screen instead of a bare "500". The full error is in the
    // server logs; nothing secret is sent to the browser.
    console.error("session setup failed", err);
    const message = err instanceof Error ? err.message : "";
    const error = message.startsWith("Missing STREAM_API")
      ? `${message}. Add your keys to .env.local, then restart the dev server.`
      : "Couldn't connect to Stream. Check that STREAM_API_KEY and STREAM_API_SECRET in .env.local come from the same Stream app, then restart the dev server.";
    return NextResponse.json({ error }, { status: 500 });
  }
}
