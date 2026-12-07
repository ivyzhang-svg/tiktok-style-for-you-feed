import "server-only";

// A lived-in past for a new demo profile: likes and comments on older photos,
// a few follows, and the notifications they produce, already read. The Inbox
// tab then has an "Earlier" section to scroll, while anything the visitor does
// with the Demo button lands on top as "New".
//
// - Demo friends (the cast) like, comment and follow *with* notifications.
// - The crowd (see crowd.ts) adds quiet likes, so like counts look real.
// - The newest photo is left alone so "Demo → Get 5 likes" has room to work.
//
// All of it is set dressing. When Stream says "too many requests" for longer
// than the retry waits (lib/stream-server.ts), that like, comment or follow is
// skipped instead of failing the visitor's whole setup.
import { getStreamClient } from "./stream-server";
import { CROWD_PREFIX, CROWD_SIZE } from "./crowd";
import { FAKE_COMMENTS, FAKE_USERS, THREADS, pickRandom, shuffle } from "./demo-data";

const rand = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const crowdId = (i: number) => `${CROWD_PREFIX}${String(i).padStart(4, "0")}`;

/** Quiet likes from the crowd on some comments, so conversations look lived in. */
async function likeComment(commentId: string) {
  if (Math.random() < 0.55) return;
  const client = getStreamClient();
  for (let n = rand(1, 5); n > 0; n--) {
    await client.feeds.addCommentReaction({ id: commentId, type: "like", user_id: crowdId(rand(0, CROWD_SIZE - 1)) }).catch(() => {});
  }
}

/**
 * Some comments get a short conversation under them (replies with
 * `parent_id`), so posts have real back-and-forth, not just a list.
 * Quiet: no notifications.
 */
async function maybeThread(comment: { id: string; text: string; by: string }, ownerId: string) {
  const script = THREADS[comment.text];
  if (!script || Math.random() < 0.25) return;
  const client = getStreamClient();
  const friend = pickRandom(FAKE_USERS.filter((u) => u.id !== comment.by && u.id !== ownerId)).id;
  for (const line of script) {
    const user_id = line.who === "owner" ? ownerId : line.who === "them" ? comment.by : friend;
    const ok = await client.feeds.addComment({ parent_id: comment.id, comment: line.text, user_id }).catch(() => undefined);
    if (!ok) return; // Stream is busy: leave the thread short.
  }
}

/**
 * Conversations on friends' photos (the visitor's own copies of them, see
 * demo-user.ts). Other friends chat underneath; no notifications, since
 * nobody here is the visitor.
 */
export async function seedFriendComments(posts: { id: string; author: string }[]) {
  const client = getStreamClient();
  await Promise.all(
    posts.map(async (post) => {
      const commenters = shuffle(FAKE_USERS.filter((u) => u.id !== post.author)).slice(0, rand(3, 9));
      const lines = shuffle(FAKE_COMMENTS);
      for (const [n, u] of commenters.entries()) {
        const added = await client.feeds
          .addComment({ object_id: post.id, object_type: "activity", comment: lines[n], user_id: u.id })
          .catch(() => undefined);
        if (!added) continue; // Stream is busy: one comment fewer.
        const { comment } = added;
        await likeComment(comment.id);
        await maybeThread({ id: comment.id, text: lines[n], by: u.id }, post.author);
      }
    }),
  );
}

export async function seedHistory(userId: string, postIds: string[]) {
  const client = getStreamClient();
  const older = postIds.slice(1); // the newest photo is left for the Demo button
  const cast = shuffle(FAKE_USERS);
  // Keep some of the cast back, so "Get a new follower" still has people to use.
  const pastFollowers = cast.slice(0, 4);

  // Everything that notifies you, in a shuffled order so likes, comments and
  // follows interleave in the Inbox. It runs in a few lanes at once;
  // each post stays in one lane, because likes on the same post sent at the
  // same instant can leave its count short.
  type Event = { post?: string; run: () => Promise<unknown> };
  const events: Event[] = [];
  for (const post of older) {
    for (const u of shuffle(FAKE_USERS).slice(0, rand(2, 5))) {
      events.push({
        post,
        run: () =>
          client.feeds.addActivityReaction({ activity_id: post, type: "like", user_id: u.id, create_notification_activity: true }).catch(() => {}),
      });
    }
  }
  for (const post of shuffle(older).slice(0, Math.ceil(older.length * 0.7))) {
    const commenters = shuffle(FAKE_USERS).slice(0, rand(2, 6));
    const lines = shuffle(FAKE_COMMENTS);
    commenters.forEach((u, n) => {
      events.push({
        post,
        run: async () => {
          const added = await client.feeds
            .addComment({ object_id: post, object_type: "activity", comment: lines[n], user_id: u.id, create_notification_activity: true })
            .catch(() => undefined);
          if (!added) return;
          const { comment } = added;
          await likeComment(comment.id);
          // You answered some of these already.
          await maybeThread({ id: comment.id, text: lines[n], by: u.id }, userId);
        },
      });
    });
  }

  const LANES = 8;
  const lanes: Event[][] = Array.from({ length: LANES }, () => []);
  shuffle(events).forEach((e, i) => {
    const lane = e.post ? postIds.indexOf(e.post) % LANES : i % LANES;
    lanes[lane].push(e);
  });

  await Promise.all([
    ...lanes.map(async (lane) => {
      for (const e of lane) await e.run();
    }),
    // Quiet likes from the crowd (no notifications), so like counts look real.
    ...postIds.map(async (post) => {
      const likers = shuffle(Array.from({ length: CROWD_SIZE }, (_, i) => i)).slice(0, rand(3, 9));
      for (const i of likers) await client.feeds.addActivityReaction({ activity_id: post, type: "like", user_id: crowdId(i) }).catch(() => {});
    }),
  ]);
  // The follows last, so they're the newest and the Inbox's New followers row
  // has someone to show from its first page.
  await Promise.all(
    pastFollowers.map((u) =>
      client.feeds
        .follow({ source: `timeline:${u.id}`, target: `user:${userId}`, activity_copy_limit: 0, create_notification_activity: true })
        .catch(() => {}),
    ),
  );

  // Notifications are created in the background a moment after each action.
  // Give them time to land, then mark the whole history as read and seen.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await client.feeds.markActivity({
    feed_group_id: "notification",
    feed_id: userId,
    user_id: userId,
    mark_all_read: true,
    mark_all_seen: true,
  }).catch(() => {}); // worst case, the history shows as new
}
