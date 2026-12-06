// GET /api/for-you
//
// The visitor's For You feed as Stream ranks it, read on the server with the
// values each post was scored with (`include_score_vars`) and why Stream
// picked it (`include_reasons`), plus the viewer's interests. The browser SDK
// doesn't type those options yet, so the app reads them here: Behind the
// scenes shows them, and each video shows its "why".
import { NextResponse } from "next/server";
import { readDemoUserId } from "@/lib/demo-user";
import { getStreamClient } from "@/lib/stream-server";
import { NO_WATCH, ensureForYouGroup, followedAuthors, friendLikes, rankingStatus, readRanked } from "@/lib/for-you";

/**
 * One line of "why you're seeing this", only from the reasons Stream returned
 * (`following`, `popular`, `interest:<tag>`, `preferred:<tag>`, …). Stream's
 * `following` means "picked by the following selector", which also covers
 * posts added to the feed itself, so it's only "you follow" when you do.
 */
function why(reasons: string[], author: { id: string; name: string }, followed: Set<string>) {
  const tag = (prefix: string) => reasons.find((r) => r.startsWith(prefix))?.slice(prefix.length);
  const preferred = tag("preferred:");
  if (preferred) return `You asked for more #${preferred}`;
  if (reasons.includes("following") && followed.has(author.id)) return `Because you follow @${author.name}`;
  if (reasons.includes("friends_engaged")) return "People you follow engaged with this";
  if (reasons.includes("popular")) return "Popular right now";
  const interest = tag("interest:");
  if (interest) return `Matches your interest in #${interest}`;
  return null;
}

export async function GET() {
  const userId = await readDemoUserId();
  if (!userId) return NextResponse.json({ error: "No demo session" }, { status: 401 });
  await ensureForYouGroup();
  const [activities, { interests }] = await Promise.all([readRanked(userId), getStreamClient().feeds.getUserInterests({ user_id: userId })]);
  const [followed, likedBy] = await Promise.all([
    followedAuthors(
      userId,
      activities.map((a) => a.user.id),
    ),
    friendLikes(
      userId,
      activities.map((a) => a.id),
    ),
  ]);
  return NextResponse.json({
    ranking: rankingStatus,
    posts: activities.map((a) => {
      const author = { id: a.user.id, name: a.user.name ?? a.user.id };
      const reasons = a.reasons ?? [];
      return {
        id: a.id,
        text: a.text,
        author: author.name,
        followed: followed.has(author.id),
        friends_liked: likedBy.get(a.id) ?? [],
        poster: a.attachments[0]?.image_url,
        score: a.score ?? null,
        score_vars: a.score_vars ?? {},
        reasons,
        why: why(reasons, author, followed),
        tags: a.interest_tags,
        watch: { ...NO_WATCH, ...a.custom?.watch },
        likes: a.reaction_count,
        comments: a.comment_count,
        shares: a.share_count,
        saves: a.bookmark_count,
      };
    }),
    interests: interests.map((i) => ({ tag: i.tag, weight: i.weight, source: i.source })),
  });
}
