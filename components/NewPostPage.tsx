"use client";

// New post: pick one of the demo photos, write a caption, share.
// Posting is one Stream Feeds call from the client:
//   client.addActivity({ feeds: ["user:<you>"], type: "post", text, attachments })
// The post lands in your `user` feed (your profile), and anyone whose timeline
// follows you gets it in their feed. (The demo offers a set of photos instead
// of uploads, so the public demo can't be used to host files.)
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useClientConnectedUser, useFeedsClient } from "@stream-io/feeds-react-sdk";
import { RiArrowLeftLine, RiCheckLine } from "@remixicon/react";
import { PHOTO_SIZES } from "@/lib/photo-sizes";
import { FadeImage } from "./FadeImage";

export function NewPostPage({ open, onClose, onPosted }: { open: boolean; onClose: () => void; onPosted: () => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>{open && <Page key="new-post" onClose={onClose} onPosted={onPosted} />}</AnimatePresence>,
    // Inside the app's frame, so on wide screens it opens inside the phone.
    document.getElementById("app-frame") ?? document.body,
  );
}

function Page({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const client = useFeedsClient();
  const me = useClientConnectedUser();
  const photos = useMemo(() => Object.keys(PHOTO_SIZES).filter((p) => p.startsWith("/images/feed/")), []);
  const [selected, setSelected] = useState(photos[0]);
  const [caption, setCaption] = useState("");
  const [posting, setPosting] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function share() {
    if (!client || !me || posting) return;
    setPosting(true);
    try {
      await client.addActivity({
        feeds: [`user:${me.id}`],
        type: "post",
        text: caption.trim() || undefined,
        attachments: [{ type: "image", image_url: selected, custom: {} }],
      });
      onPosted();
    } catch (err) {
      console.error(err);
      setPosting(false);
    }
  }

  return (
    <motion.section
      role="dialog"
      aria-modal="true"
      aria-label="New post"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 380, damping: 40 }}
      className="fixed inset-0 top-[var(--status-h,0px)] z-50 mx-auto flex w-full max-w-[440px] flex-col bg-paper"
    >
      <header className="top-bar flex h-14 shrink-0 items-center justify-between px-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel"
          className="grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-ink/[0.05] active:scale-95"
        >
          <RiArrowLeftLine size={20} />
        </button>
        <h1 className="text-[17px] font-medium tracking-[-0.02em]">New post</h1>
        <button
          type="button"
          onClick={share}
          disabled={posting}
          className="h-9 rounded-full bg-ink px-4 text-[14px] font-medium text-paper transition-opacity disabled:opacity-60"
        >
          {posting ? "Sharing…" : "Share"}
        </button>
      </header>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        <FadeImage key={selected} src={selected} alt="" className="block aspect-[4/5] w-full object-cover" />
        <label className="block px-4 py-3">
          <span className="sr-only">Caption</span>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder="Write a caption…"
            className="w-full resize-none bg-transparent text-[16px] leading-6 placeholder:text-muted focus:outline-none"
          />
        </label>
        <h2 className="px-4 pb-2 text-[13px] font-medium text-muted">Choose a photo</h2>
        <div className="grid grid-cols-4 gap-[2px] pb-8">
          {photos.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSelected(src)}
              aria-label="Choose this photo"
              aria-pressed={src === selected}
              className="relative aspect-square overflow-hidden bg-backdrop"
            >
              <FadeImage src={src} alt="" className="h-full w-full object-cover" />
              {src === selected && (
                <span className="absolute inset-0 grid place-items-center bg-black/25">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-paper text-ink">
                    <RiCheckLine size={16} />
                  </span>
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
