// Turns one aggregated notification group from Stream into what the inbox
// row shows: "alex.morgan and 4 others · Liked your photo".
//
// Stream does the grouping on the server. Each group already tells us:
//   - activity_count: how many notifications are in the group (always exact)
//   - user_count: how many different people caused them
//   - user_count_truncated: true if user_count was capped (show "99+")
//   - activities: the notifications themselves, newest first
// We only have to pick the words.
import type { AggregatedActivityResponse } from "@stream-io/feeds-react-sdk";

export type Actor = { id: string; name: string; image?: string };
export type NotificationKind = "reaction" | "comment" | "reply" | "follow" | "other";

/** Up to `max` distinct people in the group, newest first. */
export function distinctActors(group: AggregatedActivityResponse, max = 2): Actor[] {
  const seen = new Map<string, Actor>();
  for (const activity of group.activities) {
    const { id, name, image } = activity.user;
    if (!seen.has(id)) seen.set(id, { id, name: name ?? id, image });
    if (seen.size >= max) break;
  }
  return [...seen.values()];
}

export function kindOf(group: AggregatedActivityResponse): NotificationKind {
  const type = group.activities[0]?.type;
  // Stream sends `comment_reply` when someone replies to your comment.
  if (type === "comment_reply") return "reply";
  return type === "reaction" || type === "comment" || type === "follow" ? type : "other";
}

export function describeGroup(group: AggregatedActivityResponse) {
  const latest = group.activities[0];
  const kind = kindOf(group);
  const actors = distinctActors(group, 2);
  const others = Math.max(0, group.user_count - 1);

  // The post this is about (Stream includes it as the notification "target").
  const target = latest?.notification_context?.target?.attachments?.[0];
  const thing = target?.type === "video" ? "video" : "photo";

  let action: string;
  if (kind === "reaction") action = `Liked your ${thing}`;
  else if (kind === "follow") action = "Followed you";
  else if (kind === "comment" || kind === "reply") {
    const text = latest?.notification_context?.trigger?.comment?.comment ?? latest?.text;
    action =
      group.activity_count === 1 && text
        ? `“${text}”`
        : kind === "reply"
          ? `Replied ${group.activity_count} times`
          : `Commented ${group.activity_count} times`;
  } else action = "Interacted with you";

  const thumbnail = target?.image_url;

  return { kind, actors, others, truncated: group.user_count_truncated, action, thumbnail };
}
