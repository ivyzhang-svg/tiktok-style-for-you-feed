"use client";

// People: the people you follow, their latest posts, and who follows you.
//
// - "New followers": demo friends who follow you, newest first, with Follow back.
// - "Following": everyone your `timeline` follows, as a two-column grid of
//   their latest posts (straight from your timeline feed). Tap one to open it.
// - "Suggested": a few demo friends you don't follow yet.
//
// Following someone is a real Stream follow from your `timeline` feed, which
// is also what fills the Home tab.
import { useEffect, useRef, useState } from "react";
import { RiCloseLine, RiSearchLine } from "@remixicon/react";
import { AnimatePresence, motion } from "motion/react";
import {
  type ActivityResponse,
  type Feed,
  type FollowResponse,
  useFeedActivities,
  useFeedsClient,
  useFollowers,
} from "@stream-io/feeds-react-sdk";
import { timeAgo } from "@/lib/ui";
import { Avatar } from "./Avatar";
import { FadeImage } from "./FadeImage";
import { FollowButton } from "./FollowButton";
import { PostPage } from "./PostPage";
import { AutoplayTile, mediaOf } from "./PostMedia";

type Person = { id: string; name: string; image: string };

const BIOS = ["Mostly 35mm", "Portra 400 forever", "Disposables only", "Medium format, slowly", "Weekend walks", "Shoots on film", "Light chaser", "Half-frame diaries"];
const bioFor = (id: string) => BIOS[[...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % BIOS.length];

export function FriendsView({ posts, timeline, cast }: { posts: Feed; timeline: Feed; cast: Person[] }) {
  const client = useFeedsClient();

  // Your followers, minus the background crowd (see lib/crowd.ts), which only
  // adds to your follower count. Two sources, merged:
  //  - `queryFollows` finds every demo friend who follows you. (The first page
  //    of `useFollowers` is mostly crowd, so friends could be buried.)
  //  - `useFollowers(posts)` is watched, so a brand-new follower slides in live.
  const { followers: liveFollowers = [] } = useFollowers(posts) ?? {};
  const [friendFollowers, setFriendFollowers] = useState<FollowResponse[]>([]);
  useEffect(() => {
    if (!client) return;
    client
      .queryFollows({
        filter: { target_feed: posts.feed, source_feed: { $in: cast.map((p) => `timeline:${p.id}`) } },
        limit: 100,
      })
      .then((res) => setFriendFollowers(res.follows))
      .catch(console.error);
  }, [client, posts.feed, cast]);
  const followers = uniqueBy(
    [...liveFollowers, ...friendFollowers].filter((f) => !f.source_feed.created_by.id.startsWith("crowd-")),
    (f) => f.source_feed.created_by.id,
  ).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  // Who your timeline follows (only the demo friends; it also follows ~300 crowd users).
  const [following, setFollowing] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!client) return;
    client
      .queryFollows({
        filter: { source_feed: timeline.feed, target_feed: { $in: cast.map((p) => `user:${p.id}`) } },
        limit: 100,
      })
      .then((res) => setFollowing(new Set(res.follows.map((f) => f.target_feed.created_by.id))))
      .catch(console.error);
  }, [client, timeline.feed, cast]);
  const markFollowed = (id: string) => setFollowing((prev) => new Set(prev).add(id));

  // Each person's posts, from your timeline, newest first.
  const { activities = [] } = useFeedActivities(timeline);
  const postsBy = new Map<string, ActivityResponse[]>();
  for (const a of activities) postsBy.set(a.user.id, [...(postsBy.get(a.user.id) ?? []), a]);

  // People you follow, most recently active first.
  const followed = cast
    .filter((p) => following?.has(p.id))
    .sort((a, b) => latest(postsBy.get(b.id)) - latest(postsBy.get(a.id)));

  // Suggestions are worked out once, so someone you follow from here stays in
  // place (showing "Following") instead of jumping to the list above.
  const [suggested, setSuggested] = useState<Person[] | null>(null);
  if (suggested === null && following !== null) {
    setSuggested(cast.filter((p) => !following.has(p.id)).slice(0, 6));
  }

  // Search: filters every section by handle, like Instagram's following list.
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const q = query.trim().toLowerCase();
  const matches = (name?: string) => !q || (name ?? "").toLowerCase().includes(q);
  const shownFollowers = followers.filter((f) => matches(f.source_feed.created_by.name ?? f.source_feed.created_by.id));
  const shownFollowed = followed.filter((p) => matches(p.name));
  const shownSuggested = suggested?.filter((p) => matches(p.name)) ?? null;
  const noMatches = !!q && !shownFollowers.length && !shownFollowed.length && !shownSuggested?.length;
  function toggleSearch() {
    if (searching) {
      setSearching(false);
      setQuery("");
    } else {
      setSearching(true);
      setTimeout(() => searchInput.current?.focus(), 50);
    }
  }

  const [openId, setOpenId] = useState<string | null>(null);
  const open = activities.find((a) => a.id === openId) ?? null;

  return (
    <section aria-label="Following" className="min-h-screen pb-nav">
      <header className="top-bar">
        <div className="flex h-14 items-center justify-between pl-5 pr-4">
          <h1 className="text-[20px] font-medium tracking-[-0.03em]">People</h1>
          <button
            type="button"
            onClick={toggleSearch}
            aria-label={searching ? "Close search" : "Search people"}
            aria-expanded={searching}
            className="glass grid h-9 w-9 place-items-center rounded-full text-ink transition-transform active:scale-95"
          >
            {searching ? <RiCloseLine size={18} aria-hidden /> : <RiSearchLine size={18} aria-hidden />}
          </button>
        </div>
        <AnimatePresence initial={false}>
          {searching && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 38 }}
              className="overflow-hidden"
            >
              <label className="mx-4 mb-3 flex h-10 items-center gap-2 rounded-full bg-ink/[0.05] px-3.5 text-muted has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ink">
                <RiSearchLine size={16} aria-hidden />
                <span className="sr-only">Search people</span>
                <input
                  ref={searchInput}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && toggleSearch()}
                  placeholder="Search"
                  className="min-w-0 flex-1 bg-transparent text-[16px] text-ink placeholder:text-muted focus-visible:outline-none!"
                />
              </label>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {noMatches && <p className="px-6 py-10 text-center text-sm text-muted">No one called “{query.trim()}”.</p>}

      {shownFollowers.length > 0 && (
        <Section label="New followers">
          <ul>
            <AnimatePresence initial={false}>
              {shownFollowers.map((f) => {
                const person = f.source_feed.created_by;
                return (
                  <PersonRow
                    key={person.id}
                    name={person.name ?? person.id}
                    image={person.image}
                    detail={`Followed you · ${timeAgo(f.created_at)}`}
                    action={
                      <FollowButton
                        userId={person.id}
                        label="Follow back"
                        initialFollowing={!!following?.has(person.id)}
                        onFollowed={() => markFollowed(person.id)}
                      />
                    }
                  />
                );
              })}
            </AnimatePresence>
          </ul>
        </Section>
      )}

      {shownFollowed.length > 0 && (
        <Section label={`Following · ${shownFollowed.length}`}>
          {/* Two columns, one card per person: their latest post (videos
              play in place), then who they are. Tap the post to open it. */}
          <ul className="grid grid-cols-2 gap-x-[3px] gap-y-4 pt-1 -mx-5">
            {shownFollowed.map((p) => {
              const latestPost = postsBy.get(p.id)?.[0];
              return (
                <li key={p.id} className="min-w-0">
                  <PersonCard post={latestPost} onOpen={setOpenId} />
                  <div className="flex items-center gap-2 px-3 pt-2">
                    <Avatar name={p.name} image={p.image} size={22} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium leading-4">{p.name}</span>
                      <span className="block truncate text-[12px] leading-4 text-muted">{bioFor(p.id)}</span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {shownSuggested && shownSuggested.length > 0 && (
        <Section label="Suggested">
          <ul>
            {shownSuggested.map((p) => (
              <PersonRow
                key={p.id}
                name={p.name}
                image={p.image}
                detail={bioFor(p.id)}
                action={
                  <FollowButton userId={p.id} initialFollowing={!!following?.has(p.id)} onFollowed={() => markFollowed(p.id)} />
                }
              />
            ))}
          </ul>
        </Section>
      )}

      <PostPage feed={timeline} activity={open} onClose={() => setOpenId(null)} />
    </section>
  );
}

/** A person's latest post as a 4:5 tile. Videos play in place. */
function PersonCard({ post, onOpen }: { post?: ActivityResponse; onOpen: (id: string) => void }) {
  if (!post) {
    return <div className="grid aspect-[4/5] place-items-center bg-ink/[0.04] text-[13px] text-muted">No posts yet</div>;
  }
  const { poster, video } = mediaOf(post);
  return (
    <button
      type="button"
      onClick={() => onOpen(post.id)}
      aria-label={`Open “${post.text ?? "post"}”`}
      className="relative block aspect-[4/5] w-full overflow-hidden bg-backdrop transition-opacity active:opacity-80"
    >
      {video ? (
        <AutoplayTile src={video} poster={poster} className="h-full w-full object-cover" />
      ) : (
        poster && <FadeImage src={poster} alt="" className="h-full w-full object-cover" />
      )}
    </button>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // No lines between people: whitespace groups the rows, and the bigger gap
    // above each section label is what separates the sections.
    <div className="px-5 pt-3 [&+&]:pt-8">
      <h2 className="pb-1.5 text-[13px] font-medium text-muted">{label}</h2>
      {children}
    </div>
  );
}

function PersonRow({ name, image, detail, action }: { name: string; image?: string; detail: string; action: React.ReactNode }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 34 }}
      className="flex items-center gap-3 py-2.5"
    >
      <Avatar name={name} image={image} size={44} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium tracking-[-0.01em]">{name}</span>
        <span className="block truncate text-sm text-muted">{detail}</span>
      </span>
      {action}
    </motion.li>
  );
}

function latest(posts?: ActivityResponse[]) {
  return posts?.[0] ? new Date(posts[0].created_at).getTime() : 0;
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
