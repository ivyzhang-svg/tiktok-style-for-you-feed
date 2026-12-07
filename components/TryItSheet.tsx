"use client";

// The demo's controls: each action asks our server to have demo friends act
// through Stream, and the result arrives in the app over WebSocket.
//
// The button is styled and labeled as a demo control (not glass like the app's
// own UI), so it doesn't read as a feature of the app itself.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { startOver } from "@/lib/start-over";
import { ThemeSwitch } from "./ThemeSwitch";
import { REPO_URL } from "@/lib/links";
import { useCurrentVideo, type Current } from "@/lib/for-you-store";
import { RiArrowRightUpLine, RiArrowDownLine, RiArrowUpLine, RiChat3Line, RiGithubFill, RiHeart3Line, RiImageLine, RiArrowRightLine, RiFlaskLine, RiRestartLine, RiUserAddLine } from "@remixicon/react";

// "binge" and "skip" act on the video on screen, so cause and effect are in one
// place. "likes", "follow" and "comment" are demo friends acting on your photos:
// Stream creates the notifications, and they arrive in the Inbox over WebSocket.
const ACTIONS = [
  { action: "binge", label: "Make this video blow up", hint: "30 viewers watch it twice, 10 like it", Icon: RiArrowUpLine, onVideo: true },
  { action: "skip", label: "Everyone skips this one", hint: "30 viewers swipe away after a second", Icon: RiArrowDownLine, onVideo: true },
  { action: "likes", label: "Get 5 likes", hint: "They group into one notification", Icon: RiHeart3Line, onVideo: false },
  { action: "follow", label: "Get a new follower", hint: "Shows up in your Inbox", Icon: RiUserAddLine, onVideo: false },
  { action: "comment", label: "Get a comment", hint: "Reply right from the Inbox", Icon: RiChat3Line, onVideo: false },
  { action: "post", label: "A friend posts", hint: "Arrives in Home while you scroll", Icon: RiImageLine, onVideo: false },
] as const;

/** Where each action's result shows up. */
export type DemoView = "foryou" | "feed" | "inbox";

const HINT_KEY = "still:try-it-hint-dismissed";

type Sent = { text: string; error?: boolean; view?: DemoView };

/** The demo actions' state: what's running, and the last result. */
export function useDemoActions() {
  const [busy, setBusy] = useState<string>();
  const [sent, setSent] = useState<Sent>();

  async function simulate(action: string, video?: Current | null) {
    setBusy(action);
    setSent(undefined);
    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, activity_id: video?.id, duration: video?.duration }),
      });
      const data = await res.json();
      setSent(res.ok ? { text: data.message, view: data.view ?? "feed" } : { text: data.error, error: true });
      if (res.ok && data.moved) {
        // What happened to which video, for the "Moved up" tag on it.
        window.dispatchEvent(new CustomEvent("foryou:moved", { detail: data.moved }));
        // Stream ranks the feed when it's read, so read it again to see the new
        // order. (Only when Stream ranks it; the server says so.)
        window.dispatchEvent(new Event(data.refresh ? "foryou:refresh" : "foryou:changed"));
      }
    } catch {
      setSent({ text: "Network error", error: true });
    } finally {
      setBusy(undefined);
    }
  }

  async function reset() {
    setBusy("reset");
    await startOver();
  }

  return { busy, sent, simulate, reset };
}

/** The actions, the result row, Appearance, and Start over. */
export function DemoActionList({
  demo,
  onSee,
}: {
  demo: ReturnType<typeof useDemoActions>;
  onSee?: (view: DemoView) => void;
}) {
  const { busy, sent, simulate, reset } = demo;
  const video = useCurrentVideo();
  return (
    <>
      {ACTIONS.map(({ action, label, hint, Icon, onVideo }) => (
        <button
          key={action}
          type="button"
          disabled={!!busy || (onVideo && !video)}
          title={onVideo && video ? `On “${video.label}”` : undefined}
          onClick={() => simulate(action, onVideo ? video : undefined)}
          className="flex w-full items-center gap-3 rounded-[18px] px-3 py-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-ink/[0.05] active:scale-[0.98] disabled:opacity-50"
        >
          <span className="glass-active grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink">
            <Icon size={18} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] leading-5">{busy === action ? "Sending…" : label}</span>
            <span className="block text-[12px] leading-4 text-ink/65">
              {onVideo && !video ? "Open For You first" : hint}
              {onVideo && video && <span className="block truncate text-ink/50">On “{video.label}”</span>}
            </span>
          </span>
        </button>
      ))}

      {/* Result: what happened, and where to look */}
      <AnimatePresence initial={false}>
        {sent && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div
              aria-live="polite"
              className={`mx-1 mt-1 flex items-center justify-between gap-2 rounded-[16px] px-3 py-2.5 text-[13px] ${
                sent.error ? "bg-error-bg text-error" : "bg-panel/70 text-ink"
              }`}
            >
              <span className="min-w-0">{sent.text}</span>
              {!sent.error && onSee && sent.view && (
                <button
                  type="button"
                  onClick={() => {
                    // A video action: also switch to the For You tab, where the new order shows.
                    if (sent.view === "foryou") window.dispatchEvent(new Event("foryou:show"));
                    onSee(sent.view!);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 font-medium"
                >
                  See it <RiArrowRightLine size={14} aria-hidden />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mx-3 mb-1 mt-2 h-px bg-line" />
      {/* Where a developer goes next: the README, setup and the code. */}
      <a
        href={REPO_URL}
        target="_blank"
        rel="noreferrer"
        className="flex w-full items-center gap-3 rounded-[18px] px-3 py-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-ink/[0.05] active:scale-[0.98]"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-paper">
          <RiGithubFill size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-5">View the code on GitHub</span>
          <span className="block text-[12px] leading-4 text-ink/65">README, setup and copy-paste snippets</span>
        </span>
        <RiArrowRightUpLine size={16} aria-hidden className="shrink-0 text-ink/50" />
      </a>
      <div className="px-3 pb-1 pt-2">
        <span className="block pb-1.5 text-[13px] text-ink/65">Appearance</span>
        <ThemeSwitch id="panel" className="w-full" />
      </div>
      <div className="flex items-center justify-between px-3 py-2">
        <button
          type="button"
          disabled={!!busy}
          onClick={reset}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink/65 transition hover:text-ink"
        >
          <RiRestartLine size={15} aria-hidden />
          {busy === "reset" ? "Starting over…" : "Start over"}
        </button>
        <a
          href="https://getstream.io/activity-feeds/docs/react/for-you-feed-recipe/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[12px] text-ink/65 transition hover:text-ink"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/stream-mark-black.svg" alt="" className="invert-in-dark h-2.5 w-auto" />
          Stream Feeds
        </a>
      </div>
    </>
  );
}

/** The floating "Demo" button and the card it opens. */
export function TryItButton({ current, onSee }: { current?: DemoView | string; onSee?: (view: DemoView) => void }) {
  const [open, setOpen] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const demo = useDemoActions();
  const root = useRef<HTMLDivElement>(null);

  // First visit: point at the button once, until the visitor uses it.
  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(HINT_KEY) === "1";
    } catch {}
    if (dismissed) return;
    const t = setTimeout(() => setShowHint(true), 1200);
    return () => clearTimeout(t);
  }, []);

  // It sits where toasts and the "Saved" bar appear, so it goes away on the
  // first tap, when one of those appears, or after a few seconds. It comes back
  // next visit until the Demo button is used.
  useEffect(() => {
    if (!showHint) return;
    const hide = () => setShowHint(false);
    const t = setTimeout(hide, 8000);
    window.addEventListener("overlay", hide);
    window.addEventListener("pointerdown", hide);
    return () => {
      clearTimeout(t);
      window.removeEventListener("overlay", hide);
      window.removeEventListener("pointerdown", hide);
    };
  }, [showHint]);

  function dismissHint() {
    setShowHint(false);
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {}
  }

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="pointer-events-auto relative">
      <AnimatePresence>
        {showHint && !open && (
          // A label, not a button: it sits over the video's Send and More
          // buttons, so taps go through it to them.
          <motion.div
            role="note"
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            style={{ transformOrigin: "bottom right" }}
            className="glass glass-panel pointer-events-none absolute bottom-[52px] right-0 w-[208px] rounded-[20px] px-4 py-3 text-left"
          >
            <span className="block text-[14px] font-medium leading-5">Demo controls</span>
            <span className="mt-0.5 block text-[12px] leading-4 text-ink/65">
              Make the video on screen blow up, or have everyone skip it, and see Stream re-rank your feed.
            </span>
            {/* small tail pointing at the button */}
            <span aria-hidden className="absolute -bottom-1.5 right-8 h-3 w-3 rotate-45 bg-panel" />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Demo controls"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 6 }}
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
            style={{ transformOrigin: "bottom right" }}
            // On short phones the card scrolls instead of running off the top.
            className="glass glass-panel no-scrollbar absolute bottom-[52px] right-0 max-h-[calc(100dvh-200px)] w-[284px] overflow-y-auto overscroll-contain rounded-[26px] p-2"
          >
            <div className="px-3 pb-2 pt-2.5">
              <p className="flex items-center gap-2 text-[15px] font-medium leading-5">
                Demo controls
                <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] font-medium text-muted">Not part of the app</span>
              </p>
              <p className="mt-1 text-[13px] leading-[18px] text-ink/65">
                Act on the video on screen and see For You re-rank, or have friends like, follow and comment for your Inbox.
              </p>
            </div>

            <DemoActionList
              demo={demo}
              onSee={
                onSee &&
                ((view) => {
                  setOpen(false);
                  if (view !== current) onSee(view);
                })
              }
            />
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => {
          dismissHint();
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        aria-label="Demo controls"
        // A demo control, not app UI: dashed grey outline instead of the app's glass.
        className={`flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-ink/30 pl-3 pr-3.5 text-[14px] font-medium text-ink shadow-[0_6px_20px_rgba(0,0,0,0.10)] transition-[background-color,transform] duration-150 active:scale-95 ${
          open ? "bg-demo-active" : "bg-demo"
        }`}
      >
        <RiFlaskLine size={17} aria-hidden />
        Demo
      </button>
    </div>
  );
}
