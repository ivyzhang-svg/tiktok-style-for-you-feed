"use client";

// Saving and unsaving a post (a Stream bookmark).
//
// A bookmark lives in one folder (a "collection") or in none, and
// `deleteBookmark` only finds it if you name that folder. So the app keeps
// track of where each save is, and if Stream says it isn't there, it asks
// Stream (`queryBookmarks`) and removes it from wherever it is.
import type { ActivityResponse, FeedsClient } from "@stream-io/feeds-react-sdk";

/** activity id → the folder its save is in (undefined: no folder). Set in this visit. */
const folderOf = new Map<string, string | undefined>();

const says = (err: unknown, text: string) => String((err as Error)?.message ?? err).toLowerCase().includes(text);

/** Call after moving a save into a collection. */
export function savedIn(activityId: string, folderId: string | undefined) {
  folderOf.set(activityId, folderId);
}

export async function save(client: FeedsClient, post: ActivityResponse) {
  try {
    await client.addBookmark({ activity_id: post.id });
  } catch (err) {
    if (!says(err, "already exists")) throw err; // saved already: that's fine
  }
  folderOf.set(post.id, undefined);
}

/** The folder this post's save is in now, as far as this visit knows. */
export function folderNow(post: ActivityResponse) {
  return folderOf.has(post.id) ? folderOf.get(post.id) : post.own_bookmarks?.[0]?.folder?.id;
}

export async function unsave(client: FeedsClient, post: ActivityResponse) {
  const folder = folderNow(post);
  try {
    await client.deleteBookmark({ activity_id: post.id, folder_id: folder });
  } catch (err) {
    if (!says(err, "can't be found") && !says(err, "not found")) throw err;
    // Not where we thought: find it, and remove it from wherever it is.
    const { bookmarks } = await client.queryBookmarks({ filter: { activity_id: post.id }, limit: 10 });
    for (const b of bookmarks) await client.deleteBookmark({ activity_id: post.id, folder_id: b.folder?.id });
  }
  folderOf.delete(post.id);
}
