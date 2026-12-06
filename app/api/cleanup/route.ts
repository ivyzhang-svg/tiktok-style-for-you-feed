// GET /api/cleanup
//
// Deletes demo visitors older than a week (lib/cleanup.ts). Vercel Cron calls
// it once a day (vercel.json) with `Authorization: Bearer <CRON_SECRET>`; any
// other caller is turned away. Add `?dry=1` to list what it would delete.
import { NextResponse } from "next/server";
import { cleanUpOldDemos } from "@/lib/cleanup";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const dryRun = new URL(request.url).searchParams.has("dry");
    return NextResponse.json(await cleanUpOldDemos({ dryRun }));
  } catch (err) {
    console.error("cleanup failed", err);
    return NextResponse.json({ error: "Cleanup failed. The next run picks up where this one stopped." }, { status: 500 });
  }
}
