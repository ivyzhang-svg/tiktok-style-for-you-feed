"use client";

// "Follow" / "Following". A real Stream follow: the visitor's `timeline` feed
// follows the other person's `user` feed.
import { useState } from "react";
import { useFeedsClient } from "@stream-io/feeds-react-sdk";

export function FollowButton({
  userId,
  label = "Follow",
  initialFollowing = false,
  onFollowed,
  tone = "soft",
}: {
  userId: string;
  label?: string;
  initialFollowing?: boolean;
  onFollowed?: () => void;
  /** "solid" is the black button the Activity follow card uses. */
  tone?: "soft" | "solid";
}) {
  const client = useFeedsClient();
  const [state, setState] = useState<"idle" | "busy" | "following">(initialFollowing ? "following" : "idle");
  // Keep in sync if the parent learns we already follow this person.
  const [prevInitial, setPrevInitial] = useState(initialFollowing);
  if (initialFollowing !== prevInitial) {
    setPrevInitial(initialFollowing);
    if (initialFollowing) setState("following");
  }

  async function follow(e: React.SyntheticEvent) {
    e.stopPropagation(); // inside a notification row, don't also mark it read
    if (!client || state !== "idle") return;
    setState("busy");
    try {
      const me = client.state.getLatestValue().connected_user?.id;
      const timeline = client.feed("timeline", me!);
      await timeline.getOrCreate();
      await timeline.follow(`user:${userId}`);
      setState("following");
      onFollowed?.();
    } catch (err) {
      // Already following (Stream answers 409): that's the state we wanted.
      if (String((err as Error)?.message ?? err).toLowerCase().includes("already")) return setState("following");
      console.error(err);
      setState("idle");
    }
  }

  const following = state === "following";
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={follow}
      onKeyDown={(e) => e.key === "Enter" && follow(e)}
      className={`shrink-0 cursor-pointer select-none rounded-full px-4 py-[7px] text-sm font-medium transition-[background-color,transform] duration-150 active:scale-95 ${
        following
          ? "text-muted shadow-[inset_0_0_0_1px_var(--color-line)]"
          : tone === "solid"
            ? "bg-ink text-paper hover:bg-ink/85"
            : "bg-ink/[0.06] text-ink hover:bg-ink/[0.09]"
      }`}
    >
      {following ? "Following" : state === "busy" ? "…" : label}
    </span>
  );
}
