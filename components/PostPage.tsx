"use client";

// One post, full page: the photo, who posted it and their caption, then the
// conversation, with the comment box pinned to the bottom (on a phone, the
// keyboard rises under it). A photo opens as its own page. A video in For You
// opens just its comments, in a sheet over the video, which keeps playing.
//
// Everything here is Stream Feeds:
//   - `useActivityComments` loads the comments into the feed's state, and the
//     watched feed keeps them live (new comments from anyone slide in)
//   - `client.addComment` posts one
//   - post likes are activity reactions, comment likes are comment reactions
//   - replies are comments with a `parent_id`. `useActivityComments({ parentComment })`
//     loads a comment's replies, and `comment.reply_count` says how many there are.
//     Replies nest: a reply can have replies of its own.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  type ActivityResponse,
  type CommentResponse,
  type Feed,
  useActivityComments,
  useClientConnectedUser,
  useFeedsClient,
} from "@stream-io/feeds-react-sdk";
import { RiArrowLeftLine, RiCloseLine, RiHeart3Fill, RiHeart3Line } from "@remixicon/react";
import { askForReplyBack } from "@/lib/reply-back";
import { photoAspect } from "@/lib/photo-sizes";
import { timeAgo } from "@/lib/ui";
import { AnimatedNumber } from "./AnimatedNumber";
import { Avatar } from "./Avatar";
import { PostMedia, mediaOf } from "./PostMedia";

export function PostPage({
  feed,
  activity,
  focusComposer = false,
  thread,
  sheet = false,
  onClose,
}: {
  feed: Feed;
  activity: ActivityResponse | null;
  /** Just the comments, in a sheet over what's behind (For You), instead of a full page. */
  sheet?: boolean;
  /** Put the cursor in the comment box on open (when opened from the comment icon). */
  focusComposer?: boolean;
  /** A comment whose replies open right away, scrolled into view (from Activity). */
  thread?: string;
  onClose: () => void;
}) {
  // Portal to <body> so the page isn't affected by the views' transitions.
  // (The demo only renders after the session loads in the browser.)
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {activity && (
        <Page key={activity.id} feed={feed} activity={activity} focusComposer={focusComposer} thread={thread} sheet={sheet} onClose={onClose} />
      )}
    </AnimatePresence>,
    // Inside the app's frame, so on wide screens it opens inside the phone.
    document.getElementById("app-frame") ?? document.body,
  );
}

function Page({
  feed,
  activity,
  focusComposer,
  thread,
  sheet,
  onClose,
}: {
  feed: Feed;
  activity: ActivityResponse;
  focusComposer: boolean;
  thread?: string;
  sheet: boolean;
  onClose: () => void;
}) {
  const client = useFeedsClient();
  const me = useClientConnectedUser();
  const { comments = [], loadNextPage, has_next_page, is_loading_next_page, comments_pagination } = useActivityComments({
    feed,
    activity,
  });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const keyboard = useKeyboardInset();
  const image = activity.attachments?.[0]?.image_url;
  const author = activity.user.name ?? activity.user.id;
  const mine = activity.user.id === me?.id;

  // Threads: which comments have their replies showing, and who you're replying to.
  const [openThreads, setOpenThreads] = useState<Set<string>>(() => new Set(thread ? [thread] : []));
  const [replyTo, setReplyTo] = useState<{ parent: CommentResponse; name: string } | null>(null);
  const toggleThread = (id: string) =>
    setOpenThreads((open) => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  function startReply(target: CommentResponse) {
    setReplyTo({ parent: target, name: target.user.name ?? target.user.id });
    input.current?.focus();
  }

  // Opened from Activity on a thread: bring that comment into view once it loads.
  const scrolled = useRef(false);
  useEffect(() => {
    if (!thread || scrolled.current || !comments.some((c) => c.id === thread)) return;
    scrolled.current = true;
    setTimeout(() => document.getElementById(`comment-${thread}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 350);
  }, [thread, comments]);

  // Load the first page of comments when the page opens.
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    // `depth` brings each comment's replies along, so "View 4 replies" can
    // count the whole conversation, not just the direct replies.
    loadNextPage({ limit: 25, sort: "first", depth: 3, replies_limit: 10 }).catch(console.error);
  }, [loadNextPage]);

  // Behave like a pushed screen: the phone's back gesture (or Esc) closes it.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  const pushed = useRef(false);
  useEffect(() => {
    // Once per open (React's dev mode runs effects twice).
    if (!pushed.current) history.pushState({ ...history.state, post: activity.id }, "");
    pushed.current = true;
    const onPop = () => close.current();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && history.back();
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
    };
  }, [activity.id]);

  useEffect(() => {
    if (focusComposer) setTimeout(() => input.current?.focus(), 320);
  }, [focusComposer]);

  // Post likes
  const likes = activity.reaction_groups?.like?.count ?? 0;
  const liked = activity.own_reactions?.some((r) => r.type === "like") ?? false;
  function toggleLike() {
    if (!client) return;
    (liked
      ? client.deleteActivityReaction({ activity_id: activity.id, type: "like" })
      : client.addActivityReaction({ activity_id: activity.id, type: "like" })
    ).catch(console.error);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const comment = text.trim();
    if (!client || !comment || sending) return;
    setSending(true);
    try {
      if (replyTo) {
        // A reply: `parent_id` puts it in that comment's thread.
        const { comment: reply } = await client.addComment({
          parent_id: replyTo.parent.id,
          comment,
        });
        // Open the thread it went into (top-level ones; nested ones open in place).
        setOpenThreads((open) => new Set(open).add(replyTo.parent.parent_id ?? replyTo.parent.id));
        setReplyTo(null);
        askForReplyBack(reply.id);
        revealComment(reply.id);
      } else {
        const { comment: added } = await client.addComment({
          object_id: activity.id,
          object_type: "activity",
          comment,
        });
        revealComment(added.id);
      }
      setText("");
    } catch (err) {
      console.error(err);
    } finally {
      setSending(false);
    }
  }

  const count = Math.max(activity.comment_count ?? 0, comments.length);
  const loading = !comments_pagination && comments.length === 0;

  return (
    <>
      {/* The sheet's backdrop: the video stays visible (and playing) above it. */}
      {sheet && (
        <motion.button
          type="button"
          aria-label="Close comments"
          onClick={() => history.back()}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] mx-auto w-full max-w-[440px] bg-black/30"
        />
      )}
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={sheet ? "Comments" : `${author}'s photo`}
        initial={sheet ? { y: "100%" } : { x: "100%" }}
        animate={sheet ? { y: 0 } : { x: 0 }}
        exit={sheet ? { y: "100%" } : { x: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 40 }}
        // Ease with the keyboard instead of snapping when it opens or closes.
        style={{ bottom: keyboard, transition: "bottom 220ms ease-out" }}
        className={
          sheet
            ? "fixed inset-x-0 z-[60] mx-auto flex h-[70dvh] w-full max-w-[440px] flex-col rounded-t-[20px] bg-paper text-ink shadow-[0_-12px_40px_rgba(0,0,0,0.18)]"
            : "fixed inset-x-0 top-[var(--status-h,0px)] z-50 mx-auto flex w-full max-w-[440px] flex-col bg-paper shadow-[-12px_0_40px_rgba(0,0,0,0.10)]"
        }
      >
        {sheet && (
          <header className="relative flex h-12 shrink-0 items-center justify-center">
            <h1 className="flex items-baseline gap-1.5 text-[14px] font-medium">
              {count > 0 && <AnimatedNumber value={count} />}
              {count === 0 ? "Comments" : count === 1 ? "comment" : "comments"}
            </h1>
            <button
              type="button"
              onClick={() => history.back()}
              aria-label="Close"
              className="absolute right-2 grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-ink/[0.05] active:scale-95"
            >
              <RiCloseLine size={20} />
            </button>
          </header>
        )}
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!sheet && (
            <>
              <header className="top-bar flex h-14 items-center gap-3 px-3">
                <button
                  type="button"
                  onClick={() => history.back()}
                  aria-label="Back"
                  className="grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-ink/[0.05] active:scale-95"
                >
                  <RiArrowLeftLine size={20} />
                </button>
                <h1 className="text-[17px] font-medium tracking-[-0.02em]">{mediaOf(activity).video ? "Video" : "Photo"}</h1>
              </header>

              <PostMedia
                post={activity}
                className="block max-h-[68dvh] w-full object-cover"
                style={{ aspectRatio: photoAspect(image) }}
              />

              {/* The poster's own block, laid out like the feed: avatar top-aligned
                  with the handle, caption right under it. */}
              <div className="flex gap-3 px-4 pt-3.5">
                <Avatar name={author} image={activity.user.image} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start">
                    <p className="min-w-0 flex-1 truncate text-[14px] leading-4">
                      <span className="font-medium">{author}</span>
                      <span className="text-muted"> · {timeAgo(activity.created_at)}</span>
                    </p>
                    <button
                      type="button"
                      onClick={toggleLike}
                      aria-pressed={liked}
                      aria-label={liked ? "Unlike" : "Like"}
                      className="-mr-1.5 -mt-[8px] inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-1.5 text-[13px] transition-transform active:scale-90"
                    >
                      <span className={liked ? "text-signal" : ""}>{liked ? <RiHeart3Fill size={20} /> : <RiHeart3Line size={20} />}</span>
                      {likes > 0 && <AnimatedNumber value={likes} />}
                    </button>
                  </div>
                  {activity.text && <p className="-mt-1 text-[15px] leading-[18px]">{activity.text}</p>}
                </div>
              </div>

              <h2 className="mx-4 mt-4 flex items-baseline gap-1.5 border-t border-line pb-1 pt-3 text-[13px] text-muted">
                Comments
                {count > 0 && <AnimatedNumber value={count} />}
              </h2>
            </>
          )}

          {loading ? (
            <ul aria-label="Loading comments" className="space-y-4 px-4 py-3">
              {[0, 1, 2].map((i) => (
                <li key={i} className="flex gap-3">
                  <span className="h-8 w-8 shrink-0 rounded-full bg-backdrop motion-safe:animate-pulse" />
                  <span className="h-9 flex-1 rounded-xl bg-backdrop motion-safe:animate-pulse" />
                </li>
              ))}
            </ul>
          ) : comments.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-muted">No comments yet. Say something nice.</p>
          ) : (
            <ul className="px-4 pb-4">
              <AnimatePresence initial={false}>
                {comments.map((c) => (
                  <CommentRow
                    key={c.id}
                    feed={feed}
                    comment={c}
                    meId={me?.id}
                    authorId={activity.user.id}
                    open={openThreads.has(c.id)}
                    onToggle={() => toggleThread(c.id)}
                    onReply={startReply}
                  />
                ))}
              </AnimatePresence>
            </ul>
          )}

          {has_next_page && (
            <button
              type="button"
              onClick={() => loadNextPage({ limit: 25 })}
              disabled={is_loading_next_page}
              className="mx-auto mb-4 block rounded-full px-4 py-2 text-sm text-muted hover:text-ink"
            >
              {is_loading_next_page ? "Loading…" : "More comments"}
            </button>
          )}
        </div>

        <form
          onSubmit={send}
          className="flex shrink-0 flex-wrap items-center gap-x-3 bg-paper px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-3 shadow-[0_-0.5px_0_rgba(17,17,17,0.06)]"
        >
          <AnimatePresence initial={false}>
            {replyTo && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="w-full overflow-hidden"
              >
                <div className="flex items-center justify-between pb-2.5 pl-11 text-[13px] text-muted">
                  <span className="min-w-0 truncate">
                    Replying to <span className="font-medium text-ink">{replyTo.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => (setReplyTo(null), setText(""))}
                    aria-label="Cancel reply"
                    className="-mr-1.5 grid h-7 w-7 place-items-center rounded-full hover:bg-ink/[0.05]"
                  >
                    <RiCloseLine size={16} />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <Avatar name={me?.name ?? "you"} image={me?.image} size={32} />
          <label className="flex h-11 flex-1 items-center rounded-full bg-ink/[0.05] pl-4 pr-1.5 ring-ink/25 focus-within:ring-2">
            <span className="sr-only">Add a comment</span>
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={280}
              enterKeyHint="send"
              placeholder={replyTo ? `Reply to ${replyTo.name}…` : mine ? "Add a comment…" : `Add a comment for ${author}…`}
              className="min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-muted focus:outline-none focus-visible:outline-none!"
            />
            <AnimatePresence>
              {text.trim() && (
                <motion.button
                  type="submit"
                  disabled={sending}
                  // Keep the focus (and the phone's keyboard) in the comment box:
                  // tapping Post would otherwise close the keyboard and jump the page.
                  onMouseDown={(e) => e.preventDefault()}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="h-8 rounded-full bg-ink px-3.5 text-[13px] font-medium text-paper disabled:opacity-60"
                >
                  Post
                </motion.button>
              )}
            </AnimatePresence>
          </label>
        </form>
      </motion.section>
    </>
  );
}

type ReplyHandler = (target: CommentResponse) => void;

function CommentRow({
  feed,
  comment,
  meId,
  authorId,
  parent,
  open = false,
  onToggle,
  onReply,
}: {
  feed: Feed;
  comment: CommentResponse;
  meId?: string;
  /** Who posted the photo: their comments get an "Author" tag, like Reddit's OP. */
  authorId: string;
  /** Set when this row is a reply: the comment whose thread it's in. */
  parent?: CommentResponse;
  open?: boolean;
  onToggle?: () => void;
  onReply: ReplyHandler;
}) {
  const client = useFeedsClient();
  const liked = comment.own_reactions?.some((r) => r.type === "like") ?? false;
  const likes = comment.reaction_groups?.like?.count ?? 0;
  const mine = comment.user.id === meId;
  const isReply = !!parent;
  const replies = Math.max(comment.reply_count ?? 0, threadSize(comment));
  // Replying to a reply: say who it's for, since deeper replies sit in one column.
  const to = parent?.parent_id ? (parent.user.name ?? parent.user.id) : null;

  function toggleLike() {
    if (!client) return;
    (liked
      ? client.deleteCommentReaction({ id: comment.id, type: "like" })
      : client.addCommentReaction({ id: comment.id, type: "like" })
    ).catch(console.error);
  }

  return (
    <motion.li
      layout="position"
      id={`comment-${comment.id}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ type: "spring", stiffness: 400, damping: 36 }}
      className={`relative ${isReply ? "py-2" : "py-2.5"}`}
    >
      {/* An open thread: a line from under the comment's avatar down past its replies. */}
      {!isReply && open && <span aria-hidden className="absolute bottom-6 left-[15.5px] top-[50px] w-px rounded-full bg-ink/10" />}
      {/* A reply: a short curve from the thread line into its avatar. */}
      {isReply && (
        <span aria-hidden className="absolute left-[-28.5px] top-0 h-[20px] w-[24px] rounded-bl-[12px] border-b border-l border-ink/10" />
      )}
      <div className="flex gap-3">
        <Avatar name={comment.user.name ?? comment.user.id} image={comment.user.image} size={isReply ? 24 : 32} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-4">
            <span className="font-medium">{comment.user.name ?? comment.user.id}</span>
            {comment.user.id === authorId && (
              <span className="ml-1.5 rounded-[5px] bg-ink/[0.07] px-1.5 py-px align-[1px] text-[11px] font-medium text-ink/70">Author</span>
            )}
            {/* Who it replies to reads as a name; the time is set apart with a dot,
                like the post header, so "to ivy.somewhere" and "now" never run together. */}
            {to && (
              <span className="text-muted">
                {" "}to <span className="font-medium text-ink/75">{to}</span>
              </span>
            )}
            <span className="text-muted"> · {timeAgo(comment.created_at)}</span>
          </p>
          <p className="mt-0.5 text-[15px] leading-5 [overflow-wrap:anywhere]">
            {comment.text}
          </p>
          <div className="mt-1 flex gap-4 text-[12px] font-medium text-muted">
            <button type="button" onClick={() => onReply(comment)} className="hover:text-ink">
              Reply
            </button>
            {mine && (
              <button
                type="button"
                onClick={() => client?.deleteComment({ id: comment.id }).catch(console.error)}
                className="hover:text-ink"
              >
                Delete
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={toggleLike}
          aria-pressed={liked}
          aria-label={liked ? "Unlike comment" : "Like comment"}
          className="flex w-8 shrink-0 flex-col items-center pt-1 text-[11px] text-muted transition-transform active:scale-90"
        >
          <span className={liked ? "text-signal" : ""}>{liked ? <RiHeart3Fill size={15} /> : <RiHeart3Line size={15} />}</span>
          {likes > 0 && <AnimatedNumber value={likes} />}
        </button>
      </div>

      {/* Replies to a reply follow right under it, in the same column. */}
      {isReply && replies > 0 && <Replies feed={feed} parent={comment} meId={meId} authorId={authorId} onReply={onReply} />}

      {/* The thread: a toggle, then the replies indented under the comment. */}
      {!isReply && (replies > 0 || open) && (
        <div className="pl-[44px]">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="mt-2 flex items-center gap-2.5 text-[12px] font-medium text-muted hover:text-ink"
          >
            <span aria-hidden className="h-px w-6 bg-muted/50" />
            {open ? "Hide replies" : `View ${replies} ${replies === 1 ? "reply" : "replies"}`}
          </button>
          {open && <Replies feed={feed} parent={comment} meId={meId} authorId={authorId} onReply={onReply} />}
        </div>
      )}
    </motion.li>
  );
}

/** One comment's replies, loaded from Stream when the thread opens. */
function Replies({
  feed,
  parent,
  meId,
  authorId,
  onReply,
}: {
  feed: Feed;
  parent: CommentResponse;
  meId?: string;
  authorId: string;
  onReply: ReplyHandler;
}) {
  const { comments: replies = [], loadNextPage, has_next_page, is_loading_next_page, comments_pagination } = useActivityComments({
    feed,
    parentComment: parent,
  });
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadNextPage({ limit: 10, sort: "first" }).catch(console.error);
  }, [loadNextPage]);

  if (!comments_pagination && replies.length === 0) {
    return <p className="py-2 text-[12px] text-muted">Loading replies…</p>;
  }
  return (
    <>
      <ul className="pt-1">
        <AnimatePresence initial={false}>
          {replies.map((r) => (
            <CommentRow key={r.id} feed={feed} comment={r} meId={meId} authorId={authorId} parent={parent} onReply={onReply} />
          ))}
        </AnimatePresence>
      </ul>
      {has_next_page && (
        <button
          type="button"
          onClick={() => loadNextPage({ limit: 10 })}
          disabled={is_loading_next_page}
          className="py-1 text-[12px] font-medium text-muted hover:text-ink"
        >
          {is_loading_next_page ? "Loading…" : "More replies"}
        </button>
      )}
    </>
  );
}

/**
 * How far the on-screen keyboard covers the bottom of the page. iOS Safari
 * overlays the keyboard instead of resizing the page, so the page's bottom is
 * lifted by the difference between the layout and the visible viewport.
 */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/** Every reply under a comment, at any depth, from what `depth` loaded. */
function threadSize(comment: CommentResponse & { replies?: CommentResponse[] }): number {
  return (comment.replies ?? []).reduce((n, r) => n + 1 + threadSize(r), 0);
}

/**
 * Once your new comment (or reply) is on screen, bring it into view and give
 * it a brief grey wash, so you can see where it went. New comments go at the
 * end of the list, often below what you were looking at.
 */
function revealComment(id: string) {
  const started = performance.now();
  const look = () => {
    const el = document.getElementById(`comment-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      el.animate([{ backgroundColor: "rgba(128,128,128,0.18)" }, { backgroundColor: "rgba(128,128,128,0)" }], {
        duration: 1800,
        easing: "ease-out",
      });
    } else if (performance.now() - started < 3000) {
      requestAnimationFrame(look);
    }
  };
  requestAnimationFrame(look);
}
