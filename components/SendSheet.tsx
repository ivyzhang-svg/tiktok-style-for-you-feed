"use client";

// "Send": share a post with your followers.
//
// Sharing is a repost: a new activity in your own `user` feed with
// `parent_id` set to the post. Stream counts it in the post's `share_count`,
// which the For You score weighs most of all (4 · ln(1 + shares)). Your
// followers' timelines follow your `user` feed, so it reaches them too.
//
// Sending to one person is a direct message, which is Stream Chat, not
// Feeds, so this demo doesn't do it.
import { useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { type ActivityResponse, useClientConnectedUser, useFeedsClient } from "@stream-io/feeds-react-sdk";
import { RiChat1Line, RiCloseLine, RiRepeat2Line } from "@remixicon/react";
import { toast } from "./Toast";
import { useEscape } from "@/lib/use-escape";

/** Posts the visitor shared in this visit, so the button can say so. */
const sharedThisVisit = new Set<string>();

export function SendSheet({ post, onClose }: { post: ActivityResponse | null; onClose: () => void }) {
  const client = useFeedsClient();
  const me = useClientConnectedUser();
  const [busy, setBusy] = useState(false);
  useEscape(!!post, onClose);

  async function share(target: ActivityResponse) {
    if (!client || !me) return;
    setBusy(true);
    try {
      await client.addActivity({ feeds: [`user:${me.id}`], type: "share", parent_id: target.id, text: "" });
      sharedThisVisit.add(target.id);
      onClose();
      toast("Shared with your followers");
      window.dispatchEvent(new Event("foryou:changed"));
    } catch (err) {
      console.error(err);
      toast("Couldn't share that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;
  const done = post ? sharedThisVisit.has(post.id) : false;
  return createPortal(
    <AnimatePresence>
      {post && (
        <motion.div className="fixed inset-0 z-[60] mx-auto w-full max-w-[440px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/40" />
          <motion.div
            role="dialog"
            aria-label="Send"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            className="absolute inset-x-0 bottom-0 rounded-t-[24px] bg-paper px-2 pb-[max(24px,env(safe-area-inset-bottom))] pt-2 text-ink"
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-[15px] font-medium">Send</p>
              <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full hover:bg-ink/[0.06]">
                <RiCloseLine size={20} aria-hidden />
              </button>
            </div>
            <button
              type="button"
              disabled={busy || done}
              onClick={() => share(post)}
              className="flex w-full items-center gap-3 rounded-[16px] px-3 py-3 text-left transition hover:bg-ink/[0.05] active:scale-[0.98] disabled:opacity-60"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink/[0.06]">
                <RiRepeat2Line size={20} aria-hidden />
              </span>
              <span>
                <span className="block text-[15px] leading-5">{done ? "Shared" : busy ? "Sharing…" : "Share with your followers"}</span>
                <span className="block text-[12px] leading-4 text-ink/60">Counts as a share, which ranks a video highest</span>
              </span>
            </button>
            <div className="flex w-full items-center gap-3 px-3 py-3 text-left opacity-60">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink/[0.06]">
                <RiChat1Line size={20} aria-hidden />
              </span>
              <span>
                <span className="block text-[15px] leading-5">Send in a message</span>
                <span className="block text-[12px] leading-4 text-ink/60">Needs Stream Chat; not in this demo</span>
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.getElementById("app-frame") ?? document.body,
  );
}
