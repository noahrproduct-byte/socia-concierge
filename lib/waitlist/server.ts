// Adds an address to the waitlist (supabase/waitlist.sql) through the service
// role, and sends the confirmation once, for a new address only. Server only.

import { createServiceClient } from "@/lib/supabase/service";
import { sendConfirmation } from "./confirmEmail";

export type JoinResult =
  | { ok: true; already: boolean; /** sends the confirmation (new addresses only); run it after the response */ confirm: (() => Promise<void>) | null }
  | { ok: false; status: number; error: string };

const missing = (e: { message?: string; code?: string } | null) => Boolean(e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|Could not find the table/i.test(e.message ?? "")));

export async function joinWaitlist(email: string, source: string | null): Promise<JoinResult> {
  const svc = createServiceClient();
  if (!svc) return { ok: false, status: 503, error: "The waitlist isn't taking sign-ups just now. Try again in a minute." };
  const { data, error } = await svc
    .from("waitlist_signups")
    .upsert({ email, source }, { onConflict: "email", ignoreDuplicates: true })
    .select("id");
  if (error) {
    console.error("[waitlist] insert failed:", error.code, error.message);
    return { ok: false, status: 503, error: missing(error) ? "The waitlist isn't open yet. Try again soon." : "We couldn't add you just now. Try again in a minute." };
  }
  // ignoreDuplicates returns no row for an address that was already there.
  const row = (data ?? [])[0] as { id: string } | undefined;
  if (!row) return { ok: true, already: true, confirm: null };
  const confirm = async () => {
    if (await sendConfirmation(email)) await svc.from("waitlist_signups").update({ confirmation_sent_at: new Date().toISOString() }).eq("id", row.id);
  };
  return { ok: true, already: false, confirm };
}

export type WaitlistRow = { email: string; source: string | null; created_at: string; confirmation_sent_at: string | null };

/** Every signup, newest first, for the admin page and its export. */
/** ready: the table exists; failed: it couldn't be read in full (never show a partial list as the whole). */
export async function listWaitlist(): Promise<{ rows: WaitlistRow[]; ready: boolean; failed: boolean }> {
  const svc = createServiceClient();
  if (!svc) return { rows: [], ready: true, failed: true };
  const rows: WaitlistRow[] = [];
  for (let from = 0; from < 100_000; from += 1000) {
    const { data, error } = await svc.from("waitlist_signups").select("email, source, created_at, confirmation_sent_at").order("created_at", { ascending: false }).range(from, from + 999);
    if (error) return missing(error) ? { rows: [], ready: false, failed: false } : { rows: [], ready: true, failed: true };
    rows.push(...((data ?? []) as WaitlistRow[]));
    if ((data ?? []).length < 1000) break;
  }
  // Past the paging ceiling the list would be partial: say so rather than show it as the whole.
  return rows.length >= 100_000 ? { rows: [], ready: true, failed: true } : { rows, ready: true, failed: false };
}

const cell = (v: string | null) => {
  const s = v ?? "";
  // Quote every cell; a leading = + - @ is neutralised so a spreadsheet won't run it as a formula.
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export function waitlistCsv(rows: WaitlistRow[]): string {
  return ["email,joined_at,source,confirmation_sent_at", ...rows.map((r) => [r.email, r.created_at, r.source, r.confirmation_sent_at].map(cell).join(","))].join("\r\n") + "\r\n";
}
