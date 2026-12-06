"use client";

// The home feed: your friends' photos, from your `timeline:<id>` feed.
// The timeline follows their `user` feeds, so Stream fills it with their posts.
// Photos run edge to edge, one at a time: the intent is to slow down and look.
//
// Every action on a post is a real Stream Feeds call:
//   like      → activity reaction (tap the heart, or double-tap the photo)
//   comment   → the post page (`useActivityComments`, `addComment`)
//   save      → bookmark (`addBookmark` / `deleteBookmark`); collections are bookmark folders
//   post      → `client.addActivity` (the + in the header, see NewPostPage)
//   hide      → activity feedback (`activityFeedback({ hide: true })`)
//   report    → moderation flag (`client.moderation.flag`)
// Counts update live because the timeline is watched over WebSocket.
// New posts arrive the same way. If you're scrolled down reading, they wait
// behind a "New posts" pill instead of pushing the feed around under you.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { type ActivityResponse, type Feed, useClientConnectedUser, useFeedActivities, useFeedsClient } from "@stream-io/feeds-react-sdk";
import {
  RiAddLine,
  RiArrowUpLine,
  RiArrowLeftSLine,
  RiBookmarkFill,
  RiBookmarkLine,
  RiChat3Line,
  RiSendPlaneLine,
  RiEyeOffLine,
  RiFlag2Line,
  RiHeart3Fill,
  RiHeart3Line,
  RiMoreFill,
} from "@remixicon/react";
import { timeAgo } from "@/lib/ui";
import { AnimatedNumber } from "./AnimatedNumber";
import { Avatar } from "./Avatar";
import { PostPage } from "./PostPage";
import { NewPostPage } from "./NewPostPage";
import { PostMedia } from "./PostMedia";
import { toast } from "./Toast";
import { save, unsave } from "@/lib/saves";
import { PullToRefresh } from "./PullToRefresh";
import { SendSheet } from "./SendSheet";
import { CollectionsSheet, SavedBar } from "./SaveToCollection";
import { scroller, scrollTop } from "@/lib/scroll";

export function FeedView({ feed, onPosted }: { feed: Feed; onPosted: () => void }) {
  const client = useFeedsClient();
  const { activities = [], is_loading } = useFeedActivities(feed);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [composing, setComposing] = useState(false);
  const open = activities.find((a) => a.id === commentsFor) ?? null;

  // New posts: anything that arrives after the feed first loads is held back
  // (unless it's yours, or you're at the top) until you tap the pill.
  const me = useClientConnectedUser();
  const [known, setKnown] = useState<Set<string> | null>(null);
  if (known === null && !is_loading && activities.length > 0) setKnown(new Set(activities.map((a) => a.id)));
  const waiting = known ? activities.filter((a) => !known.has(a.id) && a.user.id !== me?.id) : [];
  const showNew = () => setKnown(new Set(activities.map((a) => a.id)));
  const waitingKey = waiting.map((a) => a.id).join(",");
  useEffect(() => {
    if (!waitingKey) return;
    // Already at the top: just show them, no pill needed.
    const t = setTimeout(() => scrollTop() < 120 && setKnown(new Set(activities.map((a) => a.id))), 0);
    return () => clearTimeout(t);
  }, [waitingKey, activities]);
  useEffect(() => {
    if (!waitingKey) return;
    // Scrolling back up to the top shows them too.
    const target = scroller();
    const onScroll = () => scrollTop() < 40 && setKnown(new Set(activities.map((a) => a.id)));
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, [waitingKey, activities]);
  function revealNew() {
    showNew();
    scroller().scrollTo({ top: 0, behavior: "smooth" });
  }
  const shown = waiting.length ? activities.filter((a) => !waiting.includes(a)) : activities;

  function hide(post: ActivityResponse) {
    if (!client) return;
    setHidden((h) => new Set(h).add(post.id));
    // Hidden for you only, in every feed you read. Moderation is for harmful content.
    client.activityFeedback({ activity_id: post.id, hide: true }).catch(console.error);
  }
  function unhide(post: ActivityResponse) {
    if (!client) return;
    setHidden((h) => {
      const next = new Set(h);
      next.delete(post.id);
      return next;
    });
    client.activityFeedback({ activity_id: post.id, hide: false }).catch(console.error);
  }

  return (
    <section aria-label="Feed" className="pb-nav [--nav-gap:-16px] [&>article:first-of-type]:pt-1">
      {/* Titled like the other tabs, with a real "new post" button. */}
      <header className="top-bar flex h-14 items-center justify-between pl-5 pr-4">
        <h1 className="text-[20px] font-medium tracking-[-0.03em]">Home</h1>
        <button
          type="button"
          onClick={() => setComposing(true)}
          aria-label="New post"
          className="glass grid h-9 w-9 place-items-center rounded-full text-ink transition-transform active:scale-95"
        >
          <RiAddLine size={20} />
        </button>
      </header>
      <PullToRefresh onRefresh={() => feed.getOrCreate({ limit: 20, watch: true }).then(showNew)} />

      {is_loading && activities.length === 0 && (
        // Placeholders in the shape of the photos while the feed loads.
        <div aria-label="Loading" className="space-y-7 px-3 pt-1">
          {[0, 1].map((i) => (
            <div key={i} className="aspect-[4/5] w-full rounded-[18px] bg-backdrop motion-safe:animate-pulse" />
          ))}
        </div>
      )}

      <AnimatePresence>
        {waiting.length > 0 && (
          <motion.button
            type="button"
            onClick={revealNew}
            initial={{ opacity: 0, y: -12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
            className="fixed left-1/2 top-[calc(var(--status-h,0px)+66px)] z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-ink py-1 pl-2 pr-3.5 text-[14px] font-medium text-paper shadow-[0_6px_20px_rgba(0,0,0,0.18)] active:scale-95"
          >
            <RiArrowUpLine size={16} aria-hidden />
            <span className="flex">
              {uniqueAuthors(waiting).slice(0, 3).map((u, i) => (
                <Avatar key={u.id} name={u.name ?? u.id} image={u.image} size={24} ringColor="var(--color-ink)" className={i > 0 ? "-ml-2" : ""} />
              ))}
            </span>
            <span className="pl-0.5">New {waiting.length === 1 ? "post" : "posts"}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {shown.map((post) =>
        hidden.has(post.id) ? (
          <motion.div
            key={post.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mx-3 mb-7 flex items-center justify-between rounded-[18px] bg-ink/[0.04] py-3 pl-4 pr-2 text-sm"
          >
            <span className="text-muted">Post hidden. You won&apos;t see it again.</span>
            <button type="button" onClick={() => unhide(post)} className="rounded-full px-3 py-1.5 font-medium hover:bg-ink/[0.04]">
              Undo
            </button>
          </motion.div>
        ) : (
          <Post key={post.id} post={post} onComments={() => setCommentsFor(post.id)} onHide={() => hide(post)} />
        ),
      )}

      <PostPage feed={feed} activity={open} focusComposer onClose={() => setCommentsFor(null)} />
      <NewPostPage
        open={composing}
        onClose={() => setComposing(false)}
        onPosted={() => {
          setComposing(false);
          onPosted();
        }}
      />
    </section>
  );
}

function Post({ post, onComments, onHide }: { post: ActivityResponse; onComments: () => void; onHide: () => void }) {
  const client = useFeedsClient();
  const likes = post.reaction_groups?.like?.count ?? 0;
  const liked = post.own_reactions?.some((r) => r.type === "like") ?? false;
  const comments = post.comment_count ?? 0;
  const [saved, setSaved] = useState((post.own_bookmarks?.length ?? 0) > 0);
  const [savedBar, setSavedBar] = useState(false);
  const [collection, setCollection] = useState(false);
  const [burst, setBurst] = useState(0);
  const [sending, setSending] = useState(false);
  const shares = post.share_count; // Stream updates it when anyone shares, you included
  const author = post.user.name ?? post.user.id;

  async function toggleLike(force?: "like") {
    if (!client) return;
    if (liked && force !== "like") {
      await client.deleteActivityReaction({ activity_id: post.id, type: "like" }).catch(console.error);
    } else if (!liked) {
      await client.addActivityReaction({ activity_id: post.id, type: "like" }).catch(console.error);
    }
  }

  async function toggleSave() {
    if (!client) return;
    const next = !saved;
    setSaved(next);
    try {
      await (next ? save(client, post) : unsave(client, post));
      setSavedBar(next); // "Saved · Save to collection"
    } catch (err) {
      console.error(err);
      setSaved(!next);
      toast("Couldn't save that. Try again.");
    }
  }

  return (
    // A card: the photo inset with rounded corners, who posted
    // it and their caption tight underneath, then a clear gap before the next.
    <article className="px-3 pb-7">
      <div className="relative overflow-hidden rounded-[18px]" onDoubleClick={() => (setBurst((b) => b + 1), toggleLike("like"))}>
        <PostMedia post={post} className="block aspect-[4/5] w-full object-cover" />
        {/* Double-tap heart burst */}
        <AnimatePresence>
          {burst > 0 && (
            <motion.span
              key={burst}
              aria-hidden
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: [0.4, 1.15, 1], opacity: [0, 1, 1] }}
              exit={{ scale: 1.3, opacity: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              onAnimationComplete={() => setTimeout(() => setBurst(0), 250)}
              className="pointer-events-none absolute inset-0 grid place-items-center text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.35)]"
            >
              <RiHeart3Fill size={84} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {/* Who posted it and what they said, tight under the photo: the avatar
          is top-aligned with the handle, and the caption sits directly under
          the handle. Like, comments, send, save and the ⋯ menu (hide, report) sit
          on the handle line. */}
      <div className="flex gap-2.5 px-1 pt-2.5">
        <Avatar name={author} image={post.user.image} size={32} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start">
            <p className="min-w-0 flex-1 truncate text-[14px] leading-4">
              <span className="font-medium">{author}</span>
              <span className="text-muted"> · {timeAgo(post.created_at)}</span>
            </p>
            <div className="-mr-2 -mt-[10px] flex shrink-0 items-center text-[13px]">
              <IconButton label={liked ? "Unlike" : "Like"} pressed={liked} onClick={() => toggleLike()}>
                <motion.span
                  key={liked ? "on" : "off"}
                  initial={{ scale: liked ? 0.6 : 1 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 600, damping: 15 }}
                  className={liked ? "text-signal" : ""}
                >
                  {liked ? <RiHeart3Fill size={20} /> : <RiHeart3Line size={20} />}
                </motion.span>
                {likes > 0 && <AnimatedNumber value={likes} />}
              </IconButton>
              <IconButton label={comments > 0 ? `${comments} comments` : "Comment"} onClick={onComments}>
                <RiChat3Line size={20} />
                {comments > 0 && <AnimatedNumber value={comments} />}
              </IconButton>
              <IconButton label={shares > 0 ? `Send (${shares} ${shares === 1 ? "share" : "shares"})` : "Send"} onClick={() => setSending(true)}>
                <RiSendPlaneLine size={20} />
                {shares > 0 && <AnimatedNumber value={shares} />}
              </IconButton>
              <IconButton label={saved ? "Remove from saved" : "Save"} pressed={saved} onClick={toggleSave}>
                <motion.span
                  key={saved ? "on" : "off"}
                  initial={{ scale: saved ? 0.6 : 1 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 600, damping: 15 }}
                >
                  {saved ? <RiBookmarkFill size={20} /> : <RiBookmarkLine size={20} />}
                </motion.span>
              </IconButton>
              <PostMenu post={post} onHide={onHide} />
            </div>
          </div>
          {post.text && <p className="-mt-1 text-[15px] leading-[18px] text-ink">{post.text}</p>}
        </div>
      </div>
      <SendSheet post={sending ? post : null} onClose={() => setSending(false)} />
      <SavedBar
        post={savedBar ? post : null}
        onDone={() => setSavedBar(false)}
        onCollection={() => {
          setSavedBar(false);
          setCollection(true);
        }}
      />
      <CollectionsSheet post={collection ? post : null} onClose={() => setCollection(false)} />
    </article>
  );
}

function IconButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className="inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-1.5 text-ink transition-transform duration-150 active:scale-90"
    >
      {children}
    </button>
  );
}

const REASONS = ["Spam", "Nudity or sexual content", "Harassment or hate", "Something else"];

/** ⋯ menu: hide the post for yourself, or report it to moderation. */
function PostMenu({
  post,
  onHide,
}: {
  post: ActivityResponse;
  onHide: () => void;
}) {
  const client = useFeedsClient();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"main" | "report">("main");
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

  async function report(reason: string) {
    setOpen(false);
    if (!client) return;
    try {
      // Sends the post to the moderation review queue in the Stream dashboard.
      await client.moderation.flag({
        entity_type: "stream:feeds:v3:activity",
        entity_id: post.id,
        entity_creator_id: post.user.id,
        reason,
      });
      toast("Reported. Thanks for letting us know.");
    } catch (err) {
      console.error(err);
      toast("Couldn't report right now");
    }
  }

  const item =
    "flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-ink/[0.04] active:bg-ink/[0.06]";

  return (
    <div ref={root} className="relative">
      <IconButton
        label="More"
        onClick={() => {
          setStep("main");
          setOpen((o) => !o);
        }}
      >
        <RiMoreFill size={20} />
      </IconButton>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, scale: 0.96, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 2 }}
            transition={{ type: "spring", stiffness: 480, damping: 34 }}
            style={{ transformOrigin: "bottom right" }}
            className="glass glass-panel absolute bottom-10 right-0 z-30 w-[244px] rounded-[20px] p-1.5"
          >
            {step === "main" ? (
              <>
                <button role="menuitem" type="button" className={item} onClick={() => (setOpen(false), onHide())}>
                  <RiEyeOffLine size={18} className="text-ink/65" />
                  Not interested
                </button>
                <button role="menuitem" type="button" className={`${item} text-signal-ink`} onClick={() => setStep("report")}>
                  <RiFlag2Line size={18} />
                  Report post
                </button>
              </>
            ) : (
              <>
                <button type="button" className={`${item} text-[13px] text-ink/65`} onClick={() => setStep("main")}>
                  <RiArrowLeftSLine size={18} />
                  Why are you reporting this?
                </button>
                {REASONS.map((r) => (
                  <button key={r} role="menuitem" type="button" className={item} onClick={() => report(r)}>
                    {r}
                  </button>
                ))}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function uniqueAuthors(posts: ActivityResponse[]) {
  const seen = new Map<string, ActivityResponse["user"]>();
  for (const p of posts) if (!seen.has(p.user.id)) seen.set(p.user.id, p.user);
  return [...seen.values()];
}
