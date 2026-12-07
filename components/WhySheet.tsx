"use client";

// "Why you're seeing this": tap the reason on a video and it opens into the
// signals the For You score weighs for that video, strongest first, in plain
// words. Every number is the video's own, from GET /api/for-you; the weights
// are the ones Stream ranks with (lib/score-weights.ts).
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  RiArrowRightSLine,
  RiChat3Line,
  RiCloseLine,
  RiHashtag,
  RiPlayCircleLine,
  RiSparklingLine,
  RiThumbDownLine,
  RiThumbUpLine,
  RiUserFollowLine,
} from "@remixicon/react";
import type { ActivityResponse } from "@stream-io/feeds-react-sdk";
import { signals, useForYouData } from "@/lib/for-you-store";
import { useEscape } from "@/lib/use-escape";

const ICONS: Record<string, React.ReactNode> = {
  follow: <RiUserFollowLine size={18} aria-hidden />,
  interest: <RiHashtag size={18} aria-hidden />,
  watch: <RiPlayCircleLine size={18} aria-hidden />,
  engagement: <RiChat3Line size={18} aria-hidden />,
  preference: <RiThumbUpLine size={18} aria-hidden />,
};

export function WhySheet({
  post,
  onClose,
  onFeedback,
  onOpenPage,
}: {
  post: ActivityResponse | null;
  onClose: () => void;
  onFeedback: (post: ActivityResponse, kind: "show_more" | "show_less") => void;
  onOpenPage: () => void;
}) {
  useEscape(!!post, onClose);
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>{post && <Sheet key={post.id} post={post} onClose={onClose} onFeedback={onFeedback} onOpenPage={onOpenPage} />}</AnimatePresence>,
    document.getElementById("app-frame") ?? document.body,
  );
}

function Sheet({
  post,
  onClose,
  onFeedback,
  onOpenPage,
}: {
  post: ActivityResponse;
  onClose: () => void;
  onFeedback: (post: ActivityResponse, kind: "show_more" | "show_less") => void;
  onOpenPage: () => void;
}) {
  const data = useForYouData();
  const index = data?.posts.findIndex((p) => p.id === post.id) ?? -1;
  const ranked = index === -1 ? undefined : data!.posts[index];
  const list = ranked && data ? signals(ranked, data.interests) : [];
  const max = Math.max(0.01, ...list.map((s) => Math.abs(s.points ?? 0)));
  const poster = post.attachments[0]?.image_url;

  return (
    <motion.div className="fixed inset-0 z-[60] mx-auto w-full max-w-[440px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/45" />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label="Why you're seeing this"
        // Grows out of the reason on the video (bottom left), not just up from the edge.
        style={{ transformOrigin: "16px 100%" }}
        initial={{ y: 40, scale: 0.92, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 60, scale: 0.96, opacity: 0, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
        transition={{ type: "spring", stiffness: 420, damping: 36 }}
        className="absolute inset-x-0 bottom-0 rounded-t-[28px] border-t border-white/[0.08] bg-[#161618] px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-2.5 text-white"
      >
        <div aria-hidden className="mx-auto mb-4 h-[5px] w-9 rounded-full bg-white/20" />
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {poster && <img src={poster} alt="" className="h-[54px] w-10 shrink-0 rounded-lg object-cover" />}
          <div className="min-w-0 flex-1">
            <h2 className="text-[19px] font-semibold leading-6 tracking-[-0.01em]">Why you&apos;re seeing this</h2>
            <p className="text-[13px] text-white/60">{ranked ? `#${index + 1} of ${data!.posts.length} in your For You` : post.text}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10">
            <RiCloseLine size={20} aria-hidden />
          </button>
        </div>

        {ranked?.why && (
          <p className="mt-4 inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-1 text-[12.5px] text-white/85">
            <RiSparklingLine size={14} aria-hidden className="shrink-0" />
            <span className="truncate">Stream&apos;s reason: {ranked.why}</span>
          </p>
        )}

        <p className="mb-1.5 mt-5 text-[11.5px] font-medium uppercase tracking-[0.06em] text-white/50">What the score weighs</p>
        {list.length === 0 ? (
          <p className="py-3 text-[14px] text-white/60">Loading this video&apos;s numbers…</p>
        ) : (
          <ul>
            {list.map((s, i) => (
              <motion.li
                key={s.key}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 34, delay: 0.06 + i * 0.045 }}
                className="flex items-center gap-3 py-2"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white/[0.07] text-white/85">{ICONS[s.key]}</span>
                <span className="min-w-0 flex-1 leading-[19px]">
                  <span className="block truncate text-[14.5px]">{s.title}</span>
                  <span className="block truncate text-[12px] text-white/55">{s.detail}</span>
                </span>
                {s.boost ? (
                  <span className="shrink-0 rounded-full bg-white/[0.08] px-2 py-0.5 text-[11.5px] tabular-nums text-white/75">{s.boost}</span>
                ) : (
                  <span aria-hidden className="relative h-[5px] w-16 shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
                    <motion.span
                      className={`absolute inset-y-0 left-0 rounded-full ${(s.points ?? 0) < 0 ? "bg-white/35" : "bg-white"}`}
                      initial={{ width: 0 }}
                      animate={{ width: `${(100 * Math.abs(s.points ?? 0)) / max}%` }}
                      transition={{ type: "spring", stiffness: 160, damping: 26, delay: 0.12 + i * 0.045 }}
                    />
                  </span>
                )}
              </motion.li>
            ))}
          </ul>
        )}
        {data && !data.ranking.on && (
          <p className="mt-2 text-[12px] leading-4 text-white/45">Ranking isn&apos;t on for this demo&apos;s Stream organization yet, so For You shows the newest first. These are the signals it ranks with once it is.</p>
        )}

        <div className="mt-5 flex gap-2.5">
          <button type="button" onClick={() => onFeedback(post, "show_more")} className="flex h-[46px] flex-1 items-center justify-center gap-1.5 rounded-full bg-white text-[14.5px] font-medium text-black transition active:scale-[0.97]">
            <RiThumbUpLine size={17} aria-hidden />
            More like this
          </button>
          <button type="button" onClick={() => onFeedback(post, "show_less")} className="flex h-[46px] flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.09] text-[14.5px] font-medium transition active:scale-[0.97]">
            <RiThumbDownLine size={17} aria-hidden />
            Less like this
          </button>
        </div>
        <button type="button" onClick={onOpenPage} className="mx-auto mt-3 flex items-center gap-0.5 rounded-full px-3 py-1.5 text-[13px] text-white/60 hover:text-white">
          How your For You works
          <RiArrowRightSLine size={16} aria-hidden />
        </button>
      </motion.section>
    </motion.div>
  );
}
