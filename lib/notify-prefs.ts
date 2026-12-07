import "server-only";

// Which kinds of notification a person wants, kept on their Stream user as
// `custom.notify`. Stream creates a notification only when the write that
// causes it passes `create_notification_activity: true`, so the server reads
// these first and sets that flag per kind. The like, comment or follow still
// happens; it just doesn't land in their inbox.
import { getStreamClient } from "./stream-server";

export const NOTIFY_KINDS = ["likes", "comments", "replies", "follows"] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];
export type NotifyPrefs = Record<NotifyKind, boolean>;

const ALL_ON: NotifyPrefs = { likes: true, comments: true, replies: true, follows: true };

export async function getNotifyPrefs(userId: string): Promise<NotifyPrefs> {
  const { users } = await getStreamClient().queryUsers({ payload: { filter_conditions: { id: userId }, limit: 1 } });
  const saved = (users[0]?.custom?.notify ?? {}) as Partial<NotifyPrefs>;
  return { ...ALL_ON, ...saved };
}

export async function setNotifyPrefs(userId: string, prefs: Partial<NotifyPrefs>): Promise<NotifyPrefs> {
  const next = { ...(await getNotifyPrefs(userId)) };
  for (const kind of NOTIFY_KINDS) if (typeof prefs[kind] === "boolean") next[kind] = prefs[kind]!;
  await getStreamClient().updateUsersPartial({ users: [{ id: userId, set: { "custom.notify": next } }] });
  return next;
}
