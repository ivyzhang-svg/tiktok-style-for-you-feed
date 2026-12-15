"use client";

import { useEffect } from "react";

// The panels beside the phone scroll when they hold more than the phone's
// height. Instead of cutting a line in half at the edge, fade whichever edge
// has more beyond it (globals.css), so it reads as "scroll for more". The
// panels' content changes live, so this re-checks on any change inside them.
export function usePanelEdges(...panels: (HTMLElement | null)[]) {
  const [a, b] = panels;
  useEffect(() => {
    const live = [a, b].filter((el): el is HTMLElement => !!el);
    if (!live.length) return;
    const check = (el: HTMLElement) => {
      const hidden = el.scrollHeight - el.clientHeight;
      el.dataset.fadeTop = String(hidden > 1 && el.scrollTop > 1);
      el.dataset.fadeBottom = String(hidden > 1 && el.scrollTop < hidden - 1);
    };
    let frame = 0;
    const checkAll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => live.forEach(check));
    };
    const resize = new ResizeObserver(checkAll);
    const changes = new MutationObserver(checkAll);
    for (const el of live) {
      resize.observe(el);
      changes.observe(el, { childList: true, subtree: true, characterData: true });
      el.addEventListener("scroll", checkAll, { passive: true });
    }
    checkAll();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      changes.disconnect();
      for (const el of live) el.removeEventListener("scroll", checkAll);
    };
  }, [a, b]);
}
