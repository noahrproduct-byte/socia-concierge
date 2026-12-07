import { NextResponse } from "next/server";
import { waitlistCount } from "@/lib/waitlist/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET -> { total }: how many people are on the waitlist, for the page's live
// counter. The real count of rows, cached for a few seconds at the edge so a
// busy page doesn't read the database on every poll. 503 when it can't be
// read: the page then hides the counter rather than show a wrong number.
export async function GET() {
  const total = await waitlistCount();
  if (total == null) return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ total }, { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=25" } });
}
