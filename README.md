# How to build a TikTok-style For You feed ranked by watch time with Stream Feeds

A complete Next.js app that shows how to build a TikTok-style **For You** video feed with [Stream Feeds](https://getstream.io/activity-feeds/) (Stream's Activity Feeds v3 API):

- **A personalized For You feed:** videos from people you follow, popular videos and videos that match your interests, in one ranked, full-screen vertical feed.
- **Watch time, completions and rewatches,** measured in the browser.
- **Sending that engagement to Stream,** and **ranking and personalizing the feed with it.** It works on Stream's free plan, and does more on paid plans.

**[Open the live demo →](https://tiktok-style-for-you-feed.vercel.app)** &nbsp; [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fivyzhang-svg%2Ftiktok-style-for-you-feed&env=STREAM_API_KEY,STREAM_API_SECRET&envDescription=Your%20Stream%20app%27s%20API%20key%20and%20secret&envLink=https%3A%2F%2Fdashboard.getstream.io&project-name=tiktok-style-for-you-feed&repository-name=tiktok-style-for-you-feed)

![The demo app: the For You feed, the Demo controls that act on the video on screen, and the Friends tab](docs/hero.jpg)

<p align="center">
  <img src="docs/fy-glass-box.webp" width="320" alt="Tapping 'Because you follow @theo.wanders' on a video opens 'Why you're seeing this': the signals the score weighs for that video. 'How your For You works' opens Your For You, where #architecture is set to Less, and Recently learned shows 'You set #architecture to Less'.">
</p>
<p align="center"><sub>Why you're seeing this, and what your feed knows about you: the signals Stream ranks with, and your topics, saved to Stream.</sub></p>

Every visitor gets their own demo account. Swipe through videos, and use the **Demo** controls to have demo viewers watch, finish and rewatch a video, then see the feed's order change.

A video feed needs people and posts around it, so around it is a small but complete app, and every part of it runs on Stream Feeds too: a home timeline of friends' photos, posting, likes, comments with threaded replies, sending, saves and collections, follows and a profile. See [The rest of the app](#the-rest-of-the-app).

**Building a notification inbox instead?** The companion repo shows how to build an Instagram-style notification feed with Stream Feeds: grouped notifications, an unread badge that stays in sync, and seen and read state. See **[instagram-style-notification-feed](https://github.com/ivyzhang-svg/instagram-style-notification-feed)**.

**Built with** [Stream Feeds](https://getstream.io/activity-feeds/) ([`@stream-io/feeds-react-sdk`](https://www.npmjs.com/package/@stream-io/feeds-react-sdk) in the browser, [`@stream-io/node-sdk`](https://www.npmjs.com/package/@stream-io/node-sdk) on the server), Next.js 16 (App Router), Tailwind CSS and Motion.

## Quick start

```bash
git clone https://github.com/ivyzhang-svg/tiktok-style-for-you-feed.git
```

```bash
cd tiktok-style-for-you-feed && npm install && cp .env.example .env.local
```

Add your `STREAM_API_KEY` and `STREAM_API_SECRET` from the [Stream dashboard](https://dashboard.getstream.io) to `.env.local` (a [free account](https://getstream.io/try-for-free/) is enough), then:

```bash
npm run dev
```

Open http://localhost:3000. More detail, the Stream CLI route and troubleshooting are in [Run it yourself](#run-it-yourself).

## Contents

- **Build the feed**
  - [How do I build a For You feed with Stream Feeds?](#how-do-i-build-a-for-you-feed-with-stream-feeds)
  - [How do I show a full-screen vertical video feed like TikTok?](#how-do-i-show-a-full-screen-vertical-video-feed-like-tiktok)
  - [How do I capture watch time, completions and rewatches?](#how-do-i-capture-watch-time-completions-and-rewatches)
  - [How do I send watch time and engagement data to Stream?](#how-do-i-send-watch-time-and-engagement-data-to-stream)
  - [How do I rank a video feed by watch time?](#how-do-i-rank-a-video-feed-by-watch-time)
  - [How do I personalize the feed for each user?](#how-do-i-personalize-the-feed-for-each-user)
  - [Copy this into your app](#copy-this-into-your-app)
- **Go further**
  - [Use cases](#use-cases)
  - [Which Stream plan do I need?](#which-stream-plan-do-i-need)
  - [FAQ](#faq): cold start, "why am I seeing this", one creator filling the feed and more
  - [The rest of the app](#the-rest-of-the-app): the video player, Friends and Following, sending, saves and collections, home timeline, comments and threads, the inbox, people, profile
  - [Build it yourself vs. Stream Feeds](#build-it-yourself-vs-stream-feeds)
- **This repo**
  - [Run it yourself](#run-it-yourself) and [Troubleshooting](#troubleshooting)
  - [Building this with an AI coding agent?](#building-this-with-an-ai-coding-agent)
  - [How the demo works](#how-the-demo-works) and [What this demo doesn't do](#what-this-demo-doesnt-do)

---

## How do I build a For You feed with Stream Feeds?

Stream Feeds has a built-in `foryou` feed group for this. Every user reads their own feed, `foryou:<id>`. **Activity selectors** pick which posts are candidates, and the **ranking** puts them in order:

| Selector | What it adds |
| --- | --- |
| `following` | Posts from people the user follows (from `foryou:<id>`'s follows) |
| `popular` | Popular posts from everyone |
| `interest` | Posts whose `interest_tags` match the user's top interests |

A feed group can have up to three selectors. Configure the group once, from your server. This uses Stream's maintained `for_you_v2` ranking; [the ranking section](#how-do-i-rank-a-video-feed-by-watch-time) adds watch time to it:

```ts
// Node.js, server side. Run once, for example in a setup script.
import { StreamClient } from "@stream-io/node-sdk";

const client = new StreamClient(process.env.STREAM_API_KEY!, process.env.STREAM_API_SECRET!);

await client.feeds.updateFeedGroup({
  id: "foryou",
  activity_selectors: [
    { type: "following", cutoff_window: "2d" },
    { type: "popular", cutoff_window: "2d" },
    { type: "interest", cutoff_window: "2d" },
  ],
  activity_filter: { exclude_owner_activities: true }, // no own posts in your For You
  ranking: {
    type: "expression",
    for_you: { enabled: true, preset: "for_you_v2" }, // engagement, freshness, feedback, affinity
  },
});
```

**Ranking has to be enabled for your Stream organization.** If it isn't, any `updateFeedGroup` call with a `ranking` fails with "feed ranking is not enabled for this organization". Ask Stream support to turn it on. The selectors work without it, newest first.

`updateFeedGroup` replaces most of the group's settings, so send every setting you want each time. The selectors, default visibility and default follower role are kept if you leave them out; anything else, such as `ranking`, is reset.

Tag each video with what it's about when you post it, so the `interest` selector has something to match:

```ts
await client.addActivity({
  feeds: [`user:${userId}`],
  type: "post",
  text: "Sand dunes at golden hour",
  interest_tags: ["travel", "desert", "golden-hour"],
  attachments: [{ type: "video", asset_url: "https://example.com/dunes.mp4", image_url: "https://example.com/dunes.jpg" }],
});
```

To tag posts from their text instead, add the `text_interest_tags` activity processor to the feed group people post to (for example `user`), not to `foryou`.

The `following` selector reads what **`foryou:<id>`** follows, not what the timeline follows. When someone follows a creator, follow from both feeds:

```ts
await client.getOrCreateFollows({
  follows: [
    { source: `timeline:${myId}`, target: `user:${creatorId}` },
    { source: `foryou:${myId}`, target: `user:${creatorId}` },
  ],
});
```

---

## How do I show a full-screen vertical video feed like TikTok?

Read `foryou:<id>` with the React SDK and render one post per screen. CSS scroll snapping gives the swipe-to-next feel without a gesture library. A page of 10 is plenty when each post fills the screen:

```tsx
"use client";
import { useEffect, useMemo } from "react";
import { useFeedActivities, useFeedsClient } from "@stream-io/feeds-react-sdk";
import { VideoPost } from "./VideoPost";

export function ForYouFeed({ userId }: { userId: string }) {
  const client = useFeedsClient();
  const feed = useMemo(() => client?.feed("foryou", userId), [client, userId]);
  useEffect(() => {
    feed?.getOrCreate({ limit: 10 });
  }, [feed]);

  const { activities = [], has_next_page, is_loading, loadNextPage } = useFeedActivities(feed) ?? {};

  // Two screens from the end, load the next page.
  function onScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const screensLeft = (el.scrollHeight - el.scrollTop - el.clientHeight) / el.clientHeight;
    if (screensLeft < 2 && has_next_page && !is_loading) loadNextPage?.();
  }

  return (
    <div onScroll={onScroll} style={{ height: "100dvh", overflowY: "scroll", scrollSnapType: "y mandatory" }}>
      {activities.map((activity) => (
        <section key={activity.id} style={{ height: "100dvh", scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <VideoPost activity={activity} />
        </section>
      ))}
    </div>
  );
}
```

When the app comes back from the background, keep the posts you already have instead of reading the first page again. If loading the next page fails with `pagination token expired` (tokens last about an hour), read the first page again.

---

## How do I capture watch time, completions and rewatches?

In the browser, from the `<video>` element and an `IntersectionObserver`. Stream doesn't see your video player: your app measures, and Stream stores and ranks. Each time a video leaves the screen, the app sums up that view:

| Signal | How to measure it |
| --- | --- |
| **Time in view** (`dwell_ms`) | From when at least 60% of the video is on screen until it leaves, or the tab is hidden |
| **Watch time** (`watched_ms`) | How long the video actually played while on screen: add up small forward steps of `currentTime` on `timeupdate`, so seeking doesn't count |
| **Completion** | `currentTime` reaches 95% of `duration` for the first time in a play-through |
| **Rewatch** | The video loops back to the start after a completion |

```tsx
// VideoPost.tsx
"use client";
import { useEffect, useRef } from "react";
import type { ActivityResponse } from "@stream-io/feeds-react-sdk";
import { trackView } from "./watch-queue";

export function useWatchTracking(activityId: string) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let inViewSince: number | null = null;
    let watchedMs = 0;
    let completions = 0;
    let rewatches = 0;
    let lastTime = 0;
    let completedThisPass = false;

    // One summary per view: sent when the video leaves the screen.
    const endView = () => {
      if (inViewSince === null) return;
      trackView({
        activity_id: activityId,
        dwell_ms: Math.round(performance.now() - inViewSince),
        watched_ms: Math.round(watchedMs),
        completions,
        rewatches,
      });
      inViewSince = null;
      watchedMs = completions = rewatches = 0;
    };

    const onTimeUpdate = () => {
      const t = video.currentTime;
      const step = t - lastTime;
      if (inViewSince !== null && step > 0 && step < 1.5) watchedMs += step * 1000; // playback, not a seek
      if (!completedThisPass && video.duration && t >= video.duration * 0.95) {
        completedThisPass = true;
        completions++;
      }
      if (completedThisPass && step < -1 && t < 1) {
        completedThisPass = false; // looped back to the start
        rewatches++;
      }
      lastTime = t;
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= 0.6) {
          inViewSince ??= performance.now();
          video.play().catch(() => {});
        } else {
          video.pause();
          endView();
        }
      },
      { threshold: [0, 0.6] },
    );
    const onHidden = () => document.visibilityState === "hidden" && endView();

    io.observe(video);
    video.addEventListener("timeupdate", onTimeUpdate);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      endView();
      io.disconnect();
      video.removeEventListener("timeupdate", onTimeUpdate);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [activityId]);

  return ref;
}

export function VideoPost({ activity }: { activity: ActivityResponse }) {
  const ref = useWatchTracking(activity.id);
  const media = activity.attachments[0];
  return <video ref={ref} src={media?.asset_url} poster={media?.image_url} muted loop playsInline />;
}
```

`timeupdate` fires about four times a second, so the 1.5-second cap only skips real seeks.

---

## How do I send watch time and engagement data to Stream?

Batch the view summaries in the browser and send them to a route on your server every few seconds, and when the page is hidden. The server knows who the user is and decides where each number goes in Stream:

| Where it goes in Stream | What it's for | Plan |
| --- | --- | --- |
| The video's `custom.watch` (plays, seconds, completions, rewatches), with `updateActivityPartial` | Ranking every video by how it's watched | Any |
| The viewer's interests, with `upsertUserInterests` | Showing each viewer more of the topics they finish | Any |
| A `dwell` event, with `trackActivityMetrics` | Long dwells: creators a viewer keeps watching rank higher for them (`author_affinity`) | Paid |
| Counters such as `watch_seconds`, with `trackActivityMetrics` | The same numbers as `custom.watch`, counted by Stream with per-user rate limits | Enterprise |

```ts
// watch-queue.ts (browser)
type View = { activity_id: string; dwell_ms: number; watched_ms: number; completions: number; rewatches: number };
let queue: View[] = [];

export function trackView(view: View) {
  queue.push(view);
}

function flush() {
  if (queue.length === 0) return;
  const views = queue.splice(0, 50);
  fetch("/api/watch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ views }),
    keepalive: true, // still sent when the tab is closing
  }).catch(console.error);
}

if (typeof window !== "undefined") {
  setInterval(flush, 5000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
}
```

```ts
// app/api/watch/route.ts (server). The user comes from your session, never from the request body.
import { NextResponse } from "next/server";
import { StreamClient } from "@stream-io/node-sdk";

const client = new StreamClient(process.env.STREAM_API_KEY!, process.env.STREAM_API_SECRET!);
const PAID = process.env.STREAM_FEEDS_PLAN === "paid" || process.env.STREAM_FEEDS_PLAN === "enterprise";

type View = { activity_id: string; dwell_ms: number; watched_ms: number; completions: number; rewatches: number };
const num = (n: unknown, max: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(Math.max(0, n), max) : 0);

export async function POST(req: Request) {
  const userId = await getSignedInUserId(); // your auth
  const body = await req.json().catch(() => ({}));
  const views: View[] = (Array.isArray(body.views) ? body.views : [])
    .filter((v: View) => typeof v?.activity_id === "string")
    .slice(0, 50)
    .map((v: View) => ({
      activity_id: v.activity_id,
      dwell_ms: num(v.dwell_ms, 600_000),
      watched_ms: num(v.watched_ms, 600_000),
      completions: num(v.completions, 20),
      rewatches: num(v.rewatches, 20),
    }));

  for (const v of views) {
    if (v.watched_ms < 1000) continue; // scrolled past: not a play
    // 1. Any plan: add this view to the video's totals, which the ranking reads.
    const { activity } = await client.feeds.getActivity({ id: v.activity_id });
    const w = { plays: 0, seconds: 0, completions: 0, rewatches: 0, ...activity.custom?.watch };
    await client.feeds.updateActivityPartial({
      id: v.activity_id,
      user_id: activity.user.id, // server-side updates say which user they act as
      set: {
        "custom.watch": {
          plays: w.plays + 1,
          seconds: w.seconds + Math.round(v.watched_ms / 1000),
          completions: w.completions + v.completions,
          rewatches: w.rewatches + v.rewatches,
        },
      },
    });
    // 2. Any plan: a finished video nudges up the viewer's interest in its tags.
    if (v.completions > 0 && activity.interest_tags?.length) await boostInterests(userId, activity.interest_tags);
  }

  // 3. Paid plans: dwell events, for long dwells (author_affinity).
  if (PAID && views.length) {
    await client.feeds.trackActivityMetrics({
      user_id: userId,
      events: views.map((v) => ({ activity_id: v.activity_id, metric: "dwell", dwell_ms: Math.round(v.dwell_ms) })),
    });
  }
  return NextResponse.json({ ok: true });
}

async function boostInterests(userId: string, tags: string[]) {
  const { interests } = await client.feeds.getUserInterests({ user_id: userId });
  const weight = (tag: string) => interests.find((i) => i.tag === tag)?.weight ?? 0;
  await client.feeds.upsertUserInterests({
    user_id: userId,
    interests: tags.map((tag) => ({ tag, weight: Math.min(1, weight(tag) + 0.1) })),
  });
}
```

Things to know:

- **Totals in `custom.watch` are read, then written.** Two viewers finishing the same video in the same instant can overwrite each other's update. That's fine for a demo. In production, count views in your own database or Redis and write the totals to Stream every minute or so, or use Enterprise custom metrics, which Stream counts for you.
- **Rate-limit the route** per user, like any write endpoint. Clamping the numbers, as above, stops one client from inflating a video's score.
- **Why not send counters from the browser?** You can: `client.trackActivityMetrics({ events })` works with the user's token for the `views`, `clicks` and custom counters. But `dwell` needs `dwell_ms`, which the browser SDK's event type doesn't include yet (`@stream-io/feeds-client` 2.11). The free-plan totals need your API secret anyway.

---

## How do I rank a video feed by watch time?

Put the watch numbers in the `foryou` group's ranking `score`. Start from Stream's `for_you_v2` formula and add terms for **average watch time per play**, **completion rate** and **rewatches per play**. Ranking by averages rather than totals stops older or already-popular videos from winning only because they were shown more often:

```ts
await client.feeds.updateFeedGroup({
  id: "foryou",
  activity_selectors: [
    { type: "following", cutoff_window: "2d" },
    { type: "popular", cutoff_window: "2d" },
    { type: "interest", cutoff_window: "2d" },
  ],
  activity_filter: { exclude_owner_activities: true },
  ranking: {
    type: "interest", // like "expression", and also computes interest_score
    for_you: { enabled: true },
    score: `(
        ln(1 + reaction_count) + 3 * ln(1 + comment_count) + 4 * ln(1 + share_count) + 2 * ln(1 + bookmark_count)
      + 4 * preference_score
      + 2 * interest_score
      + 3 * ln(1 + custom.watch.seconds / max(1, custom.watch.plays))
      + 4 * min(1, custom.watch.completions / max(1, custom.watch.plays))
      + 2 * ln(1 + custom.watch.rewatches / max(1, custom.watch.plays))
    )
      * for_you_decay(time)
      * (selector_source == "following" || selector_source == "friends_engaged" ? 1.0 : 0.75)
      * (neg_feedback >= 3 ? 1.0 - min(0.5, 0.1 * neg_feedback) : 1.0)
      * (1 + 0.5 * author_affinity)`,
    functions: {
      for_you_decay: { base: "decay_exp", scale: "1d", offset: "2h", decay: "0.5" },
    },
    defaults: { custom: { watch: { plays: 0, seconds: 0, completions: 0, rewatches: 0 } } },
  },
});
```

- The first line and the three multipliers are `for_you_v2`: engagement on a log scale, freshness (half the weight after a day), a lift for people you follow, a penalty for posts many users pushed away, and a boost for creators you engage with. A `score` you set takes precedence over the preset. To see the exact formula your app's preset expands to, read the feed on the server with `enrichment_options: { include_ranking_config: true }`.
- **Completion rate is capped at 1.** A looping clip can finish several times in one play, so without `min(1, …)` a short video would win on loops alone.
- **`type: "interest"`** makes Stream compute `interest_score`, how well a video's `interest_tags` match the viewer's interests. With `type: "expression"`, leave that term out.
- **Every field in `score` that isn't built in needs a default**, written as a nested object, or Stream rejects the config. New videos with no plays yet then score on engagement and freshness alone.
- **On a paid plan,** add `dwell: { enabled: true, threshold_ms: 5000 }` to `for_you`. Every view of 5 seconds or more becomes a long dwell, which raises `author_affinity` for that creator, for that viewer.
- **On Enterprise,** register custom metrics once with `client.updateApp({ activity_metrics_config: { watch_seconds: 3600, completions: 10, rewatches: 20 } })` (each value is a per-user, per-video, per-hour limit), send them with `trackActivityMetrics`, and use `metrics.watch_seconds` and the others in `score` instead of `custom.watch.*`, with `defaults: { metrics: { … } }`.

To check a ranking, read the feed with `enrichment_options: { include_score_vars: true }`. Each activity then carries the values it was scored with.

---

## How do I personalize the feed for each user?

Stream Feeds personalizes `foryou:<id>` from what each user does:

1. **Who they follow:** the `following` selector, and the lift `for_you_v2` gives followed creators.
2. **What they engage with:** reactions, comments and bookmarks build `author_affinity` (the last 30 days, recent counts more), and so do long dwells on a paid plan. Reactions also teach Stream the user's interests.
3. **What they finish:** in this app, a completed video raises the viewer's interest in its tags (`boostInterests` above), so the `interest` selector brings more of them.
4. **What they ask for:** "Show more like this" and "Show less like this" adjust `preference_score` for the post's interest tags:

   ```ts
   await client.activityFeedback({ activity_id, show_more: true }); // or show_less: true, or hide: true
   ```

   After a user asks for less of a tag at least 3 times, and more often than they asked for more, posts with that tag leave their feed. `hide` ("Not interested") removes the post from all their feeds. Once 3 or more users push a post away, `for_you_v2` demotes it for everyone.

---

## Copy this into your app

The pieces above, put together: [`VideoPost` and `useWatchTracking`](#how-do-i-capture-watch-time-completions-and-rewatches), [`watch-queue.ts` and `/api/watch`](#how-do-i-send-watch-time-and-engagement-data-to-stream), and [`ForYouFeed`](#how-do-i-show-a-full-screen-vertical-video-feed-like-tiktok). You also need a route that signs user tokens; your API secret stays on the server:

```ts
// app/api/token/route.ts
import { NextResponse } from "next/server";
import { StreamClient } from "@stream-io/node-sdk";

const client = new StreamClient(process.env.STREAM_API_KEY!, process.env.STREAM_API_SECRET!);

export async function GET() {
  const userId = await getSignedInUserId(); // your auth
  const token = client.generateUserToken({ user_id: userId, validity_in_seconds: 60 * 60 });
  return NextResponse.json({ token });
}
```

Wire them up once, near the root of your app:

```tsx
"use client";
import { StreamFeeds, useCreateFeedsClient } from "@stream-io/feeds-react-sdk";
import { ForYouFeed } from "./ForYouFeed";

export function ForYou({ apiKey, user }: { apiKey: string; user: { id: string; name?: string } }) {
  const client = useCreateFeedsClient({
    apiKey,
    userData: user,
    tokenOrProvider: () => fetch("/api/token").then((r) => r.json()).then((d) => d.token),
  });
  if (!client) return null;
  return (
    <StreamFeeds client={client}>
      <ForYouFeed userId={user.id} />
    </StreamFeeds>
  );
}
```

---

## Use cases

The same `foryou` feed works anywhere people scroll through more than they could pick themselves. Some examples, and what each one ranks on in Stream:

| App | What's in the feed | What ranks it |
| --- | --- | --- |
| Short video (this demo) | Full-screen clips from people you follow, popular clips and clips that match your interests | Watch time, completions and rewatches in `custom.watch`, plus likes, comments, shares and saves |
| Photo sharing | A discovery tab of photos from people you don't follow yet | Built in: reactions, comments and bookmarks; `interest_tags` on each post for the `interest` selector |
| News or blog reader | Articles on the topics a reader keeps finishing | Read time and scroll depth in `custom`, the way this app stores watch time; tags from the `text_interest_tags` processor |
| Music or podcasts | Tracks and episodes from followed artists and similar ones | Listens and completions in `custom`; "Show less like this" with `activityFeedback` |
| Marketplace | Listings that match what a buyer saves | Saves (`bookmark_count`) and `interest_tags`; "Not interested" with `activityFeedback({ hide: true })` |
| Learning app | Lessons from followed teachers and on topics the learner finishes | Completions in `custom`, and `upsertUserInterests` when a lesson is finished |

Whatever you can measure in the browser can go in an activity's `custom` field and into the `score`; see [How do I rank a video feed by watch time?](#how-do-i-rank-a-video-feed-by-watch-time)

---

## Which Stream plan do I need?

| Feature | Plan |
| --- | --- |
| The `foryou` feed group, activity selectors and interests | Any, including free |
| Ranking (`for_you_v2` and your own `score`) | Any, once Stream has enabled ranking for your organization |
| Watch time stored on each video (`custom.watch`) and ranked on | Any |
| "Show more / Show less / Not interested" | Any |
| `dwell` events and long dwells (`author_affinity` from watching) | Paid |
| Default activity metrics (`views`, `clicks`, `impressions`) | Paid |
| Exploration (a little-seen video at a fixed position in every feed) | Paid |
| Custom metrics (`watch_seconds`, `completions`, `rewatches`) | Enterprise |

See [Stream Feeds pricing](https://getstream.io/activity-feeds/pricing/). This demo is built to run on the free plan. If ranking isn't enabled for your organization yet, the demo still runs, newest first, and Behind the scenes says so. Set `STREAM_FEEDS_PLAN=paid` to also send `dwell` events.

---

## FAQ

### How does TikTok's For You feed work?

It gathers candidate videos from several sources (accounts you follow, popular videos, videos like the ones you watched), then ranks them for you by how you and other viewers engaged with them: watch time, completions, rewatches, likes, comments and shares. Fresher videos come first, and a few untested videos are mixed in. With Stream Feeds, the sources are activity selectors, the ranking is the `foryou` feed group's `score`, and the untested videos are the exploration slot.

### How do I solve the cold start problem for new users?

Ask what they like at sign-up, and save it as interests before their first read, from your server:

```ts
await client.feeds.upsertUserInterests({
  user_id: userId,
  interests: [{ tag: "travel", weight: 0.8 }, { tag: "architecture" }], // weight defaults to 1.0
});
```

The `interest` selector uses a user's top 5 interests with a positive weight. Until they engage, the `popular` selector fills the rest.

### How do I give new videos and creators a chance?

On a paid plan, turn on **exploration**: `for_you: { …, exploration: { enabled: true, slot: 15 } }` puts one recent, little-seen post at position 15 of every feed. Exploration learns from **impressions**. Send an `impressions` event once per post per read, with the `request_id` the feed read returned and the post's `position`. The browser SDK doesn't type `request_id` or `position` yet, so read the feed on your server if you need them. On any plan, a recent video with no plays still scores on freshness, so new posts get a start.

### How do I show "Why am I seeing this?"

Read the feed with `enrichment_options: { include_reasons: true }`. Each activity then has `reasons` such as `following`, `popular`, `interest:travel`, `exploration` or `you_often_engage`. This works on `foryou` feeds only. From the server:

```ts
const { activities } = await client.feeds.getOrCreateFeed({
  feed_group_id: "foryou",
  feed_id: userId,
  user_id: userId,
  limit: 10,
  enrichment_options: { include_reasons: true },
});
activities[0].reasons; // ["interest:travel", "popular"]
```

Every activity also has `selector_source`: the selector that brought it in.

Turn reasons into words carefully. `following` means "picked by the `following` selector", which also covers posts added to the feed itself, so only say "Because you follow @name" if the viewer really follows that creator (check with `queryFollows`). The demo shows one line per video, built only from what Stream returned (see [`app/api/for-you/route.ts`](app/api/for-you/route.ts)):

| Reason from Stream | Shown as |
| --- | --- |
| `preferred:travel` | You asked for more #travel |
| `following`, and the viewer follows the creator | Because you follow @vera.noir |
| `popular` | Popular right now |
| `interest:travel` | Matches your interest in #travel |

### How do I stop one creator from filling the feed?

Use feed arrangement in `diversify` mode, for example at most 2 posts per author in any 10 in a row:

```ts
ranking: { …, arrange: { key: "user_id", mode: "diversify", diversify: { strategy: "cap", max: 2, window: 10 } } }
```

### What's the difference between dwell and watch time?

Dwell is how long the post was on screen. Watch time is how long the video actually played, which is less when it was paused or still loading. On a paid plan, Stream uses `dwell` for long dwells. This app ranks on watch time.

### Do I need my own backend?

Yes, but a small one: to sign user tokens, to configure the `foryou` feed group once, and to record watch time. Reading the feed, likes, comments, follows and "show more / show less" go from the browser straight to Stream with the user's token.

### Where are the docs?

[For You feed recipe](https://getstream.io/activity-feeds/docs/react/for-you-feed-recipe/), [Activity selectors](https://getstream.io/activity-feeds/docs/react/activity-selectors/), [User interests](https://getstream.io/activity-feeds/docs/react/user-interests/), [Activity feedback](https://getstream.io/activity-feeds/docs/react/activity-feedback/) and [Activity metrics](https://getstream.io/activity-feeds/docs/react/activity-metrics/). On the server: [For You ranking](https://getstream.io/activity-feeds/docs/node/for-you-ranking/) and [Ranking expressions](https://getstream.io/activity-feeds/docs/node/ranking-expressions/).

---

## The rest of the app

Everything around the For You ranking, by feature. Each one is a few Stream Feeds calls; the files are linked.

### The video player: tap, double-tap and progress

Each video is a muted, looping `<video>` that plays while at least 60% of it is on screen and the tab is visible, and starts from the top on every new view. One tap pauses. Two taps like it with `client.addActivityReaction({ activity_id, type: "like" })`; a double-tap only ever likes, and the heart on the side unlikes with `deleteActivityReaction`. A thin bar shows how far into the clip you are, updated every frame with `requestAnimationFrame` rather than React state. On a desktop, one mouse-wheel flick or arrow key moves one video ([`components/VideoPost.tsx`](components/VideoPost.tsx), [`components/ForYouView.tsx`](components/ForYouView.tsx)).

### Friends, Following and For You

The three tabs at the top of the video feed read the same `foryou:<id>` feed. **For You** shows it as Stream ranks it. **Following** keeps the videos by creators your `timeline` follows, and **Friends** keeps the videos that people you follow liked ("Liked by @kai.disposable and 1 other friend"). The server works both out when it reads the ranked feed ([`app/api/for-you/route.ts`](app/api/for-you/route.ts), [`lib/for-you.ts`](lib/for-you.ts)):

```ts
// Who liked this video...
const { reactions } = await client.feeds.queryActivityReactions({ activity_id, limit: 50 });

// ...and which of them, or of the videos' creators, you follow
const { follows } = await client.feeds.queryFollows({
  filter: { source_feed: `timeline:${userId}`, target_feed: { $in: userIds.map((id) => `user:${id}`) } },
  limit: 100,
});
```

### Sending

Send is a repost: a new activity in your own `user` feed with `parent_id` set to the video. Stream counts it in the video's `share_count`, the heaviest engagement count in the score (`4 * ln(1 + share_count)`), and your followers' timelines get it too ([`components/SendSheet.tsx`](components/SendSheet.tsx)):

```ts
await client.addActivity({ feeds: [`user:${me.id}`], type: "share", parent_id: post.id, text: "" });
```

Your profile leaves out activities with `type: "share"`, so reposts don't show up as your own posts. "Send in a message" is shown but turned off: messaging one person is Stream Chat, not Feeds.

### Saves and collections

Save is a bookmark, `client.addBookmark({ activity_id })`, counted in the video's `bookmark_count`, which is in the score. After a save, a "Saved" bar offers **Save to collection**. Collections are bookmark folders: `client.queryBookmarkFolders()` lists them, and `client.updateBookmark` moves the save into one (`new_folder_id`) or into a new one (`new_folder: { name }`) ([`components/SaveToCollection.tsx`](components/SaveToCollection.tsx)).

A bookmark sits in one folder or none, and `deleteBookmark` only finds it when you pass that `folder_id`. So the app keeps track of the folder, and if Stream says the bookmark isn't there, finds it with `queryBookmarks` and removes it from wherever it is ([`lib/saves.ts`](lib/saves.ts)):

```ts
try {
  await client.deleteBookmark({ activity_id: post.id, folder_id: folder });
} catch {
  const { bookmarks } = await client.queryBookmarks({ filter: { activity_id: post.id }, limit: 10 });
  for (const b of bookmarks) await client.deleteBookmark({ activity_id: post.id, folder_id: b.folder?.id });
}
```

### Home: friends' photos

Home is your `timeline` feed. Your timeline follows your friends' `user` feeds, so Stream fills it with their posts. It's created with `onNewActivity: () => "add-to-start"` so friends' new posts arrive over WebSocket, and the ones that arrive while you're scrolled down wait behind a "New posts" pill. Double-tap a photo to like it, and pull down to refresh. "Not interested" is `client.activityFeedback({ activity_id, hide: true })`, and reporting is `client.moderation.flag(...)` ([`components/FeedView.tsx`](components/FeedView.tsx), [`components/PullToRefresh.tsx`](components/PullToRefresh.tsx)).

Posting is one call from the client: `` client.addActivity({ feeds: [`user:${userId}`], type: "post", text, attachments: [{ type: "image", image_url }] }) `` ([`components/NewPostPage.tsx`](components/NewPostPage.tsx)).

### Comments and threaded replies

In For You, comments open in a sheet over the video, which keeps playing. From Home, a photo opens on its own page with its comments. `useActivityComments({ feed, activity })` loads them, and `client.addComment({ object_id, object_type: "activity", comment })` adds one. A reply is a comment with a `parent_id`, and `useActivityComments({ feed, parentComment })` loads a comment's replies, so threads open on demand. Comment likes are `client.addCommentReaction`. After you reply to a demo friend, they answer a moment later ([`components/PostPage.tsx`](components/PostPage.tsx)).

### Inbox: likes, comments, replies and follows

The Inbox is Stream's built-in `notification` feed. Nothing writes notifications by hand: a like, comment or follow made with `create_notification_activity: true` makes Stream add one to the owner's notification feed and group it there ("june.on.film and 4 others liked your video"). `useAggregatedActivities(feed)` reads the groups, and `useNotificationStatus(feed)` gives the unread and unseen counts, which put the red dot on the bell and stay in sync over WebSocket. Opening the Inbox marks everything seen and tapping a notification marks it read, both with `feed.markActivity(...)`.

It's laid out like a short-video app's inbox: a **New followers** row at the top, then one compact row per group, newest first, under New, Today, Yesterday and This week. Each row shows who, what they did and when, with a portrait thumbnail of your post on the right. Comments have a **Reply** button that answers in the thread without leaving the Inbox, and each new follower gets their own row with **Follow back**. The title is the filter (All activity, Likes, Comments, Replies, Followers), and the menu turns kinds of notification off: the server then leaves out `create_notification_activity` for them ([`components/InboxView.tsx`](components/InboxView.tsx), [`components/InboxRows.tsx`](components/InboxRows.tsx), [`lib/notify-prefs.ts`](lib/notify-prefs.ts)).

```ts
await client.addActivityReaction({ activity_id, type: "like", create_notification_activity: true });
```

The [notification feed repo](https://github.com/ivyzhang-svg/instagram-style-notification-feed) goes deeper: how the grouping works, unread versus unseen, and notification settings.

### People

The People tab lists your new followers with a Follow back button, the people you follow as a grid of their latest posts, and a few suggestions. Followers come from `client.queryFollows({ filter: { target_feed: "user:<you>", … } })`, merged with `useFollowers(feed)`, which is watched, so a new follower appears live ([`components/FriendsView.tsx`](components/FriendsView.tsx)). Following someone is a follow from your `timeline` feed to their `user` feed, which is also what puts their posts on Home ([`components/FollowButton.tsx`](components/FollowButton.tsx)):

```ts
await client.feed("timeline", myId).follow(`user:${theirId}`);
```

### Profile

Your posts are your `user` feed, read with `useFeedActivities(userFeed)`, minus your reposts. Follower and following counts come with the feeds: `useFeedMetadata(userFeed).follower_count` and `useFeedMetadata(timeline).following_count`. The likes count is summed from each post's `reaction_groups.like.count` ([`components/ProfileView.tsx`](components/ProfileView.tsx)).

---

## Build it yourself vs. Stream Feeds

What a For You video feed needs, and where it comes from with Stream Feeds:

| What it needs | Build it yourself | With Stream Feeds |
| --- | --- | --- |
| Candidates from follows, popular posts and interests | A fan-out or merge per source, a popularity index, an interest index | `activity_selectors: following, popular, interest` |
| A ranking that mixes engagement, watch time, freshness and affinity | A scoring service, a feature store and decay math | A `score` expression on the `foryou` feed group |
| Per-user creator affinity | Per-user, per-author history with time decay | `author_affinity`, from reactions, comments, bookmarks and long dwells |
| "Show more / less like this", "Not interested" | Per-user tag preferences and global negative feedback | `activityFeedback({ show_more \| show_less \| hide })` |
| New posts getting seen | An exploration policy and impression tracking | `for_you.exploration` (paid) |
| "Why am I seeing this" | Logging which source and score produced each slot | `include_reasons`, `selector_source`, `include_score_vars` |

Your app still plays the video and measures what was watched; Stream stores, ranks and personalizes.

---

## Run it yourself

You need Node.js 20 or newer and a free [Stream account](https://getstream.io/try-for-free/).

1. **Clone and install**

   ```bash
   git clone https://github.com/ivyzhang-svg/tiktok-style-for-you-feed.git
   ```

   ```bash
   cd tiktok-style-for-you-feed && npm install
   ```

2. **Add your Stream keys.** Copy `.env.example` to `.env.local` and fill in `STREAM_API_KEY` and `STREAM_API_SECRET` from your app in the [Stream dashboard](https://dashboard.getstream.io). Or use the [Stream CLI](https://getstream.io/cli/):

   ```bash
   getstream login
   ```

   ```bash
   getstream init
   ```

   ```bash
   getstream env --target web && mv .env .env.local
   ```

   `--target web` writes the `STREAM_API_KEY` and `STREAM_API_SECRET` names this app reads. The secret is never printed.

3. **Start it**

   ```bash
   npm run dev
   ```

   Open http://localhost:3000. The first visit sets up the demo in your Stream app (demo creators, their videos and the `foryou` feed group's ranking), so it takes a few seconds.

**Use a separate Stream app for this demo.** It sets the `foryou` feed group's ranking for the whole app. So that one visitor's views never reorder another visitor's feed, the demo writes each visitor's own copy of the videos into their `foryou:<id>` feed and uses only the `following` selector, which reads activities added to the feed itself. A real app would add `popular` and `interest`.

**Deploying:** click **Deploy with Vercel** at the top of this page. Vercel copies the repo to your GitHub account and asks for `STREAM_API_KEY` and `STREAM_API_SECRET`. Or import the repo in Vercel yourself and add those two environment variables.

### Troubleshooting

| What you see | What to do |
| --- | --- |
| "Couldn't start the demo: Missing STREAM_API_KEY" | Add `STREAM_API_KEY` and `STREAM_API_SECRET` to `.env.local` (see step 2), then stop and restart `npm run dev`. Next.js only reads env files when it starts. |
| "Couldn't connect to Stream" | The key and secret don't match. Copy both from the same app in the [Stream dashboard](https://dashboard.getstream.io), then restart the dev server. |
| "Setting up your demo" takes several seconds | Expected for each new visitor: the first visit creates the demo creators, their videos and your followers, and sets the `foryou` feed group's ranking. If Stream answers "too many requests" during setup, the server waits and tries again, up to 4 times ([`lib/stream-server.ts`](lib/stream-server.ts)). |
| Behind the scenes says "Not ranked yet", or a Demo control says "Stream ranking isn't enabled for this organization yet" | Feed ranking isn't enabled for your Stream organization. Ask Stream support to turn it on. Until then the feed is newest first, and watch data is still saved. The server checks again every two minutes, so the feed starts ranking without a restart. |
| "Open For You and pick a video first." | **Make this video blow up** and **Everyone skips this one** act on the video on screen. Open the For You tab, let a video play, then try again. |
| "Slow down a little and try again in a minute." | The **Demo** controls allow 20 actions a minute from the same network (IP address). Wait a minute. |
| "Everyone's posted for now." | You've used up the demo friends' new posts. Choose **Start over** (in the **Demo** controls or your profile menu). |
| Videos don't play in a background tab | Expected. A video only plays while the tab is visible, so time in a hidden tab doesn't count as watch time. Switch back and it plays from the start. |
| Videos don't autoplay on an iPhone | Low Power Mode blocks autoplay on every website. Tap a video to play it, or turn Low Power Mode off. |

---

## Building this with an AI coding agent?

Install Stream's agent skills, so Claude Code, Cursor, Codex and other agents use the current Stream Feeds v3 APIs instead of guessing:

```bash
getstream skills stream-react --claude
```

Use `--universal` instead of `--claude` for Cursor, Codex and other agents that read `.agents/skills`. Then ask your agent something like *"Add a TikTok-style For You feed with Stream Feeds, ranked by watch time, completions and rewatches."*

---

## How the demo works

The browser talks to your server to get set up, sign tokens and record watch time. Everything else goes straight to Stream.

```mermaid
flowchart LR
  B["Browser<br/>Next.js app + Stream React SDK"]
  N["Your Next.js server<br/>route handlers + Stream Node SDK"]
  S[("Stream Feeds")]
  B -- "session, user token, watch summaries" --> N
  N -- "API secret: sign tokens, configure foryou,<br/>custom.watch totals, interests, dwell" --> S
  B -- "user token: read foryou, like, comment,<br/>follow, show more / less" --> S
```

- **No sign-up.** Each visitor gets their own demo user, kept in an `httpOnly` cookie ([`lib/demo-user.ts`](lib/demo-user.ts)), with their own copy of the videos, so one visitor's views never reorder another's feed. The demo opens on the For You tab.
- **Demo controls** call [`/api/simulate`](app/api/simulate/route.ts). **Make this video blow up** has 30 viewers watch the video on screen twice and 10 like it; **Everyone skips this one** has 30 viewers swipe away after a second. They're written into `custom.watch` the same way `/api/watch` writes real views, and the result says where Stream moved the video. **Get 5 likes**, **Get a new follower** and **Get a comment** have demo friends act on your posts, and the notifications arrive in the Inbox. **A friend posts** adds a photo to Home. On a wide screen the controls sit beside the phone; on a phone they're the **Demo** button ([`components/SidePanels.tsx`](components/SidePanels.tsx), [`components/TryItSheet.tsx`](components/TryItSheet.tsx)).
- **Behind the scenes** sits beside the phone on a wide screen: the video on screen's score with its real numbers plugged in, and the feed as Stream ranked it ([`components/ForYouPanel.tsx`](components/ForYouPanel.tsx)).
- **The order holds while you swipe.** Stream ranks the feed when it's read, so the refresh button at the top reads it again. A video that moved up gets a "Moved up #5 → #2" tag, with the reason when a Demo control caused it.
- **Start over** calls [`/api/reset`](app/api/reset/route.ts), which deletes your demo feeds and user and gives you a fresh one.
- **Old demos are deleted.** Once a day, Vercel Cron ([`vercel.json`](vercel.json)) calls [`/api/cleanup`](app/api/cleanup/route.ts), which deletes demo users older than 8 days with their feeds and everything they did in Stream ([`lib/cleanup.ts`](lib/cleanup.ts)). Set `CRON_SECRET` in your Vercel project: Vercel sends it with each run, and the route turns away any call without it.
- **Safe to leave public.** The API secret is only read server-side, user tokens are signed on the server, `/api/simulate` and `/api/watch` are rate-limited per IP, and `/api/watch` clamps every number it's sent.

| Where | What |
| --- | --- |
| [`app/api/token/route.ts`](app/api/token/route.ts) | Signs user tokens (the only place the secret is used for auth) |
| [`app/api/cleanup/route.ts`](app/api/cleanup/route.ts), [`lib/cleanup.ts`](lib/cleanup.ts) | Deletes demo users older than 8 days, once a day |
| [`app/api/session/route.ts`](app/api/session/route.ts), [`lib/demo-user.ts`](lib/demo-user.ts) | Gives each visitor a demo user and sets up their feeds |
| [`lib/for-you.ts`](lib/for-you.ts) | The `foryou` feed group's selectors and ranking, and each visitor's video catalogue |
| [`app/api/watch/route.ts`](app/api/watch/route.ts) | Records watch time, completions and rewatches |
| [`components/ForYouView.tsx`](components/ForYouView.tsx), [`components/VideoPost.tsx`](components/VideoPost.tsx), [`lib/watch-queue.ts`](lib/watch-queue.ts) | The full-screen For You feed, watch tracking and batching |
| [`app/api/for-you/route.ts`](app/api/for-you/route.ts), [`lib/for-you-store.ts`](lib/for-you-store.ts) | The feed as Stream ranks it, with reasons ("why you're seeing this") and score values, and how the order moved |
| [`components/ForYouPanel.tsx`](components/ForYouPanel.tsx) | Behind the scenes: the video on screen's score with its real numbers plugged in, and the ranked feed |
| [`components/ForYouView.tsx`](components/ForYouView.tsx) (tabs) | **Friends**: videos liked by people you follow (`queryActivityReactions` + `queryFollows`). **Following**: creators you follow. **For You**: everything, as Stream ranks it |
| [`app/api/simulate/route.ts`](app/api/simulate/route.ts) | Demo controls: make the video on screen blow up, or have everyone skip it; likes, a follow or a comment for your Inbox |
| [`components/InboxView.tsx`](components/InboxView.tsx), [`components/InboxRows.tsx`](components/InboxRows.tsx) | The Inbox: your `notification` feed, grouped by Stream, with unread and seen state |
| [`components/SendSheet.tsx`](components/SendSheet.tsx) | Send: a repost (`addActivity` with `parent_id`), which Stream counts in the post's `share_count`. Both Send and Save count in the score |
| [`components/SaveToCollection.tsx`](components/SaveToCollection.tsx) | Save: a bookmark (`addBookmark`, counted in `bookmark_count`), then a "Saved · Save to collection" bar. Collections are bookmark folders (`queryBookmarkFolders`, `updateBookmark` with `new_folder_id` or `new_folder`) |
| [`lib/saves.ts`](lib/saves.ts) | Save and unsave. A bookmark sits in one folder or none, and `deleteBookmark` only finds it if you pass that `folder_id`, so this keeps track of the folder and falls back to `queryBookmarks` to find it |
| [`components/FeedView.tsx`](components/FeedView.tsx) | Home: your friends' photos from your `timeline` feed, with likes and a "New posts" pill |
| [`components/PostPage.tsx`](components/PostPage.tsx), [`components/FriendsView.tsx`](components/FriendsView.tsx) | Comments and threaded replies; People (followers, following, suggestions) |

### What this demo doesn't do

This is a demo, so a few things are simplified. If you use it as a starting point, here's what to change for production:

- **Sign-in.** Visitors get a throwaway demo user from a cookie. Use your real authentication in the token and watch routes.
- **Exact counting under load.** The `custom.watch` totals are read, then written, per view. Use your own store or Enterprise metrics in production; see [How do I send watch time…](#how-do-i-send-watch-time-and-engagement-data-to-stream).
- **Rate limiting.** The limits on `/api/simulate` and `/api/watch` are kept in each server's memory, so on Vercel each server instance counts separately. Use a shared store (for example Redis) for real limits.
- **Uploads.** Videos are the demo's own clips. A real app would upload them and run them through moderation.

---

## Credits and license

Photos and videos are the author's own (location data removed). Profile pictures are from [Unsplash](https://unsplash.com) under the Unsplash License. The app is a demo and isn't affiliated with TikTok. It uses no TikTok branding or assets.

The code is [MIT licensed](LICENSE). The photos and videos in `public/images` and `public/videos` are not covered by the MIT license: they're the author's own and are included only for this demo.

**Also by the same author:** [How to build an Instagram-style notification feed with Stream Feeds](https://github.com/ivyzhang-svg/instagram-style-notification-feed).
