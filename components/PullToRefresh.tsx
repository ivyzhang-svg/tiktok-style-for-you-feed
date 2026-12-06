"use client";

// Pull to refresh: drag down from the top of the list and let go. It reloads
// the feed from Stream with the same `getOrCreate` call that first loaded it.
// (New items arrive on their own over WebSocket; this is for when you want
// to be sure.) Touch only, like the phones it imitates.
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { RiLoader4Line } from "@remixicon/react";
import { scroller, scrollTop } from "@/lib/scroll";

const TRIGGER = 64; // how far to pull, in px, before letting go refreshes
const HOLD = 48; // the indicator's height while refreshing

export function PullToRefresh({ onRefresh }: { onRefresh: () => Promise<unknown> }) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const target = scroller();
    let startY: number | null = null;
    let distance = 0;
    let busy = false;
    const onStart = (e: Event) => {
      if (!busy && scrollTop() <= 0) startY = (e as TouchEvent).touches[0].clientY;
    };
    const onMove = (e: Event) => {
      if (startY === null) return;
      const dy = (e as TouchEvent).touches[0].clientY - startY;
      // iOS-style rubber band: follows less the further you pull, never a hard stop.
      distance = dy > 0 ? rubberband(dy, window.innerHeight) : 0;
      setPull(distance);
    };
    const onEnd = async () => {
      if (startY === null) return;
      startY = null;
      if (distance < TRIGGER) return setPull(0);
      busy = true;
      setRefreshing(true);
      setPull(HOLD);
      try {
        await Promise.all([refresh.current(), new Promise((r) => setTimeout(r, 500))]);
      } catch (err) {
        console.error(err);
      } finally {
        busy = false;
        distance = 0;
        setRefreshing(false);
        setPull(0);
      }
    };
    target.addEventListener("touchstart", onStart, { passive: true });
    target.addEventListener("touchmove", onMove, { passive: true });
    target.addEventListener("touchend", onEnd);
    return () => {
      target.removeEventListener("touchstart", onStart);
      target.removeEventListener("touchmove", onMove);
      target.removeEventListener("touchend", onEnd);
    };
  }, []);

  const ready = pull >= TRIGGER || refreshing;
  return (
    <motion.div
      aria-live="polite"
      animate={{ height: pull }}
      transition={startedSpring(pull)}
      className="grid place-items-center overflow-hidden"
    >
      {pull > 8 && (
        <span className={`grid h-8 w-8 place-items-center rounded-full ${ready ? "text-ink" : "text-muted"}`}>
          <RiLoader4Line
            size={20}
            aria-label={refreshing ? "Refreshing" : undefined}
            className={refreshing ? "animate-spin" : ""}
            style={refreshing ? undefined : { transform: `rotate(${pull * 4}deg)`, opacity: Math.min(1, pull / TRIGGER) }}
          />
        </span>
      )}
    </motion.div>
  );
}

/** Follow the finger exactly while pulling; spring back when it lets go. */
function startedSpring(pull: number) {
  return pull === 0 || pull === HOLD ? { type: "spring" as const, stiffness: 420, damping: 36 } : { duration: 0 };
}

/** Apple's rubber-band curve: progressive resistance instead of a wall. */
function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
