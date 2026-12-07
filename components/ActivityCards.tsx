"use client";

// The Inbox's notification cards. Each kind of notification gets its
// own shape, built from the same Stream group:
//
// - Likes: your photo, large, with the likers' faces stacked on it.
// - Comments: what they said, with a reply field right there.
// - Follows: who it is, a Follow back button, and a strip of their photos.
// - Earlier (already read): one quiet line each.
//
// Everything comes from the aggregated group Stream sends: `activities`
// (newest first), `activity_count`, `user_count`, and each activity's
// `notification_context` (the post it's about, and the comment's text).
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { type AggregatedActivityResponse, useFeedsClient } from "@stream-io/feeds-react-sdk";
import { distinctActors, kindOf } from "@/lib/notification-text";
import { isRecent, timeAgo } from "@/lib/ui";
import { FRIEND_POSTS, LATER_POSTS } from "@/lib/demo-data";
import { PHOTO_SIZES } from "@/lib/photo-sizes";
import { AnimatedNumber } from "./AnimatedNumber";
import { Avatar } from "./Avatar";
import { FadeImage } from "./FadeImage";
import { FollowButton } from "./FollowButton";
import { RiArrowUpLine, RiChat3Fill, RiHeart3Fill, RiReplyFill, RiUserAddFill } from "@remixicon/react";
import { askForReplyBack } from "@/lib/reply-back";

type Group = AggregatedActivityResponse;

/** The post a like or comment is about (Stream's notification "target"). */
function targetOf(group: Group) {
  const target = group.activities[0]?.notification_context?.target;
  const media = target?.attachments?.[0];
  return {
    id: target?.id,
    caption: target?.text?.replace(/[.!]$/, ""),
    image: media?.image_url,
    thing: media?.type === "video" ? "video" : "photo",
  };
}

/** The unread dot and the time, top right of every card. */
function Meta({ group }: { group: Group }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 pt-0.5">
      <UnreadDot unread={!group.is_read} />
      <span className="text-[13px] tabular-nums text-muted">{timeAgo(group.updated_at)}</span>
    </span>
  );
}

/** Stream's `is_read` for the group: the dot shrinks away once it's read. */
function UnreadDot({ unread }: { unread: boolean }) {
  return (
    <span className="flex w-2 shrink-0 justify-center">
      <AnimatePresence>
        {unread && (
          <motion.span
            aria-label="Unread"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className="h-2 w-2 rounded-full bg-signal"
          />
        )}
      </AnimatePresence>
    </span>
  );
}

/** Shared wrapper: arrival animation, and a soft wash on cards that arrive while you watch. */
function Card({ fresh, children }: { group: Group; fresh: boolean; children: React.ReactNode }) {
  return (
    <motion.li
      layout
      initial={fresh ? { opacity: 0, y: -14 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 34 }}
      className="relative pb-6"
    >
      {fresh && (
        <motion.span
          aria-hidden
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 2.2, delay: 0.5, ease: "easeOut" }}
          className="pointer-events-none absolute -inset-x-2 -top-2 bottom-3 rounded-[22px] bg-signal/[0.07]"
        />
      )}
      <div className="relative">{children}</div>
    </motion.li>
  );
}

export function NotificationCard(props: {
  group: Group;
  fresh: boolean;
  onOpen: () => void;
  onOpenThread: (commentId: string) => void;
  onRead: () => void;
}) {
  const kind = kindOf(props.group);
  if (kind === "reaction") return <LikesCard {...props} />;
  if (kind === "comment" || kind === "reply") return <CommentsCard {...props} />;
  if (kind === "follow") return <FollowCard {...props} />;
  return <QuietRow group={props.group} onOpen={props.onOpen} />;
}

// ---- Likes ---------------------------------------------------------------

function LikesCard({ group, fresh, onOpen }: { group: Group; fresh: boolean; onOpen: () => void }) {
  const target = targetOf(group);
  const faces = distinctActors(group, 3);
  const [a, b] = faces;
  const total = group.user_count;
  const rest = Math.max(0, total - faces.length);
  const others = Math.max(0, total - (b ? 2 : 1));

  return (
    <Card group={group} fresh={fresh}>
      <button type="button" onClick={onOpen} className="block w-full text-left transition-transform duration-150 active:scale-[0.99]">
        <span className="relative block h-[184px] overflow-hidden rounded-[16px] bg-backdrop">
          {target.image && <FadeImage src={target.image} alt="" className="h-full w-full object-cover" />}
          <span className={`glass-panel absolute bottom-3 left-3 flex items-center gap-2 rounded-full py-[3px] pl-[3px] ${rest > 0 ? "pr-2.5" : "pr-[3px]"}`}>
            <span className="flex">
              {faces.map((f, i) => (
                <Avatar key={f.id} name={f.name} image={f.image} size={28} ringColor="var(--color-panel)" className={i > 0 ? "-ml-2" : ""} />
              ))}
            </span>
            {rest > 0 && (
              <span className="text-[13px] font-medium">
                +<AnimatedNumber value={rest} />
                {group.user_count_truncated ? "+" : ""}
              </span>
            )}
          </span>
        </span>
        <span className="mt-2.5 flex items-start gap-2.5">
          <span className="min-w-0 flex-1 text-[15px] leading-5">
            <span className="font-medium">
              {a?.name}
              {b && others === 0 ? ` and ${b.name}` : b ? `, ${b.name}` : ""}
            </span>
            {others > 0 && (
              <>
                {" "}and <AnimatedNumber value={others} /> {others === 1 ? "other" : "others"}
              </>
            )}{" "}
            liked your {target.thing}.
          </span>
          <Meta group={group} />
        </span>
      </button>
    </Card>
  );
}

// ---- Comments ------------------------------------------------------------

function CommentsCard({
  group,
  fresh,
  onOpen,
  onOpenThread,
  onRead,
}: {
  group: Group;
  fresh: boolean;
  onOpen: () => void;
  onOpenThread: (commentId: string) => void;
  onRead: () => void;
}) {
  const client = useFeedsClient();
  const target = targetOf(group);
  const latest = group.activities[0];
  const comment = latest?.notification_context?.trigger?.comment;
  const text = comment?.comment ?? latest?.text;
  const count = group.activity_count;
  const author = latest?.user;
  // A reply to your comment (Stream's `comment_reply`), rather than a comment on your post.
  const isReply = kindOf(group) === "reply";
  const others = Math.max(0, group.user_count - 1);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string>();
  const [thread, setThread] = useState<string>();

  // A threaded reply to their comment: `parent_id` is the comment's id, and
  // Stream notifies them (their own notification feed gets a `comment`).

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = reply.trim();
    if (!client || !body || !comment?.id || sending) return;
    setSending(true);
    try {
      const { comment: mine } = await client.addComment({ parent_id: comment.id, comment: body, create_notification_activity: true });
      setReply("");
      setSent(body);
      // The top of the thread, for "View thread" (their comment may itself be a reply).
      let top = (await client.getComment({ id: comment.id })).comment;
      for (let i = 0; top.parent_id && i < 3; i++) top = (await client.getComment({ id: top.parent_id })).comment;
      setThread(top.id);
      askForReplyBack(mine.id);
      if (!group.is_read) onRead();
    } catch (err) {
      console.error(err);
    } finally {
      setSending(false);
    }
  }

  return (
    <Card group={group} fresh={fresh}>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-2.5 text-left">
        {target.image ? (
          <FadeImage src={target.image} alt="" className="h-9 w-9 shrink-0 rounded-[10px] object-cover" />
        ) : (
          <span className="h-9 w-9 shrink-0 rounded-[10px] bg-backdrop" />
        )}
        <span className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-5">
          {/* Who, what, which post: readable at a glance. */}
          <span className="font-medium">{author?.name ?? "Someone"}</span>
          {others > 0 && ` and ${others} ${others === 1 ? "other" : "others"}`}
          {isReply ? " replied" : " commented"}
          {/* The caption in quotes, so it reads as the post's title, not part of the sentence. */}
          {target.caption ? ` on “${target.caption}”` : ` on your ${target.thing}`}
        </span>
        <Meta group={group} />
      </button>

      <div className="mt-3 pl-[46px]">
        {/* The newest comment, as a message from them. */}
        <button type="button" onClick={onOpen} className="flex w-fit max-w-full items-start gap-2 text-left">
          {author && <Avatar name={author.name ?? author.id} image={author.image} size={28} />}
          {/* The headline already names them, so the bubble is just what they said. */}
          <span className="min-w-0 rounded-[4px_18px_18px_18px] bg-bubble px-3.5 py-2 text-[15px] leading-5">{text}</span>
        </button>
        {count > 1 && (
          <button type="button" onClick={onOpen} className="ml-9 mt-1.5 block text-[13px] text-muted transition-colors hover:text-ink">
            View {count - 1} more {isReply ? (count - 1 === 1 ? "reply" : "replies") : count - 1 === 1 ? "comment" : "comments"}
          </button>
        )}

        {/* Your reply, once sent: on the right, like a message you sent. */}
        <AnimatePresence>
          {sent && (
            <motion.p
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              style={{ transformOrigin: "bottom right" }}
              className="ml-auto mt-2 w-fit max-w-[85%] rounded-[18px_18px_4px_18px] bg-ink px-3.5 py-2 text-[15px] leading-5 text-paper"
            >
              {sent}
            </motion.p>
          )}
        </AnimatePresence>
        {sent && thread && (
          <button
            type="button"
            onClick={() => onOpenThread(thread)}
            className="ml-auto mt-1.5 block text-[13px] text-muted transition-colors hover:text-ink"
          >
            View thread
          </button>
        )}

        {/* Reply without leaving the inbox. */}
        {comment?.id && (
          <form onSubmit={send} className="mt-2.5">
            <label className="flex h-9 items-center rounded-full bg-field pl-3.5 pr-1 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ink">
              <span className="sr-only">Reply to {author?.name}</span>
              <input
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                maxLength={200}
                placeholder={`Reply to ${author?.name}…`}
                className="min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-[14px] placeholder:text-muted focus-visible:outline-none!"
              />
              <AnimatePresence>
                {reply.trim() && (
                  <motion.button
                    type="submit"
                    aria-label="Send reply"
                    disabled={sending}
                    // Keep the keyboard up: tapping send shouldn't take the focus.
                    onMouseDown={(e) => e.preventDefault()}
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.9, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 30 }}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-paper disabled:opacity-60"
                  >
                    <RiArrowUpLine size={16} />
                  </motion.button>
                )}
              </AnimatePresence>
            </label>
          </form>
        )}
      </div>
    </Card>
  );
}

// ---- Follows -------------------------------------------------------------

/**
 * A few photos by this person, for the strip under "followed you". The demo's
 * cast members don't keep their own feeds, so their photos come from the demo
 * data. In a real app this is their `user` feed: `client.feed("user", id)`.
 */
function photosOf(handle: string): string[] {
  const own = [...FRIEND_POSTS, ...LATER_POSTS].filter((p) => p.author === handle).map((p) => p.image);
  const pool = Object.keys(PHOTO_SIZES).filter((p) => p.startsWith("/images/feed/") && !own.includes(p));
  let seed = [...handle].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  while (own.length < 3 && pool.length) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    own.push(pool.splice(seed % pool.length, 1)[0]);
  }
  return own.slice(0, 3);
}

/** Which of these people your `timeline` already follows, so the button says "Following". */
function useAlreadyFollowing(userIds: string[]) {
  const client = useFeedsClient();
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const key = userIds.join(",");
  useEffect(() => {
    const me = client?.state.getLatestValue().connected_user?.id;
    if (!client || !me || !key) return;
    client
      .queryFollows({
        filter: { source_feed: `timeline:${me}`, target_feed: { $in: key.split(",").map((id) => `user:${id}`) } },
        limit: 10,
      })
      .then((res) => setFollowing(new Set(res.follows.map((f) => f.target_feed.created_by.id))))
      .catch(console.error);
  }, [client, key]);
  return following;
}

function FollowCard({ group, fresh, onRead }: { group: Group; fresh: boolean; onRead: () => void }) {
  const faces = distinctActors(group, 3);
  const following = useAlreadyFollowing(faces.map((f) => f.id));
  const [first] = faces;
  const others = Math.max(0, group.user_count - 1);
  const single = group.user_count === 1 && !!first;

  return (
    <Card group={group} fresh={fresh}>
      <div className="flex items-center gap-2.5" onClick={() => !group.is_read && onRead()}>
        {single ? (
          <Avatar name={first.name} image={first.image} size={36} />
        ) : (
          <span className="relative h-9 w-9 shrink-0">
            {faces[1] && <Avatar name={faces[1].name} image={faces[1].image} size={24} ringColor="var(--color-paper)" className="absolute left-0 top-0" />}
            {first && <Avatar name={first.name} image={first.image} size={25} ringColor="var(--color-paper)" className="absolute bottom-0 right-0" />}
          </span>
        )}
        <span className="min-w-0 flex-1 text-[15px] leading-5">
          <span className="font-medium">{first?.name ?? "Someone"}</span>
          {others > 0 && (
            <>
              {" "}and <AnimatedNumber value={others} /> {others === 1 ? "other" : "others"}
            </>
          )}{" "}
          followed you
        </span>
        {single ? (
          <>
            <UnreadDot unread={!group.is_read} />
            <FollowButton userId={first.id} label="Follow back" tone="solid" initialFollowing={following.has(first.id)} onFollowed={() => !group.is_read && onRead()} />
          </>
        ) : (
          <Meta group={group} />
        )}
      </div>
      {/* Several people: the newest few, each with their own Follow back. */}
      {!single && (
        <ul className="mt-2 pl-[46px]">
          {faces.map((f) => (
            <li key={f.id} className="flex h-11 items-center gap-2.5">
              <Avatar name={f.name} image={f.image} size={28} />
              <span className="min-w-0 flex-1 truncate text-[14px]">{f.name}</span>
              <FollowButton userId={f.id} label="Follow back" initialFollowing={following.has(f.id)} onFollowed={() => !group.is_read && onRead()} />
            </li>
          ))}
        </ul>
      )}
      {single && (
        <div className="mt-2.5 flex gap-1 pl-[46px]">
          {photosOf(first.name).map((src, i, all) => (
            <FadeImage
              key={src}
              src={src}
              alt=""
              className={`h-[92px] min-w-0 flex-1 object-cover ${i === 0 ? "rounded-[12px_4px_4px_12px]" : i === all.length - 1 ? "rounded-[4px_12px_12px_4px]" : "rounded-[4px]"}`}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

// ---- Earlier -------------------------------------------------------------

/** The kind of notification, as a small badge on the person's avatar. */
function KindBadge({ kind }: { kind: ReturnType<typeof kindOf> }) {
  const Icon = kind === "reaction" ? RiHeart3Fill : kind === "follow" ? RiUserAddFill : kind === "reply" ? RiReplyFill : RiChat3Fill;
  return (
    <span
      aria-hidden
      className={`absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full ring-2 ring-paper ${
        kind === "reaction" ? "bg-signal text-white" : "bg-ink text-paper"
      }`}
    >
      <Icon size={10} />
    </span>
  );
}

/**
 * Read notifications: one line each, Instagram style. Who did it (their
 * avatar, with a badge for the kind), what they did, then the post on the right.
 */
export function QuietRow({ group, onOpen }: { group: Group; onOpen: () => void }) {
  const kind = kindOf(group);
  const target = targetOf(group);
  const [first, second] = distinctActors(group, 2);
  const n = group.activity_count;
  const others = Math.max(0, group.user_count - 1);
  const said = group.activities[0]?.notification_context?.trigger?.comment?.comment;
  const thing = target.caption ? `“${target.caption}”` : `your ${target.thing}`;

  let action: string;
  if (kind === "reaction") action = `liked ${thing}.`;
  else if (kind === "follow") action = "started following you.";
  else if (kind === "comment") action = n === 1 && said ? `commented: “${said}”` : `commented on ${thing}.`;
  else if (kind === "reply") action = n === 1 && said ? `replied: “${said}”` : `replied to you on ${thing}.`;
  else action = "interacted with you.";

  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 py-2 text-left transition-transform duration-150 active:scale-[0.99]">
        <span className="relative h-10 w-10 shrink-0">
          {second && others > 0 ? (
            <>
              <Avatar name={second.name} image={second.image} size={28} className="absolute left-0 top-0" />
              <Avatar name={first.name} image={first.image} size={29} ringColor="var(--color-paper)" className="absolute bottom-0 right-0" />
            </>
          ) : (
            first && <Avatar name={first.name} image={first.image} size={40} />
          )}
          <KindBadge kind={kind} />
        </span>
        <span className="line-clamp-2 min-w-0 flex-1 text-[14px] leading-[18px]">
          <span className="font-medium">{first?.name ?? "Someone"}</span>
          {others > 0 && ` and ${others} ${others === 1 ? "other" : "others"}`} {action}
          {/* The demo's seeded history is created moments before you arrive,
              so skip the time until it says something useful. */}
          {!isRecent(group.updated_at) && <span className="text-muted"> {timeAgo(group.updated_at)}</span>}
        </span>
        {kind !== "follow" && target.image && (
          <FadeImage src={target.image} alt="" className="h-10 w-10 shrink-0 rounded-[8px] object-cover" />
        )}
      </button>
    </li>
  );
}
