"use client";

// A small glass toast for quiet confirmations ("Saved", "Reported").
// Call `toast("…")` from anywhere; <Toaster /> is mounted once in DemoApp.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

type Toast = { id: number; text: string; action?: { label: string; run: () => void } };
const listeners = new Set<(t: Toast) => void>();
let nextId = 1;

export function toast(text: string, action?: Toast["action"]) {
  const t = { id: nextId++, text, action };
  listeners.forEach((l) => l(t));
  window.dispatchEvent(new Event("overlay")); // the Demo button's hint steps aside
}

export function Toaster() {
  const [current, setCurrent] = useState<Toast>();
  useEffect(() => {
    const l = (t: Toast) => setCurrent(t);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(undefined), 3200);
    return () => clearTimeout(timer);
  }, [current]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[140px] z-40 flex justify-center px-4">
      <AnimatePresence mode="popLayout">
        {current && (
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 460, damping: 34 }}
            className={`glass glass-panel pointer-events-auto flex h-10 items-center gap-2 rounded-full text-[14px] ${current.action ? "pl-4 pr-1.5" : "px-4"}`}
          >
            <span>{current.text}</span>
            {current.action ? (
              <button
                type="button"
                onClick={() => {
                  current.action?.run();
                  setCurrent(undefined);
                }}
                className="h-7 rounded-full px-2.5 font-medium text-ink hover:bg-ink/[0.04]"
              >
                {current.action.label}
              </button>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
