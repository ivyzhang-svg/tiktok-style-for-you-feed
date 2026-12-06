"use client";

// Behind the scenes, For You tab: how Stream scores the video on screen, and
// where it sits in your feed.
//   This video     its score, with its real numbers plugged into the formula
//   Your feed      the order Stream returned (GET /api/for-you); rows move
//                  when the order changes. The full list is behind "Show all".
//   Sent           each view's summary, and the video's totals in Stream after it
//   Interests      your Stream interests; finishing a video raises its tags
import { useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { RiArrowDownLine, RiArrowUpLine } from "@remixicon/react";
import { flushNow, useLiveWatch, useWatchLog } from "@/lib/watch-queue";
import { type Move, type RankedPost, useCurrentVideo, useForYouData, useMoves, watchTerms } from "@/lib/for-you-store";

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const pts = (n: number) => n.toFixed(1);

export function ForYouPanel() {
  const data = useForYouData();
  const moves = useMoves();
  const current = useCurrentVideo();
  const [showAll, setShowAll] = useState(false);

  if (!data) return <p className="text-[13px] text-ink/60">Loading…</p>;
  const { ranking, posts } = data;
  const index = posts.findIndex((p) => p.id === current?.id);
  const post = index === -1 ? undefined : posts[index];
  // Collapsed: the top 3, plus the video on screen and anything that just moved.
  const bigMove = (m?: Move) => !!m && (m.to < m.from || m.to - m.from > 1);
  const shown = showAll ? posts : posts.filter((p, i) => i < 3 || p.id === current?.id || bigMove(moves[p.id]));

  return (
    <div className="space-y-6 text-[13px]">
      {!ranking.on && (
        <p className="rounded-lg bg-error-bg px-2.5 py-2 text-[12px] leading-4 text-error">
          Not ranked yet: {ranking.reason} Until then Stream returns the newest first. Watch data is still saved, and the feed re-ranks as soon as it&apos;s on.
        </p>
      )}
      {ranking.on && ranking.mode === "preset" && (
        <p className="rounded-lg bg-ink/[0.05] px-2.5 py-2 text-[12px] leading-4 text-ink/75">{ranking.reason}</p>
      )}

      <ThisVideo post={post} rank={index + 1} total={posts.length} move={post && moves[post.id]} ranked={ranking.on} />

      <section>
        <div className="flex items-baseline justify-between">
          <Label>Ranked by Stream</Label>
          <button type="button" onClick={() => window.dispatchEvent(new Event("foryou:refresh"))} className="text-[12px] text-ink/60 hover:text-ink">
            Refresh feed
          </button>
        </div>
        <LayoutGroup>
          <ol className="space-y-1">
            <AnimatePresence initial={false}>
              {shown.map((p) => (
                <Row key={p.id} post={p} rank={posts.indexOf(p) + 1} move={moves[p.id]} onScreen={p.id === current?.id} />
              ))}
            </AnimatePresence>
          </ol>
          {posts.length > 3 && (
            <motion.button layout type="button" onClick={() => setShowAll((s) => !s)} className="mt-1.5 text-[12px] text-ink/60 hover:text-ink">
              {showAll ? "Show less" : `Show all ${posts.length}`}
            </motion.button>
          )}
        </LayoutGroup>
      </section>

      <Sent />

      {data.interests.length > 0 && (
        <section>
          <Label>Your interests in Stream</Label>
          <div className="flex flex-wrap gap-1.5">
            {[...data.interests]
              .sort((a, b) => b.weight - a.weight)
              .slice(0, 8)
              .map((t) => (
                <span key={t.tag} className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[12px] tabular-nums">
                  #{t.tag} {t.weight.toFixed(2)}
                </span>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** The video on screen: its place in the feed, and its score with the real numbers plugged in. */
function ThisVideo({ post, rank, total, move, ranked }: { post?: RankedPost; rank: number; total: number; move?: Move; ranked: boolean }) {
  const live = useLiveWatch();
  if (!post) {
    return (
      <section>
        <Label>This video</Label>
        <p className="text-ink/60">Play a video in For You to see how Stream scores it.</p>
      </section>
    );
  }
  const terms = watchTerms(post);
  // From Stream, when it ranks the feed: the parts of the score it computes itself.
  const interest = Number(post.score_vars.interest_score ?? NaN);
  const preference = Number(post.score_vars.preference_score ?? NaN);
  const isLive = live?.activity_id === post.id;

  return (
    <section>
      <Label>This video</Label>
      <div className="flex items-start gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {post.poster && <img src={post.poster} alt="" className="h-12 w-9 shrink-0 rounded-md object-cover" />}
        <div className="min-w-0">
          <p className="truncate text-[14px] leading-5">{post.text}</p>
          <p className="text-[12px] text-ink/60">
            #{rank} of {total} in your feed
            {move && <MoveChip move={move} />}
          </p>
        </div>
      </div>

      {/* The score, with this video's numbers plugged in. */}
      <div className="mt-3 rounded-xl bg-ink/[0.04] px-3 py-2.5">
        <p className="mb-1.5 font-mono text-[11px] text-ink/55">score =</p>
        <dl className="space-y-1">
          {terms.map((t) => (
            <Term key={t.key} label={t.label} input={t.input} points={t.points} />
          ))}
          {ranked && Number.isFinite(interest) && <Term label="Interest" input={`match ${interest.toFixed(2)}`} points={2 * interest} />}
          {ranked && Number.isFinite(preference) && preference !== 0 && <Term label="Show more / less" input={preference.toFixed(2)} points={4 * preference} />}
        </dl>
        <p className="mt-2 border-t border-line pt-2 text-[12px] leading-4 text-ink/65">
          {ranked && post.score !== null ? (
            <>
              <span className="font-medium tabular-nums text-ink">Stream&apos;s score: {post.score.toFixed(2)}</span>, after freshness, feedback and creator affinity.
            </>
          ) : (
            <>Your interests, feedback, freshness and creator affinity are added by Stream once ranking is on.</>
          )}
        </p>
      </div>

      {isLive && (
        <p className="mt-2 text-[12px] tabular-nums text-ink/60">
          This view: {secs(live.watched_ms)} watched · {live.completions} finished · {live.rewatches} rewatched
        </p>
      )}
    </section>
  );
}

function Term({ label, input, points }: { label: string; input: string; points: number }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="w-[76px] shrink-0 text-ink/65">{label}</dt>
      <dd className="flex-1 tabular-nums">{input}</dd>
      <dd className="tabular-nums text-ink/60">+{pts(points)}</dd>
    </div>
  );
}

function Row({ post, rank, move, onScreen }: { post: RankedPost; rank: number; move?: Move; onScreen: boolean }) {
  const plays = Math.max(1, post.watch.plays);
  return (
    <motion.li
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ layout: { type: "spring", stiffness: 260, damping: 30 } }}
      className={`flex items-center gap-2.5 rounded-lg px-1.5 py-1 ${move && move.to < move.from ? "bg-ink/[0.05]" : ""}`}
    >
      <span className="w-5 shrink-0 text-right text-[12px] tabular-nums text-ink/55">#{rank}</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {post.poster && <img src={post.poster} alt="" className="h-9 w-[27px] shrink-0 rounded object-cover" />}
      <span className="min-w-0 flex-1 leading-4">
        <span className="block truncate">{post.text}</span>
        <span className="block truncate text-[11px] tabular-nums text-ink/55">
          {onScreen && <span className="font-medium text-ink">On screen · </span>}
          {(post.watch.seconds / plays).toFixed(1)} s/play · {Math.round(100 * Math.min(1, post.watch.completions / plays))}% finish
        </span>
      </span>
      {/* The videos that really moved; not every row pushed down one place by them. */}
      {move && (move.to < move.from || move.to - move.from > 1) && <MoveChip move={move} />}
    </motion.li>
  );
}

function MoveChip({ move }: { move: Move }) {
  const up = move.to < move.from;
  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`ml-1.5 inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-medium tabular-nums ${
        up ? "bg-ink text-paper" : "bg-ink/[0.07] text-ink/65"
      }`}
    >
      {up ? <RiArrowUpLine size={11} aria-hidden /> : <RiArrowDownLine size={11} aria-hidden />}#{move.from} → #{move.to}
    </motion.span>
  );
}

function Sent() {
  const log = useWatchLog();
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <Label>Sent to Stream</Label>
        <button type="button" onClick={() => flushNow()} className="text-[12px] text-ink/60 hover:text-ink">
          Send now
        </button>
      </div>
      {log.length === 0 ? (
        <p className="text-ink/60">Each view is sent when you swipe away, in batches every 5 seconds.</p>
      ) : (
        <ul className="space-y-1.5">
          {log.slice(0, 3).map((e, i) => (
            <li key={`${e.activity_id}-${i}`} className="leading-4">
              <span className="block truncate">{e.label}</span>
              <span className="block text-[12px] text-ink/60">
                {secs(e.watched_ms)} watched · {e.completions} finished · {e.rewatches} again · <span className={e.status === "sent" ? "text-ink" : ""}>{e.status}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.04em] text-ink/55">{children}</p>;
}
