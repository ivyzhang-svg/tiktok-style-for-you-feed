// What the demo shows while it sets up a visitor's demo and connects to Stream:
// the outline of the For You player, gently shimmering, instead of a blank
// screen with a sentence. It has the real screen's layout (the Friends /
// Following / For You tabs, the action rail, the caption and the floating tab
// bar), so the first video drops into place when it arrives. Screen readers
// hear the status line.
export function LoadingSkeleton({ status }: { status: string }) {
  return (
    <div aria-busy="true" aria-label="For You videos" className="fy-stage relative overflow-hidden bg-black text-white">
      <div aria-hidden className="absolute inset-x-0 top-0 z-10 flex items-center justify-center pt-3">
        <span className="skeleton skeleton-dark absolute left-4 top-[18px] h-6 w-6 rounded-full" />
        <span className="flex items-center gap-1 text-[16px] tracking-[-0.01em]">
          <span className="px-2 py-1 text-white/40">Friends</span>
          <span className="h-3 w-px bg-white/25" />
          <span className="px-2 py-1 text-white/40">Following</span>
          <span className="h-3 w-px bg-white/25" />
          <span className="relative px-2 py-1 font-semibold text-white/80">
            For You
            <span className="absolute inset-x-3 -bottom-0.5 h-[2px] rounded-full bg-white/80" />
          </span>
        </span>
        <span className="skeleton skeleton-dark absolute right-4 top-[18px] h-6 w-6 rounded-full" />
      </div>
      <PlayerOutline />
      <p
        role="status"
        className="absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/[0.12] bg-white/[0.08] px-3.5 py-2 text-[13px] text-white/80 backdrop-blur-md"
      >
        <span aria-hidden className="loading-dot h-1.5 w-1.5 rounded-full bg-white" />
        {status}
      </p>
      <div aria-hidden className="absolute inset-x-4 bottom-[max(20px,env(safe-area-inset-bottom))] mx-auto flex h-14 max-w-[360px] items-center justify-around rounded-full bg-white/[0.09] px-6">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="skeleton skeleton-dark h-6 w-6 rounded-full" />
        ))}
      </div>
    </div>
  );
}

/** The action rail and caption of a video with nothing in it yet: also used while the first page loads. */
export function PlayerOutline() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {/* The video itself: a slow sweep of light over black. */}
      <div className="skeleton skeleton-dark skeleton-video absolute inset-0" />
      <div className="fy-rail absolute right-3 flex flex-col items-center gap-[18px]">
        <span className="skeleton skeleton-dark h-11 w-11 rounded-full" />
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="flex flex-col items-center gap-1.5">
            <span className="skeleton skeleton-dark h-8 w-8 rounded-full" />
            <span className="skeleton skeleton-dark h-2 w-4 rounded-full" />
          </span>
        ))}
      </div>
      <div className="fy-caption absolute left-4 right-20 space-y-2.5">
        <span className="skeleton skeleton-dark block h-7 w-52 rounded-full" />
        <span className="skeleton skeleton-dark block h-4 w-28 rounded-full" />
        <span className="skeleton skeleton-dark block h-3.5 w-[78%] rounded-full" />
        <span className="skeleton skeleton-dark block h-3.5 w-24 rounded-full" />
      </div>
    </div>
  );
}
