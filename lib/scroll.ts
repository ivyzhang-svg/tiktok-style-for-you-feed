"use client";

/** The page's scroll area: the phone frame on wide screens, the window on phones. */
export function scroller(): HTMLElement | Window {
  const frame = document.getElementById("app-scroll");
  return frame && getComputedStyle(frame).overflowY === "auto" ? frame : window;
}

export function scrollTop() {
  const s = scroller();
  return s instanceof Window ? s.scrollY : s.scrollTop;
}
