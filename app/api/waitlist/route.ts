import { NextResponse } from "next/server";
import { addressKey, rateHit } from "@/lib/oauth/runtime";
import { cleanEmail } from "@/lib/waitlist/email";
import { joinWaitlist } from "@/lib/waitlist/server";

export const runtime = "nodejs";

// POST { email, company?, source? } from /waitlist. Anyone may join, so: only
// from SOCIA's own page, a few tries per network address an hour and a
// ceiling for the whole list (both refused when the limiter can't be
// checked), and a hidden field bots fill in. A duplicate address gets the
// same answer as a new one, so the form can't be used to test who joined.
const PER_ADDRESS_HOUR = 6;
const ALL_HOUR = 1000;

export async function POST(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Join from the waitlist page itself." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { email?: unknown; company?: unknown; source?: unknown } | null;
  // The hidden field: a person never sees it, so anything in it is a bot. Answer as if it worked.
  if (body?.company) return NextResponse.json({ ok: true, emailed: false });
  const email = cleanEmail(body?.email);
  if (!email) return NextResponse.json({ error: "That email address doesn't look right. Check it and try again." }, { status: 400 });
  for (const [key, limit] of [[`waitlist:${addressKey(req)}`, PER_ADDRESS_HOUR], ["waitlist:all", ALL_HOUR]] as const) {
    const r = await rateHit(key, 3600, limit);
    if (r === "unavailable") return NextResponse.json({ error: "The waitlist isn't taking sign-ups just now. Try again in a minute." }, { status: 503 });
    if (r === "limited") return NextResponse.json({ error: "Too many tries from here. Try again in a little while." }, { status: 429 });
  }
  const source = typeof body?.source === "string" ? body.source.replace(/[^a-z0-9_.-]/gi, "").slice(0, 40) || null : null;
  const r = await joinWaitlist(email, source);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, emailed: r.emailed });
}
