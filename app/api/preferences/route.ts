// GET  /api/preferences          → { likes, comments, replies, follows }
// POST /api/preferences  { likes?: boolean, ... }  → the saved preferences
//
// The visitor's notification settings, stored on their Stream user. See
// lib/notify-prefs.ts for how the server uses them.
import { NextResponse } from "next/server";
import { readDemoUserId } from "@/lib/demo-user";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getNotifyPrefs, setNotifyPrefs } from "@/lib/notify-prefs";

export async function GET() {
  const userId = await readDemoUserId();
  if (!userId) return NextResponse.json({ error: "No demo session" }, { status: 401 });
  return NextResponse.json(await getNotifyPrefs(userId));
}

export async function POST(request: Request) {
  const userId = await readDemoUserId();
  if (!userId) return NextResponse.json({ error: "No demo session" }, { status: 401 });
  if (!rateLimit(`prefs:${clientIp(request)}`, 30, 60_000)) {
    return NextResponse.json({ error: "Slow down a little and try again in a minute." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  return NextResponse.json(await setNotifyPrefs(userId, body as never));
}
