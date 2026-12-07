"use client";

// The Inbox: notifications about your posts and your comments.
//
// - The list comes from `useAggregatedActivities(feed)`: Stream has already
//   grouped the notifications on the server (one group per post + kind + day),
//   so "rafa.k and 4 others liked your video" is one row.
// - Opening the Inbox marks everything as *seen*, so the dot on the bell clears.
// - Tapping a row marks that group as *read* and opens the post it's about.
// - "Mark all as read" in the menu marks every group as read.
// All three use `feed.markActivity(...)`; Stream then broadcasts the new state
// to every open tab.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  type AggregatedActivityResponse,
  type Feed,
  useAggregatedActivities,
  useFeedActivities,
  useNotificationStatus,
} from "@stream-io/feeds-react-sdk";
import { RiArrowDownSLine, RiCheckDoubleLine, RiCheckLine, RiMore2Line, RiSettings3Line } from "@remixicon/react";
import { kindOf } from "@/lib/notification-text";
import { PostPage } from "./PostPage";
import { PullToRefresh } from "./PullToRefresh";
import { NotificationSettings } from "./NotificationSettings";
import { FollowRows, InboxRow, NewFollowersRow, useAlreadyFollowing } from "./InboxRows";

const FILTERS = [
  { id: "all", label: "All activity" },
  { id: "reaction", label: "Likes" },
  { id: "comment", label: "Comments" },
  // Replies to your comments, Stream's `comment_reply`.
  { id: "reply", label: "Replies" },
  { id: "follow", label: "Followers" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

export function InboxView({ feed, posts }: { feed: Feed; posts: Feed }) {
  const { aggregated_activities: groups = [], is_loading, has_next_page, loadNextPage } =
    useAggregatedActivities(feed) ?? {};
  const { unread = 0, unseen = 0 } = useNotificationStatus(feed) ?? {};
  const [filter, setFilter] = useState<Filter>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const mark = (request: Parameters<Feed["markActivity"]>[0]) => {
    feed.markActivity(request).catch(console.error);
  };
  // Whatever was unread when you read it stays under "New" for the rest of
  // this visit, so nothing jumps away while you're looking at it.
  const [kept, setKept] = useState<Set<string>>(new Set());
  const markRead = (ids: string[]) => {
    setKept((prev) => new Set([...prev, ...ids]));
    mark({ mark_read: ids });
  };

  // While the Inbox is open, anything unseen (including notifications that
  // arrive while it's open) is marked as seen.
  useEffect(() => {
    if (unseen > 0) mark({ mark_all_seen: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, unseen]);

  // Remember which groups were already here when the Inbox opened, so only
  // genuinely new arrivals slide in.
  const [known, setKnown] = useState<Set<string> | null>(null);
  if (known === null && !is_loading) setKnown(new Set(groups.map((g) => g.group)));
  const isFresh = (g: AggregatedActivityResponse) => !g.is_read && !!known && !known.has(g.group);

  const matches = (g: AggregatedActivityResponse, f: Filter = filter) => f === "all" || kindOf(g) === f;
  const visible = groups.filter((g) => matches(g) && (!unreadOnly || !g.is_read));

  // A page holds every kind, so under a filter it can add nothing you'd see.
  // Keep paging until something matching shows up.
  const [loadingMore, setLoadingMore] = useState(false);
  async function loadMore(f: Filter = filter) {
    if (!loadNextPage || loadingMore) return;
    setLoadingMore(true);
    const before = groups.filter((g) => matches(g, f)).length;
    try {
      for (;;) {
        await loadNextPage();
        const state = feed.state.getLatestValue();
        if ((state.aggregated_activities ?? []).filter((g) => matches(g, f)).length > before || !state.next) break;
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingMore(false);
    }
  }
  function choose(f: Filter) {
    setFilter(f);
    // Nothing of this kind loaded yet: look further back right away.
    if (has_next_page && !groups.some((g) => matches(g, f))) loadMore(f);
  }

  // "New": unread, plus whatever you read during this visit. Then by day.
  const fresh = visible.filter((g) => !g.is_read || kept.has(g.group));
  const earlier = visible.filter((g) => !fresh.includes(g));

  // Follow back buttons need to know whom you already follow.
  const followers = visible.filter((g) => kindOf(g) === "follow").flatMap((g) => g.activities.map((a) => a.user.id));
  const following = useAlreadyFollowing([...new Set(followers)].slice(0, 30));

  // Likes and comments are about one of your posts (the notification's
  // "target"). Tapping them opens that post with its comments.
  const { activities: myPosts = [] } = useFeedActivities(posts);
  const [openPostId, setOpenPostId] = useState<string | null>(null);
  const openPost = myPosts.find((p) => p.id === openPostId) ?? null;
  const [openThread, setOpenThread] = useState<string>();
  const open = (g: AggregatedActivityResponse, thread?: string) => {
    if (!g.is_read) markRead([g.group]);
    const targetId = g.activities[0]?.notification_context?.target?.id;
    setOpenThread(thread);
    if (kindOf(g) !== "follow" && targetId) setOpenPostId(targetId);
  };

  const row = (g: AggregatedActivityResponse) =>
    kindOf(g) === "follow" ? (
      <FollowRows key={g.group} group={g} fresh={isFresh(g)} following={following} onRead={() => markRead([g.group])} />
    ) : (
    <InboxRow
      key={g.group}
      group={g}
      fresh={isFresh(g)}
      onOpen={() => open(g)}
      onOpenThread={(id) => open(g, id)}
      onRead={() => markRead([g.group])}
    />
    );

  return (
    <section aria-label="Inbox" className="min-h-screen pb-nav">
      <header className="top-bar">
        <div className="relative flex h-14 items-center justify-center px-4">
          {/* The title is the filter, like "All activity ⌄". */}
          <FilterMenu value={filter} onChange={choose} />
          <div className="absolute right-4">
            <InboxMenu
              onSettings={() => setSettingsOpen(true)}
              unread={unread}
              unreadOnly={unreadOnly}
              onToggleUnreadOnly={() => setUnreadOnly((v) => !v)}
              onMarkAllRead={() => {
                setKept((prev) => new Set([...prev, ...fresh.map((g) => g.group)]));
                mark({ mark_all_read: true });
              }}
            />
          </div>
        </div>
      </header>
      <PullToRefresh onRefresh={() => feed.getOrCreate({ limit: 20, watch: true })} />

      {filter === "all" && !unreadOnly && groups.length > 0 && (
        <div className="pt-1">
          <NewFollowersRow groups={groups} onOpen={() => choose("follow")} />
        </div>
      )}

      {visible.length === 0 && (is_loading || loadingMore) && (
        <p className="px-8 py-20 text-center text-sm text-muted">Looking…</p>
      )}
      {visible.length === 0 && !is_loading && !loadingMore && (unreadOnly || !has_next_page) && (
        <div className="px-8 py-20 text-center">
          <p className="text-[15px] font-semibold">{unreadOnly ? "You're all caught up" : "No activity yet"}</p>
          <p className="mt-1 text-sm text-muted">
            {unreadOnly
              ? "New likes, comments and followers show up here."
              : filter === "reply"
                ? "Reply to someone's comment, and when they answer, it shows up here."
                : "Tap Demo to get likes, comments and new followers."}
          </p>
        </div>
      )}

      {fresh.length > 0 && <Section label="New">{fresh.map(row)}</Section>}
      {byDay(earlier).map(([label, items]) => (
        <Section key={label} label={label}>
          {items.map(row)}
        </Section>
      ))}

      {/* Unread notifications are always the newest, so "Unread only" never needs more pages. */}
      {has_next_page && !unreadOnly && !(visible.length === 0 && loadingMore) && (
        <div className="py-4 text-center">
          <button type="button" onClick={() => loadMore()} disabled={loadingMore} className="text-sm text-muted hover:text-ink">
            {loadingMore ? "Loading…" : "Load more"}
          </button>
        </div>
      )}

      <PostPage feed={posts} activity={openPost} thread={openThread} onClose={() => setOpenPostId(null)} />
      <NotificationSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </section>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="pt-3">
      <h2 className="px-5 pb-1 text-[13px] font-semibold text-muted">{label}</h2>
      <ul>{children}</ul>
    </div>
  );
}

/** Splits notifications into Today, Yesterday, This week, This month and Earlier. */
function byDay(groups: AggregatedActivityResponse[]): [string, AggregatedActivityResponse[]][] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const label = (date: Date) => {
    const t = new Date(date).getTime();
    if (t >= startOfToday.getTime()) return "Today";
    if (t >= startOfToday.getTime() - day) return "Yesterday";
    if (t >= startOfToday.getTime() - 7 * day) return "This week";
    if (t >= startOfToday.getTime() - 30 * day) return "This month";
    return "Earlier";
  };
  const sections = new Map<string, AggregatedActivityResponse[]>();
  for (const g of groups) {
    const key = label(g.updated_at);
    sections.set(key, [...(sections.get(key) ?? []), g]);
  }
  return [...sections.entries()];
}

/** Closes a popover on a tap outside it or on Escape. */
function useDismiss(open: boolean, close: () => void) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return root;
}

const menuItem =
  "flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-ink/[0.04] active:bg-ink/[0.06] disabled:pointer-events-none";

function Popover({ open, origin, className, children }: { open: boolean; origin: string; className: string; children: React.ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="menu"
          initial={{ opacity: 0, scale: 0.96, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: -2 }}
          transition={{ type: "spring", stiffness: 480, damping: 34 }}
          // Nearly opaque: blur doesn't work inside the header's own blur.
          style={{ transformOrigin: origin, background: "var(--color-menu)" }}
          className={`glass glass-panel absolute top-11 z-10 rounded-[20px] p-1.5 ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The title: which kinds of activity to show. */
function FilterMenu({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const [open, setOpen] = useState(false);
  const root = useDismiss(open, () => setOpen(false));
  const current = FILTERS.find((f) => f.id === value)!;
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 items-center gap-0.5 rounded-full px-2 text-[17px] font-semibold tracking-[-0.02em] transition-transform active:scale-95"
      >
        {current.label}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ type: "spring", stiffness: 500, damping: 32 }} className="grid">
          <RiArrowDownSLine size={20} aria-hidden />
        </motion.span>
      </button>
      <Popover open={open} origin="top center" className="left-1/2 w-[208px] -translate-x-1/2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="menuitemradio"
            aria-checked={value === f.id}
            type="button"
            onClick={() => (onChange(f.id), setOpen(false))}
            className={menuItem}
          >
            <span className="grid w-[18px] place-items-center text-ink/65">{value === f.id && <RiCheckLine size={18} aria-hidden />}</span>
            {f.label}
          </button>
        ))}
      </Popover>
    </div>
  );
}

/** The Inbox's own menu (top right): mark everything read, unread only, settings. */
function InboxMenu({
  onSettings,
  unread,
  unreadOnly,
  onToggleUnreadOnly,
  onMarkAllRead,
}: {
  onSettings: () => void;
  unread: number;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  onMarkAllRead: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useDismiss(open, () => setOpen(false));
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label="Inbox options"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="glass grid h-9 w-9 place-items-center rounded-full text-ink transition-transform active:scale-95"
      >
        <RiMore2Line size={18} aria-hidden />
      </button>
      <Popover open={open} origin="top right" className="right-0 w-[232px]">
        <button role="menuitem" type="button" disabled={unread === 0} onClick={() => (onMarkAllRead(), setOpen(false))} className={menuItem}>
          <RiCheckDoubleLine size={18} className="text-ink/65" aria-hidden />
          {unread === 0 ? <span className="text-muted">All caught up</span> : "Mark all as read"}
        </button>
        <button
          role="menuitemcheckbox"
          aria-checked={unreadOnly}
          type="button"
          onClick={() => (onToggleUnreadOnly(), setOpen(false))}
          className={menuItem}
        >
          <span className="grid w-[18px] place-items-center text-ink/65">{unreadOnly && <RiCheckLine size={18} aria-hidden />}</span>
          Unread only
        </button>
        <div className="mx-3 my-1 h-px bg-line" />
        <button role="menuitem" type="button" onClick={() => (onSettings(), setOpen(false))} className={menuItem}>
          <RiSettings3Line size={18} className="text-ink/65" aria-hidden />
          Notification settings
        </button>
      </Popover>
    </div>
  );
}
