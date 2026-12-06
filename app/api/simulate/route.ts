// POST /api/simulate  { action: "binge", activity_id, duration }  ("Make this video blow up": viewers watch it twice through, some like it)
//                     { action: "skip", activity_id }   ("Everyone skips this one": viewers swipe away after a second)
//                     { action: "reply", comment_id }  (a friend answers your reply)
//                     { action: "post" }  (a friend publishes a new photo to Home)
//
// Makes the demo's fake users really act through Stream, so what you see in
// the app comes from Stream, not from the UI.
import { NextResponse } from "next/server";
import { getStreamClient } from "@/lib/stream-server";
import { readDemoUserId } from "@/lib/demo-user";
import { FAKE_USERS, LATER_POSTS, REPLY_BACKS, attachmentFor, castId, pickRandom } from "@/lib/demo-data";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { CROWD_PREFIX, CROWD_SIZE } from "@/lib/crowd";
import { addWatch, ensureForYouGroup, isForYouId, rankingStatus, readRanked } from "@/lib/for-you";

export const maxDuration = 60;

type Action = "binge" | "skip" | "reply" | "post";

/** How many simulated viewers one click adds, and how many of them like a video that blows up. */
const VIEWERS = 30;
const LIKERS = 10;

export async function POST(request: Request) {
  const userId = await readDemoUserId();
  if (!userId) return NextResponse.json({ error: "No demo session" }, { status: 401 });

  // 1. Abuse protection: 20 clicks a minute per IP (per server instance)...
  if (!rateLimit(`simulate:${clientIp(request)}`, 20, 60_000)) {
    return NextResponse.json({ error: "Slow down a little and try again in a minute." }, { status: 429 });
  }

  const { action, comment_id, activity_id, duration } = (await request.json().catch(() => ({}))) as {
    action?: Action;
    comment_id?: unknown;
    activity_id?: unknown;
    duration?: unknown;
  };
  if (action !== "binge" && action !== "skip" && action !== "reply" && action !== "post") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  const client = getStreamClient();
  if (action === "binge" || action === "skip") {
    // Acts on the video on screen. Simulated viewers are written the same way
    // /api/watch writes real ones: into the video's `custom.watch` totals,
    // which the ranking reads.
    if (typeof activity_id !== "string" || !isForYouId(userId, activity_id)) {
      return NextResponse.json({ error: "Open For You and pick a video first." }, { status: 400 });
    }
    await ensureForYouGroup();
    const rankOf = async () => (await readRanked(userId)).findIndex((a) => a.id === activity_id) + 1;
    const before = await rankOf();
    // A view of the whole clip, twice. The clip's length comes from the player (3 to 5 s here).
    const clip = Math.min(60, Math.max(1, Number(duration) || 4));
    const { activity } = await addWatch(
      activity_id,
      action === "binge"
        ? { plays: VIEWERS, seconds: Math.round(VIEWERS * clip * 2), completions: VIEWERS * 2, rewatches: VIEWERS }
        : { plays: VIEWERS, seconds: VIEWERS, completions: 0, rewatches: 0 },
    );
    if (action === "binge") {
      // Some of them like it too. Fixed likers per click (reactions are one per user), from the crowd.
      const start = (activity.reaction_count * 7) % CROWD_SIZE;
      await Promise.all(
        Array.from({ length: LIKERS }, (_, n) =>
          client.feeds
            .addActivityReaction({ activity_id, type: "like", user_id: `${CROWD_PREFIX}${String((start + n * 31) % CROWD_SIZE).padStart(4, "0")}` })
            .catch(() => {}),
        ),
      );
    }
    const after = await rankOf();
    const cause = action === "binge" ? `${VIEWERS} people watched this twice` : `${VIEWERS} people skipped this`;
    const name = `“${activity.text}”`;
    const message = !rankingStatus.on
      ? `${cause.replace("this", name)}${action === "binge" ? ` and ${LIKERS} liked it` : " after a second"}. Its numbers changed, but Stream ranking isn't enabled for this organization yet, so the order stays the same.`
      : before === after
        ? `${cause.replace("this", name)}. It stays at #${after}.`
        : `${cause.replace("this", name)}. Stream moved it from #${before} to #${after}.`;
    return NextResponse.json({
      message,
      view: "foryou",
      // Read the feed again only if Stream ranks it; otherwise nothing would move.
      refresh: rankingStatus.on,
      moved: { id: activity_id, before, after, cause },
    });
  }

  if (action === "reply") {
    // A demo friend answers the visitor's reply to them.
    if (typeof comment_id !== "string") return NextResponse.json({ error: "Missing comment_id" }, { status: 400 });
    const { comment: reply } = await client.feeds.getComment({ id: comment_id });
    // Only for the visitor's own replies, and only to someone in the demo cast.
    if (reply.user.id !== userId || !reply.parent_id) {
      return NextResponse.json({ error: "Not your reply" }, { status: 400 });
    }
    const { comment: parent } = await client.feeds.getComment({ id: reply.parent_id });
    const friend = FAKE_USERS.find((u) => u.id === parent.user.id);
    if (!friend) return NextResponse.json({ error: "Nobody to answer" }, { status: 400 });

    await new Promise((resolve) => setTimeout(resolve, 1500)); // a beat, like someone typing
    await client.feeds.addComment({
      parent_id: reply.id,
      comment: pickRandom(REPLY_BACKS),
      user_id: friend.id,
    });
    return NextResponse.json({ message: `${friend.name} replied` });
  }

  if (action === "post") {
    // The next of a few held-back friend posts lands in the visitor's Home.
    // Like the seeded ones, it's written straight into their `timeline` and
    // authored by the friend; Stream pushes it to the open tab over WebSocket.
    // Fixed ids keep it to one each, so there's nothing to cap.
    const ids = LATER_POSTS.map((_, i) => `${userId}-later-${i}`);
    const { activities: existing } = await client.feeds.queryActivities({ filter: { id: { $in: ids } }, limit: ids.length });
    const done = new Set(existing.map((a) => a.id));
    const next = LATER_POSTS.findIndex((_, i) => !done.has(ids[i]));
    if (next === -1) {
      return NextResponse.json({ error: "Everyone's posted for now. Choose “Start over” for a fresh demo." }, { status: 409 });
    }
    const post = LATER_POSTS[next];
    await client.feeds.addActivity({
      id: ids[next],
      skip_existing: true,
      type: "post",
      feeds: [`timeline:${userId}`],
      user_id: castId(post.author),
      text: post.text,
      attachments: [attachmentFor(post)],
    });
    return NextResponse.json({ message: `${post.author} posted a photo`, view: "feed" });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
