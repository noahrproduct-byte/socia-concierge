import { NextResponse, after } from "next/server";
import { addressKey, rateHit } from "@/lib/oauth/runtime";
import { cleanEmail } from "@/lib/waitlist/email";
import { joinWaitlist } from "@/lib/waitlist/server";
import { emailConfigured } from "@/lib/waitlist/confirmEmail";

export const runtime = "nodejs";

// POST { email, company?, source? } from /waitlist. Anyone may join, so: only
// from SOCIA's own page, a few tries per network address an hour and a
// ceiling for the whole list (both refused when the limiter can't be
// checked), and a hidden field bots fill in. A duplicate address gets the
// same answer as a new one, in the same time, so the form can't be used to
// test who joined: the answer says only whether confirmation emails are on
// for this site, and a new address's email is sent after the response.
const PER_ADDRESS_HOUR = 6;
const ALL_HOUR = 1000;

/** From SOCIA's own page: a browser's Sec-Fetch-Site, else its Origin, must say so; a request with neither is refused. */
function sameSite(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host === new URL(req.url).host || new URL(origin).host === req.headers.get("host"); } catch { return false; }
}

export async function POST(req: Request) {
  if (!sameSite(req)) return NextResponse.json({ error: "Join from the waitlist page itself." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { email?: unknown; hp?: unknown; source?: unknown } | null;
  // The hidden field: a person never sees it, so anything in it is a bot. Answer as if it worked.
  if (body?.hp) return NextResponse.json({ ok: true, confirms: emailConfigured() });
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
  if (r.confirm) after(r.confirm);
  return NextResponse.json({ ok: true, confirms: emailConfigured() });
}
