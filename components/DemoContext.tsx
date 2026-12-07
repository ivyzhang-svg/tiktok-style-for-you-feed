"use client";

// State the demo shares between the app inside the phone and the panels
// beside it (on wide screens): which tab is open.
import { createContext, useContext, useEffect, useState } from "react";
import type { View } from "./TabBar";

/** Wide enough for a panel on each side of the phone. */
// Any screen that shows the phone frame: the demo's tools sit outside it (see .stage-panel in globals.css).
export const WIDE_QUERY = "(min-width: 768px) and (min-height: 640px)";

type DemoState = {
  wide: boolean;
  view: View;
  setView: (v: View) => void;
};

const Ctx = createContext<DemoState | null>(null);

export function DemoProvider({ view, setView, children }: { view: View; setView: (v: View) => void; children: React.ReactNode }) {
  const wide = useMediaQuery(WIDE_QUERY);
  return (
    <Ctx.Provider value={{ wide, view, setView }}>
      {children}
    </Ctx.Provider>
  );
}

export function useDemo() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDemo needs <DemoProvider>");
  return ctx;
}

function useMediaQuery(query: string) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return match;
}
