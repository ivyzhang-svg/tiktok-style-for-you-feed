"use client";

// What the browser knows about the For You feed beyond the feed itself:
//
//  - the video on screen (set by VideoPost), so the Demo controls and the
//    Behind the scenes panel act on and explain that one video;
//  - GET /api/for-you: the feed as Stream ranks it, with each post's watch
//    totals, score values and the reasons Stream gave ("why you're seeing
//    this"). Read again on every "foryou:changed" event.
//  - moves: how the order changed between two reads, e.g. #6 → #1.
import { useSyncExternalStore } from "react";
import { WEIGHTS as W } from "./score-weights";

export type Ranking = { on: boolean; mode: "custom" | "preset" | "off"; reason?: string };
export type RankedPost = {
  id: string;
  text: string;
  author: string;
  followed: boolean;
  /** Friends (people you follow) who liked it. */
  friends_liked: string[];
  poster?: string;
  score: number | null;
  score_vars: Record<string, unknown>;
  reasons: string[];
  why: string | null;
  tags: string[];
  watch: { plays: number; seconds: number; completions: number; rewatches: number };
  likes: number;
  comments: number;
  shares: number;
  saves: number;
};
export type ForYouData = { ranking: Ranking; posts: RankedPost[]; interests: Array<{ tag: string; weight: number; source: string }> };
/** A rank change: 1-based positions. */
export type Move = { from: number; to: number };
export type Current = { id: string; label: string; duration: number };

let data: ForYouData | null = null;
let moves: Record<string, Move> = {};
let current: Current | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let loading: Promise<void> | null = null;
let again = false;
/** Reads /api/for-you. Calls made while a read is running are merged into one more read. */
export function loadForYou(): Promise<void> {
  if (loading) {
    again = true;
    return loading;
  }
  loading = (async () => {
    try {
      const res = await fetch("/api/for-you");
      if (!res.ok) return;
      const next: ForYouData = await res.json();
      const before = data?.posts.map((p) => p.id) ?? [];
      const after = next.posts.map((p) => p.id);
      // Keep the last moves until the order changes again.
      if (before.length && before.join() !== after.join()) {
        const m: Record<string, Move> = {};
        after.forEach((id, i) => {
          const was = before.indexOf(id);
          if (was !== -1 && was !== i) m[id] = { from: was + 1, to: i + 1 };
        });
        moves = m;
      }
      data = next;
      emit();
    } catch {
    } finally {
      loading = null;
      if (again) {
        again = false;
        loadForYou();
      }
    }
  })();
  return loading;
}

if (typeof window !== "undefined") window.addEventListener("foryou:changed", () => loadForYou());

/** The video on screen (VideoPost sets it when a video is at least 60% visible). */
export function setCurrent(next: Current) {
  if (current?.id === next.id && current.duration === next.duration) return;
  current = next;
  emit();
}

/**
 * Each video's like, comment and save counts as the phone shows them right now
 * (ForYouView reports them), so the panel's score moves the moment you tap like
 * instead of waiting for the next time the feed is read.
 */
type Counts = { likes: number; comments: number; saves: number };
let counts: Record<string, Counts> = {};
export function setLiveCounts(id: string, next: Counts) {
  const c = counts[id];
  if (c && c.likes === next.likes && c.comments === next.comments && c.saves === next.saves) return;
  counts = { ...counts, [id]: next };
  emit();
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const useLiveCounts = () => useSyncExternalStore(subscribe, () => counts, () => counts);
export const useForYouData = () => useSyncExternalStore(subscribe, () => data, () => null);
export const useMoves = () => useSyncExternalStore(subscribe, () => moves, () => moves);
export const useCurrentVideo = () => useSyncExternalStore(subscribe, () => current, () => null);

/**
 * The score's watch-time terms, worked out from a video's real totals, as the
 * `foryou` group's score adds them up (lib/for-you.ts). The rest of the score
 * (interest, feedback, freshness, affinity) is computed by Stream.
 */
export function watchTerms({ watch: w, likes, comments, shares, saves }: Pick<RankedPost, "watch" | "likes" | "comments" | "shares" | "saves">) {
  const plays = Math.max(1, w.plays);
  const perPlay = w.seconds / plays;
  const finish = Math.min(1, w.completions / plays);
  const again = w.rewatches / plays;
  return [
    { key: "likes", label: "Likes", input: `${likes}`, points: W.likes * Math.log(1 + likes) },
    { key: "comments", label: "Comments", input: `${comments}`, points: W.comments * Math.log(1 + comments) },
    { key: "shares", label: "Shares", input: `${shares}`, points: W.shares * Math.log(1 + shares) },
    { key: "saves", label: "Saves", input: `${saves}`, points: W.saves * Math.log(1 + saves) },
    { key: "watch", label: "Watch time", input: `${perPlay.toFixed(1)} s/play`, points: W.watch * Math.log(1 + perPlay) },
    { key: "finish", label: "Finished", input: `${Math.round(finish * 100)}%`, points: W.finish * finish },
    { key: "again", label: "Rewatched", input: `${again.toFixed(2)}/play`, points: W.rewatch * Math.log(1 + again) },
  ];
}

/** One reason a video sits where it does, in plain words, for "Why you're seeing this". */
export type Signal = { key: string; title: string; detail: string; points?: number; boost?: string };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * The signals the score weighs for one video, strongest first, from its real
 * numbers: watch time, engagement, your interests in its tags, your feedback,
 * and whether you follow the creator (a boost on the whole score, so no points).
 */
export function signals(post: RankedPost, interests: ForYouData["interests"]): Signal[] {
  const t = Object.fromEntries(watchTerms(post).map((x) => [x.key, x]));
  const plays = Math.max(1, post.watch.plays);
  const out: Signal[] = [];
  out.push({
    key: "watch",
    title: `People watch ${(post.watch.seconds / plays).toFixed(1)} s of it`,
    detail: `${Math.round(100 * Math.min(1, post.watch.completions / plays))}% finish it · ${post.watch.rewatches ? `${(post.watch.rewatches / plays).toFixed(2)} rewatches a play` : "no rewatches yet"}`,
    points: t.watch.points + t.finish.points + t.again.points,
  });
  const engaged = t.likes.points + t.comments.points + t.shares.points + t.saves.points;
  out.push({
    key: "engagement",
    title: [plural(post.likes, "like"), plural(post.comments, "comment"), post.saves ? plural(post.saves, "save") : ""].filter(Boolean).join(", "),
    detail: `A comment counts ${W.comments / W.likes}× a like, a share ${W.shares / W.likes}×`,
    points: engaged,
  });
  // Your interests: the strongest of this video's tags.
  const mine = post.tags
    .map((tag) => ({ tag, weight: interests.find((i) => i.tag === tag)?.weight ?? 0 }))
    .sort((a, b) => b.weight - a.weight)[0];
  if (mine && mine.weight !== 0) {
    out.push({
      key: "interest",
      title: mine.weight > 0 ? `You like #${mine.tag}` : `You see less #${mine.tag}`,
      detail: `Your interest: ${mine.weight.toFixed(2)}, from what you finish and what you set`,
      points: W.interest * mine.weight,
    });
  }
  const preference = Number(post.score_vars.preference_score ?? 0);
  if (preference) {
    out.push({ key: "preference", title: preference > 0 ? "You asked for more like this" : "You asked for less like this", detail: "From Show more / Show less", points: W.preference * preference });
  }
  out.sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
  if (post.followed) out.unshift({ key: "follow", title: `You follow @${post.author}`, detail: "A boost on everything they post", boost: `up to ${1 + W.follow}×` });
  return out;
}
