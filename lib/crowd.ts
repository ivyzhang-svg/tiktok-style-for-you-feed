import "server-only";

// The crowd: 1,400 background users who give every demo profile a realistic
// audience (about 1.2k followers, about 300 following). They're real Stream
// users and real follows, which shows that follower counts and follow graphs
// at this size are a single API call. They never post, so they stay out of the
// Feed tab, and they're hidden from the "New followers" list, which shows only
// the people who follow you while you're watching.
import { getStreamClient } from "./stream-server";

export const CROWD_SIZE = 1400;
export const CROWD_PREFIX = "crowd-";
const crowdId = (i: number) => `${CROWD_PREFIX}${String(i).padStart(4, "0")}`;

const FIRST = ["maya", "jonah", "lina", "oscar", "ruth", "felix", "ada", "milo", "zoe", "isaac", "nina", "eli", "tess", "omar", "lucia", "ravi", "jun", "clara", "hugo", "iris", "sami", "nora", "aria", "tomas", "lea", "kofi", "mei", "dario", "freya", "yusuf"];
const LAST = ["chen", "okoro", "silva", "berg", "kim", "moreau", "haddad", "novak", "ito", "reyes", "walsh", "costa", "lund", "patel", "ruiz", "sato", "bauer", "diallo", "field", "marsh"];
const crowdName = (i: number) => `${FIRST[i % FIRST.length]}.${LAST[Math.floor(i / FIRST.length) % LAST.length]}${i >= FIRST.length * LAST.length ? i : ""}`;

/** Creates the crowd's users once (the last one existing means all do). */
let crowdReady: Promise<unknown> | undefined;
export function ensureCrowd() {
  const client = getStreamClient();
  crowdReady ??= (async () => {
    const last = crowdId(CROWD_SIZE - 1);
    const { users } = await client.queryUsers({ payload: { filter_conditions: { id: last } } });
    if (users.length > 0) return;
    // upsertUsers takes up to 100 users per call.
    for (let start = 0; start < CROWD_SIZE; start += 100) {
      await client.upsertUsers(
        Array.from({ length: Math.min(100, CROWD_SIZE - start) }, (_, k) => ({
          id: crowdId(start + k),
          name: crowdName(start + k),
        })),
      );
    }
  })().catch((err) => {
    crowdReady = undefined;
    throw err;
  });
  return crowdReady;
}

/**
 * Gives a new demo user their audience with a few batch calls:
 * ~1.2k crowd timelines follow the user's `user` feed, and the user's
 * `timeline` follows ~300 crowd `user` feeds.
 */
export async function seedAudience(userId: string) {
  const client = getStreamClient();
  await ensureCrowd();

  const followers = 1180 + Math.floor(Math.random() * 140);
  const following = 280 + Math.floor(Math.random() * 60);
  const ids = shuffled(CROWD_SIZE);

  const follows = [
    ...ids.slice(0, followers).map((i) => ({
      source: `timeline:${crowdId(i)}`,
      target: `user:${userId}`,
      activity_copy_limit: 0,
    })),
    ...ids.slice(0, following).map((i) => ({
      source: `timeline:${userId}`,
      target: `user:${crowdId(i)}`,
      activity_copy_limit: 0,
    })),
  ];
  // A request can be at most 100 KB, so send ~500 follows per call.
  const batches = [];
  for (let start = 0; start < follows.length; start += 500) batches.push(follows.slice(start, start + 500));
  const results = await Promise.all(batches.map((batch) => client.feeds.getOrCreateFollows({ follows: batch })));
  // Large batches run as background tasks; wait so counts are right on first load.
  await Promise.all(results.map((r) => r.task_id && waitForTask(r.task_id)));
}

function shuffled(n: number) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Waits for a Stream background task to finish (or ~15 seconds to pass).
 *
 * Checks once a second, not faster: Stream allows 300 task checks a minute
 * for the whole app, and several visitors can be setting up at once.
 */
export async function waitForTask(taskId: string) {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = Date.now() + 15_000;
  await sleep(500);
  while (Date.now() < until) {
    const { status } = await getStreamClient().getTask({ id: taskId });
    if (status === "completed" || status === "failed") return;
    await sleep(1000);
  }
}
