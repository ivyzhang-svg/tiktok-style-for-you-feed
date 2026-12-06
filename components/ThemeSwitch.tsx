"use client";

// The demo's Appearance switch: Auto (follow the device), Light or Dark.
// It sets data-theme on <html>, which globals.css reads; the choice is kept
// in this browser. A demo control, so it lives beside the phone (and in the
// Demo panel on phones), not inside the app's own screens.
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { RiComputerLine, RiMoonLine, RiSunLine } from "@remixicon/react";

export type Theme = "auto" | "light" | "dark";
const KEY = "still:theme";
const EVENT = "still:theme";

/** Runs in <head> before the page paints, so a saved choice never flashes. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

function apply(theme: Theme) {
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: theme }));
}

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>("auto");
  useEffect(() => {
    const read = () => {
      const t = document.documentElement.dataset.theme;
      setTheme(t === "light" || t === "dark" ? t : "auto");
    };
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);
  return [theme, apply];
}

const OPTIONS: { id: Theme; label: string; Icon: typeof RiSunLine }[] = [
  { id: "auto", label: "Auto", Icon: RiComputerLine },
  { id: "light", label: "Light", Icon: RiSunLine },
  { id: "dark", label: "Dark", Icon: RiMoonLine },
];

/** Three segments with labels. `id` keeps two copies' sliders apart. */
export function ThemeSwitch({ id, size = "small", className = "" }: { id: string; size?: "small" | "large"; className?: string }) {
  const [theme, setTheme] = useTheme();
  // Slide only when someone picks; on load, start where the saved choice is.
  const [picked, setPicked] = useState(false);
  return (
    <div role="radiogroup" aria-label="Appearance" className={`flex rounded-full bg-ink/[0.06] p-0.5 ${className}`}>
      {OPTIONS.map(({ id: value, label, Icon }) => {
        const on = theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => (setPicked(true), setTheme(value))}
            className={`relative flex flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 font-medium transition-colors ${
              size === "large" ? "h-9 text-[14px]" : "h-7 text-[12px]"
            } ${
              on ? "text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {on && (
              <motion.span
                layoutId={`theme-${id}`}
                transition={picked ? { type: "spring", stiffness: 500, damping: 38 } : { duration: 0 }}
                className="absolute inset-0 rounded-full bg-panel shadow-[0_1px_3px_rgba(0,0,0,0.18),inset_0_0_0_0.5px_var(--color-line)]"
              />
            )}
            <Icon size={size === "large" ? 16 : 14} aria-hidden className="relative" />
            <span className="relative">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
