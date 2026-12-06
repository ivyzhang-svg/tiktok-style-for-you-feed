// GET /api/token
//
// Signs a Stream user token for the visitor's demo user. This is the only
// place the API secret is used for auth, and it never leaves the server.
// The Stream Feeds client calls this as its `tokenProvider`, so it also
// handles refreshing the token when it expires.
import { NextResponse } from "next/server";
import { getStreamClient } from "@/lib/stream-server";
import { readDemoUserId } from "@/lib/demo-user";

export async function GET() {
  const userId = await readDemoUserId();
  if (!userId) {
    return NextResponse.json({ error: "No demo session" }, { status: 401 });
  }

  const token = getStreamClient().generateUserToken({
    user_id: userId,
    validity_in_seconds: 60 * 60, // 1 hour; the client asks again when it expires
  });

  return NextResponse.json({ token });
}
