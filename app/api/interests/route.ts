// POST /api/interests  { tag, weight }  → { tag, weight }
//
// The Your For You page: the viewer sets how much they like a tag, from -1
// (less) to 1 (more). Stored as the viewer's interests in Stream, the same
// interests that finishing a video nudges up and `interest_score` reads.
import { NextResponse } from "next/server";
import { readDemoUserId } from "@/lib/demo-user";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { CATALOGUE_TAGS, setInterest } from "@/lib/for-you";

export async function POST(request: Request) {
  const userId = await readDemoUserId();
  if (!userId) return NextResponse.json({ error: "No demo session" }, { status: 401 });
  if (!rateLimit(`interests:${clientIp(request)}`, 40, 60_000)) {
    return NextResponse.json({ error: "Slow down a little and try again in a minute." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as { tag?: unknown; weight?: unknown };
  const tag = typeof body.tag === "string" ? body.tag : "";
  if (!CATALOGUE_TAGS.includes(tag)) return NextResponse.json({ error: "Unknown tag" }, { status: 400 });
  if (typeof body.weight !== "number" || !Number.isFinite(body.weight)) return NextResponse.json({ error: "weight must be a number" }, { status: 400 });
  const weight = Math.round(Math.min(1, Math.max(-1, body.weight)) * 100) / 100;
  await setInterest(userId, tag, weight);
  return NextResponse.json({ tag, weight });
}
