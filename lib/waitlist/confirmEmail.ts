// The waitlist confirmation email. SOCIA has no transactional email service of
// its own yet (Supabase sends only its sign-in emails), so this sends through
// Resend's REST API when RESEND_API_KEY is set, from WAITLIST_FROM_EMAIL (an
// address on a domain verified in Resend). Without them it sends nothing and
// says so, and the page never claims an email went out. Server only.

import { CONTACT_EMAIL } from "@/lib/platformStatus";

export const SITE = "https://sociaos.com";

export const emailConfigured = (): boolean => Boolean(process.env.RESEND_API_KEY && process.env.WAITLIST_FROM_EMAIL);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function confirmationText(): string {
  return [
    "You're on the SOCIA waitlist.",
    "",
    "Thanks for joining. We'll email this address when your access is ready. That's the only email the waitlist sends.",
    "",
    "SOCIA shows you what to post, what's trending in your niche, and helps you make, edit and schedule your content in one place.",
    "",
    `Didn't sign up? Ignore this email, or write to ${CONTACT_EMAIL} and we'll remove your address.`,
    "",
    `SOCIA · ${SITE}`,
  ].join("\n");
}

export function confirmationHtml(): string {
  const ink = "#17191d", ash = "#5f646c", rule = "#e2e1dd";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>You're on the SOCIA waitlist</title></head>
<body style="margin:0;padding:0;background:#f7f6f3;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f6f3;"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${rule};border-radius:16px;">
<tr><td style="padding:32px 32px 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<img src="${SITE}/brand/socia-mark.png" width="36" height="36" alt="SOCIA" style="display:block;border-radius:9px;">
</td></tr>
<tr><td style="padding:16px 32px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:600;color:${ink};">You're on the SOCIA waitlist</h1>
<p style="margin:16px 0 0;font-size:16px;line-height:1.55;color:${ash};">Thanks for joining. We'll email this address when your access is ready. That's the only email the waitlist sends.</p>
<p style="margin:16px 0 0;font-size:16px;line-height:1.55;color:${ash};">SOCIA shows you what to post, what's trending in your niche, and helps you make, edit and schedule your content in one place.</p>
</td></tr>
<tr><td style="padding:24px 32px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<p style="margin:0;padding-top:20px;border-top:1px solid ${rule};font-size:13px;line-height:1.5;color:${ash};">Didn't sign up? Ignore this email, or write to <a href="mailto:${esc(CONTACT_EMAIL)}" style="color:${ink};">${esc(CONTACT_EMAIL)}</a> and we'll remove your address. <a href="${SITE}/privacy" style="color:${ink};">Privacy policy</a></p>
</td></tr></table>
</td></tr></table></body></html>`;
}

/** Sends the confirmation. true when the provider accepted it. Never throws. */
export async function sendConfirmation(to: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.WAITLIST_FROM_EMAIL;
  if (!key || !from) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], reply_to: CONTACT_EMAIL, subject: "You're on the SOCIA waitlist", html: confirmationHtml(), text: confirmationText() }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("[waitlist] confirmation email refused:", res.status);
    return res.ok;
  } catch (e) {
    console.error("[waitlist] confirmation email failed:", (e as Error)?.message ?? e);
    return false;
  }
}
