"use client";

// Watch summaries on their way to Stream.
//
// `useWatchTracking` (components/VideoPost.tsx) measures each view of a video
// and calls `trackView` when the video leaves the screen. Views are batched
// and sent to /api/watch every few seconds, and right away when the page is
// hidden. That route writes them to Stream (see app/api/watch/route.ts).
//
// The rest is for the demo's Behind the scenes panel: a log of what was sent,
// and the live numbers for the video on screen.
import { useSyncExternalStore } from "react";

export type View = { activity_id: string; dwell_ms: number; watched_ms: number; completions: number; rewatches: number };
export type Live = View & { label: string; playing: boolean };
export type LogEntry = View & {
  label: string;
  status: "queued" | "sent" | "not a play" | "failed";
  /** The video's totals in Stream after this view, from /api/watch. */
  totals?: { plays: number; seconds: number; completions: number; rewatches: number };
};

/** One thing the feed learned about you, newest first (the Your For You page). */
export type Learned = { id: number; at: number; text: string; changes?: Array<{ tag: string; from: number; to: number }> };

const queue: Array<View & { label: string }> = [];
let learned: Learned[] = [];
let learnedId = 1;
let log: LogEntry[] = [];
let live: Live | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Called once per view, when the video leaves the screen. */
export function trackView(view: View, label: string) {
  queue.push({ ...view, label });
  log = [{ ...view, label, status: "queued" as const }, ...log].slice(0, 8);
  emit();
}

/** The video on screen right now (for the panel), or null. */
export function setLive(next: Live | null) {
  live = next;
  emit();
}

// One send at a time: a slow send isn't overlapped by the next 5-second tick
// (anything queued meanwhile goes in the next one).
let sending: Promise<void> | null = null;
function flush() {
  return (sending ??= send().finally(() => (sending = null)));
}

async function send() {
  if (queue.length === 0) return;
  const batch = queue.splice(0, 50);
  let results: Array<{ activity_id: string; watch: LogEntry["totals"]; learned?: Array<{ tag: string; from: number; to: number }> }> = [];
  let ok = false;
  try {
    const res = await fetch("/api/watch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        views: batch.map((v) => ({ activity_id: v.activity_id, dwell_ms: v.dwell_ms, watched_ms: v.watched_ms, completions: v.completions, rewatches: v.rewatches })),
      }),
      keepalive: true, // still sent when the tab is closing
    });
    ok = res.ok;
    if (ok) results = (await res.json()).results ?? [];
  } catch {}
  // Mark the queued log entries from this batch.
  const pending = [...results];
  log = log.map((entry) => {
    if (entry.status !== "queued" || !batch.some((b) => b.activity_id === entry.activity_id)) return entry;
    if (!ok) return { ...entry, status: "failed" };
    const i = pending.findIndex((r) => r.activity_id === entry.activity_id);
    if (i === -1) return { ...entry, status: "not a play" };
    const [r] = pending.splice(i, 1);
    return { ...entry, status: "sent", totals: r.watch };
  });
  // Interests Stream raised because you finished a video: say so.
  for (const r of results) {
    if (!r.learned?.length) continue;
    const label = batch.find((b) => b.activity_id === r.activity_id)?.label ?? "a video";
    const entry = noteLearned(`You finished “${label}”`, r.learned);
    window.dispatchEvent(new CustomEvent("foryou:learned", { detail: entry }));
  }
  emit();
  if (results.length) window.dispatchEvent(new Event("foryou:changed"));
}

/** Adds to what the feed learned this visit (a finished video, a slider, show more / less). */
export function noteLearned(text: string, changes?: Learned["changes"]) {
  const entry: Learned = { id: learnedId++, at: Date.now(), text, changes };
  learned = [entry, ...learned].slice(0, 12);
  emit();
  return entry;
}

/** Starts sending: every 5 seconds, and when the page is hidden. Returns a stop function. */
export function startWatchQueue() {
  const id = setInterval(flush, 5000);
  const onHidden = () => document.visibilityState === "hidden" && flush();
  document.addEventListener("visibilitychange", onHidden);
  return () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", onHidden);
    flush();
  };
}

/** Sends whatever is queued now (the panel's "Send now"). */
export const flushNow = flush;

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const useWatchLog = () => useSyncExternalStore(subscribe, () => log, () => log);
export const useLearned = () => useSyncExternalStore(subscribe, () => learned, () => learned);
export const useLiveWatch = () => useSyncExternalStore(subscribe, () => live, () => null);
