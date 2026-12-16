"use client";

// The For You tab: the visitor's `foryou:<id>` feed, one full-screen video at
// a time, swiped vertically (CSS scroll snapping, no gesture library).
//
// Stream ranks the feed when it's read. What the ranking uses:
//   likes and comments       → reactions and comments, as usual
//   watch time, completions  → each video's `custom.watch`, kept by /api/watch
//   and rewatches              from what VideoPost measures
//   your interests           → `interest_score`; finishing a video adds to them
//   "Show more / less"       → `activityFeedback` → `preference_score`
//   "Not interested"         → `activityFeedback({ hide: true })`
// The order is fixed while you swipe. Refresh (or the Demo controls) reads
// the feed again, and Stream ranks it again; a video that moved up gets a tag
// saying so. "Following" shows only creators you follow, and "Friends" only
// videos your friends liked, both from the same feed.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { type ActivityResponse, type Feed, useFeedActivities, useFeedsClient } from "@stream-io/feeds-react-sdk";
import {
  RiArrowRightSLine,
  RiArrowUpLine,
  RiBookmarkFill,
  RiBookmarkLine,
  RiChat3Fill,
  RiSendPlaneFill,
  RiSparklingLine,
  RiCloseLine,
  RiEqualizer2Line,
  RiEyeOffLine,
  RiQuestionLine,
  RiHeart3Fill,
  RiMoreFill,
  RiRefreshLine,
  RiThumbDownLine,
  RiThumbUpLine,
} from "@remixicon/react";
import { startWatchQueue } from "@/lib/watch-queue";
import { loadForYou, useForYouData, setLiveCounts } from "@/lib/for-you-store";
import { Avatar } from "./Avatar";
import { PlayerOutline } from "./LoadingSkeleton";
import { useEscape } from "@/lib/use-escape";
import { PostPage } from "./PostPage";
import { VideoPost } from "./VideoPost";
import { SendSheet } from "./SendSheet";
import { CollectionsSheet, SavedBar } from "./SaveToCollection";
import { toast } from "./Toast";
import { save, unsave } from "@/lib/saves";
import { noteLearned, type Learned } from "@/lib/watch-queue";
import { WhySheet } from "./WhySheet";
import { YourForYou, movement } from "./YourForYou";

type Tab = "friends" | "following" | "foryou";

/** "Liked by @kai.disposable and 1 other friend", from real likes. */
function likedBy(names: string[]) {
  if (names.length === 0) return null;
  const rest = names.length - 1;
  return `Liked by @${names[0]}${rest ? ` and ${rest} other friend${rest > 1 ? "s" : ""}` : ""}`;
}

/** The tab and video you were on, kept when you leave For You for another screen. */
const last: { tab: Tab; id?: string } = { tab: "foryou" };

export function ForYouView({ feed }: { feed: Feed }) {
  const client = useFeedsClient();
  const { activities = [], has_next_page, is_loading, loadNextPage } = useFeedActivities(feed) ?? {};
  const scroller = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // "Not interested": the video shrinks away first, then the next one takes its place.
  const [leaving, setLeaving] = useState<string | null>(null);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<ActivityResponse | null>(null);
  const [sendFor, setSendFor] = useState<ActivityResponse | null>(null);
  const [savedBar, setSavedBar] = useState<ActivityResponse | null>(null);
  const [collectionFor, setCollectionFor] = useState<ActivityResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [whyFor, setWhyFor] = useState<ActivityResponse | null>(null);
  const [pageOpen, setPageOpen] = useState(false);
  const [learned, setLearned] = useState<Learned | null>(null);
  const [tab, setTab] = useState<Tab>(() => last.tab);
  // Videos that moved up on the last refresh: from and to (1-based), and why, if a Demo control did it.
  const [movedUp, setMovedUp] = useState<Record<string, { from: number; to: number; cause?: string }>>({});
  const causes = useRef<Record<string, string>>({});
  const ranked = useForYouData();
  const info = new Map(ranked?.posts.map((p) => [p.id, p]));
  const inTab = (id: string) =>
    tab === "foryou" || (tab === "following" ? info.get(id)?.followed : (info.get(id)?.friends_liked.length ?? 0) > 0);
  const visible = activities.filter((a) => !hidden.has(a.id) && inTab(a.id));

  // Why each video is here, and who you follow, come from GET /api/for-you.
  useEffect(() => {
    loadForYou();
  }, []);
  useEffect(() => {
    const onMoved = (e: Event) => {
      const { id, cause } = (e as CustomEvent<{ id: string; cause: string }>).detail;
      causes.current[id] = cause;
    };
    window.addEventListener("foryou:moved", onMoved);
    return () => window.removeEventListener("foryou:moved", onMoved);
  }, []);

  // Finishing a video raised some interests in Stream: say what it learned.
  useEffect(() => {
    const onLearned = (e: Event) => {
      const entry = (e as CustomEvent<Learned>).detail;
      if (entry.changes?.length) setLearned(entry);
    };
    window.addEventListener("foryou:learned", onLearned);
    return () => window.removeEventListener("foryou:learned", onLearned);
  }, []);

  useEffect(() => {
    if (!learned) return;
    const t = setTimeout(() => setLearned(null), 3600);
    return () => clearTimeout(t);
  }, [learned]);

  // Send watch summaries to /api/watch while this tab is open.
  useEffect(() => startWatchQueue(), []);

  // First page; later pages load as you near the end. Full-screen posts fill
  // one screen each, so 10 is plenty.
  useEffect(() => {
    feed.getOrCreate({ limit: 10, watch: true }).catch(console.error);
  }, [feed]);

  // Read the feed again, so Stream ranks it again (the refresh button and the Demo controls).
  async function refresh() {
    setRefreshing(true);
    const before = visibleRef.current;
    try {
      const { activities: after } = await feed.getOrCreate({ limit: 10, watch: true });
      // Which videos Stream moved up since the last read.
      const up: typeof movedUp = {};
      after.forEach((a, i) => {
        const was = before.indexOf(a.id);
        if (was > i) up[a.id] = { from: was + 1, to: i + 1, cause: causes.current[a.id] };
      });
      setMovedUp(up);
      causes.current = {};
      setHidden(new Set());
      scroller.current?.scrollTo({ top: 0 });
      window.dispatchEvent(new Event("foryou:changed"));
    } catch (err) {
      console.error(err);
    } finally {
      setRefreshing(false);
    }
  }
  const refreshRef = useRef(refresh);
  const visibleRef = useRef<string[]>([]);
  useEffect(() => {
    refreshRef.current = refresh;
    visibleRef.current = activities.filter((a) => !hidden.has(a.id)).map((a) => a.id);
  });
  useEffect(() => {
    const onRefresh = () => refreshRef.current();
    window.addEventListener("foryou:refresh", onRefresh);
    return () => window.removeEventListener("foryou:refresh", onRefresh);
  }, []);
  // "See it" in the Demo controls: show the For You tab from the top.
  useEffect(() => {
    const onShow = () => {
      setTab("foryou");
      scroller.current?.scrollTo({ top: 0 });
    };
    window.addEventListener("foryou:show", onShow);
    return () => window.removeEventListener("foryou:show", onShow);
  }, []);

  // Desktop: one video per mouse-wheel flick or arrow key. (Touch swipes and
  // trackpads already snap one video at a time with CSS scroll snapping.)
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let lockedUntil = 0;
    const step = (dir: 1 | -1) => {
      lockedUntil = performance.now() + 550;
      el.scrollBy({ top: dir * el.clientHeight, behavior: "smooth" });
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      if (performance.now() > lockedUntil) step(e.deltaY > 0 ? 1 : -1);
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      const dir = e.key === "ArrowDown" || e.key === "PageDown" ? 1 : e.key === "ArrowUp" || e.key === "PageUp" ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      step(dir);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    last.tab = tab;
  }, [tab]);

  // Leaving For You: remember the video on screen.
  const shown = useRef(visible);
  useEffect(() => {
    shown.current = visible;
  });
  // (A layout effect: its cleanup runs while the list is still on the page, with its scroll position.)
  useLayoutEffect(() => {
    const el = scroller.current;
    return () => {
      if (el) last.id = shown.current[Math.round(el.scrollTop / el.clientHeight)]?.id;
    };
  }, []);

  // Coming back to For You: pick up on the video you were watching, like video apps do.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || visible.length === 0) return;
    restored.current = true;
    const id = last.id;
    const slide = id ? scroller.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) : null;
    if (slide) scroller.current?.scrollTo({ top: slide.offsetTop, behavior: "instant" });
  }, [visible.length]);

  function onScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const screensLeft = (el.scrollHeight - el.scrollTop - el.clientHeight) / el.clientHeight;
    if (screensLeft < 2 && has_next_page && !is_loading) loadNextPage?.();
  }

  async function feedback(post: ActivityResponse, kind: "show_more" | "show_less" | "hide") {
    setMenuFor(null);
    setWhyFor(null);
    if (!client) return;
    // Not interested goes at once; it comes back if Stream says no.
    let gone: ReturnType<typeof setTimeout> | undefined;
    if (kind === "hide") {
      setLeaving(post.id);
      gone = setTimeout(() => {
        setHidden((h) => new Set(h).add(post.id));
        setLeaving(null);
      }, 340);
    }
    try {
      await client.activityFeedback({ activity_id: post.id, [kind]: true });
      if (kind === "hide") {
        toast("Got it. You won't see this video again.");
      } else {
        const tags = post.interest_tags.map((t) => `#${t}`).join(" ");
        toast(kind === "show_more" ? `More like this: ${tags}` : `Less like this: ${tags}`);
        noteLearned(kind === "show_more" ? `You asked for more like “${post.text}”` : `You asked for less like “${post.text}”`);
      }
      window.dispatchEvent(new Event("foryou:changed"));
    } catch (err) {
      console.error(err);
      if (kind === "hide") {
        clearTimeout(gone);
        setLeaving(null);
        setHidden((h) => {
          const next = new Set(h);
          next.delete(post.id);
          return next;
        });
      }
      toast("Couldn't send that. Try again.");
    }
  }

  // Double-tap: like (never unlike), like other video apps.
  function like(post: ActivityResponse) {
    if (!client || post.own_reactions?.some((r) => r.type === "like")) return;
    client.addActivityReaction({ activity_id: post.id, type: "like" }).catch(console.error);
  }

  function switchTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    scroller.current?.scrollTo({ top: 0 });
  }

  // In the desktop phone frame, the video runs to the top edge under a clear
  // status bar with white text, as on a real phone (globals.css, data-fy).
  useEffect(() => {
    const frame = document.getElementById("app-frame");
    frame?.setAttribute("data-fy", "on");
    return () => frame?.removeAttribute("data-fy");
  }, []);

  const open = activities.find((a) => a.id === commentsFor) ?? null;

  return (
    <div className="fy-stage relative bg-black text-white">
      <div className="fy-top pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-center pt-3">
        <div role="tablist" aria-label="Which feed" className="pointer-events-auto flex items-center gap-1 [text-shadow:0_1px_6px_rgba(0,0,0,0.5)]">
          {(
            [
              ["friends", "Friends"],
              ["following", "Following"],
              ["foryou", "For You"],
            ] as const
          ).map(([key, name], i) => (
            <span key={key} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden className="h-3 w-px bg-white/40" />}
              <button
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => switchTab(key)}
                className={`relative px-2 py-1 text-[16px] tracking-[-0.01em] transition-colors ${tab === key ? "font-semibold text-white" : "text-white/65 hover:text-white/85"}`}
              >
                {name}
                {tab === key && <motion.span layoutId="fy-tab" className="absolute inset-x-3 -bottom-0.5 h-[2px] rounded-full bg-white" />}
              </button>
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPageOpen(true)}
          aria-label="Your For You: what your feed knows about you"
          title="Your For You"
          className="pointer-events-auto absolute left-3 grid h-9 w-9 place-items-center rounded-full text-white/90 transition active:scale-90 [filter:drop-shadow(0_1px_4px_rgba(0,0,0,0.5))]"
        >
          <RiEqualizer2Line size={20} aria-hidden />
        </button>
        <button
          type="button"
          onClick={refresh}
          aria-label="Refresh: Stream ranks the feed again"
          title="Refresh"
          className="pointer-events-auto absolute right-3 grid h-9 w-9 place-items-center rounded-full text-white/90 transition active:scale-90"
        >
          <RiRefreshLine size={20} aria-hidden className={refreshing ? "animate-spin" : ""} />
        </button>
      </div>

      {/* What finishing a video just taught Stream (from /api/watch). */}
      <AnimatePresence>
        {learned && (
          <motion.button
            key={learned.id}
            type="button"
            onClick={() => setPageOpen(true)}
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.18 } }}
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
            aria-live="polite"
            className="fy-below-top absolute left-1/2 top-14 z-30 flex max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.12] bg-black/55 px-3 py-1.5 text-[12.5px] text-white backdrop-blur-md"
          >
            <span className="text-white/75">Learned</span>
            {learned.changes!.map((c) => (
              <span key={c.tag} className="text-[#8fbcff]">
                #{c.tag} {movement(c.to - c.from)}
              </span>
            ))}
          </motion.button>
        )}
      </AnimatePresence>

      <div ref={scroller} onScroll={onScroll} className="fy-scroller" aria-label="For You videos">
        {visible.map((post) => (
          <section key={post.id} data-id={post.id} className="fy-slide relative" aria-label={post.text}>
            <div
              className={`absolute inset-0 overflow-hidden transition-[transform,opacity,border-radius] duration-300 ease-[cubic-bezier(0.4,0,1,1)] ${
                leaving === post.id ? "scale-[0.86] rounded-[28px] opacity-0" : ""
              }`}
            >
            {/* Long-press (or right-click) opens the same sheet as ⋯, like TikTok. */}
            <VideoPost activity={post} root={scroller} onDoubleTap={() => like(post)} onLongPress={() => setMenuFor(post)} />
            <Overlay
              post={post}
              // Friends: which friends liked it. Following: nothing (it's all people you follow). For You: Stream's reason.
              why={
                tab === "friends" ? likedBy(info.get(post.id)?.friends_liked ?? []) : tab === "following" ? null : (info.get(post.id)?.why ?? null)
              }
              moved={tab === "foryou" ? movedUp[post.id] : undefined}
              onComments={() => setCommentsFor(post.id)}
              onSend={() => setSendFor(post)}
              onSaved={(saved) => setSavedBar(saved ? post : null)}
              onMore={() => setMenuFor(post)}
              onWhy={() => setWhyFor(post)}
            />
            </div>
          </section>
        ))}
        {/* First page on its way: the outline of a video, not an empty black screen. */}
        {is_loading && visible.length === 0 && (
          <div className="fy-slide relative">
            <PlayerOutline />
          </div>
        )}
        {!is_loading && visible.length === 0 && (
          <div className="fy-slide grid place-items-center px-10 text-center text-white/70">
            <p>
              {tab === "following"
                ? "No videos from people you follow yet. Switch to For You."
                : tab === "friends"
                  ? "None of your friends have liked a video yet. Switch to For You."
                : "Nothing left to watch. Tap refresh to have Stream rank your feed again."}
            </p>
          </div>
        )}
      </div>

      <SendSheet post={sendFor} onClose={() => setSendFor(null)} />
      <SavedBar
        post={savedBar}
        onDone={() => setSavedBar(null)}
        onCollection={() => {
          setCollectionFor(savedBar);
          setSavedBar(null);
        }}
      />
      <CollectionsSheet post={collectionFor} onClose={() => setCollectionFor(null)} />
      <FeedbackSheet
        post={menuFor}
        onClose={() => setMenuFor(null)}
        onPick={feedback}
        onWhy={(post) => {
          setMenuFor(null);
          setWhyFor(post);
        }}
      />
      <WhySheet
        post={whyFor}
        onClose={() => setWhyFor(null)}
        onFeedback={feedback}
        onOpenPage={() => {
          setWhyFor(null);
          setPageOpen(true);
        }}
      />
      <YourForYou open={pageOpen} onClose={() => setPageOpen(false)} />
      <PostPage feed={feed} activity={open} sheet onClose={() => setCommentsFor(null)} />
    </div>
  );
}

function Overlay({
  post,
  why,
  moved,
  onComments,
  onSend,
  onSaved,
  onMore,
  onWhy,
}: {
  post: ActivityResponse;
  why: string | null;
  moved?: { from: number; to: number; cause?: string };
  onComments: () => void;
  onSend: () => void;
  onSaved: (saved: boolean) => void;
  onMore: () => void;
  onWhy: () => void;
}) {
  const client = useFeedsClient();
  const liked = post.own_reactions?.some((r) => r.type === "like") ?? false;
  const likes = post.reaction_groups?.like?.count ?? 0;
  // Save = a Stream bookmark (`bookmark_count` is in the score). Shown at once, then sent.
  const [saved, setSaved] = useState((post.own_bookmarks?.length ?? 0) > 0);
  const savedBefore = (post.own_bookmarks?.length ?? 0) > 0;
  const saves = post.bookmark_count + (saved === savedBefore ? 0 : saved ? 1 : -1);
  // The panel beside the phone shows these same numbers in the score.
  useEffect(() => setLiveCounts(post.id, { likes, comments: post.comment_count, saves }), [post.id, likes, post.comment_count, saves]);

  async function toggleSave() {
    if (!client) return;
    const next = !saved;
    setSaved(next);
    onSaved(next);
    try {
      await (next ? save(client, post) : unsave(client, post));
      window.dispatchEvent(new Event("foryou:changed"));
    } catch (err) {
      console.error(err);
      setSaved(!next);
      onSaved(false);
      toast("Couldn't save that. Try again.");
    }
  }

  function toggleLike() {
    if (!client) return;
    (liked
      ? client.deleteActivityReaction({ activity_id: post.id, type: "like" })
      : client.addActivityReaction({ activity_id: post.id, type: "like" })
    ).catch(console.error);
  }

  return (
    <>
      {/* Readability: a soft shade at the bottom, under the caption. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/60 to-transparent" />
      {/* After a refresh: this video moved up, and why, if a Demo control did it. */}
      <AnimatePresence>
        {moved && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 30, delay: 0.2 }}
            className="fy-below-top pointer-events-none absolute left-3 top-14 inline-flex max-w-[calc(100%-24px)] items-center gap-1.5 rounded-full bg-black/45 py-1 pl-2 pr-3 text-[13px] font-medium backdrop-blur-md"
          >
            <RiArrowUpLine size={15} aria-hidden className="shrink-0" />
            <span className="truncate">
              Moved up #{moved.from} → #{moved.to}
              {moved.cause && <span className="font-normal text-white/80">: {moved.cause}</span>}
            </span>
          </motion.p>
        )}
      </AnimatePresence>
      <div className="fy-caption pointer-events-none absolute left-4 right-20">
        {/* Why you're seeing this: only from the reasons Stream returned (GET /api/for-you). */}
        {/* Tap it to see everything behind it (WhySheet). */}
        {why && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onWhy();
            }}
            aria-label={`${why}. Why you're seeing this`}
            className="pointer-events-auto mb-2 inline-flex max-w-full items-center gap-1 rounded-full border border-white/20 bg-white/15 py-0.5 pl-2 pr-1.5 text-[12px] backdrop-blur-sm transition active:scale-95"
          >
            <RiSparklingLine size={13} aria-hidden className="shrink-0" />
            <span className="truncate">{why}</span>
            <RiArrowRightSLine size={14} aria-hidden className="-ml-0.5 shrink-0 opacity-70" />
          </button>
        )}
        <p className="text-[15px] font-semibold">@{post.user.name ?? post.user.id}</p>
        <p className="mt-1 text-[14px] leading-5 text-white/95">{post.text}</p>
        <p className="mt-1 text-[13px] text-white/80">{post.interest_tags.map((t) => `#${t}`).join(" ")}</p>
      </div>
      <div className="fy-rail absolute right-2.5 flex flex-col items-center gap-4">
        <Avatar name={post.user.name ?? post.user.id} image={post.user.image} size={44} ringColor="#fff" />
        <RailButton label={liked ? "Unlike" : "Like"} onClick={toggleLike} count={likes}>
          <RiHeart3Fill size={30} aria-hidden className={liked ? "text-signal" : "text-white"} />
        </RailButton>
        <RailButton label="Comments" onClick={onComments} count={post.comment_count}>
          <RiChat3Fill size={28} aria-hidden />
        </RailButton>
        <RailButton label={saved ? "Remove from saved" : "Save"} onClick={toggleSave} count={Math.max(0, saves)}>
          {/* Pops when you save, like the heart. */}
          <motion.span
            key={saved ? "on" : "off"}
            initial={{ scale: saved ? 0.55 : 1 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 600, damping: 14 }}
            className="block"
          >
            {saved ? <RiBookmarkFill size={27} aria-hidden /> : <RiBookmarkLine size={27} aria-hidden />}
          </motion.span>
        </RailButton>
        <RailButton label="Send" onClick={onSend} count={post.share_count}>
          <RiSendPlaneFill size={27} aria-hidden />
        </RailButton>
        <RailButton label="More: show more, show less, not interested" onClick={onMore}>
          <RiMoreFill size={28} aria-hidden />
        </RailButton>
      </div>
    </>
  );
}

function RailButton({ label, onClick, count, children }: { label: string; onClick: () => void; count?: number; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      className="flex flex-col items-center gap-0.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-transform duration-150 active:scale-90"
    >
      {children}
      {count !== undefined && <span className="text-[12px] font-semibold tabular-nums">{count}</span>}
    </button>
  );
}

function FeedbackSheet({
  post,
  onClose,
  onPick,
  onWhy,
}: {
  post: ActivityResponse | null;
  onClose: () => void;
  onPick: (post: ActivityResponse, kind: "show_more" | "show_less" | "hide") => void;
  onWhy: (post: ActivityResponse) => void;
}) {
  useEscape(!!post, onClose);
  // Portaled into the phone frame, above the floating tab bar (like PostPage).
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {post && (
        <motion.div className="fixed inset-0 z-[60] mx-auto w-full max-w-[440px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/40" />
          <motion.div
            role="dialog"
            aria-label="Tune your For You feed"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            className="absolute inset-x-0 bottom-0 rounded-t-[24px] bg-paper px-2 pb-[max(24px,env(safe-area-inset-bottom))] pt-2 text-ink"
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-[15px] font-medium">Tune your For You</p>
              <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full hover:bg-ink/[0.06]">
                <RiCloseLine size={20} aria-hidden />
              </button>
            </div>
            <SheetRow icon={<RiQuestionLine size={20} />} label="Why you're seeing this" hint="What the score weighs for this video" onClick={() => onWhy(post)} />
            <SheetRow icon={<RiThumbUpLine size={20} />} label="Show more like this" hint={post.interest_tags.map((t) => `#${t}`).join(" ")} onClick={() => onPick(post, "show_more")} />
            <SheetRow icon={<RiThumbDownLine size={20} />} label="Show less like this" hint="After a few, videos with these tags rank lower" onClick={() => onPick(post, "show_less")} />
            <SheetRow icon={<RiEyeOffLine size={20} />} label="Not interested" hint="Hides this video from all your feeds" onClick={() => onPick(post, "hide")} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.getElementById("app-frame") ?? document.body,
  );
}

function SheetRow({ icon, label, hint, onClick }: { icon: React.ReactNode; label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-[16px] px-3 py-3 text-left transition hover:bg-ink/[0.05] active:scale-[0.98]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink/[0.06]">{icon}</span>
      <span>
        <span className="block text-[15px] leading-5">{label}</span>
        <span className="block text-[12px] leading-4 text-ink/60">{hint}</span>
      </span>
    </button>
  );
}
