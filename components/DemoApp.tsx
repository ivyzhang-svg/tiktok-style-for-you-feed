"use client";

// The root of the demo in the browser:
//  1. ask our server who we are (/api/session sets the demo-user cookie)
//  2. connect to Stream Feeds with a token from /api/token
//  3. open the visitor's feeds and keep them live over WebSocket (`watch: true`):
//       user:<id>          the visitor's posts
//       timeline:<id>      posts from the people they follow
//       foryou:<id>        the ranked For You videos (read in ForYouView)
//       notification:<id>  Stream's built-in aggregated notification feed (the Inbox)
import { StatusBar } from "./StatusBar";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { StreamFeeds, useCreateFeedsClient } from "@stream-io/feeds-react-sdk";
import { ForYouView } from "./ForYouView";
import { ActivityView } from "./ActivityView";
import { FriendsView } from "./FriendsView";
import { ProfileView } from "./ProfileView";
import { Toaster, toast } from "./Toast";
import { FeedView } from "./FeedView";
import { TabBar, type View } from "./TabBar";
import { DemoProvider } from "./DemoContext";
import { SidePanels } from "./SidePanels";

type Person = { id: string; name: string; image: string };
type Session = { apiKey: string; user: Person & { displayName: string }; cast: Person[] };

/** Called by the Stream client whenever it needs a (fresh) token. */
async function tokenProvider(): Promise<string> {
  const res = await fetch("/api/token");
  if (!res.ok) throw new Error("Could not get a Stream token");
  return (await res.json()).token;
}

// Shared so the session is only requested once per page load, even when React
// runs effects twice in development.
let sessionRequest: Promise<Session> | undefined;
function loadSession(): Promise<Session> {
  sessionRequest ??= fetch("/api/session").then(async (res) => {
    if (res.ok) return res.json();
    // The server explains what's wrong (for example, missing API keys).
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Session failed (${res.status})`);
  });
  return sessionRequest;
}

export function DemoApp() {
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    loadSession()
      .then(setSession)
      .catch((err: Error) => setError(err.message));
  }, []);

  return (
    // Respect the visitor's "reduce motion" setting everywhere.
    <MotionConfig reducedMotion="user">
      {/* On wide screens these become a phone-sized frame (see .app-frame in globals.css). */}
      <div className="app-stage">
        {/* Wide screens: the demo's tools beside the phone (see SidePanels.tsx). */}
        <aside id="stage-left" className="stage-panel stage-left" />
        <aside id="stage-right" className="stage-panel stage-right" />
        <div id="app-frame" className="app-frame relative mx-auto min-h-screen w-full max-w-[440px] bg-paper">
          <StatusBar />
          <div id="app-scroll" className="app-scroll">
            {error ? (
              <Message title="Couldn't start the demo" body={error} />
            ) : !session ? (
              <Message title="Setting up your demo" body="Videos, friends and a few likes, one moment…" />
            ) : (
              <ConnectedDemo session={session} />
            )}
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}

function ConnectedDemo({ session }: { session: Session }) {
  // Creates the Stream Feeds client and connects the user.
  // Returns null until the connection is ready.
  const client = useCreateFeedsClient({
    apiKey: session.apiKey,
    userData: session.user,
    tokenOrProvider: tokenProvider,
  });
  // The demo is about the For You feed, so it opens there.
  const [view, setView] = useState<View>("foryou");

  const userId = session.user.id;
  const feeds = useMemo(
    () =>
      client && {
        posts: client.feed("user", userId),
        // Home: your friends' posts. By default a feed only adds new
        // activities you made yourself; Home takes everyone's, and FeedView
        // holds them behind a "New posts" pill.
        timeline: client.feed("timeline", userId, { onNewActivity: () => "add-to-start" }),
        forYou: client.feed("foryou", userId),
        notifications: client.feed("notification", userId),
      },
    [client, userId],
  );

  useEffect(() => {
    if (!feeds) return;
    // `watch: true` subscribes to real-time updates for these feeds over WebSocket.
    // Also load the first page of followers, for the People tab.
    feeds.posts
      .getOrCreate({ limit: 30, watch: true, followers_pagination: { limit: 30 } })
      .catch(console.error);
    // Home: posts from the friends your timeline follows.
    feeds.timeline.getOrCreate({ limit: 20, watch: true }).catch(console.error);
    // The Inbox: new notifications, unread counts and read/seen changes arrive by WebSocket.
    feeds.notifications.getOrCreate({ limit: 20, watch: true }).catch(console.error);
  }, [feeds]);

  // When one tab resets the demo, reload the others so they pick up the new user.
  useEffect(() => {
    const channel = new BroadcastChannel("stream-demo");
    channel.onmessage = (e) => e.data === "reset" && window.location.reload();
    return () => channel.close();
  }, []);

  // Start each view at the top.
  useEffect(() => {
    // The app scrolls inside its frame on wide screens, and the window on phones.
    document.getElementById("app-scroll")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [view]);

  if (!client || !feeds) return <Message title="Connecting" body="Connecting to Stream Feeds…" />;

  return (
    <StreamFeeds client={client}>
      <DemoProvider view={view} setView={setView}>
      <SidePanels feeds={feeds} />
      <main>
        {/* Tabs are switched all the time, so the new one shows at once (no
            waiting for the old one to fade out) and only eases in briefly. */}
        <AnimatePresence initial={false}>
          <motion.div
            key={view}
            initial={{ opacity: 0.4 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12, ease: [0.23, 1, 0.32, 1] }}
          >
            {view === "feed" && <FeedView feed={feeds.timeline} onPosted={() => (setView("you"), toast("Posted to your profile"))} />}
            {view === "foryou" && <ForYouView feed={feeds.forYou} />}
            {view === "friends" && <FriendsView posts={feeds.posts} timeline={feeds.timeline} cast={session.cast} />}
            {view === "inbox" && <ActivityView feed={feeds.notifications} posts={feeds.posts} />}
            {view === "you" && <ProfileView posts={feeds.posts} timeline={feeds.timeline} user={session.user} />}
          </motion.div>
        </AnimatePresence>
      </main>
      <Toaster />
      <TabBar view={view} onChange={setView} notifications={feeds.notifications} user={session.user} />
      </DemoProvider>
    </StreamFeeds>
  );
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <p className="text-[20px] font-medium tracking-[-0.03em]">{title}</p>
        <p className="mt-2 text-sm text-muted">{body}</p>
      </div>
    </div>
  );
}
