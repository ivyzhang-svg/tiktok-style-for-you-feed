// The For You feed, server side.
//
//  - `FOR_YOU_GROUP`: how Stream picks and ranks posts for every `foryou:<id>` feed.
//  - `seedForYou`: a new visitor's own copy of the demo's video catalogue.
//
// Ranking uses only things that work on Stream's free plan: engagement counts,
// the viewer's interests (`interest_score`), their "show more / less" feedback
// (`preference_score`) and watch totals the server keeps on each video, in
// `custom.watch` (see app/api/watch/route.ts).
import "server-only";
import { getStreamClient } from "./stream-server";
import { CROWD_PREFIX, CROWD_SIZE } from "./crowd";
import { castId } from "./demo-data";
import { FINISH_BOOST, WEIGHTS as W } from "./score-weights";

/** Watch totals kept on each video, in `custom.watch`. */
export type WatchTotals = { plays: number; seconds: number; completions: number; rewatches: number };
export const NO_WATCH: WatchTotals = { plays: 0, seconds: 0, completions: 0, rewatches: 0 };

/** The `score` for the `foryou` group: Stream's `for_you_v2` formula, plus interests and watch time. */
export const FOR_YOU_SCORE = `(
    ${W.likes} * ln(1 + reaction_count) + ${W.comments} * ln(1 + comment_count) + ${W.shares} * ln(1 + share_count) + ${W.saves} * ln(1 + bookmark_count)
  + ${W.preference} * preference_score
  + ${W.interest} * interest_score
  + ${W.watch} * ln(1 + custom.watch.seconds / max(1, custom.watch.plays))
  + ${W.finish} * min(1, custom.watch.completions / max(1, custom.watch.plays))
  + ${W.rewatch} * ln(1 + custom.watch.rewatches / max(1, custom.watch.plays))
)
  * for_you_decay(time)
  * (neg_feedback >= 3 ? 1.0 - min(0.5, 0.1 * neg_feedback) : 1.0)
  * (1 + ${W.follow} * author_affinity)`;

/** Paid plans can also turn on long dwells (`STREAM_FEEDS_PLAN=paid`). */
export const PAID_PLAN = process.env.STREAM_FEEDS_PLAN === "paid" || process.env.STREAM_FEEDS_PLAN === "enterprise";

// The whole configuration is sent every time: `updateFeedGroup` resets
// settings that are left out.
const FOR_YOU_GROUP = {
  id: "foryou",
  // Each visitor's catalogue is written straight into their own `foryou:<id>`
  // feed, and `following` reads "the feeds it follows, plus activities added
  // to the feed itself". So one visitor's clicks never change another
  // visitor's feed. A real app would also use `popular` and `interest`.
  activity_selectors: [{ type: "following" as const, cutoff_window: "7d" }],
  activity_filter: { exclude_owner_activities: true }, // no own posts in your For You
  ranking: {
    type: "interest" as const, // so `interest_score` is computed
    for_you: { enabled: true, ...(PAID_PLAN ? { dwell: { enabled: true, threshold_ms: 5000 } } : {}) },
    score: FOR_YOU_SCORE,
    functions: { for_you_decay: { base: "decay_exp", scale: "1d", offset: "2h", decay: "0.5" } },
    defaults: { custom: { watch: NO_WATCH } },
  },
};

/**
 * Whether Stream ranks the feed, and with what:
 *   "custom"  the score above (watch time included)
 *   "preset"  Stream's `for_you_v2` only, if Stream rejected the custom score
 *   "off"     no ranking: feed ranking has to be enabled for your Stream
 *             organization, and until it is, `updateFeedGroup` with a `ranking`
 *             fails with "feed ranking is not enabled for this organization".
 *             The demo then still works, newest first, and says so.
 */
export let rankingStatus: { on: boolean; mode: "custom" | "preset" | "off"; reason?: string } = { on: false, mode: "off", reason: "Not configured yet" };

const errorMessage = (err: unknown) => (err as { apiError?: { message?: string } }).apiError?.message ?? String(err);

async function configureGroup() {
  const feeds = getStreamClient().feeds;
  const base = { id: FOR_YOU_GROUP.id, activity_selectors: FOR_YOU_GROUP.activity_selectors, activity_filter: FOR_YOU_GROUP.activity_filter };
  try {
    await feeds.updateFeedGroup(FOR_YOU_GROUP);
    rankingStatus = { on: true, mode: "custom" };
    return;
  } catch (err) {
    if (/ranking is not enabled/i.test(errorMessage(err))) {
      await feeds.updateFeedGroup(base); // same selectors, no ranking
      rankingStatus = { on: false, mode: "off", reason: "Feed ranking isn't enabled for this Stream organization (Stream support can turn it on)." };
      console.warn(`For You: ${rankingStatus.reason} The feed is shown newest first.`);
      return;
    }
    // Busy, slow or down: try again on the next request, don't change the ranking.
    if ((err as { apiError?: { StatusCode?: number } }).apiError?.StatusCode !== 400) throw err;
    // Ranking is on, but Stream didn't accept the score: fall back to its own preset.
    const why = errorMessage(err);
    await feeds.updateFeedGroup({ ...base, ranking: { type: "expression", for_you: { enabled: true, preset: "for_you_v2" } } });
    rankingStatus = { on: true, mode: "preset", reason: `Stream rejected the watch-time score (${why}), so it ranks with for_you_v2 alone.` };
    console.warn(`For You: ${rankingStatus.reason}`);
  }
}

// Once per server instance. While ranking is off, try again every two minutes,
// so the feed starts ranking as soon as Stream enables it, with no restart.
let groupReady: Promise<unknown> | undefined;
let checkedAt = 0;
export function ensureForYouGroup() {
  if (groupReady && !rankingStatus.on && Date.now() - checkedAt > 120_000) groupReady = undefined;
  groupReady ??= (checkedAt = Date.now(), configureGroup()).catch((err) => {
    groupReady = undefined; // retry on the next request
    throw err;
  });
  return groupReady;
}

/** Which of these creators the visitor follows (their `timeline` follows `user:<id>`), for "Because you follow …". */
export async function followedAuthors(userId: string, authorIds: string[]) {
  if (authorIds.length === 0) return new Set<string>();
  const { follows } = await getStreamClient().feeds.queryFollows({
    filter: { source_feed: `timeline:${userId}`, target_feed: { $in: [...new Set(authorIds)].map((id) => `user:${id}`) } },
    limit: 100,
  });
  return new Set(follows.filter((f) => f.status === "accepted").map((f) => f.target_feed.id));
}

/**
 * The demo's videos, with interest tags and a made-up watch history so the
 * first ranking isn't flat. Clips are 3 to 5 seconds long.
 */
export const VIDEOS: Array<{
  slug: string;
  author: string;
  text: string;
  tags: string[];
  likes: number;
  watch: WatchTotals;
}> = [
  { slug: "orange-gates", author: "vera.noir", text: "A thousand orange gates, one quiet minute.", tags: ["travel", "japan", "architecture"], likes: 9, watch: { plays: 40, seconds: 150, completions: 30, rewatches: 12 } },
  { slug: "dunes", author: "theo.wanders", text: "Camel's-eye view, day two.", tags: ["travel", "desert"], likes: 7, watch: { plays: 30, seconds: 90, completions: 18, rewatches: 4 } },
  { slug: "cabin-sunset", author: "elsie.north", text: "Sunset from the cabin window.", tags: ["sunset", "nature"], likes: 6, watch: { plays: 25, seconds: 95, completions: 14, rewatches: 3 } },
  { slug: "dusk-water", author: "rafa.k", text: "Dusk on the water.", tags: ["sunset", "water"], likes: 5, watch: { plays: 35, seconds: 60, completions: 8, rewatches: 1 } },
  { slug: "glass-curve", author: "dev.shoots", text: "Glass, curves, autumn light.", tags: ["architecture", "city"], likes: 4, watch: { plays: 30, seconds: 50, completions: 5, rewatches: 0 } },
  { slug: "window-seat", author: "cruz.sunday", text: "Window seat, coast road.", tags: ["travel", "roadtrip"], likes: 3, watch: { plays: 40, seconds: 45, completions: 4, rewatches: 0 } },
];

/** Friends (people every visitor follows, see lib/demo-user.ts) who like some of the videos, for the Friends tab. */
const FRIEND_LIKES: Record<string, string[]> = {
  dunes: ["kai.disposable", "june.on.film"],
  "cabin-sunset": ["hana.frames"],
  "glass-curve": ["sol.reyes", "kai.disposable"],
};

/**
 * A few comments on each video, so the comments sheet isn't empty and the
 * score's comment term differs between videos. `reply` is the creator answering.
 */
const VIDEO_COMMENTS: Record<string, Array<{ by: string; text: string; reply?: string }>> = {
  "orange-gates": [
    { by: "hana.frames", text: "How early did you get there to have it this empty?", reply: "Just after 6am. Worth every minute." },
    { by: "kai.disposable", text: "The way the light comes through the gaps" },
    { by: "noor.studio", text: "Adding this to the list for spring" },
    { by: "leo.matte", text: "Watched this four times, no regrets" },
  ],
  dunes: [
    { by: "june.on.film", text: "The camel has the best seat in the house", reply: "He knew it, too." },
    { by: "ezra.hikes", text: "How hot was it out there?" },
    { by: "mira.halloway", text: "This is so calming to watch" },
  ],
  "cabin-sunset": [
    { by: "olive.fields", text: "Where is this cabin? I need to go" },
    { by: "wren.outside", text: "Those colors don't look real" },
    { by: "sol.reyes", text: "Saving this for a bad day" },
  ],
  "dusk-water": [
    { by: "bo.lens", text: "So still. Love it." },
    { by: "ana.luz", text: "What time was this?", reply: "Around 7, right as the lights came on." },
  ],
  "glass-curve": [
    { by: "grace.liu", text: "The reflections on the glass are unreal" },
    { by: "marco.rossi", text: "Is this the museum by the lake?" },
  ],
  "window-seat": [{ by: "lou.lou", text: "Coast road playlist when?" }],
};

/** The id of a visitor's copy of a video. Only these ids are accepted by /api/watch. */
export const forYouId = (userId: string, slug: string) => `${userId}-fy-${slug}`;
export const isForYouId = (userId: string, id: string) => id.startsWith(`${userId}-fy-`);

/** A new visitor's For You catalogue, written into their own `foryou:<id>` feed. */
export async function seedForYou(userId: string) {
  const client = getStreamClient();
  await Promise.all(
    VIDEOS.map(async (v, i) => {
      const id = forYouId(userId, v.slug);
      await client.feeds.addActivity({
        id,
        skip_existing: true,
        type: "post",
        feeds: [`foryou:${userId}`],
        user_id: castId(v.author),
        text: v.text,
        interest_tags: v.tags,
        attachments: [{ type: "video", asset_url: `/videos/${v.slug}.mp4`, image_url: `/videos/${v.slug}.jpg`, custom: {} }],
        custom: { watch: v.watch },
      });
      // Likes from friends, for the Friends tab.
      for (const handle of FRIEND_LIKES[v.slug] ?? []) {
        await client.feeds.addActivityReaction({ activity_id: id, type: "like", user_id: castId(handle) }).catch(() => {});
      }
      // Likes from the crowd, so reaction counts differ a little between videos.
      for (let n = 0; n < v.likes; n++) {
        const liker = `${CROWD_PREFIX}${String((i * 97 + n * 13) % CROWD_SIZE).padStart(4, "0")}`;
        await client.feeds.addActivityReaction({ activity_id: id, type: "like", user_id: liker }).catch(() => {});
      }
      // Comments from the cast, with the creator replying to some. Like the
      // likes, they're set dressing: if Stream is busy, the video goes without.
      for (const c of VIDEO_COMMENTS[v.slug] ?? []) {
        const added = await client.feeds
          .addComment({ object_id: id, object_type: "activity", comment: c.text, user_id: castId(c.by) })
          .catch(() => undefined);
        if (added && c.reply) {
          await client.feeds.addComment({ parent_id: added.comment.id, comment: c.reply, user_id: castId(v.author) }).catch(() => {});
        }
      }
    }),
  );
  // A light starting taste, as if asked at sign-up, so `interest_score` isn't all zero.
  await client.feeds.upsertUserInterests({ user_id: userId, interests: [{ tag: "sunset", weight: 0.4 }] });
}

/**
 * Adds one view (or many) to a video's `custom.watch` totals.
 *
 * It reads the totals, then writes them back, so two updates to the same video
 * at once would lose one. Updates to a video run one after another (per server
 * instance; a busy production app would use an atomic counter instead).
 */
const watchUpdates = new Map<string, Promise<unknown>>();
export function addWatch(activityId: string, add: WatchTotals) {
  const run = (watchUpdates.get(activityId) ?? Promise.resolve()).catch(() => {}).then(() => addWatchNow(activityId, add));
  watchUpdates.set(activityId, run);
  run.finally(() => watchUpdates.get(activityId) === run && watchUpdates.delete(activityId)).catch(() => {});
  return run;
}

async function addWatchNow(activityId: string, add: WatchTotals) {
  const client = getStreamClient();
  const { activity } = await client.feeds.getActivity({ id: activityId });
  const w: WatchTotals = { ...NO_WATCH, ...activity.custom?.watch };
  const next: WatchTotals = {
    plays: w.plays + add.plays,
    seconds: w.seconds + add.seconds,
    completions: w.completions + add.completions,
    rewatches: w.rewatches + add.rewatches,
  };
  // Server-side updates say which user they act as: here, the video's author.
  await client.feeds.updateActivityPartial({ id: activityId, user_id: activity.user.id, set: { "custom.watch": next } });
  return { activity, watch: next };
}

/**
 * Nudges up the viewer's interest in a finished video's tags (Stream keeps
 * them as `-1..1`). Returns what changed, so the app can show what it learned.
 */
export async function boostInterests(userId: string, tags: string[]) {
  if (tags.length === 0) return [];
  const client = getStreamClient();
  const { interests } = await client.feeds.getUserInterests({ user_id: userId });
  const weight = (tag: string) => interests.find((i) => i.tag === tag)?.weight ?? 0;
  const changes = tags.map((tag) => ({ tag, from: weight(tag), to: Math.min(1, Math.round((weight(tag) + FINISH_BOOST) * 100) / 100) }));
  await client.feeds.upsertUserInterests({ user_id: userId, interests: changes.map((c) => ({ tag: c.tag, weight: c.to })) });
  return changes.filter((c) => c.to !== c.from);
}

/** Every tag in the demo's catalogue: the interests a visitor can set. */
export const CATALOGUE_TAGS = [...new Set(VIDEOS.flatMap((v) => v.tags))];

/** Sets one interest to a weight the viewer chose (the Your For You page). */
export async function setInterest(userId: string, tag: string, weight: number) {
  await getStreamClient().feeds.upsertUserInterests({ user_id: userId, interests: [{ tag, weight }] });
}

/**
 * For each video, the friends who liked it: likes (from Stream) by demo cast
 * members the visitor follows (from Stream). The crowd isn't counted as friends.
 */
const castLikes = new Map<string, { at: number; likes: Promise<Array<{ id: string; name: string }>> }>();
export async function friendLikes(userId: string, activityIds: string[]) {
  const feeds = getStreamClient().feeds;
  // The cast's likes are written when a demo is set up, so a minute-old copy is
  // fine, and it saves a Stream call per video on every read of the feed.
  const likesOf = (activity_id: string) => {
    const hit = castLikes.get(activity_id);
    if (hit && Date.now() - hit.at < 60_000) return hit.likes;
    const likes = feeds
      .queryActivityReactions({ activity_id, limit: 50 })
      .then(({ reactions }) => reactions.filter((r) => r.type === "like" && r.user.id.startsWith("cast-")).map((r) => ({ id: r.user.id, name: r.user.name ?? r.user.id })));
    likes.catch(() => castLikes.delete(activity_id));
    if (castLikes.size > 5_000) castLikes.clear();
    castLikes.set(activity_id, { at: Date.now(), likes });
    return likes;
  };
  const likes = await Promise.all(activityIds.map(likesOf));
  const followed = await followedAuthors(userId, likes.flat().map((u) => u.id));
  return new Map(activityIds.map((id, i) => [id, likes[i].filter((u) => followed.has(u.id)).map((u) => u.name)]));
}

/** The visitor's For You feed as Stream ranks it, with the values each post was scored with. */
export async function readRanked(userId: string) {
  const { activities } = await getStreamClient().feeds.getOrCreateFeed({
    feed_group_id: "foryou",
    feed_id: userId,
    user_id: userId,
    limit: 20,
    enrichment_options: { include_score_vars: true, include_reasons: true },
  });
  return activities;
}
