// POST /api/watch  { views: [{ activity_id, dwell_ms, watched_ms, completions, rewatches }] }
//
// The browser sends one summary per view of a video (see lib/watch-queue.ts).
// This route turns them into Stream data the For You ranking reads:
//  1. any plan: the video's watch totals, in `custom.watch` (`updateActivityPartial`)
//  2. any plan: a finished video nudges up the viewer's interest in its tags
//     (returned as `learned`, so the app can say what it learned)
//  3. paid plans: a `dwell` event per view (`trackActivityMetrics`), for long dwells
//
// The user comes from the session cookie, never from the request body, and
// only the visitor's own copies of the demo videos are accepted.
import { NextResponse } from "next/server";
import { readDemoUserId } from "@/lib/demo-user";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getStreamClient } from "@/lib/stream-server";
import { PAID_PLAN, addWatch, boostInterests, isForYouId } from "@/lib/for-you";

type View = { activity_id: string; dwell_ms: number; watched_ms: number; completions: number; rewatches: number };
const num = (n: unknown, max: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(Math.max(0, Math.round(n)), max) : 0);

export async function POST(request: Request) {
  const userId = await readDemoUserId();
  if (!userId) return NextResponse.json({ error: "No demo session" }, { status: 401 });
  if (!rateLimit(`watch:${clientIp(request)}`, 60, 60_000)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await request.json().catch(() => ({}));
  const views: View[] = (Array.isArray(body.views) ? body.views : [])
    .filter((v: Partial<View>) => typeof v?.activity_id === "string" && isForYouId(userId, v.activity_id))
    .slice(0, 50)
    .map((v: View) => ({
      activity_id: v.activity_id,
      dwell_ms: num(v.dwell_ms, 600_000),
      watched_ms: num(v.watched_ms, 600_000),
      completions: num(v.completions, 20),
      rewatches: num(v.rewatches, 20),
    }));

  const results = [];
  for (const v of views) {
    if (v.watched_ms < 1000) continue; // scrolled past: not a play
    const { activity, watch } = await addWatch(v.activity_id, {
      plays: 1,
      seconds: Math.round(v.watched_ms / 1000),
      completions: v.completions,
      rewatches: v.rewatches,
    });
    const learned = v.completions > 0 ? await boostInterests(userId, activity.interest_tags ?? []) : [];
    results.push({ activity_id: v.activity_id, watch, learned });
  }

  if (PAID_PLAN && views.length) {
    await getStreamClient().feeds.trackActivityMetrics({
      user_id: userId,
      events: views.map((v) => ({ activity_id: v.activity_id, metric: "dwell", dwell_ms: v.dwell_ms })),
    });
  }
  return NextResponse.json({ results });
}
