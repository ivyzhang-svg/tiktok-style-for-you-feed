"use client";

// One row per notification group, the way short-video apps list activity:
// who (their face), what they did and when, then the post it's about as a
// small portrait thumbnail on the right. Comments get a Reply button that
// opens a field under the row. Follows get one row per person, with Follow back.
//
// Everything comes from the aggregated group Stream sends: `activities`
// (newest first), `activity_count`, `user_count`, `is_read`, and each
// activity's `notification_context` (the post it's about, and the comment).
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { type AggregatedActivityResponse, useFeedsClient } from "@stream-io/feeds-react-sdk";
import { RiArrowUpLine, RiChat3Fill, RiHeart3Fill, RiReplyFill, RiUserAddFill } from "@remixicon/react";
import { distinctActors, kindOf } from "@/lib/notification-text";
import { isRecent, timeAgo } from "@/lib/ui";
import { askForReplyBack } from "@/lib/reply-back";
import { AnimatedNumber } from "./AnimatedNumber";
import { Avatar } from "./Avatar";
import { FadeImage } from "./FadeImage";
import { FollowButton } from "./FollowButton";

type Group = AggregatedActivityResponse;

/** The post a like or comment is about (Stream's notification "target"). */
function targetOf(group: Group) {
  const media = group.activities[0]?.notification_context?.target?.attachments?.[0];
  return { image: media?.image_url, thing: media?.type === "video" ? "video" : "photo" };
}

/** "rafa.k and 4 others": the newest person, and how many more. */
function Who({ group }: { group: Group }) {
  const [first] = distinctActors(group, 1);
  const others = Math.max(0, group.user_count - 1);
  return (
    <span className="font-semibold">
      {first?.name ?? "Someone"}
      {others > 0 && (
        <span className="font-normal">
          {" "}and <AnimatedNumber value={others} />
          {group.user_count_truncated ? "+" : ""} {others === 1 ? "other" : "others"}
        </span>
      )}
    </span>
  );
}

/** Their face, or two overlapping faces when several people did it, with a small badge for the kind. */
function Faces({ group }: { group: Group }) {
  const kind = kindOf(group);
  const [first, second] = distinctActors(group, 2);
  const Icon = kind === "reaction" ? RiHeart3Fill : kind === "follow" ? RiUserAddFill : kind === "reply" ? RiReplyFill : RiChat3Fill;
  return (
    <span className="relative h-12 w-12 shrink-0">
      {second ? (
        <>
          <Avatar name={second.name} image={second.image} size={34} className="absolute left-0 top-0" />
          <Avatar name={first.name} image={first.image} size={36} ringColor="var(--color-paper)" className="absolute bottom-0 right-0" />
        </>
      ) : (
        first && <Avatar name={first.name} image={first.image} size={48} />
      )}
      <span
        aria-hidden
        className={`absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full ring-2 ring-paper ${
          kind === "reaction" ? "bg-signal text-white" : "bg-ink text-paper"
        }`}
      >
        <Icon size={10} />
      </span>
    </span>
  );
}

/** Which of these people your `timeline` already follows, so the button says "Following". */
export function useAlreadyFollowing(userIds: string[]) {
  const client = useFeedsClient();
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const key = userIds.join(",");
  useEffect(() => {
    const me = client?.state.getLatestValue().connected_user?.id;
    if (!client || !me || !key) return;
    client
      .queryFollows({
        filter: { source_feed: `timeline:${me}`, target_feed: { $in: key.split(",").map((id) => `user:${id}`) } },
        limit: 30,
      })
      .then((res) => setFollowing(new Set(res.follows.map((f) => f.target_feed.created_by.id))))
      .catch(console.error);
  }, [client, key]);
  return following;
}

export function InboxRow({
  group,
  fresh,
  onOpen,
  onOpenThread,
  onRead,
}: {
  group: Group;
  /** Arrived while the Inbox was open: slides in. */
  fresh: boolean;
  onOpen: () => void;
  onOpenThread: (commentId: string) => void;
  onRead: () => void;
}) {
  const kind = kindOf(group);
  const target = targetOf(group);
  const latest = group.activities[0];
  const comment = latest?.notification_context?.trigger?.comment;
  const said = comment?.comment ?? latest?.text;
  const n = group.activity_count;
  const [replying, setReplying] = useState(false);

  let action: string;
  if (kind === "reaction") action = `liked your ${target.thing}.`;
  else if (kind === "comment") action = n === 1 && said ? `commented: ${said}` : `left ${n} comments on your ${target.thing}.`;
  else if (kind === "reply") action = n === 1 && said ? `replied to your comment: ${said}` : `replied to your comment ${n} times.`;
  else action = "interacted with you.";

  // The demo's seeded history is created moments before you arrive, so
  // leave the time off until it says something useful.
  const when = !isRecent(group.updated_at) || !group.is_read ? timeAgo(group.updated_at) : "";
  const canReply = (kind === "comment" || kind === "reply") && !!comment?.id;

  return (
    <motion.li
      layout="position"
      initial={fresh ? { opacity: 0, y: -12 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 34 }}
      className="relative"
    >
      {/* Unread: a faint wash behind the row, gone once Stream marks it read. */}
      <AnimatePresence>
        {!group.is_read && (
          <motion.span
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 bg-signal/[0.05]"
          />
        )}
      </AnimatePresence>
      <div className="relative flex items-center gap-3 px-5 py-2.5">
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label={group.is_read ? undefined : "Unread"}
        >
          <Faces group={group} />
          <span className="min-w-0 flex-1 text-[14px] leading-[19px]">
            <span className="block truncate">
              <Who group={group} />
            </span>
            <span className="line-clamp-2 text-ink/80">
              {action}
              {when && <span className="text-muted"> {when}</span>}
            </span>
          </span>
        </button>
        {target.image && (
          <button type="button" onClick={onOpen} aria-label={`Open your ${target.thing}`} className="shrink-0">
            <FadeImage src={target.image} alt="" className="h-[58px] w-[44px] rounded-[4px] object-cover" />
          </button>
        )}
      </div>
      {canReply && (
        <div className="relative -mt-1 pb-2.5 pl-[80px] pr-5">
          {!replying ? (
            <button
              type="button"
              onClick={() => setReplying(true)}
              className="h-7 rounded-[6px] bg-ink/[0.06] px-3 text-[13px] font-medium transition-[background-color,transform] duration-150 hover:bg-ink/[0.09] active:scale-95"
            >
              Reply
            </button>
          ) : (
            <ReplyField
              commentId={comment!.id}
              to={latest?.user.name ?? "them"}
              onSent={() => !group.is_read && onRead()}
              onOpenThread={onOpenThread}
            />
          )}
        </div>
      )}
    </motion.li>
  );
}

/** A threaded reply to their comment, without leaving the Inbox. */
function ReplyField({
  commentId,
  to,
  onSent,
  onOpenThread,
}: {
  commentId: string;
  to: string;
  onSent: () => void;
  onOpenThread: (commentId: string) => void;
}) {
  const client = useFeedsClient();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string>();
  const [thread, setThread] = useState<string>();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!client || !body || sending) return;
    setSending(true);
    try {
      // `parent_id` makes it a reply; Stream notifies the person you're answering.
      const { comment: mine } = await client.addComment({ parent_id: commentId, comment: body, create_notification_activity: true });
      setText("");
      setSent(body);
      // The top of the thread, for "View thread" (their comment may itself be a reply).
      let top = (await client.getComment({ id: commentId })).comment;
      for (let i = 0; top.parent_id && i < 3; i++) top = (await client.getComment({ id: top.parent_id })).comment;
      setThread(top.id);
      askForReplyBack(mine.id);
      onSent();
    } catch (err) {
      console.error(err);
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="text-[13px] leading-[18px]">
        <span className="text-muted">You replied: </span>
        {sent}
        {thread && (
          <button type="button" onClick={() => onOpenThread(thread)} className="ml-2 font-medium text-muted transition-colors hover:text-ink">
            View thread
          </button>
        )}
      </motion.p>
    );
  }

  return (
    <form onSubmit={send}>
      <label className="flex h-9 items-center rounded-full bg-field pl-3.5 pr-1 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ink">
        <span className="sr-only">Reply to {to}</span>
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={200}
          placeholder={`Reply to ${to}…`}
          className="min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-[14px] placeholder:text-muted focus-visible:outline-none!"
        />
        <AnimatePresence>
          {text.trim() && (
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
  );
}

/**
 * The "New followers" row at the top of the Inbox: who followed you most
 * recently, and how many follows you haven't opened yet. Tapping it shows
 * only follows.
 */
export function NewFollowersRow({ groups, onOpen }: { groups: Group[]; onOpen: () => void }) {
  const follows = groups.filter((g) => kindOf(g) === "follow");
  const unread = follows.filter((g) => !g.is_read).reduce((n, g) => n + g.activity_count, 0);
  const [latest] = follows.length ? distinctActors(follows[0], 1) : [];
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-5 py-2.5 text-left transition-colors hover:bg-ink/[0.03]">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2f8cff] text-white">
        <RiUserAddFill size={22} aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-[14px] leading-[19px]">
        <span className="block font-semibold">New followers</span>
        <span className="block truncate text-muted">
          {latest ? `${latest.name} started following you.` : "When someone follows you, you'll see it here."}
        </span>
      </span>
      {unread > 0 && (
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-signal px-1.5 text-[12px] font-semibold text-white tabular-nums">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}

/**
 * Follows: one row per person, each with Follow back, instead of "cruz.sunday
 * and 4 others". Stream still groups them (follows of you, per day); this only
 * lists the group's activities one by one.
 */
export function FollowRows({
  group,
  fresh,
  following,
  onRead,
}: {
  group: Group;
  fresh: boolean;
  following: Set<string>;
  onRead: () => void;
}) {
  const seen = new Set<string>();
  const people = group.activities.filter((a) => !seen.has(a.user.id) && seen.add(a.user.id));
  return (
    <>
      {people.map((a) => (
        <motion.li
          key={a.id}
          layout="position"
          initial={fresh ? { opacity: 0, y: -12 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
          className="relative"
        >
          <AnimatePresence>
            {!group.is_read && (
              <motion.span
                aria-hidden
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="pointer-events-none absolute inset-0 bg-signal/[0.05]"
              />
            )}
          </AnimatePresence>
          <div className="relative flex items-center gap-3 px-5 py-2.5" onClick={() => !group.is_read && onRead()}>
            <Avatar name={a.user.name ?? a.user.id} image={a.user.image} size={48} />
            <span className="min-w-0 flex-1 text-[14px] leading-[19px]">
              <span className="block truncate font-semibold">{a.user.name ?? a.user.id}</span>
              <span className="block text-ink/80">
                started following you.
                {(!isRecent(a.created_at) || !group.is_read) && <span className="text-muted"> {timeAgo(a.created_at)}</span>}
              </span>
            </span>
            <FollowButton
              userId={a.user.id}
              label="Follow back"
              tone="solid"
              initialFollowing={following.has(a.user.id)}
              onFollowed={() => !group.is_read && onRead()}
            />
          </div>
        </motion.li>
      ))}
    </>
  );
}
