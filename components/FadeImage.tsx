"use client";

// An <img> that fades in once it has loaded, over a quiet paper-colored
// placeholder, so photos and avatars never "pop" in.
import { useState } from "react";

export function FadeImage({
  className = "",
  style,
  ...props
}: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [loaded, setLoaded] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img
      {...props}
      // Cached images can finish loading before React attaches onLoad.
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0 && !loaded) setLoaded(true);
      }}
      onLoad={() => setLoaded(true)}
      style={{ ...style, opacity: loaded ? 1 : 0, transition: "opacity 420ms ease-out" }}
      className={`bg-backdrop ${className}`}
    />
  );
}
