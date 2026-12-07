"use client";

// Saving, the way photo apps do it: tap Save, a "Saved" bar slides up with
// "Save to collection", and that opens your collections.
//
// In Stream, a save is a bookmark (`addBookmark`), which also counts in the
// post's `bookmark_count`, part of the For You score. Collections are
// bookmark folders: `queryBookmarkFolders` lists yours, and `updateBookmark`
// moves a bookmark into one (`new_folder_id`) or into a new one (`new_folder`).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { type ActivityResponse, useFeedsClient } from "@stream-io/feeds-react-sdk";
import { RiAddLine, RiCloseLine, RiFolderLine } from "@remixicon/react";
import { toast } from "./Toast";
import { folderNow, savedIn } from "@/lib/saves";
import { useEscape } from "@/lib/use-escape";

const portal = (node: React.ReactNode) =>
  typeof document === "undefined" ? null : createPortal(node, document.getElementById("app-frame") ?? document.body);

/** The bar that slides up after a save, for a few seconds. */
export function SavedBar({ post, onCollection, onDone }: { post: ActivityResponse | null; onCollection: () => void; onDone: () => void }) {
  // Hides itself after a few seconds; a new save starts the timer again.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (!post) return;
    window.dispatchEvent(new Event("overlay")); // the Demo button's hint steps aside
    const t = setTimeout(() => done.current(), 5000);
    return () => clearTimeout(t);
  }, [post]);

  const poster = post?.attachments[0]?.image_url;
  return portal(
    <AnimatePresence>
      {post && (
        <motion.div
          key={post.id}
          role="status"
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          transition={{ type: "spring", stiffness: 460, damping: 36 }}
          style={{ bottom: "calc(56px + max(20px, env(safe-area-inset-bottom)) + 60px)" }} // above the tab bar and the Demo button
          className="fy-saved fixed inset-x-0 z-[55] mx-auto w-[calc(100%-24px)] max-w-[288px] flex items-center gap-3 rounded-[16px] bg-paper py-2 pl-2 pr-3 text-ink shadow-[0_8px_28px_rgba(0,0,0,0.22)]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {poster && <img src={poster} alt="" className="h-10 w-8 shrink-0 rounded-md object-cover" />}
          <span className="flex-1 text-[14px] font-medium">Saved</span>
          <button type="button" onClick={onCollection} className="shrink-0 text-[14px] font-semibold text-ink transition active:opacity-60">
            Save to collection
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
  );
}

type Folder = { id: string; name: string };

/** Your collections (bookmark folders), and a new one. Picking one moves the save into it. */
export function CollectionsSheet({ post, onClose }: { post: ActivityResponse | null; onClose: () => void }) {
  const client = useFeedsClient();
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEscape(!!post, onClose);

  useEffect(() => {
    if (!post || !client) return;
    let live = true;
    client
      .queryBookmarkFolders({ limit: 25 })
      .then(({ bookmark_folders }) => live && setFolders(bookmark_folders.map((f) => ({ id: f.id, name: f.name }))))
      .catch((err) => (console.error(err), live && setFolders([])));
    return () => {
      live = false;
    };
  }, [post, client]);

  async function move(target: { id: string } | { name: string }) {
    if (!client || !post) return;
    setBusy(true);
    try {
      const { bookmark } = await client.updateBookmark({
        activity_id: post.id,
        folder_id: folderNow(post),
        ...("id" in target ? { new_folder_id: target.id } : { new_folder: { name: target.name } }),
      });
      savedIn(post.id, bookmark.folder?.id);
      const label = "id" in target ? folders?.find((f) => f.id === target.id)?.name : target.name;
      toast(`Saved to ${label}`);
      setName("");
      onClose();
    } catch (err) {
      console.error(err);
      toast("Couldn't save to that collection. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return portal(
    <AnimatePresence onExitComplete={() => setFolders(null)}>
      {post && (
        <motion.div className="fixed inset-0 z-[60] mx-auto w-full max-w-[440px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/40" />
          <motion.div
            role="dialog"
            aria-label="Save to collection"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            className="absolute inset-x-0 bottom-0 rounded-t-[24px] bg-paper px-2 pb-[max(24px,env(safe-area-inset-bottom))] pt-2 text-ink"
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-[15px] font-medium">Save to collection</p>
              <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full hover:bg-ink/[0.06]">
                <RiCloseLine size={20} aria-hidden />
              </button>
            </div>

            {folders === null ? (
              <p className="px-3 py-3 text-[13px] text-ink/60">Loading your collections…</p>
            ) : (
              folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  disabled={busy}
                  onClick={() => move({ id: f.id })}
                  className="flex w-full items-center gap-3 rounded-[16px] px-3 py-2.5 text-left transition hover:bg-ink/[0.05] active:scale-[0.98] disabled:opacity-50"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-ink/[0.06]">
                    <RiFolderLine size={18} aria-hidden />
                  </span>
                  <span className="text-[15px]">{f.name}</span>
                </button>
              ))
            )}

            <form
              className="mt-1 flex items-center gap-3 px-3 py-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = name.trim();
                if (n) move({ name: n.slice(0, 40) });
              }}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-dashed border-ink/25">
                <RiAddLine size={18} aria-hidden />
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="New collection"
                aria-label="New collection name"
                maxLength={40}
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink/45"
              />
              <button type="submit" disabled={busy || !name.trim()} className="text-[14px] font-semibold text-ink disabled:opacity-35">
                Create
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
  );
}
