// GET /api/session
//
// Logs the visitor in as their own demo user (no signup) and returns what the
// browser needs to connect to Stream Feeds: the public API key and the user.
// The token itself comes from /api/token so the client can refresh it.
import { NextResponse } from "next/server";
import { getApiKey } from "@/lib/stream-server";
import { cookies } from "next/headers";
import { DEMO_COOKIE, ensureDemoUser, getOrIssueDemoUserId, readDemoUserId, sessionValue } from "@/lib/demo-user";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { FAKE_USERS } from "@/lib/demo-data";

// A brand-new visitor's demo is seeded on the first request (a few seconds).
export const maxDuration = 60;

export async function GET(request: Request) {
  // Read the cookie first, outside the try: Next.js uses it to know this
  // route is dynamic, and that signal must not be caught below.
  // Each new demo writes ~1,500 follows to Stream, so cap how often one
  // network can start a new one.
  if (!(await readDemoUserId()) && !rateLimit(`session:${clientIp(request)}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many new demos from your network. Try again in a minute." }, { status: 429 });
  }
  const { id, isNew } = await getOrIssueDemoUserId();
  try {
    const user = await ensureDemoUser(id, isNew);
    // The cast is public demo data; the Following tab suggests them as people to follow.
    // `session` is what the cookie holds; an embedded demo sends it back as a header.
    return NextResponse.json({ apiKey: getApiKey(), user, cast: FAKE_USERS, session: sessionValue(id) });
  } catch (err) {
    // Show a fix on screen instead of a bare "500". The full error is in the
    // server logs; nothing secret is sent to the browser.
    console.error("session setup failed", err);
    // A new visitor whose setup failed halfway starts over on the next try,
    // instead of keeping a half-made demo.
    if (isNew) (await cookies()).delete(DEMO_COOKIE);
    const message = err instanceof Error ? err.message : "";
    const busy = (err as { code?: number }).code === 9; // Stream: too many requests
    const error = message.startsWith("Missing STREAM_API")
      ? `${message}. Add your keys to .env.local, then restart the dev server.`
      : busy
        ? "Stream is busy right now. Reload the page in a few seconds."
        : "Couldn't connect to Stream. Check that STREAM_API_KEY and STREAM_API_SECRET in .env.local come from the same Stream app, then restart the dev server.";
    return NextResponse.json({ error }, { status: 500 });
  }
}
