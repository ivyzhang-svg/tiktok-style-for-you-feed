"use client";

// You: your profile and your photos (your `user:<id>` feed).
// Your avatar and name, one quiet line of counts, then your photos at their
// real shapes. The counts come straight from Stream and update live:
//   followers  → people following your `user` feed
//   following  → feeds your `timeline` follows
//   likes      → summed from each post's reactions
import { REPO_URL } from "@/lib/links";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { type Feed, useFeedActivities, useFeedMetadata } from "@stream-io/feeds-react-sdk";
import { RiArrowRightUpLine, RiMenuLine, RiRestartLine } from "@remixicon/react";
import { photoAspect } from "@/lib/photo-sizes";
import { startOver } from "@/lib/start-over";
import { AnimatedNumber } from "./AnimatedNumber";
import { Avatar } from "./Avatar";
import { PostPage } from "./PostPage";
import { FadeImage } from "./FadeImage";
import { AutoplayTile, mediaOf } from "./PostMedia";

export function ProfileView({
  posts,
  timeline,
  user,
}: {
  posts: Feed;
  timeline: Feed;
  user: { name: string; displayName: string; image: string };
}) {
  // Your own posts. Shares (reposts, see SendSheet) live in the same feed but aren't yours to show here.
  const { activities: all = [] } = useFeedActivities(posts);
  const activities = all.filter((a) => a.type !== "share");
  const { follower_count = 0 } = useFeedMetadata(posts) ?? {};
  const { following_count = 0 } = useFeedMetadata(timeline) ?? {};
  const likes = activities.reduce((n, a) => n + (a.reaction_groups?.like?.count ?? 0), 0);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = activities.find((a) => a.id === openId) ?? null;

  return (
    <section aria-label="Your profile" className="min-h-screen pb-nav">
      <header className="top-bar flex h-14 items-center justify-between pl-5 pr-4">
        <h1 className="truncate text-[20px] font-medium tracking-[-0.03em]">{user.name}</h1>
        <ProfileMenu />
      </header>

      <div className="px-5 pb-5 pt-3">
        <div className="flex items-center gap-4">
          <Avatar name={user.name} image={user.image} size={64} />
          <div className="min-w-0">
            <h2 className="truncate text-[22px] font-medium leading-7 tracking-[-0.03em]">{user.displayName}</h2>
          </div>
        </div>
        <p className="mt-4 text-[15px] leading-5">Quiet corners, long walks. Somewhere sunny.</p>
        <p className="mt-2 flex flex-wrap gap-x-1.5 text-sm text-muted">
          <Count value={activities.length} label={activities.length === 1 ? "post" : "posts"} />
          <span aria-hidden>·</span>
          <Count value={follower_count} label={follower_count === 1 ? "follower" : "followers"} />
          <span aria-hidden>·</span>
          <Count value={following_count} label="following" />
          <span aria-hidden>·</span>
          <Count value={likes} label={likes === 1 ? "like" : "likes"} />
        </p>
      </div>

      {/* Masonry, edge to edge with hairline gaps and square corners.
          Photos go into the shortest column; then each column is
          nudged to the same height by trimming or extending all of its photos
          a little (a few percent each), so the grid ends in a clean line
          without any one photo turning into a sliver. */}
      <div className="flex items-stretch gap-[2px]">
        {masonry(activities, 3).map((column, c) => (
          <div key={c} className="flex min-w-0 flex-1 flex-col gap-[2px]">
            {column.map(({ item: post, aspect }, i) => {
              const image = post.attachments?.[0]?.image_url;
              const last = i === column.length - 1;
              return (
                <button
                  type="button"
                  key={post.id}
                  onClick={() => setOpenId(post.id)}
                  aria-label={`Open “${post.text ?? "photo"}”`}
                  className={`relative block w-full overflow-hidden bg-backdrop transition-opacity duration-150 active:opacity-80 ${last ? "grow" : ""}`}
                  style={{ aspectRatio: aspect }}
                >
                  {mediaOf(post).video ? (
                    // Video posts play right in the grid, muted and looping.
                    <AutoplayTile src={mediaOf(post).video!} poster={image} className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    image && <FadeImage src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <PostPage feed={posts} activity={open} onClose={() => setOpenId(null)} />
    </section>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  return (
    <span>
      <span className="font-medium text-ink">
        <AnimatedNumber value={value} />
      </span>{" "}
      {label}
    </span>
  );
}

/**
 * The only "settings" a demo needs: what this is, and a way to start over.
 * A real app would put account and notification preferences here.
 */
function ProfileMenu() {
  const [open, setOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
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

  const item = "flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-ink/[0.04] active:bg-ink/[0.06]";

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="glass grid h-9 w-9 place-items-center rounded-full text-ink transition-transform active:scale-95"
      >
        <RiMenuLine size={18} />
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
            className="glass glass-panel absolute right-0 top-11 w-[232px] rounded-[20px] p-1.5"
          >
            <a
              role="menuitem"
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className={item}
            >
              <RiArrowRightUpLine size={18} className="text-ink/65" />
              How this is built
            </a>
            <button
              role="menuitem"
              type="button"
              disabled={resetting}
              onClick={() => (setResetting(true), startOver())}
              className={item}
            >
              <RiRestartLine size={18} className="text-ink/65" />
              {resetting ? "Starting over…" : "Start over"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


/**
 * Splits posts into columns (always adding to the shortest), then evens the
 * columns out: every photo in a column is scaled by the same small factor so
 * all columns reach the average height. Returns each photo's display aspect.
 */
function masonry<T extends { attachments?: { image_url?: string }[] }>(
  items: T[],
  columns: number,
): { item: T; aspect: number }[][] {
  const cols: T[][] = Array.from({ length: columns }, () => []);
  const heights = new Array(columns).fill(0);
  for (const item of items) {
    const shortest = heights.indexOf(Math.min(...heights));
    cols[shortest].push(item);
    heights[shortest] += 1 / photoAspect(item.attachments?.[0]?.image_url);
  }
  const target = heights.reduce((a, b) => a + b, 0) / columns;
  return cols.map((col, c) =>
    col.map((item) => ({
      item,
      aspect: photoAspect(item.attachments?.[0]?.image_url) * (heights[c] / target || 1),
    })),
  );
}
