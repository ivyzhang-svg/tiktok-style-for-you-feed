// Deletes old demo visitors from Stream, once a day (app/api/cleanup).
//
// Every visitor gets their own Stream user and feeds (lib/demo-user.ts), and
// their cookie lasts a week. After that nobody can reach that demo again, so
// it's only taking up space. For each one this deletes, in order:
//   1. their feeds, with everything posted into them (`deleteFeedsBatch`)
//   2. what they did elsewhere: likes, comments, follows, bookmarks
//      (`deleteFeedUserData`)
//   3. the user (`deleteUsers`)
// Only ids this app issues (`demo-` plus 12 letters and digits) are touched:
// never the demo creators or the crowd.
import "server-only";
import { getStreamClient } from "./stream-server";
import { waitForTask } from "./crowd";

/**
 * Longer than the cookie (7 days) plus the time a ready-made demo can wait to
 * be handed out (36 hours, lib/demo-pool.ts), so nobody loses a demo mid-visit.
 */
const KEEP_MS = 9 * 24 * 60 * 60 * 1000;
const BATCH = 25;
const FEED_GROUPS = ["user", "timeline", "foryou", "notification"];
const DEMO_ID = /^demo-[a-z0-9]{12}$/;

/** The demo users old enough to delete (up to one batch). */
async function oldDemoUsers(): Promise<string[]> {
  const before = new Date(Date.now() - KEEP_MS).toISOString();
  const { users } = await getStreamClient().queryUsers({
    payload: { filter_conditions: { id: { $autocomplete: "demo-" }, created_at: { $lt: before } }, limit: BATCH },
  });
  return users.map((u) => u.id).filter((id) => DEMO_ID.test(id));
}

/**
 * Deletes old demo users in batches until none are left or the time budget
 * runs out (the rest go the next day). With `dryRun`, only lists the first batch.
 */
export async function cleanUpOldDemos({ dryRun = false, budgetMs = 40_000 } = {}) {
  const client = getStreamClient();
  const stopAt = Date.now() + budgetMs;
  if (dryRun) return { wouldDelete: await oldDemoUsers() };

  let deleted = 0;
  while (Date.now() < stopAt) {
    const ids = await oldDemoUsers();
    if (ids.length === 0) break;
    const feeds = await client.feeds.deleteFeedsBatch({
      feeds: ids.flatMap((id) => FEED_GROUPS.map((group) => `${group}:${id}`)),
      hard_delete: true,
    });
    const data = await Promise.all(ids.map((user_id) => client.feeds.deleteFeedUserData({ user_id, hard_delete: true })));
    // Deleting runs in the background: wait for it before removing the users.
    for (const { task_id } of [feeds, ...data]) if (task_id) await waitForTask(task_id);
    const { task_id } = await client.deleteUsers({ user_ids: ids, user: "hard" });
    await waitForTask(task_id);
    deleted += ids.length;
  }
  return { deleted };
}
