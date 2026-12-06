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

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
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
    { key: "likes", label: "Likes", input: `${likes}`, points: Math.log(1 + likes) },
    { key: "comments", label: "Comments", input: `${comments}`, points: 3 * Math.log(1 + comments) },
    { key: "shares", label: "Shares", input: `${shares}`, points: 4 * Math.log(1 + shares) },
    { key: "saves", label: "Saves", input: `${saves}`, points: 2 * Math.log(1 + saves) },
    { key: "watch", label: "Watch time", input: `${perPlay.toFixed(1)} s/play`, points: 3 * Math.log(1 + perPlay) },
    { key: "finish", label: "Finished", input: `${Math.round(finish * 100)}%`, points: 4 * finish },
    { key: "again", label: "Rewatched", input: `${again.toFixed(2)}/play`, points: 2 * Math.log(1 + again) },
  ];
}
