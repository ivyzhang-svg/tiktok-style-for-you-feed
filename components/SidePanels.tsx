"use client";

// On wide screens the demo's own tools sit beside the phone, always open, so
// the phone shows only the app:
//   left:  Demo controls (make the video on screen blow up or get skipped, a friend posts)
//   right: Behind the scenes (the Stream data behind the tab you're on)
// They're plain text on the page, with no cards or glass, so the phone stays
// the brightest thing on screen. Narrower screens keep the in-app buttons.
import { createPortal } from "react-dom";
import { type Feed, useFeedActivities, useNotificationStatus } from "@stream-io/feeds-react-sdk";
import { useDemo } from "./DemoContext";
import { usePanelEdges } from "@/lib/panel-edges";
import { DemoActionList, useDemoActions } from "./TryItSheet";
import { ForYouPanel } from "./ForYouPanel";

export function SidePanels({ feeds }: { feeds: { posts: Feed; timeline: Feed; forYou: Feed; notifications: Feed } }) {
  const { wide } = useDemo();
  // `wide` is only true after the first client render, when the stage exists.
  const left = wide ? document.getElementById("stage-left") : null;
  const right = wide ? document.getElementById("stage-right") : null;
  usePanelEdges(left, right);
  if (!left || !right) return null;
  return (
    <>
      {createPortal(<DemoPanel />, left)}
      {createPortal(<BehindPanel feeds={feeds} />, right)}
    </>
  );
}

function PanelTitle({ title, tag, children }: { title: string; tag?: string; children: React.ReactNode }) {
  return (
    <div className="px-3 pb-3">
      <p className="flex items-center gap-2 text-[15px] font-medium leading-5">
        {title}
        {tag && <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] font-medium text-muted">{tag}</span>}
      </p>
      <p className="mt-1 text-[13px] leading-[18px] text-ink/65">{children}</p>
    </div>
  );
}

function DemoPanel() {
  const demo = useDemoActions();
  const { view, setView } = useDemo();
  return (
    <section aria-label="Demo controls">
      {/* Beside the phone, it's plainly not part of the app, so no tag. */}
      <PanelTitle title="Demo controls">
        Act on the video playing in the phone and watch For You re-rank, or have friends like, follow and comment for the Inbox.
      </PanelTitle>
      <DemoActionList demo={demo} onSee={(v) => v !== view && setView(v)} />
    </section>
  );
}

function BehindPanel({ feeds }: { feeds: { posts: Feed; timeline: Feed; forYou: Feed; notifications: Feed } }) {
  const { view } = useDemo();
  const { activities = [] } = useFeedActivities(feeds.timeline) ?? {};
  const { unread = 0, unseen = 0 } = useNotificationStatus(feeds.notifications) ?? {};

  return (
    <section aria-label="Behind the scenes" className="px-3">
      <div className="-mx-3">
        <PanelTitle title="Behind the scenes" tag="Stream data">
          What Stream Feeds is doing for the tab you&apos;re on.
        </PanelTitle>
      </div>

      {view === "foryou" && <ForYouPanel />}

      {view === "feed" && (
        <Facts
          feed={feeds.timeline.feed}
          items={[
            ["Posts loaded", String(activities.length)],
            ["What fills it", "Your timeline follows your friends' user feeds"],
          ]}
          code={`client.feed("timeline", userId, {\n  onNewActivity: () => "add-to-start",\n})`}
          note="By default a feed only adds new posts you made. Home takes everyone's; ones that arrive while you're scrolled down wait behind a New posts pill. Try “A friend posts”."
        />
      )}

      {view === "friends" && (
        <Facts
          feed={feeds.timeline.feed}
          items={[["Follow", "timeline:you → user:them"]]}
          code={`client.queryFollows({\n  filter: { source_feed: "timeline:<you>" },\n})`}
          note="Following someone is a follow from your timeline feed to their user feed. It fills Home, and For You's Following and Friends tabs read it."
        />
      )}

      {view === "inbox" && (
        <Facts
          feed={feeds.notifications.feed}
          items={[
            ["Unread", String(unread)],
            ["Unseen", String(unseen)],
            ["Grouped by", "Post, kind of notification and day"],
          ]}
          code={`client.addActivityReaction({\n  activity_id, type: "like",\n  create_notification_activity: true,\n})`}
          note="Stream adds a notification to the owner's notification feed and groups it there. Opening the Inbox marks everything seen; tapping one marks it read. Try “Get 5 likes”."
        />
      )}

      {view === "you" && (
        <Facts
          feed={feeds.posts.feed}
          items={[["Posts", "Your user feed"]]}
          code={`client.addActivity({\n  feeds: ["user:<you>"], type: "post", text, attachments,\n})`}
          note="Your photos live in your user feed. Every timeline that follows it gets them too."
        />
      )}
    </section>
  );
}

function Facts({ feed, items, code, note }: { feed: string; items: [string, string][]; code: string; note: string }) {
  return (
    <div className="text-[13px]">
      <p className="truncate font-mono text-[11px] text-muted">{feed}</p>
      <dl className="mt-2.5 space-y-2">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <pre className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-ink/[0.05] px-2.5 py-2 font-mono text-[11px] leading-4 text-ink/80">{code}</pre>
      <p className="mt-2 text-[12px] leading-4 text-ink/65">{note}</p>
    </div>
  );
}
