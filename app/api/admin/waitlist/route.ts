import { NextResponse } from "next/server";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { listWaitlist, sendPending, waitlistCsv } from "@/lib/waitlist/server";
import { confirmationEmail, emailConfigured, launchEmail, sendBatch } from "@/lib/waitlist/confirmEmail";
import { SIGNUPS_OPEN } from "@/lib/signups";
import { getStripe } from "@/lib/stripe";
import { discountReady } from "@/lib/waitlist/discount";
import { launchOn } from "@/lib/launch";
import { SUPPORTER_PERCENT_OFF } from "@/lib/waitlist/launch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET -> the waitlist as a CSV download. Admins only (ADMIN_EMAILS); everyone else gets a 404.
export async function GET() {
  const { user } = await getViewer();
  if (!user || !isAdminEmail(user.email)) return new NextResponse("Not found", { status: 404 });
  const { rows, failed } = await listWaitlist();
  if (failed) return new NextResponse("The waitlist couldn't be read in full just now. Try the export again in a minute.", { status: 503 });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(waitlistCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="socia-waitlist-${day}.csv"`, "Cache-Control": "no-store" },
  });
}

// POST { action } -> sends the waitlist emails that are owed. Admins only.
//   "retry-confirmations": the welcome email, to everyone whose send failed or never ran (no Resend key then).
//   "send-launch" (with confirm: "send"): the launch email, to everyone not yet sent it. Refused until
//   SOCIA has launched (SIGNUPS_OPEN in lib/signups.ts), so it can't go out before Noah opens SOCIA,
//   and until the discount coupon is valid in Stripe, so it never promises a discount checkout won't give.
// Both are safe to repeat: nobody gets the same email twice, and refused sends are picked up next time.
export async function POST(req: Request) {
  const { user } = await getViewer();
  if (!user || !isAdminEmail(user.email)) return new NextResponse("Not found", { status: 404 });
  const body = (await req.json().catch(() => null)) as { action?: unknown; confirm?: unknown } | null;
  if (!emailConfigured()) return NextResponse.json({ error: "Emails are off: set RESEND_API_KEY and WAITLIST_FROM_EMAIL on the server first." }, { status: 409 });
  if (body?.action === "retry-confirmations") {
    const r = await sendPending("confirmation", (row) => confirmationEmail({ position: row.position ?? 0, promoCode: row.promo_code }, { launched: SIGNUPS_OPEN }), sendBatch);
    return r ? NextResponse.json(r) : NextResponse.json({ error: "The waitlist couldn't be read just now. Try again in a minute." }, { status: 503 });
  }
  if (body?.action === "send-launch") {
    if (!SIGNUPS_OPEN) return NextResponse.json({ error: "SOCIA hasn't launched yet: open sign-ups first, then send the launch email." }, { status: 409 });
    if (body.confirm !== "send") return NextResponse.json({ error: "Confirm the send first." }, { status: 400 });
    // The email tells the first 100 their discount is applied at checkout: only once checkout will.
    // During the launch offer the email promises the offer instead (lib/waitlist/confirmEmail.ts), which needs no coupon.
    if (!launchOn() && !(await discountReady(getStripe()))) return NextResponse.json({ error: `The discount isn't ready: set WAITLIST_COUPON_ID to a valid ${SUPPORTER_PERCENT_OFF}% coupon in Stripe first, so checkout gives what the email promises.` }, { status: 409 });
    const r = await sendPending("launch", (row) => launchEmail({ position: row.position ?? 0, promoCode: row.promo_code }), sendBatch);
    return r ? NextResponse.json(r) : NextResponse.json({ error: "The waitlist couldn't be read just now. Try again in a minute." }, { status: 503 });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
