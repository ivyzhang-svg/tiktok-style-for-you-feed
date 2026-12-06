// The demo's fictional cast and posts.
//
// Profile pictures are film-style portraits from Unsplash (free to use under
// the Unsplash License), loaded straight from Unsplash's image CDN. The people
// in them are not real users of this app; usernames are made up.
// Post photos are the author's own, in public/images/feed.
//
// We need a couple dozen people because Stream deduplicates notifications:
// the same person liking the same post twice only notifies once.

export type FakeUser = { id: string; name: string; image: string };

/** Unsplash CDN URL for a square, face-centered avatar. */
const unsplash = (photo: string) =>
  `https://images.unsplash.com/${photo}?w=200&h=200&fit=crop&crop=faces&q=80`;

/** Who every visitor is logged in as. Each visitor still gets their own Stream user id. */
/**
 * The visitor's persona. `name` is the handle shown everywhere in the app (the
 * cast's names are handles too); the display name only appears on the profile.
 */
export const DEMO_PERSONA = {
  name: "ivy.somewhere",
  displayName: "Ivy",
  image: "/images/ivy.jpg", // the author's own photo
};

const CAST: Array<[handle: string, photo: string]> = [
  ["alex.morgan", "photo-1641463594370-68593b56552c"],
  ["yuna.park", "photo-1762954419103-43708f0cf893"],
  ["priya.nair", "photo-1790499199510-3ab983edc130"],
  ["camila.santos", "photo-1721956514577-f6c15d73e585"],
  ["marco.rossi", "photo-1518725522904-4b3939358342"],
  ["grace.liu", "photo-1641463789150-9d8a474ed1b7"],
  ["june.on.film", "photo-1730504661748-5a5fa5e1c167"],
  ["theo.wanders", "photo-1769788873505-c2d2f570ae0c"],
  ["ines.dlc", "photo-1683392969197-17547ac3e06e"],
  ["kai.disposable", "photo-1630754784370-2b24fdb53733"],
  ["mira.halloway", "photo-1762324858841-3ab8c2c1f383"],
  ["noor.studio", "photo-1758575603807-1f01152edcb5"],
  ["sol.reyes", "photo-1645513156704-2298c66014b6"],
  ["hana.frames", "photo-1699431392174-3ac3af29b133"],
  ["leo.matte", "photo-1699431391629-3c16ec42b847"],
  ["rafa.k", "photo-1762066436642-945a40f35097"],
  ["elsie.north", "photo-1465406325903-9d93ee82f613"],
  ["olive.fields", "photo-1610645011205-fee7314782c5"],
  ["dev.shoots", "photo-1758805770239-dbb817b7c0fb"],
  ["lou.lou", "photo-1727810654972-979dafd34e45"],
  ["sam.contact", "photo-1597912744403-e1f1a0488ae4"],
  ["bo.lens", "photo-1784280017715-b81c451c87b6"],
  ["ana.luz", "photo-1770392169988-f8e60b269eb9"],
  ["vera.noir", "photo-1519744434498-a0de604df9db"],
  ["cruz.sunday", "photo-1770944661192-525922cba093"],
  ["wren.outside", "photo-1590627339432-16bcfcec24c7"],
  ["ezra.hikes", "photo-1695642579420-78cb17814275"],
  ["nell.meadow", "photo-1777471369951-681215f15a71"],
];

/** Stream user id for a cast handle, e.g. "june.on.film" → "cast-june-on-film". */
export const castId = (handle: string) => `cast-${handle.replace(/\./g, "-")}`;

export const FAKE_USERS: FakeUser[] = CAST.map(([handle, photo]) => ({
  id: castId(handle), // e.g. "cast-alex-morgan"
  name: handle,
  image: unsplash(photo),
}));

/**
 * A post's media. Photos are an `image` attachment; a `video` adds an MP4
 * (`asset_url`) and keeps `image` as its poster frame. The videos are the
 * author's own phone clips, re-encoded for the web (see public/videos/README.md).
 */
export type DemoPost = { text: string; image: string; video?: string };

/** The Stream attachment for a post: `image`, or `video` with a poster. */
export function attachmentFor(post: DemoPost) {
  return post.video
    ? { type: "video", asset_url: post.video, image_url: post.image, custom: {} }
    : { type: "image", image_url: post.image, custom: {} };
}

/** Posts every new demo visitor starts with, newest first. */
export const DEMO_POSTS: DemoPost[] = [
  { text: "Camel's-eye view, day two.", image: "/videos/dunes.jpg", video: "/videos/dunes.mp4" },
  { text: "Three days in the dunes. The camel had opinions.", image: "/images/feed/omar-dump-0.jpg" },
  { text: "Dock days.", image: "/images/feed/kai-dump-1.jpg" },
  { text: "Arches on the morning ride.", image: "/images/feed/june-dump-0.jpg" },
  { text: "Sunset from the cabin window.", image: "/videos/cabin-sunset.jpg", video: "/videos/cabin-sunset.mp4" },
  { text: "Vending machine corner, golden hour.", image: "/images/feed/sam-dump-1.jpg" },
  { text: "We walked up. He ran up.", image: "/images/feed/lena-dump-0.jpg" },
  { text: "Old street, quiet morning.", image: "/images/feed/sam-q2-0.jpg" },
  { text: "Last light, phones out.", image: "/images/feed/omar-dump-1.jpg" },
  { text: "Leaves turned while we weren't looking.", image: "/images/feed/sam-dump-2.jpg" },
  { text: "Madrid, waiting on nobody.", image: "/images/feed/theo-dump-0.jpg" },
  { text: "Polka-dot bus to the island.", image: "/images/feed/sam-dump-0.jpg" },
  { text: "A very good wall.", image: "/images/feed/priya-q2-0.jpg" },
  { text: "Garden, late autumn.", image: "/images/feed/lena-dump-2.jpg" },
  { text: "Tuk-tuk rank, noon.", image: "/images/feed/theo-q2-0.jpg" },
  { text: "Untangling the rope (and the plan).", image: "/images/feed/kai-dump-2.jpg" },
];

/**
 * Posts by the cast, seeded once per app. Every new visitor's `timeline` feed
 * follows these people, so the Feed tab is a real Stream timeline of friends.
 */
export const FRIEND_POSTS: Array<DemoPost & { author: string }> = [
  { author: "june.on.film", image: "/images/feed/june-dump-1.jpg", text: "The tunnel trail, finally." },
  { author: "vera.noir", image: "/videos/orange-gates.jpg", video: "/videos/orange-gates.mp4", text: "A thousand orange gates, one quiet minute." },
  { author: "kai.disposable", image: "/images/feed/kai-q2-0.jpg", text: "Sunday wake. Lake was glass." },
  { author: "nell.meadow", image: "/images/feed/nora-q1-0.jpg", text: "She would like to speak to the manager." },
  { author: "wren.outside", image: "/images/feed/sam-q2-2.jpg", text: "First snow up top." },
  { author: "rafa.k", image: "/videos/dusk-water.jpg", video: "/videos/dusk-water.mp4", text: "Dusk on the water." },
  { author: "hana.frames", image: "/images/feed/lena-q2-0.jpg", text: "A garden of moss balls." },
  { author: "theo.wanders", image: "/images/feed/priya-dump-1.jpg", text: "Crate day under the castle." },
  { author: "sol.reyes", image: "/images/feed/kai-dump-0.jpg", text: "Lake day. Someone took the jet ski." },
  { author: "cruz.sunday", image: "/videos/window-seat.jpg", video: "/videos/window-seat.mp4", text: "Window seat, coast road." },
  { author: "mira.halloway", image: "/images/feed/nora-dump-0.jpg", text: "Weekend plans: this." },
  { author: "ines.dlc", image: "/images/feed/priya-dump-2.jpg", text: "Somebody trims these with scissors, I swear." },
  { author: "dev.shoots", image: "/videos/glass-curve.jpg", video: "/videos/glass-curve.mp4", text: "Glass, curves, autumn light." },
  { author: "leo.matte", image: "/images/feed/nora-dump-1.jpg", text: "Canal street, one red tree." },
  { author: "ana.luz", image: "/images/feed/priya-dump-0.jpg", text: "Window seat over the old town." },
];

/**
 * Posts friends publish later, one per "A friend posts" in the Demo panel, so
 * a new post can arrive in Home live (see /api/simulate).
 */
export const LATER_POSTS: Array<DemoPost & { author: string }> = [
  { author: "olive.fields", image: "/images/feed/june-dump-2.jpg", text: "Leaves doing the most." },
  { author: "ezra.hikes", image: "/images/feed/sam-q2-1.jpg", text: "Red maple season." },
  { author: "bo.lens", image: "/images/feed/lena-dump-1.jpg", text: "Park lunch, peak autumn." },
];

/** Everyone a new visitor follows: the friends with posts now and later. */
export const FRIEND_HANDLES = [...new Set([...FRIEND_POSTS, ...LATER_POSTS].map((p) => p.author))];

/**
 * Short conversations under some comments, for seeded threads. Keyed by the
 * comment they answer, so every reply fits. `owner` is whoever posted the
 * photo, `them` is the commenter, `friend` is someone else from the cast.
 */
export const THREADS: Record<string, Array<{ who: "owner" | "them" | "friend"; text: string }>> = {
  "What film stock is this?": [{ who: "owner", text: "Portra 400!" }, { who: "them", text: "Knew it." }],
  "Is this Portra?": [{ who: "owner", text: "Good eye. Yes." }],
  "Film or digital?": [{ who: "owner", text: "Phone, believe it or not." }, { who: "them", text: "No way." }],
  "Wait, where is this?": [{ who: "owner", text: "I'll send you the pin." }, { who: "them", text: "You're the best." }],
  "Take me with you next time.": [{ who: "owner", text: "Deal. Pack light." }],
  "Okay I need to go here.": [{ who: "friend", text: "Group trip?" }, { who: "them", text: "I'm in." }],
  "Need this as my lock screen.": [{ who: "friend", text: "Same, already saved it." }],
  "Print this one big.": [{ who: "owner", text: "Already ordered one." }],
  "Missing this place already.": [{ who: "owner", text: "Same. Going back next year." }],
  "Underrated spot.": [{ who: "friend", text: "Shh, keep it that way." }],
  "The grain on this is perfect.": [{ who: "owner", text: "Thank you, it's straight out of the camera." }],
  "Wish I was there right now.": [{ who: "owner", text: "Come next time!" }, { who: "them", text: "Holding you to that." }],
};

/** What a demo friend says when you reply to their comment. */
export const REPLY_BACKS = [
  "Haha, exactly.",
  "Okay now I need to go back.",
  "Send me the location!",
  "You have to take me next time.",
  "Right?? Still thinking about it.",
  "Print it. I mean it.",
  "Stop, I'm so jealous.",
  "Saving this whole thread.",
];

export const FAKE_COMMENTS = [
  "The colors in this!",
  "Okay I need to go here.",
  "This light though.",
  "Saving this for later.",
  "What film stock is this?",
  "Take me with you next time.",
  "Frame this.",
  "Obsessed.",
  "The grain on this is perfect.",
  "Okay this one's my favorite.",
  "Wait, where is this?",
  "You always find the light.",
  "Missing this place already.",
  "Print this one big.",
  "Quietly the best photo on here.",
  "Need this as my lock screen.",
  "How is the light this good",
  "Okay but the colors???",
  "Adding this to the list.",
  "This feels like a movie still.",
  "Film or digital?",
  "The framing is so good.",
  "I can almost hear this photo.",
  "Take me back.",
  "Underrated spot.",
  "Wish I was there right now.",
  "Every time you post I want to travel.",
  "That shadow!",
  "So calm. Love it.",
  "Is this Portra?",
  "Instant favorite.",
  "Okay this is art.",
  "The composition here 👌",
  "Need a print of this.",
  "When are we going back?",
  "This made my morning.",
];

export function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
