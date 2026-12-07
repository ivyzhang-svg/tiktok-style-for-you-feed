"use client";

// Your For You: the algorithm on one page.
//   Your taste       your interests in Stream: Less, Default or More for each
//                    tag. Picking one saves it (/api/interests).
//   What counts      the weights the score ranks with (lib/score-weights.ts)
//   Recently learned what this visit taught it: finished videos, your
//                    topic settings, Show more / less
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { RiArrowLeftLine } from "@remixicon/react";
import { useForYouData } from "@/lib/for-you-store";
import { noteLearned, useLearned } from "@/lib/watch-queue";
import { WEIGHTS } from "@/lib/score-weights";
import { useEscape } from "@/lib/use-escape";

export function YourForYou({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEscape(open, onClose);
  if (typeof document === "undefined") return null;
  return createPortal(<AnimatePresence>{open && <Page key="your-for-you" onClose={onClose} />}</AnimatePresence>, document.getElementById("app-frame") ?? document.body);
}

// The recipe, as people would say it, biggest first.
const RECIPE: Array<{ label: string; weight: number }> = [
  { label: "Finishing it", weight: WEIGHTS.finish },
  { label: "Shares", weight: WEIGHTS.shares },
  { label: "Show more / less", weight: WEIGHTS.preference },
  { label: "Watch time", weight: WEIGHTS.watch },
  { label: "Comments", weight: WEIGHTS.comments },
  { label: "Your interests", weight: WEIGHTS.interest },
  { label: "Rewatching", weight: WEIGHTS.rewatch },
  { label: "Saves", weight: WEIGHTS.saves },
  { label: "Likes", weight: WEIGHTS.likes },
];
const MAX = Math.max(...RECIPE.map((r) => r.weight));

function Page({ onClose }: { onClose: () => void }) {
  const data = useForYouData();
  const learned = useLearned();
  // The phone's status bar goes clear with white text while this page is up,
  // so the page runs to the top edge instead of stopping under a white bar.
  useEffect(() => {
    const frame = document.getElementById("app-frame");
    frame?.setAttribute("data-status", "dark");
    return () => frame?.removeAttribute("data-status");
  }, []);
  // Every tag in your feed, with your weight for it (0 if Stream has none yet).
  const tags = data ? [...new Set(data.posts.flatMap((p) => p.tags))] : [];
  const stored = new Map(data?.interests.map((i) => [i.tag, i.weight]));
  const [edits, setEdits] = useState<Record<string, number>>({});
  const weightOf = (tag: string) => edits[tag] ?? stored.get(tag) ?? 0;
  // Your strongest tastes first, in the order they had when the page opened, so rows never jump while you drag.
  const [order, setOrder] = useState<string[] | null>(null);
  if (!order && data) setOrder([...tags].sort((a, b) => Math.abs(stored.get(b) ?? 0) - Math.abs(stored.get(a) ?? 0) || a.localeCompare(b)));

  async function commit(tag: string, from: number, to: number) {
    if (to === from) return;
    try {
      const res = await fetch("/api/interests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tag, weight: to }) });
      if (!res.ok) throw new Error(String(res.status));
      noteLearned(`You set #${tag} to ${LEVELS[levelOf(to)].label}`);
      window.dispatchEvent(new Event("foryou:changed"));
    } catch {
      setEdits((e) => ({ ...e, [tag]: from }));
    }
  }

  return (
    <motion.section
      role="dialog"
      aria-modal="true"
      aria-label="Your For You"
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", stiffness: 380, damping: 40 }}
      className="fixed inset-0 z-[65] mx-auto flex w-full max-w-[440px] flex-col bg-[#101012]/[0.82] pt-[var(--status-h,0px)] text-white backdrop-blur-2xl backdrop-saturate-150"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 px-2">
        <button type="button" onClick={onClose} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10">
          <RiArrowLeftLine size={22} aria-hidden />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-32">
        <h1 className="mt-2 text-[28px] font-semibold leading-8 tracking-[-0.02em]">Your For You</h1>
        <p className="mt-2 text-[14px] leading-5 text-white/60">
          {data?.ranking.on ? "Changes apply on your next refresh." : "Changes save to Stream. Ranking is off for this demo, so videos stay newest first."}
        </p>

        <Label>Topics</Label>
        {!data || !order ? (
          <p className="text-[14px] text-white/50">Loading…</p>
        ) : (
          <ul>
            {order.map((tag) => (
              <TasteRow
                key={tag}
                tag={tag}
                value={weightOf(tag)}
                onPick={(to) => {
                  const from = weightOf(tag);
                  setEdits((e) => ({ ...e, [tag]: to }));
                  commit(tag, from, to);
                }}
              />
            ))}
          </ul>
        )}

        <Label>What counts, and how much</Label>
        <ul className="space-y-2">
          {RECIPE.map((r, i) => (
            <li key={r.label} className="flex items-center gap-3">
              <span className="w-[120px] shrink-0 text-[14px] text-white/80">{r.label}</span>
              <span aria-hidden className="relative h-[6px] flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                <motion.span
                  className="absolute inset-y-0 left-0 rounded-full bg-white"
                  initial={{ width: 0 }}
                  animate={{ width: `${(100 * r.weight) / MAX}%` }}
                  transition={{ type: "spring", stiffness: 140, damping: 24, delay: 0.15 + i * 0.03 }}
                />
              </span>
              <span className="w-7 shrink-0 text-right text-[14px] font-medium tabular-nums">×{r.weight}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12.5px] leading-[18px] text-white/50">
          Creators you follow get up to {1 + WEIGHTS.follow}× on their whole score. Newer videos rank higher, and older ones fade over about a day.
        </p>

        <Label>Recently learned</Label>
        {learned.length === 0 ? (
          <p className="text-[14px] leading-5 text-white/50">Finish a video, change a topic or tap Show more, and what your feed learns shows up here.</p>
        ) : (
          <ul>
            <AnimatePresence initial={false}>
              {learned.map((l) => (
                <motion.li
                  key={l.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex gap-3 border-b border-white/[0.07] py-2.5 text-[14px] leading-5 last:border-0"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-white/85">{l.text}</span>
                    {!!l.changes?.length && (
                      <span className="block text-[13px] text-white/50">{l.changes.map((c) => `#${c.tag} ${movement(c.to - c.from)}`).join(" · ")}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[13px] text-white/40">{ago(l.at)}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </motion.section>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-2.5 mt-8 text-[11.5px] font-medium uppercase tracking-[0.06em] text-white/50">{children}</p>;
}

// Three settings, like a real app's topic list. Stored weights in between
// (finishing a video nudges them) show as the nearest one.
const LEVELS = [
  { label: "Less", weight: -0.5 },
  { label: "Default", weight: 0 },
  { label: "More", weight: 0.5 },
] as const;
const levelOf = (v: number) => (v < -0.15 ? 0 : v > 0.15 ? 2 : 1);

function TasteRow({ tag, value, onPick }: { tag: string; value: number; onPick: (weight: number) => void }) {
  const current = levelOf(value);
  return (
    <li className="flex h-[52px] items-center gap-3 border-b border-white/[0.07] last:border-0">
      <span className="min-w-0 flex-1 truncate text-[15px]">#{tag}</span>
      <div role="radiogroup" aria-label={`#${tag} in your feed`} className="flex shrink-0 rounded-full bg-white/[0.08] p-[3px]">
        {LEVELS.map((l, i) => (
          <button
            key={l.label}
            type="button"
            role="radio"
            aria-checked={i === current}
            onClick={() => i !== current && onPick(l.weight)}
            className={`relative h-7 rounded-full px-3 text-[13px] transition-colors ${i === current ? "text-black" : "text-white/60 hover:text-white"}`}
          >
            {i === current && <motion.span layoutId={`level-${tag}`} className="absolute inset-0 rounded-full bg-white" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
            <span className="relative">{l.label}</span>
          </button>
        ))}
      </div>
    </li>
  );
}

/** How far a topic moved, in words: "up a little", "down a lot". */
export function movement(delta: number) {
  if (Math.abs(delta) < 0.01) return "unchanged";
  return `${delta > 0 ? "up" : "down"} ${Math.abs(delta) >= 0.2 ? "a lot" : "a little"}`;
}

function ago(at: number) {
  const s = Math.round((Date.now() - at) / 1000);
  return s < 60 ? "now" : `${Math.round(s / 60)}m`;
}
