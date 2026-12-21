// The waitlist emails: the confirmation sent when someone joins, and the
// launch email an admin sends once SOCIA opens (app/api/admin/waitlist/launch).
// SOCIA has no transactional email service of its own (Supabase sends only its
// sign-in emails), so these go through Resend's REST API when RESEND_API_KEY is
// set, from WAITLIST_FROM_EMAIL (an address on a domain verified in Resend).
// Without them nothing is sent and the page never claims an email went out.
// Server only.

import { createHash } from "node:crypto";
import { CONTACT_EMAIL } from "@/lib/platformStatus";
import { LAUNCH_GOAL, SUPPORTER_PERCENT_OFF, formatNumber, isSupporter } from "./launch";
import { LAUNCH_END_TEXT, LAUNCH_PERCENT_OFF, STANDARD_FROM_TEXT, launchOn } from "@/lib/launch";

/** The 50% launch offer, in one sentence (lib/launch.ts). Checkout adds no other discount while it runs. */
const OFFER = `Until ${LAUNCH_END_TEXT}, every paid plan is ${LAUNCH_PERCENT_OFF}% off, and whoever joins by then keeps that price for as long as they stay subscribed to their plan.`;
const offerForSupporter = () => `${OFFER} That is more than your ${SUPPORTER_PERCENT_OFF}%, so it is what you get if you join by then. Your own code works after that.`;

export const SITE = "https://sociaos.com";

export const emailConfigured = (): boolean => Boolean(process.env.RESEND_API_KEY && process.env.WAITLIST_FROM_EMAIL);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** What a waitlist row tells the emails. promoCode is set for the first 100 only. */
export type Member = { position: number; promoCode: string | null };
export type Email = { subject: string; html: string; text: string };

const INK = "#17191d", ASH = "#5f646c", RULE = "#e2e1dd", CANVAS = "#f7f6f3";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const p = (s: string) => `<p style="margin:16px 0 0;font-size:16px;line-height:1.55;color:${ASH};">${s}</p>`;

/** The facts box: label and value rows, values in ink. */
const facts = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 0;border:1px solid ${RULE};border-radius:12px;">${rows
    .map(([k, v], i) => `<tr><td style="padding:14px 16px;${i ? `border-top:1px solid ${RULE};` : ""}font-family:${FONT};font-size:14px;color:${ASH};">${esc(k)}</td><td align="right" style="padding:14px 16px;${i ? `border-top:1px solid ${RULE};` : ""}font-family:${FONT};font-size:16px;font-weight:600;color:${INK};letter-spacing:0.01em;">${esc(v)}</td></tr>`)
    .join("")}</table>`;

const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0;"><tr><td style="border-radius:10px;background:${INK};"><a href="${href}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(label)}</a></td></tr></table>`;

function shell(title: string, heading: string, body: string, footer: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${CANVAS};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CANVAS};"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${RULE};border-radius:16px;">
<tr><td style="padding:32px 32px 8px;font-family:${FONT};">
<img src="${SITE}/brand/socia-mark.png" width="36" height="36" alt="SOCIA" style="display:block;border-radius:9px;">
</td></tr>
<tr><td style="padding:16px 32px 0;font-family:${FONT};">
<h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:600;color:${INK};">${heading}</h1>
${body}
</td></tr>
<tr><td style="padding:28px 32px 32px;font-family:${FONT};">
<p style="margin:0;padding-top:20px;border-top:1px solid ${RULE};font-size:13px;line-height:1.5;color:${ASH};">${footer} <a href="${SITE}/privacy" style="color:${INK};">Privacy policy</a></p>
</td></tr></table>
</td></tr></table></body></html>`;
}

const removeNote = `Didn't sign up? Ignore this email, or write to <a href="mailto:${esc(CONTACT_EMAIL)}" style="color:${INK};">${esc(CONTACT_EMAIL)}</a> and we'll remove your address.`;
const removeText = `Didn't sign up? Ignore this email, or write to ${CONTACT_EMAIL} and we'll remove your address.`;
/** During the launch offer the code waits until it ends (checkout adds no discount on top of 50% off). */
const ONLY_YOURS_AFTER_OFFER = `From ${STANDARD_FROM_TEXT}, the code is tied to this email address: create your SOCIA account with this address and the discount is applied at checkout for you, with no code to type. It works once, and only for you. Want to use a different address? Reply to this email before you sign up and we'll move it.`;
const ONLY_YOURS = "The code is tied to this email address: create your SOCIA account with this address and the discount is applied at checkout for you, with no code to type. It works once, and only for you. Want to use a different address? Reply to this email before you sign up and we'll move it.";

/** The email sent when someone joins. */
export function confirmationEmail(m: Member, opts: { launched?: boolean; now?: number } = {}): Email {
  const no = formatNumber(m.position);
  const offer = launchOn(opts.now);
  if (isSupporter(m.position) && m.promoCode) {
    const lines = [
      `You're officially supporter ${no} out of our first ${LAUNCH_GOAL} members.`,
      `As one of our earliest supporters, you've unlocked an exclusive ${SUPPORTER_PERCENT_OFF}% discount when SOCIA launches.`,
    ];
    const after = [
      ...(offer ? [offerForSupporter(), ONLY_YOURS_AFTER_OFFER] : [ONLY_YOURS]),
      ...(opts.launched ? [] : [`We're officially launching once we reach ${LAUNCH_GOAL} people on the waitlist.`]),
      "Thank you for being part of our journey from the beginning. We can't wait to show you what we've been building.",
    ];
    const rows: [string, string][] = [["Your waitlist position", no], ["Your exclusive discount", `${SUPPORTER_PERCENT_OFF}% off`], ["Your personal promo code", m.promoCode]];
    return {
      subject: `You're officially one of SOCIA's first ${LAUNCH_GOAL}! 🎉`,
      html: shell("Welcome to SOCIA", "Welcome to SOCIA!", lines.map(p).join("") + facts(rows) + after.map(p).join("") + p(`See you at launch,<br><span style="color:${INK};">The SOCIA Team</span>`), removeNote),
      text: ["Welcome to SOCIA!", "", ...lines.flatMap((l) => [l, ""]), ...rows.map(([k, v]) => `${k}: ${v}`), "", ...after.flatMap((l) => [l, ""]), "See you at launch,", "The SOCIA Team", "", removeText, "", `SOCIA · ${SITE}`].join("\n"),
    };
  }
  const lines = [
    `You're number ${no} on the SOCIA waitlist.`,
    `The ${LAUNCH_GOAL} launch discount spots were claimed before you joined, but you're on the list: we'll email this address when SOCIA opens.`,
    ...(offer ? [OFFER] : []),
    "SOCIA shows you what to post, what's trending in your niche, and helps you make, edit and schedule your content in one place.",
  ];
  return {
    subject: "You're on the SOCIA waitlist",
    html: shell("You're on the SOCIA waitlist", "You're on the SOCIA waitlist", lines.map(p).join(""), removeNote),
    text: ["You're on the SOCIA waitlist.", "", ...lines.flatMap((l) => [l, ""]), removeText, "", `SOCIA · ${SITE}`].join("\n"),
  };
}

/** The launch email. Sent only by an admin, only after SOCIA has opened. */
export function launchEmail(m: Member, now: number = Date.now()): Email {
  const signup = `${SITE}/signup`;
  const intro = ["SOCIA is officially live. Thank you for waiting with us.", "Create your account and connect your Instagram to get started."];
  // During the launch offer the waitlist's own discount isn't applied (checkout adds nothing on top of 50% off), so the email says what is.
  if (launchOn(now)) {
    const lines = [...intro, isSupporter(m.position) && m.promoCode ? offerForSupporter() : OFFER];
    return {
      subject: `SOCIA is live, and every paid plan is ${LAUNCH_PERCENT_OFF}% off until ${LAUNCH_END_TEXT}`,
      html: shell("SOCIA is live", "SOCIA is live", lines.map(p).join("") + button(signup, "Get started"), removeNote),
      text: ["SOCIA is live", "", ...lines.flatMap((l) => [l, ""]), `Get started: ${signup}`, "", removeText, "", `SOCIA · ${SITE}`].join("\n"),
    };
  }
  if (isSupporter(m.position) && m.promoCode) {
    const rows: [string, string][] = [["Your waitlist position", formatNumber(m.position)], ["Your exclusive discount", `${SUPPORTER_PERCENT_OFF}% off`], ["Your personal promo code", m.promoCode]];
    const how = [
      "How to redeem it:",
      "1. Create your SOCIA account with this email address.",
      "2. Choose your plan.",
      `3. Your ${SUPPORTER_PERCENT_OFF}% discount is applied at checkout for you, with no code to type. It works once, and only for this address.`,
    ];
    const moveNote = "Signed up with a different address? Reply to this email and we'll move your discount to it.";
    const htmlHow = `<p style="margin:24px 0 0;font-size:16px;line-height:1.55;color:${INK};font-weight:600;">${how[0]}</p><ol style="margin:8px 0 0;padding-left:20px;font-size:16px;line-height:1.6;color:${ASH};">${how.slice(1).map((s) => `<li>${esc(s.replace(/^\d\. /, ""))}</li>`).join("")}</ol>` + p(moveNote);
    return {
      subject: `SOCIA is live, and your ${SUPPORTER_PERCENT_OFF}% discount is ready`,
      html: shell("SOCIA is live", "SOCIA is live", intro.map(p).join("") + p(`As one of our first ${LAUNCH_GOAL} supporters, your ${SUPPORTER_PERCENT_OFF}% discount is ready to use.`) + facts(rows) + htmlHow + button(signup, "Get started"), removeNote),
      text: ["SOCIA is live", "", ...intro.flatMap((l) => [l, ""]), `As one of our first ${LAUNCH_GOAL} supporters, your ${SUPPORTER_PERCENT_OFF}% discount is ready to use.`, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", ...how, "", moveNote, "", `Get started: ${signup}`, "", removeText, "", `SOCIA · ${SITE}`].join("\n"),
    };
  }
  return {
    subject: "SOCIA is live",
    html: shell("SOCIA is live", "SOCIA is live", intro.map(p).join("") + button(signup, "Get started"), removeNote),
    text: ["SOCIA is live", "", ...intro.flatMap((l) => [l, ""]), `Get started: ${signup}`, "", removeText, "", `SOCIA · ${SITE}`].join("\n"),
  };
}

type Outgoing = { to: string; email: Email };
/** sent: the provider accepted it; refused: it said no (safe to try again); unknown: no answer (it may have gone). */
export type SendResult = "sent" | "refused" | "unknown";

/** A stable key per email or batch, so the provider drops a repeat of a send that timed out but went. */
export const idempotencyKey = (kind: string, ids: string[]) => `socia-waitlist-${kind}-${createHash("sha256").update([...ids].sort().join(".")).digest("hex")}`;

const payload = (from: string, o: Outgoing) => ({ from, to: [o.to], reply_to: CONTACT_EMAIL, subject: o.email.subject, html: o.email.html, text: o.email.text });

/** Sends the confirmation. Never throws. */
export async function sendConfirmation(to: string, m: Member, key?: string): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.WAITLIST_FROM_EMAIL;
  if (!apiKey || !from) return "refused";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
      body: JSON.stringify(payload(from, { to, email: confirmationEmail(m) })),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("[waitlist] confirmation email refused:", res.status);
    return res.ok ? "sent" : res.status >= 500 ? "unknown" : "refused";
  } catch (e) {
    console.error("[waitlist] confirmation email failed:", (e as Error)?.message ?? e);
    return "unknown";
  }
}

/** Sends up to 100 emails in one request (Resend's batch limit). Never throws. */
export async function sendBatch(batch: Outgoing[], key?: string): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.WAITLIST_FROM_EMAIL;
  if (!apiKey || !from || batch.length === 0 || batch.length > 100) return "refused";
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
      body: JSON.stringify(batch.map((o) => payload(from, o))),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) console.error("[waitlist] email batch refused:", res.status);
    return res.ok ? "sent" : res.status >= 500 ? "unknown" : "refused";
  } catch (e) {
    console.error("[waitlist] email batch failed:", (e as Error)?.message ?? e);
    return "unknown";
  }
}
