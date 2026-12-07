// POST /api/simulate  { action: "binge", activity_id, duration }  ("Make this video blow up": viewers watch it twice through, some like it)
//                     { action: "skip", activity_id }   ("Everyone skips this one": viewers swipe away after a second)
//                     { action: "likes" | "follow" | "comment" }  (friends act on your photos; it lands in the Inbox)
//                     { action: "reply", comment_id }  (a friend answers your reply)
//                     { action: "post" }  (a friend publishes a new photo to Home)
//
// Makes the demo's fake users really act through Stream, so what you see in
// the app comes from Stream, not from the UI. We never write notifications by
// hand: passing `create_notification_activity: true` tells Stream to add one
// to the owner's built-in `notification` feed, where it's grouped ("Alex and 4
// others liked your photo") and pushed live over WebSocket.
import { NextResponse } from "next/server";
import { getStreamClient } from "@/lib/stream-server";
import { readDemoUserId } from "@/lib/demo-user";
import { FAKE_COMMENTS, FAKE_USERS, LATER_POSTS, REPLY_BACKS, attachmentFor, castId, pickRandom, shuffle } from "@/lib/demo-data";
import { getNotifyPrefs } from "@/lib/notify-prefs";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { CROWD_PREFIX, CROWD_SIZE } from "@/lib/crowd";
import { addWatch, ensureForYouGroup, isForYouId, rankingStatus, readRanked } from "@/lib/for-you";

export const maxDuration = 60;

type Action = "binge" | "skip" | "likes" | "follow" | "comment" | "reply" | "post";
const ACTIONS: Action[] = ["binge", "skip", "likes", "follow", "comment", "reply", "post"];

/** How many simulated viewers one click adds, and how many of them like a video that blows up. */
const VIEWERS = 30;
const LIKERS = 10;
/** Max notifications per demo user before they must choose "Start over". */
// (A new demo already starts with ~70 notifications of history, see lib/history.ts.)
const NOTIFICATION_CAP = 250;
/** How many people like your photo in one "likes" click. */
const LIKES_PER_CLICK = 5;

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
  if (!action || !ACTIONS.includes(action)) {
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
    // Short: the Demo card already names the video.
    const did = action === "binge" ? `${VIEWERS} people watched it twice and ${LIKERS} liked it` : `${VIEWERS} people skipped it`;
    const message = !rankingStatus.on
      ? `${did}. Ranking isn't on for this Stream organization yet, so the order stays the same.`
      : before === after
        ? `${did}. It stays at #${after}.`
        : `${did}. Stream moved it from #${before} to #${after}.`;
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
    const notify = await getNotifyPrefs(userId);
    await client.feeds.addComment({
      // A reply to your reply. Stream notifies the author of the comment being
      // replied to, so this is what puts a reply in your Inbox.
      parent_id: reply.id,
      comment: pickRandom(REPLY_BACKS),
      user_id: friend.id,
      create_notification_activity: notify.replies,
    });
    return NextResponse.json({ message: `${friend.name} replied${offNote(notify.replies)}`, view: "inbox" });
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

  // Friends acting on your photos: likes, a follow or a comment.
  // The visitor's notification settings: a kind that's off still happens, but
  // without `create_notification_activity`, so nothing reaches their Inbox.
  const notify = await getNotifyPrefs(userId);
  // A hard cap per demo user, counted from Stream itself so it holds across
  // every serverless instance.
  const notifications = await client.feeds.feed("notification", userId).getOrCreate({ user_id: userId, limit: 100 });
  const total = (notifications.aggregated_activities ?? []).reduce((n, g) => n + g.activity_count, 0);
  if (total >= NOTIFICATION_CAP) {
    return NextResponse.json({ error: "This demo inbox is full. Choose “Start over” for a fresh demo." }, { status: 429 });
  }

  // The visitor's posts: the things fake users react to.
  // (Shares of videos live in the same feed; only photos the visitor posted count.)
  const { activities: all } = await client.feeds
    .feed("user", userId)
    .getOrCreate({ user_id: userId, limit: 20 });
  const posts = all.filter((a) => a.type === "post");
  if (posts.length === 0) return NextResponse.json({ error: "No posts to react to" }, { status: 400 });

  switch (action) {
    case "likes": {
      // Pile likes onto the top post so the grouping is obvious.
      const post = posts[0];

      // Stream deduplicates a person liking the same post twice, so pick
      // people who haven't liked it yet.
      const { reactions } = await client.feeds.queryActivityReactions({
        activity_id: post.id,
        filter: { reaction_type: "like" },
        limit: 100,
      });
      const alreadyLiked = new Set(reactions.map((r) => r.user.id));
      const likers = shuffle(FAKE_USERS.filter((u) => !alreadyLiked.has(u.id))).slice(0, LIKES_PER_CLICK);
      if (likers.length === 0) {
        return NextResponse.json({ error: "Everyone already liked this post. Choose “Start over” for a fresh demo." }, { status: 409 });
      }

      // One at a time, slightly apart, like real people tapping like. (Firing
      // them all in the same instant can leave the post's like count short.)
      for (const u of likers) {
        await client.feeds.addActivityReaction({
          activity_id: post.id,
          type: "like",
          user_id: u.id,
          // Stream adds a `reaction` notification to the post owner's
          // notification feed (created in the background, a moment later).
          create_notification_activity: notify.likes,
        });
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return NextResponse.json({ message: `${likers.length} people liked your post${offNote(notify.likes)}`, view: "inbox" });
    }

    case "follow": {
      // Find someone who doesn't follow the visitor yet.
      const { follows } = await client.feeds.queryFollows({
        // Only check the cast: the visitor also has ~1.2k crowd followers.
        filter: { target_feed: `user:${userId}`, source_feed: { $in: FAKE_USERS.map((u) => `timeline:${u.id}`) } },
        limit: 100,
      });
      const following = new Set(follows.map((f) => f.source_feed.feed));
      const follower = shuffle(FAKE_USERS).find((u) => !following.has(`timeline:${u.id}`));
      if (!follower) {
        return NextResponse.json({ error: "Everyone already follows you. Choose “Start over” for a fresh demo." }, { status: 409 });
      }

      // In Stream Feeds, a person's `timeline` feed follows other people's `user` feeds.
      const timeline = client.feeds.feed("timeline", follower.id);
      await timeline.getOrCreate({ user_id: follower.id, limit: 1 });
      await client.feeds.follow({
        source: timeline.feed,
        target: `user:${userId}`,
        activity_copy_limit: 0, // don't copy old posts into their timeline
        // Stream adds a `follow` notification to the visitor's notification feed.
        create_notification_activity: notify.follows,
      });
      return NextResponse.json({ message: `${follower.name} started following you${offNote(notify.follows)}`, view: "inbox" });
    }

    case "comment": {
      const commenter = pickRandom(FAKE_USERS);
      // Comment on the top post most of the time, so comments group up too.
      const post = Math.random() < 0.7 ? posts[0] : pickRandom(posts);
      await client.feeds.addComment({
        object_id: post.id,
        object_type: "activity",
        comment: pickRandom(FAKE_COMMENTS),
        user_id: commenter.id,
        // Stream adds a `comment` notification to the post owner's notification feed.
        create_notification_activity: notify.comments,
      });
      return NextResponse.json({ message: `${commenter.name} commented on your post${offNote(notify.comments)}`, view: "inbox" });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

const offNote = (on: boolean) => (on ? "" : " (notifications for this are off)");
