// Ready-made demos, so a new visitor doesn't wait while one is built.
//
// Building a brand-new demo (lib/demo-user.ts) takes about 4 seconds: posts,
// a lived-in notification history, ~1.2k followers. So the app keeps a small
// stock of demos built in advance. A new visitor takes one (about 0.2s), and a
// replacement is built in the background (`after` in the route), so the stock
// stays full.
//
// The stock is a list of activities in a feed of its own, one per ready demo,
// posted by a "pool" user that cleanup never touches (its id isn't a visitor
// id) and that nobody follows, so it never shows up in anyone's feeds.
// Taking a demo is a hard delete of its activity: Stream lets exactly one
// request delete it, so two visitors arriving at once never get the same demo.
//
// Stock older than MAX_AGE isn't handed out, so a demo always has its full
// week before cleanup (lib/cleanup.ts). The daily cron throws stale stock away
// and refills (app/api/cleanup).
import "server-only";
import { getStreamClient } from "./stream-server";
import { ensureDemoUser, newDemoUserId } from "./demo-user";

/** Change this when new demos are set up differently, so old stock isn't handed out. */
const STOCK_VERSION = "v3";
const POOL_USER = `demo-pool-${STOCK_VERSION}`;
/** How many ready demos to keep. Each one is a full demo in your Stream app. */
// Enough for a burst of visitors (say, right after a post) to all start instantly.
const TARGET = 6;
export const MAX_AGE_MS = 36 * 60 * 60 * 1000;
const DEMO_ID = /^demo-[a-z0-9]{12}$/;

let poolReady: Promise<unknown> | undefined;
function ensurePool() {
  const client = getStreamClient();
  poolReady ??= client
    .upsertUsers([{ id: POOL_USER, name: "Ready-made demos" }])
    .then(() => client.feeds.getOrCreateFeed({ feed_group_id: "user", feed_id: POOL_USER, user_id: POOL_USER }))
    .catch((err) => {
      poolReady = undefined; // try again next time
      throw err;
    });
  return poolReady;
}

type Ready = { activityId: string; userId: string; ageMs: number };

/** Stream sends activity times as nanoseconds since 1970; accept a date too. */
function toMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value > 1e14 ? value / 1e6 : value;
  return new Date(String(value)).getTime();
}

/** The stock, oldest first. A direct query, so a demo just taken is already gone. */
async function listStock(): Promise<Ready[]> {
  const { activities } = await getStreamClient().feeds.queryActivities({
    filter: { user_id: POOL_USER },
    sort: [{ field: "created_at", direction: 1 }],
    limit: 25,
  });
  const now = Date.now();
  return activities
    .map((a) => ({ activityId: a.id, userId: a.text ?? "", ageMs: now - toMs(a.created_at) }))
    .filter((r) => DEMO_ID.test(r.userId));
}

/** Takes a ready demo for a new visitor: its user id, or undefined if none is ready. */
export async function takeReadyDemo(): Promise<string | undefined> {
  try {
    const fresh = (await listStock()).filter((r) => r.ageMs < MAX_AGE_MS);
    // Two visitors may race for the same one: the loser just tries the next.
    for (const r of fresh.slice(0, 3)) {
      const won = await getStreamClient()
        .feeds.deleteActivity({ id: r.activityId, hard_delete: true })
        .then(() => true, () => false);
      if (won) return r.userId;
    }
  } catch (err) {
    console.error("taking a ready demo failed", err);
  }
  return undefined; // the caller builds one the slow way
}

let refilling: Promise<void> | undefined;

/** Throws away stale stock and builds demos until the stock is full again. */
export function refillStock(): Promise<void> {
  refilling ??= (async () => {
    try {
      await ensurePool();
      const client = getStreamClient();
      const stock = await listStock();
      const stale = stock.filter((r) => r.ageMs >= MAX_AGE_MS);
      // The stale demos' users are left for the daily cleanup.
      await Promise.all(stale.map((r) => client.feeds.deleteActivity({ id: r.activityId, hard_delete: true }).catch(() => {})));
      for (let have = stock.length - stale.length; have < TARGET; have++) {
        const id = newDemoUserId();
        await ensureDemoUser(id, true);
        await client.feeds.addActivity({ id: `pool-${id}`, type: "ready_demo", text: id, feeds: [`user:${POOL_USER}`], user_id: POOL_USER });
      }
    } catch (err) {
      console.error("refilling ready demos failed", err);
    } finally {
      refilling = undefined;
    }
  })();
  return refilling;
}
