"use client";

// A post's photo or video, read from its Stream attachment.
//
// Videos play by themselves: muted and looping, whenever at least half of the
// video is on screen, pausing again when you scroll past (the way social feeds
// do it). Tap to pause or play; a double-tap still likes the post.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { ActivityResponse } from "@stream-io/feeds-react-sdk";
import { RiPlayFill } from "@remixicon/react";
import { FadeImage } from "./FadeImage";

/** The first attachment as media: a poster image, plus a video URL for videos. */
export function mediaOf(post: ActivityResponse) {
  const a = post.attachments?.[0];
  return { poster: a?.image_url, video: a?.type === "video" ? a.asset_url : undefined };
}

export function PostMedia({
  post,
  className = "",
  style,
}: {
  post: ActivityResponse;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { poster, video } = mediaOf(post);
  if (video) return <AutoplayVideo src={video} poster={poster} label={post.text ?? "Video"} className={className} style={style} />;
  if (!poster) return null;
  return <FadeImage src={poster} alt={post.text ?? ""} className={className} style={style} />;
}

function AutoplayVideo({
  src,
  poster,
  label,
  className,
  style,
}: {
  src: string;
  poster?: string;
  label: string;
  className: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useAutoplay(ref, !userPaused);

  useEffect(() => () => clearTimeout(tapTimer.current), []);

  // Tap to pause or play. A single tap waits a moment, so a double-tap
  // (which likes the post) doesn't also pause the video.
  function onTap(e: React.MouseEvent) {
    if (e.detail > 1) {
      clearTimeout(tapTimer.current);
      return;
    }
    tapTimer.current = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      if (el.paused) {
        setUserPaused(false);
        el.play().catch(() => {});
      } else {
        setUserPaused(true);
        el.pause();
      }
    }, 240);
  }

  return (
    <div className="relative cursor-pointer" onClick={onTap}>
      <video
        ref={ref}
        src={src}
        poster={poster}
        muted
        autoPlay
        loop
        playsInline
        preload="auto"
        aria-label={label}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className={`bg-backdrop ${className}`}
        style={style}
      />
      {/* Screen readers and keyboards get a real button. */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          const el = ref.current;
          if (!el) return;
          if (el.paused) {
            setUserPaused(false);
            el.play().catch(() => {});
          } else {
            setUserPaused(true);
            el.pause();
          }
        }}
        aria-label={playing ? "Pause video" : "Play video"}
        className="sr-only focus:not-sr-only focus:absolute focus:right-3 focus:top-3 focus:rounded-full focus:bg-white/80 focus:px-3 focus:py-1 focus:text-sm"
      >
        {playing ? "Pause" : "Play"}
      </button>

      {/* After you tap to pause, a play icon sits in the middle. */}
      <AnimatePresence>
        {!playing && userPaused && (
          <motion.span
            key="paused"
            aria-hidden
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1 }}
            transition={{ duration: 0.18 }}
            className="glass pointer-events-none absolute left-1/2 top-1/2 -ml-7 -mt-7 grid h-14 w-14 place-items-center rounded-full text-ink"
          >
            <RiPlayFill size={26} />
          </motion.span>
        )}
      </AnimatePresence>

    </div>
  );
}

/**
 * Plays a muted video while at least half of it is on screen and pauses it
 * when it scrolls away. Browsers (iOS Safari included) allow this without a
 * tap as long as the video is muted and inline.
 */
function useAutoplay(ref: React.RefObject<HTMLVideoElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    el.muted = true;
    el.setAttribute("muted", ""); // iOS checks the attribute, not just the property
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= 0.5) el.play().catch(() => {});
        else el.pause();
      },
      { threshold: [0, 0.5, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, enabled]);
}

/** A small looping video for grid tiles: plays while on screen, no controls. */
export function AutoplayTile({ src, poster, className = "" }: { src: string; poster?: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useAutoplay(ref, true);
  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      muted
      autoPlay
      loop
      playsInline
      preload="auto"
      aria-hidden
      className={`bg-backdrop ${className}`}
    />
  );
}
