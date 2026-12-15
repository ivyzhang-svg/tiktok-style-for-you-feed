// Everything about "who is the visitor" lives here.
//
// Each visitor gets their own Stream user (e.g. `demo-k3j9x2p1qa`), stored in
// an httpOnly cookie. That way two people trying the live demo never see each
// other's likes, follows or watch history. The cookie also names the Stream
// app (by its public API key), so pointing the demo at another app gives every
// visitor a fresh demo there instead of a user that app has never seen. And it
// names the version of the demo's setup: when a new version seeds something
// older demos don't have (v2: the Inbox's notification history), visitors with
// an older demo get a fresh one instead of an empty tab.
import "server-only";
import { cookies, headers } from "next/headers";
import { getApiKey, getStreamClient } from "./stream-server";
import { ensureCrowd, seedAudience } from "./crowd";
import { seedFriendComments, seedHistory } from "./history";
import { ensureForYouGroup, seedForYou } from "./for-you";
import { DEMO_PERSONA, DEMO_POSTS, FAKE_USERS, FRIEND_HANDLES, FRIEND_POSTS, attachmentFor, castId } from "./demo-data";

export const DEMO_COOKIE = "demo_user_id";
/** Sent instead of the cookie when the demo is embedded (see lib/embed-session.ts). */
export const DEMO_HEADER = "x-demo-session";
/** Bump when a new demo needs data that older demos weren't set up with. */
const SETUP_VERSION = "v2";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // one week

export type DemoUser = { id: string; name: string; displayName: string; image: string };

export function newDemoUserId() {
  return "demo-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

/** The Stream app's public API key, or "" before the keys are set. */
function appKey() {
  try {
    return getApiKey();
  } catch {
    return "";
  }
}

/** What the cookie (or, when embedded, the header) holds for a demo user. */
export function sessionValue(id: string) {
  return `${id}.${appKey()}.${SETUP_VERSION}`;
}

/** Reads the visitor's demo user id from the cookie or header (or undefined). */
export async function readDemoUserId(): Promise<string | undefined> {
  const value = (await cookies()).get(DEMO_COOKIE)?.value ?? (await headers()).get(DEMO_HEADER) ?? undefined;
  const [id, app, version] = value?.split(".") ?? [];
  // Only accept ids we could have issued ourselves, for this Stream app and setup.
  return id && /^demo-[a-z0-9]{12}$/.test(id) && app === appKey() && version === SETUP_VERSION ? id : undefined;
}

/** Returns the visitor's demo user id, issuing a new one if needed. */
export async function getOrIssueDemoUserId(): Promise<{ id: string; isNew: boolean }> {
  const existing = await readDemoUserId();
  if (existing) return { id: existing, isNew: false };
  return { id: await issueNewDemoUserId(), isNew: true };
}

/**
 * Stores a demo user id in the visitor's cookie: a brand-new one, or a
 * ready-made demo they just took (lib/demo-pool.ts).
 */
export async function issueNewDemoUserId(id: string = newDemoUserId()): Promise<string> {
  (await cookies()).set(DEMO_COOKIE, sessionValue(id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: COOKIE_MAX_AGE,
    path: "/",
  });
  return id;
}

/** The visitor as the browser sees them (the same persona for every demo). */
export function demoUserFor(id: string): DemoUser {
  return { id, ...DEMO_PERSONA };
}

// The cast is shared by every visitor, so we only upsert them once per server instance.
let castReady: Promise<unknown> | undefined;
function ensureCast() {
  castReady ??= getStreamClient()
    .upsertUsers(FAKE_USERS)
    .catch((err) => {
      castReady = undefined; // retry on the next request
      throw err;
    });
  return castReady;
}

/**
 * Makes sure the visitor's Stream user exists. For a brand-new visitor it also
 * creates their feeds:
 *  - `user:<id>`          their own posts (what demo friends like and comment on)
 *  - `timeline:<id>`      the home feed: it follows a dozen friends' `user` feeds
 *  - `foryou:<id>`        the ranked For You video feed (see lib/for-you.ts)
 *  - `notification:<id>`  Stream's built-in, aggregated notification feed (the Inbox)
 */
export async function ensureDemoUser(userId: string, isNew: boolean): Promise<DemoUser> {
  const client = getStreamClient();
  const user = demoUserFor(userId);

  await Promise.all([
    client.upsertUsers([{ id: user.id, name: user.name, image: user.image, custom: { display_name: user.displayName } }]),
    ensureCast(),
    ensureCrowd(), // the seeded likes and views below come from the crowd
    ensureForYouGroup(),
  ]);
  if (!isNew) return user;

  // Create the feeds up front, without reading them: feed reads are briefly
  // cached, so reading an empty feed and then writing to it would make the
  // first page load show nothing.
  await client.feeds.createFeedsBatch({
    feeds: ["user", "timeline", "foryou", "notification"].map((group) => ({
      feed_group_id: group,
      feed_id: userId,
      created_by_id: userId,
    })),
  });

  // Then fill them in parallel. Each list is added oldest first, so item 0
  // ends up on top. Fixed ids + `skip_existing` make this safe to repeat.
  await Promise.all([
    // Your own photos, in your `user` feed.
    (async () => {
      for (const [i, post] of [...DEMO_POSTS.entries()].reverse()) {
        await client.feeds.addActivity({
          id: `${userId}-post-${i}`,
          skip_existing: true,
          type: "post",
          feeds: [`user:${userId}`],
          user_id: userId, // server-side calls say which user they act as
          text: post.text,
          attachments: [attachmentFor(post)],
        });
      }
      // Then a past for them: likes, comments, follows and read notifications.
      await seedHistory(
        userId,
        DEMO_POSTS.map((_, i) => `${userId}-post-${i}`),
      );
    })(),

    // Friends' photos for the Feed tab. Each visitor gets their own copy,
    // written straight into their `timeline` and authored by the friend, so
    // one visitor's likes and comments never show up for the next visitor.
    (async () => {
      for (const [i, post] of [...FRIEND_POSTS.entries()].reverse()) {
        await client.feeds.addActivity({
          id: `${userId}-friend-${i}`,
          skip_existing: true,
          type: "post",
          feeds: [`timeline:${userId}`],
          user_id: castId(post.author),
          text: post.text,
          attachments: [attachmentFor(post)],
        });
      }
      // Other friends talking underneath.
      await seedFriendComments(FRIEND_POSTS.map((post, i) => ({ id: `${userId}-friend-${i}`, author: castId(post.author) })));
    })(),

    // Your timeline follows those friends, so they count as "following" and
    // anything they post later shows up too.
    client.feeds.getOrCreateFollows({
      async: false,
      follows: FRIEND_HANDLES.map((handle) => ({
        source: `timeline:${userId}`,
        target: `user:${castId(handle)}`,
        activity_copy_limit: 0, // their photos are already in the timeline
      })),
    }),

    // Their own copy of the For You videos, with a made-up watch history.
    seedForYou(userId),

    // A realistic audience: ~1.2k followers, ~300 following (see lib/crowd.ts).
    seedAudience(userId),
  ]);

  return user;
}
