"use client";

// Notification settings: which kinds of notification you get. Saved on your
// Stream user (see /api/preferences and lib/notify-prefs.ts); the server reads
// them and only passes `create_notification_activity` for kinds that are on.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { RiArrowLeftLine } from "@remixicon/react";

type Prefs = { likes: boolean; comments: boolean; replies: boolean; follows: boolean };

const ROWS: { key: keyof Prefs; label: string; hint: string }[] = [
  { key: "likes", label: "Likes", hint: "When someone likes your photo" },
  { key: "comments", label: "Comments", hint: "When someone comments on your photo" },
  { key: "replies", label: "Replies", hint: "When someone replies to your comment" },
  { key: "follows", label: "New followers", hint: "When someone starts following you" },
];

export function NotificationSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>{open && <Page key="notification-settings" onClose={onClose} />}</AnimatePresence>,
    document.getElementById("app-frame") ?? document.body,
  );
}

function Page({ onClose }: { onClose: () => void }) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  useEffect(() => {
    fetch("/api/preferences")
      .then((r) => r.json())
      .then(setPrefs)
      .catch(console.error);
  }, []);

  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function toggle(key: keyof Prefs) {
    if (!prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next); // flip it right away; the save happens in the background
    fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [key]: next[key] }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then(setPrefs)
      .catch(() => setPrefs(prefs)); // put it back if it didn't save
  }

  return (
    <motion.section
      role="dialog"
      aria-modal="true"
      aria-label="Notification settings"
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", stiffness: 380, damping: 40 }}
      className="fixed inset-x-0 bottom-0 top-[var(--status-h,0px)] z-50 mx-auto flex w-full max-w-[440px] flex-col bg-paper shadow-[-12px_0_40px_rgba(0,0,0,0.10)]"
    >
      <header className="flex h-14 shrink-0 items-center gap-3 px-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back"
          className="grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-ink/[0.05] active:scale-95"
        >
          <RiArrowLeftLine size={20} />
        </button>
        <h1 className="text-[17px] font-medium tracking-[-0.02em]">Notifications</h1>
      </header>

      <p className="px-5 pb-2 pt-1 text-[13px] text-muted">Get notified about</p>
      <ul className="px-5">
        {ROWS.map(({ key, label, hint }) => (
          <li key={key} className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] leading-5">{label}</span>
              <span className="block text-[13px] leading-[18px] text-muted">{hint}</span>
            </span>
            <Switch on={prefs?.[key] ?? true} disabled={!prefs} label={label} onChange={() => toggle(key)} />
          </li>
        ))}
      </ul>
      <p className="px-5 pt-3 text-[12px] leading-4 text-muted">
        Turned off, it still happens (the like, the comment), it just won&apos;t show up here. Try it with the Demo button.
      </p>
    </motion.section>
  );
}

function Switch({ on, disabled, label, onChange }: { on: boolean; disabled: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? "bg-ink" : "bg-ink/[0.12]"}`}
    >
      <motion.span
        aria-hidden
        animate={{ x: on ? 22 : 2 }}
        transition={{ type: "spring", stiffness: 600, damping: 35 }}
        className="absolute left-0 top-[2px] h-[26px] w-[26px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)]"
      />
    </button>
  );
}
