// Autopilot's notices by email, prepared and switched off. It sends only when all three are set in Vercel:
// RESEND_API_KEY, AUTOPILOT_FROM_EMAIL (a sender on the verified sociaos.com domain) and AUTOPILOT_EMAIL=1; until then
// the page says notices appear in the bell only (emailOn). Set AUTOPILOT_EMAIL=1 only after a test email to your own
// account has arrived (docs/autopilot/ACTIVATION.md). Emails go to the account owner. The link opens the page in
// whichever brand is active; with several brands that can be another one. Only the notices the
// customer kept on are sent, each once: an email goes out only when its in-app notice was new (recordAlerts dedupes
// by fingerprint) and Resend gets the fingerprint as the idempotency key. Never throws.
import type { AlertCandidate } from "@/lib/alertDetectors";

export const SITE = "https://sociaos.com";

/** Whether Autopilot email is switched on and configured. */
export const emailOn = (env: Record<string, string | undefined> = process.env): boolean =>
  env.AUTOPILOT_EMAIL === "1" && Boolean(env.RESEND_API_KEY && env.AUTOPILOT_FROM_EMAIL);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The email for one notice: its own title and words, and a button to the place it links to. Pure. */
export function noticeEmail(a: Pick<AlertCandidate, "title" | "body" | "entityRef">): { subject: string; html: string; text: string } {
  const href = a.entityRef && a.entityRef.startsWith("/") ? `${SITE}${a.entityRef}` : `${SITE}/autopilot`;
  const text = `${a.body}\n\nOpen it in SOCIA: ${href}\n\nYou get this because Autopilot is on. Turn these emails off in Autopilot, Limits and preferences.`;
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111">
<p style="font-size:18px;font-weight:600;margin:0 0 12px">${esc(a.title)}</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 20px">${esc(a.body)}</p>
<p style="margin:0 0 24px"><a href="${esc(href)}" style="background:#111;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-size:14px">Open in SOCIA</a></p>
<p style="font-size:12px;color:#666;margin:0">You get this because Autopilot is on. Turn these emails off in Autopilot, Limits and preferences.</p>
</div>`;
  return { subject: a.title, html, text };
}

export type EmailResult = "sent" | "off" | "no_address" | "refused" | "unknown";

/** Send one notice to the account owner's email. Never throws. */
export async function sendNoticeEmail(svc: unknown, ownerId: string, a: AlertCandidate, env: Record<string, string | undefined> = process.env): Promise<EmailResult> {
  if (!emailOn(env)) return "off";
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (svc as any).auth.admin.getUserById(ownerId);
    const to = data?.user?.email as string | undefined;
    if (!to) return "no_address";
    const e = noticeEmail(a);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `socia-autopilot-${ownerId}-${a.fingerprint}`.slice(0, 256) },
      body: JSON.stringify({ from: env.AUTOPILOT_FROM_EMAIL, to: [to], subject: e.subject, html: e.html, text: e.text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("[autopilot] email refused:", res.status);
    return res.ok ? "sent" : res.status >= 500 ? "unknown" : "refused";
  } catch (err) {
    console.error("[autopilot] email failed:", (err as Error)?.message ?? err);
    return "unknown";
  }
}
