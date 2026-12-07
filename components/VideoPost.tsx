"use client";

// One full-screen video in the For You feed, and the hook that measures how
// it's watched. Stream doesn't see the video player: the app measures, and
// /api/watch stores the numbers on the video in Stream, where the ranking
// reads them.
//
// Per view (from when the video is on screen until it leaves):
//   dwell_ms     time on screen
//   watched_ms   time actually playing while on screen (seeks don't count)
//   completions  times it reached the end
//   rewatches    times it started again after reaching the end
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { ActivityResponse } from "@stream-io/feeds-react-sdk";
import { RiHeart3Fill, RiPlayFill } from "@remixicon/react";
import { setLive, trackView } from "@/lib/watch-queue";
import { setCurrent } from "@/lib/for-you-store";

export function useWatchTracking(activityId: string, label: string, root: React.RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  const userPausedRef = useRef(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let onScreen = false; // at least 60% visible
    let inViewSince: number | null = null;
    let watchedMs = 0;
    let completions = 0;
    let rewatches = 0;
    let lastTime = 0;
    let completedThisPass = false;

    const snapshot = () => ({
      activity_id: activityId,
      dwell_ms: inViewSince === null ? 0 : Math.round(performance.now() - inViewSince),
      watched_ms: Math.round(watchedMs),
      completions,
      rewatches,
    });

    // One summary per view, sent when the video leaves the screen.
    const endView = () => {
      if (inViewSince === null) return;
      trackView(snapshot(), label);
      setLive(null);
      inViewSince = null;
      watchedMs = completions = rewatches = 0;
      completedThisPass = false;
    };

    const onTimeUpdate = () => {
      const t = video.currentTime;
      const step = t - lastTime;
      const d = video.duration || 0;
      if (inViewSince !== null && step > 0 && step < 1.5) watchedMs += step * 1000; // playback, not a seek
      if (!completedThisPass && d && t >= d * 0.95) {
        completedThisPass = true;
        completions++;
      }
      if (step < -1 && t < 1) {
        // Looped back to the start. Short clips can loop between two
        // `timeupdate`s, so count the finished pass here if we missed it.
        if (!completedThisPass && d && lastTime >= d * 0.8) completions++;
        if (inViewSince !== null) rewatches++;
        completedThisPass = false;
      }
      lastTime = t;
      if (inViewSince !== null) setLive({ ...snapshot(), label, playing: !video.paused });
    };

    // A view starts when the video is on screen and the page is visible.
    const startView = () => {
      if (!onScreen || document.visibilityState !== "visible") return;
      if (inViewSince === null) {
        inViewSince = performance.now();
        video.currentTime = 0; // each view starts from the top, like TikTok
        lastTime = 0;
      }
      userPausedRef.current = false;
      setPaused(false);
      setCurrent({ id: activityId, label, duration: video.duration || 0 });
      video.play().catch(() => {});
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.intersectionRatio >= 0.6;
        if (onScreen) startView();
        else {
          video.pause();
          endView();
        }
      },
      { root: root.current, threshold: [0, 0.6] },
    );
    // Leaving the app ends the view; coming back starts a new one.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        video.pause();
        endView();
      } else startView();
    };
    // If the first play() came before the video could play, try again.
    const onReady = () => {
      if (inViewSince === null) return;
      setCurrent({ id: activityId, label, duration: video.duration || 0 });
      if (video.paused && !userPausedRef.current) video.play().catch(() => {});
    };

    io.observe(video);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("canplay", onReady);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      endView();
      io.disconnect();
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("canplay", onReady);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activityId, label, root]);

  function togglePause() {
    const video = ref.current;
    if (!video) return;
    userPausedRef.current = !video.paused;
    if (video.paused) {
      video.play().catch(() => {});
      setPaused(false);
    } else {
      video.pause();
      setPaused(true);
    }
  }

  return { ref, paused, togglePause };
}

/**
 * A thin bar showing how far into the clip you are. Updated every frame, without
 * re-rendering, and only while this video plays (the others are paused).
 */
function Progress({ video }: { video: React.RefObject<HTMLVideoElement | null> }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let frame = 0;
    const draw = () => {
      if (bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
    };
    const tick = () => {
      draw();
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      draw();
    };
    v.addEventListener("play", start);
    v.addEventListener("pause", stop);
    v.addEventListener("seeked", draw);
    if (!v.paused) start();
    return () => {
      stop();
      v.removeEventListener("play", start);
      v.removeEventListener("pause", stop);
      v.removeEventListener("seeked", draw);
    };
  }, [video]);
  return (
    <div aria-hidden className="fy-progress pointer-events-none absolute inset-x-3 h-[2px] overflow-hidden rounded-full bg-white/25">
      <div ref={bar} className="h-full w-full origin-left scale-x-0 rounded-full bg-white/90" />
    </div>
  );
}

const DOUBLE_TAP_MS = 280;

export function VideoPost({
  activity,
  root,
  onDoubleTap,
  onLongPress,
}: {
  activity: ActivityResponse;
  root: React.RefObject<HTMLElement | null>;
  onDoubleTap: () => void;
  onLongPress?: () => void;
}) {
  const media = activity.attachments[0];
  const { ref, paused, togglePause } = useWatchTracking(activity.id, activity.text ?? "Video", root);
  const lastTap = useRef(0);
  const singleTap = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [hearts, setHearts] = useState<Array<{ id: number; x: number; y: number }>>([]);
  useEffect(() => () => clearTimeout(singleTap.current), []);

  // Hold still for half a second: the long-press menu. Moving (a scroll) cancels it,
  // and the tap that ends a long-press doesn't also pause the video.
  const press = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const pressed = useRef(false);
  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.t);
    press.current = null;
  };
  const fire = () => {
    cancelPress();
    pressed.current = true;
    navigator.vibrate?.(10);
    onLongPress?.();
  };

  // One tap pauses (after a short wait, in case a second tap follows); two taps like.
  function onClick(e: React.MouseEvent<HTMLButtonElement>) {
    if (pressed.current) {
      pressed.current = false;
      return;
    }
    const now = performance.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      clearTimeout(singleTap.current);
      lastTap.current = 0;
      const box = e.currentTarget.getBoundingClientRect();
      const x = e.detail === 0 ? box.width / 2 : e.clientX - box.left; // keyboard: centre
      const y = e.detail === 0 ? box.height / 2 : e.clientY - box.top;
      const id = now;
      setHearts((h) => [...h, { id, x, y }]);
      setTimeout(() => setHearts((h) => h.filter((p) => p.id !== id)), 900);
      onDoubleTap();
      return;
    }
    lastTap.current = now;
    singleTap.current = setTimeout(togglePause, DOUBLE_TAP_MS);
  }

  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={(e) => {
        pressed.current = false;
        if (!onLongPress || e.button !== 0) return;
        press.current = { t: setTimeout(fire, 500), x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10 && cancelPress()}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => {
        if (!onLongPress) return;
        e.preventDefault();
        if (!pressed.current) fire();
      }}
      aria-label={paused ? "Play video (double-tap to like)" : "Pause video (double-tap to like)"}
      className="absolute inset-0 block h-full w-full touch-manipulation select-none bg-black [-webkit-touch-callout:none]"
    >
      <video
        ref={ref}
        src={media?.asset_url}
        poster={media?.image_url}
        muted
        loop
        playsInline
        preload="auto"
        className="h-full w-full object-cover"
      />
      {paused && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm">
            <RiPlayFill size={34} aria-hidden />
          </span>
        </span>
      )}
      <AnimatePresence>
        {hearts.map((h) => (
          <motion.span
            key={h.id}
            aria-hidden
            className="pointer-events-none absolute text-signal drop-shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
            style={{ left: h.x - 48, top: h.y - 48 }}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: [0.4, 1.15, 1], opacity: [0, 1, 1], y: [0, 0, -6] }}
            exit={{ scale: 1.25, opacity: 0, y: -40, transition: { duration: 0.3, ease: "easeOut" } }}
            transition={{ duration: 0.45, times: [0, 0.55, 1], ease: "easeOut" }}
          >
            <RiHeart3Fill size={96} />
          </motion.span>
        ))}
      </AnimatePresence>
      <Progress video={ref} />
    </button>
  );
}
