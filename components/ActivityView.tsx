"use client";

// The Inbox: notifications about your posts and your comments.
//
// - The list comes from `useAggregatedActivities(feed)`: Stream has already
//   grouped the notifications on the server (one group per post + type + day).
// - Opening this view marks everything as *seen*, so the tab bar count clears.
// - Tapping a notification marks that group as *read*, so its dot fades, and opens the photo it's about.
// - The ✓✓ button marks every group as read.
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
import { RiCheckDoubleLine, RiCheckLine, RiMore2Line, RiSettings3Line } from "@remixicon/react";
import { kindOf } from "@/lib/notification-text";
import { timeAgo } from "@/lib/ui";
import { PostPage } from "./PostPage";
import { PullToRefresh } from "./PullToRefresh";
import { NotificationSettings } from "./NotificationSettings";
import { NotificationCard, QuietRow } from "./ActivityCards";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "reaction", label: "Likes" },
  { id: "comment", label: "Comments" },
  // Replies to your comments, Stream's `comment_reply` (like Bluesky's Mentions tab).
  { id: "reply", label: "Replies" },
  { id: "follow", label: "Follows" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

export function ActivityView({ feed, posts }: { feed: Feed; posts: Feed }) {
  const { aggregated_activities: groups = [], is_loading, has_next_page, loadNextPage } =
    useAggregatedActivities(feed) ?? {};
  const { unread = 0, unseen = 0, last_seen_at } = useNotificationStatus(feed) ?? {};
  const [filter, setFilter] = useState<Filter>("all");

  // Whatever is a card when you read it stays a card for the rest of this
  // visit, so nothing jumps away while you're looking at it (a reply, "View
  // thread"). It moves to the read list next time you open the Inbox.
  const [kept, setKept] = useState<Set<string>>(new Set());
  const markRead = (groups: string[]) => {
    setKept((prev) => new Set([...prev, ...groups]));
    mark({ mark_read: groups });
  };
  const markAllRead = () => {
    setKept((prev) => new Set([...prev, ...cards.map((g) => g.group)]));
    mark({ mark_all_read: true });
  };
  const mark = (request: Parameters<Feed["markActivity"]>[0]) => {
    feed.markActivity(request).catch(console.error);
  };

  // "Since you were last here": everything newer than when you last looked.
  // `last_seen_at` is pinned when the inbox opens (opening it moves it
  // forward), and the summary stays live, so arrivals while it's open count too.
  const [since, setSince] = useState<Date | null>(null);
  if (since === null && last_seen_at) setSince(new Date(last_seen_at));
  const digest = since ? summarize(groups, since) : null;

  // While the inbox is open, anything unseen (including notifications that
  // arrive while it's open) is marked as seen.
  useEffect(() => {
    if (unseen > 0) mark({ mark_all_seen: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, unseen]);

  // Remember which groups were already here when the inbox opened, so only
  // genuinely new arrivals animate in with a highlight.
  const [known, setKnown] = useState<Set<string> | null>(null);
  if (known === null && !is_loading) setKnown(new Set(groups.map((g) => g.group)));
  const isFresh = (g: AggregatedActivityResponse) => !g.is_read && !!known && !known.has(g.group);

  const matches = (g: AggregatedActivityResponse) => filter === "all" || kindOf(g) === filter;
  // "Unread only" from the menu: hide what you've already opened.
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const visible = groups.filter((g) => matches(g) && (!unreadOnly || !g.is_read));

  // A page holds every kind, so under a filter it can add nothing you'd see
  // (no follows in it). Keep paging until something matching shows up.
  const [loadingMore, setLoadingMore] = useState(false);
  async function loadMore(match = matches) {
    if (!loadNextPage || loadingMore) return;
    setLoadingMore(true);
    const before = groups.filter(match).length;
    try {
      for (;;) {
        await loadNextPage();
        const state = feed.state.getLatestValue();
        if ((state.aggregated_activities ?? []).filter(match).length > before || !state.next) break;
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingMore(false);
    }
  }
  // Unread groups get full cards. If there are only a few, the most recent
  // read ones get cards too, so the inbox never opens as a bare list.
  // Everything after that is read: one line each, under date headings.
  const unreadGroups = visible.filter((g) => !g.is_read);
  const topUp = visible.filter((g) => g.is_read).slice(0, Math.max(0, 3 - unreadGroups.length));
  const cards = visible.filter((g) => !g.is_read || topUp.includes(g) || kept.has(g.group));
  const earlier = visible.filter((g) => !cards.includes(g));
  // Likes and comments are about one of your photos (the notification's
  // "target"). Tapping them opens that photo with its comments.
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

  return (
    <section aria-label="Inbox" className="min-h-screen pb-nav">
      <header className="top-bar">
        <div className="flex h-14 items-center justify-between pl-5 pr-4">
          <h1 className="text-[20px] font-medium tracking-[-0.03em]">Inbox</h1>
          <span className="flex-1" />
          <InboxMenu
            onSettings={() => setSettingsOpen(true)}
            unread={unread}
            unreadOnly={unreadOnly}
            onToggleUnreadOnly={() => setUnreadOnly((v) => !v)}
            onMarkAllRead={markAllRead}
          />
        </div>
        <div role="tablist" aria-label="Filter" className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-3">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => {
                setFilter(f.id);
                // Nothing of this kind among what's loaded yet: look further back
                // right away, instead of saying "Nothing here yet" above "Load more".
                const match = (g: AggregatedActivityResponse) => f.id === "all" || kindOf(g) === f.id;
                if (has_next_page && !groups.some(match)) loadMore(match);
              }}
              className="relative h-8 shrink-0 rounded-full px-3.5 text-sm transition-colors"
            >
              {filter === f.id && (
                <motion.span
                  layoutId="activity-filter"
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                  className="absolute inset-0 rounded-full bg-ink/[0.07]"
                />
              )}
              <span className={`relative ${filter === f.id ? "font-medium text-ink" : "text-muted hover:text-ink"}`}>{f.label}</span>
            </button>
          ))}
        </div>
      </header>
      <PullToRefresh onRefresh={() => feed.getOrCreate({ limit: 20, watch: true })} />

      {digest && filter === "all" && <Summary digest={digest} />}

      {visible.length === 0 && (is_loading || loadingMore) && (
        <p className="px-8 py-20 text-center text-sm text-muted">Looking…</p>
      )}
      {/* Empty only once there's nothing older to look through. */}
      {visible.length === 0 && !is_loading && !loadingMore && (unreadOnly || !has_next_page) && (
        <div className="px-8 py-20 text-center">
          <p className="text-[15px] font-medium">
            {unreadOnly ? "You're all caught up" : filter === "reply" ? "No replies yet" : "Nothing here yet"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {unreadOnly
              ? "Nothing unread. New notifications show up here."
              : filter === "reply"
                ? "Reply to a friend's comment, and when they answer, it shows up here."
                : "Tap Demo to have someone like, follow or comment."}
          </p>
        </div>
      )}

      {cards.length > 0 && (
        <ul className="px-5 pt-4">
          {cards.map((g) => (
            <NotificationCard
              key={g.group}
              group={g}
              fresh={isFresh(g)}
              onOpen={() => open(g)}
              onOpenThread={(id) => open(g, id)}
              onRead={() => markRead([g.group])}
            />
          ))}
        </ul>
      )}
      {/* Read notifications, by when they happened, like Instagram. */}
      {earlier.length > 0 && (
        <div className="mx-5 border-t border-line pt-1.5">
          {byDay(earlier).map(([label, items]) => (
            <div key={label} className="pt-2.5">
              <h2 className="pb-0.5 text-[13px] font-medium text-muted">{label}</h2>
              <ul>
                {items.map((g) => (
                  <QuietRow key={g.group} group={g} onOpen={() => open(g)} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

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

type Person = { id: string; name: string };
type Digest = {
  since: Date;
  likes: number;
  /** The post with the most new likes, and how many it got. */
  topPost?: { thing: string; likes: number };
  likedPosts: number;
  commenters: Person[];
  comments: number;
  repliers: Person[];
  followers: Person[];
};

/**
 * What's new since you last opened the inbox (Stream's `last_seen_at`),
 * counted per activity, since a group can mix old and new activities.
 */
function summarize(groups: AggregatedActivityResponse[], since: Date): Digest | null {
  const cutoff = since.getTime();
  const fresh = groups.flatMap((g) => g.activities).filter((a) => new Date(a.created_at).getTime() > cutoff);
  if (fresh.length === 0) return null;
  const d: Digest = { since, likes: 0, likedPosts: 0, commenters: [], comments: 0, repliers: [], followers: [] };
  const likesByPost = new Map<string, { thing: string; likes: number }>();
  const commenters = new Map<string, Person>();
  const followers = new Map<string, Person>();
  const repliers = new Map<string, Person>();
  for (const a of fresh) {
    const person = { id: a.user.id, name: a.user.name ?? a.user.id };
    if (a.type === "reaction") {
      d.likes += 1;
      const target = a.notification_context?.target;
      if (target?.id) {
        const entry = likesByPost.get(target.id) ?? { thing: target.attachments?.[0]?.type === "video" ? "video" : "photo", likes: 0 };
        entry.likes += 1;
        likesByPost.set(target.id, entry);
      }
    } else if (a.type === "comment") {
      d.comments += 1;
      commenters.set(person.id, person);
    } else if (a.type === "comment_reply") {
      repliers.set(person.id, person);
    } else if (a.type === "follow") followers.set(person.id, person);
  }
  d.likedPosts = likesByPost.size;
  d.topPost = [...likesByPost.values()].sort((x, y) => y.likes - x.likes)[0];
  d.commenters = [...commenters.values()];
  d.followers = [...followers.values()];
  d.repliers = [...repliers.values()];
  return d;
}

const names = (people: Person[]) =>
  people.length === 1 ? people[0].name : people.length === 2 ? `${people[0].name} and ${people[1].name}` : `${people.length} people`;

/** "Since you were last here": the new activity, in one or two sentences. */
function Summary({ digest: d }: { digest: Digest }) {
  const parts: React.ReactNode[] = [];
  if (d.likes > 0) {
    parts.push(
      d.likedPosts === 1 && d.topPost ? (
        <>Your {d.topPost.thing} got <b className="font-medium">{d.likes} {d.likes === 1 ? "like" : "likes"}</b></>
      ) : (
        <><b className="font-medium">{d.likes} likes</b> across {d.likedPosts} posts</>
      ),
    );
  }
  if (d.comments > 0) {
    parts.push(
      <>
        {names(d.commenters)} {d.commenters.length === 2 ? "both commented" : "commented"}
      </>,
    );
  }
  if (d.repliers.length > 0) {
    parts.push(<>{names(d.repliers)} replied to you</>);
  }
  if (d.followers.length > 0) {
    parts.push(
      d.followers.length > 2 ? (
        <><b className="font-medium">{d.followers.length} people</b> followed you</>
      ) : (
        <>{names(d.followers)} followed you</>
      ),
    );
  }
  // "A, B, and C." (Likes come first, so "Your" always starts the sentence.)
  const sentence = parts.map((p, i) => (
    <span key={i}>
      {i > 0 && (i === parts.length - 1 ? (parts.length > 2 ? ", and " : " and ") : ", ")}
      {p}
    </span>
  ));

  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="px-5 pb-2 pt-3">
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-signal-ink">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" />
        Since you were last here{timeAgo(d.since) !== "now" && ` · ${timeAgo(d.since)} ago`}
      </p>
      <p className="mt-2 text-[22px] leading-7 tracking-[-0.02em]">{sentence}.</p>
    </motion.div>
  );
}


/** The inbox's own menu (top right): mark everything read, or show unread only. */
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
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-ink/[0.04] active:bg-ink/[0.06] disabled:pointer-events-none";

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
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -2 }}
            transition={{ type: "spring", stiffness: 480, damping: 34 }}
            // Nearly opaque: blur doesn't work inside the header's own blur.
            style={{ transformOrigin: "top right", background: "var(--color-menu)" }}
            className="glass glass-panel absolute right-0 top-11 z-10 w-[232px] rounded-[20px] p-1.5"
          >
            <button
              role="menuitem"
              type="button"
              disabled={unread === 0}
              onClick={() => (onMarkAllRead(), setOpen(false))}
              className={item}
            >
              <RiCheckDoubleLine size={18} className="text-ink/65" aria-hidden />
              {unread === 0 ? <span className="text-muted">All caught up</span> : "Mark all as read"}
            </button>
            <button
              role="menuitemcheckbox"
              aria-checked={unreadOnly}
              type="button"
              onClick={() => (onToggleUnreadOnly(), setOpen(false))}
              className={item}
            >
              <span className="grid w-[18px] place-items-center text-ink/65">{unreadOnly && <RiCheckLine size={18} aria-hidden />}</span>
              Unread only
            </button>
            <div className="mx-3 my-1 h-px bg-line" />
            <button role="menuitem" type="button" onClick={() => (onSettings(), setOpen(false))} className={item}>
              <RiSettings3Line size={18} className="text-ink/65" aria-hidden />
              Notification settings
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Splits notifications into Today, Yesterday, Last 7 days, Last 30 days and Older. */
function byDay(groups: AggregatedActivityResponse[]): [string, AggregatedActivityResponse[]][] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const label = (date: Date) => {
    const t = new Date(date).getTime();
    if (t >= startOfToday.getTime()) return "Today";
    if (t >= startOfToday.getTime() - day) return "Yesterday";
    if (t >= startOfToday.getTime() - 7 * day) return "Last 7 days";
    if (t >= startOfToday.getTime() - 30 * day) return "Last 30 days";
    return "Older";
  };
  const sections = new Map<string, AggregatedActivityResponse[]>();
  for (const g of groups) {
    const key = label(g.updated_at);
    sections.set(key, [...(sections.get(key) ?? []), g]);
  }
  return [...sections.entries()];
}
