// The waitlist on SOCIA's server: joining (supabase/waitlist-launch.sql's
// waitlist_join gives each address its permanent number, and a code to the
// first 100), the live count, the confirmation email, the admins' alert when
// the 100th person joins, and the admin list. Server only.

import { createServiceClient } from "@/lib/supabase/service";
import { raiseAdminAlarm } from "@/lib/providerAlarm";
import { idempotencyKey, sendConfirmation, type SendResult } from "./confirmEmail";
import { LAUNCH_GOAL, isSupporter } from "./launch";

export type JoinResult =
  | {
      ok: true;
      already: boolean;
      /** The permanent number; null only while waitlist-launch.sql hasn't run. */
      position: number | null;
      supporter: boolean;
      /** People on the list now. */
      total: number | null;
      /** sends the confirmation (new addresses only); run it after the response */
      confirm: (() => Promise<void>) | null;
    }
  | { ok: false; status: number; error: string };

const missing = (e: { message?: string; code?: string } | null) => Boolean(e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|Could not find the table/i.test(e.message ?? "")));
const noFunction = (e: { message?: string; code?: string } | null) => Boolean(e && (e.code === "42883" || e.code === "PGRST202" || /Could not find the function|function .* does not exist/i.test(e.message ?? "")));

type Joined = { row_id: string; row_position: number; row_promo_code: string | null; created: boolean; total: number };

/** The admins hear once, ever, when the 100th person joins. */
export function announceGoal(): Promise<void> {
  return raiseAdminAlarm({
    fingerprint: "waitlist-goal-100",
    platform: "waitlist",
    title: `The waitlist reached ${LAUNCH_GOAL}`,
    body: `${LAUNCH_GOAL} people are on the waitlist, and all ${LAUNCH_GOAL} launch discounts are reserved. Nothing opens by itself: when you're ready, open sign-ups, then send the launch email from the waitlist page.`,
    link: "/admin/waitlist",
  });
}

export async function joinWaitlist(email: string, source: string | null): Promise<JoinResult> {
  const svc = createServiceClient();
  if (!svc) return { ok: false, status: 503, error: "The waitlist isn't taking sign-ups just now. Try again in a minute." };
  const { data, error } = await svc.rpc("waitlist_join", { p_email: email, p_source: source });
  if (error && noFunction(error)) return joinWithoutNumbers(email, source);
  if (error) {
    console.error("[waitlist] join failed:", error.code, error.message);
    return { ok: false, status: 503, error: missing(error) ? "The waitlist isn't open yet. Try again soon." : "We couldn't add you just now. Try again in a minute." };
  }
  const row = ((data ?? []) as Joined[])[0];
  if (!row) return { ok: false, status: 503, error: "We couldn't add you just now. Try again in a minute." };
  const supporter = isSupporter(row.row_position) && Boolean(row.row_promo_code);
  if (!row.created) return { ok: true, already: true, position: row.row_position, supporter, total: row.total, confirm: null };
  const confirm = async () => {
    // Every join from the 100th on checks: the alert is recorded once (its fingerprint), and this also
    // covers a 100th row added before the numbers existed.
    if (row.row_position >= LAUNCH_GOAL) await announceGoal();
    // Claimed first, released if the provider refused, so an admin's retry never sends it twice.
    const stamp = new Date().toISOString();
    const { data: claimed } = await svc.from("waitlist_signups").update({ confirmation_sent_at: stamp }).eq("id", row.row_id).is("confirmation_sent_at", null).select("id");
    if (!(claimed ?? []).length) return;
    // Released only when the provider said no; a timeout may have gone, so it stays sent rather than risk two.
    if ((await sendConfirmation(email, { position: row.row_position, promoCode: row.row_promo_code }, idempotencyKey("welcome", [row.row_id]))) === "refused") {
      await svc.from("waitlist_signups").update({ confirmation_sent_at: null }).eq("id", row.row_id).eq("confirmation_sent_at", stamp);
    }
  };
  return { ok: true, already: false, position: row.row_position, supporter, total: row.total, confirm };
}

// Before waitlist-launch.sql runs: the old way, with no number and no code.
async function joinWithoutNumbers(email: string, source: string | null): Promise<JoinResult> {
  const svc = createServiceClient()!;
  const { data, error } = await svc.from("waitlist_signups").upsert({ email, source }, { onConflict: "email", ignoreDuplicates: true }).select("id");
  if (error) {
    console.error("[waitlist] insert failed:", error.code, error.message);
    return { ok: false, status: 503, error: missing(error) ? "The waitlist isn't open yet. Try again soon." : "We couldn't add you just now. Try again in a minute." };
  }
  return { ok: true, already: !(data ?? []).length, position: null, supporter: false, total: null, confirm: null };
}

/**
 * How far along the list is, or null when it can't be read (never shown as zero): the highest number
 * given so far, which is exactly what decides who is in the first 100 (numbers are never reused, so a
 * removed address doesn't open a spot the next person wouldn't get). Before waitlist-launch.sql has run,
 * the number of rows.
 */
export async function waitlistCount(): Promise<number | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  const mark = await svc.from("waitlist_position_mark").select("last_position").maybeSingle();
  if (!mark.error && mark.data) return (mark.data as { last_position: number }).last_position;
  const { count, error } = await svc.from("waitlist_signups").select("id", { count: "exact", head: true });
  if (error || typeof count !== "number") {
    if (error) console.error("[waitlist] count failed:", error.code, error.message);
    return null;
  }
  return count;
}

export type WaitlistRow = {
  id: string; email: string; source: string | null; created_at: string; confirmation_sent_at: string | null;
  position: number | null; promo_code: string | null; stripe_promotion_code_id: string | null; launch_email_sent_at: string | null;
};

const COLUMNS = "id, email, source, created_at, confirmation_sent_at, position, promo_code, stripe_promotion_code_id, launch_email_sent_at";

/** Every signup, newest first, for the admin page and its export. */
/** ready: the table exists; numbered: waitlist-launch.sql has run; failed: it couldn't be read in full (never show a partial list as the whole). */
export async function listWaitlist(): Promise<{ rows: WaitlistRow[]; ready: boolean; numbered: boolean; failed: boolean }> {
  const svc = createServiceClient();
  if (!svc) return { rows: [], ready: true, numbered: true, failed: true };
  let columns = COLUMNS;
  let numbered = true;
  const rows: WaitlistRow[] = [];
  for (let from = 0; from < 100_000; from += 1000) {
    let { data, error } = await svc.from("waitlist_signups").select(columns).order("created_at", { ascending: false }).range(from, from + 999);
    if (error && from === 0 && numbered && /column .* does not exist|42703/.test(`${error.code} ${error.message}`)) {
      // waitlist-launch.sql hasn't run: the old columns only.
      numbered = false;
      columns = "id, email, source, created_at, confirmation_sent_at";
      ({ data, error } = await svc.from("waitlist_signups").select(columns).order("created_at", { ascending: false }).range(from, from + 999));
    }
    if (error) return missing(error) ? { rows: [], ready: false, numbered, failed: false } : { rows: [], ready: true, numbered, failed: true };
    const page = (data ?? []) as unknown as Partial<WaitlistRow>[];
    rows.push(...page.map((r) => ({ position: null, promo_code: null, stripe_promotion_code_id: null, launch_email_sent_at: null, ...r }) as WaitlistRow));
    if (page.length < 1000) break;
  }
  // Past the paging ceiling the list would be partial: say so rather than show it as the whole.
  return rows.length >= 100_000 ? { rows: [], ready: true, numbered, failed: true } : { rows, ready: true, numbered, failed: false };
}

const cell = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  // Quote every cell; a leading = + - @ is neutralised so a spreadsheet won't run it as a formula.
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

type CsvRow = Pick<WaitlistRow, "email" | "created_at" | "source" | "confirmation_sent_at"> & Partial<Pick<WaitlistRow, "position" | "promo_code" | "launch_email_sent_at">>;

export function waitlistCsv(rows: CsvRow[]): string {
  return ["position,email,joined_at,source,promo_code,confirmation_sent_at,launch_email_sent_at", ...rows.map((r) => [r.position ?? null, r.email, r.created_at, r.source, r.promo_code ?? null, r.confirmation_sent_at, r.launch_email_sent_at ?? null].map(cell).join(","))].join("\r\n") + "\r\n";
}

/**
 * Sends emails to rows that haven't had one, safely under repeats and two admins at once: each row is
 * claimed (its sent-at column set) before its email goes, and released again if the provider refused, so
 * a retry picks it up and nobody gets two. kind: the confirmation (for rows whose send failed) or the
 * launch email. Returns how many went, how many the provider refused (picked up next time), and how many
 * got no answer in time (left as sent: possibly not delivered, never sent twice).
 */
export async function sendPending(kind: "confirmation" | "launch", build: (r: WaitlistRow) => import("./confirmEmail").Email, send: (batch: { to: string; email: import("./confirmEmail").Email }[], key: string) => Promise<SendResult>): Promise<{ sent: number; failed: number; unconfirmed: number } | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  const col = kind === "confirmation" ? "confirmation_sent_at" : "launch_email_sent_at";
  let sent = 0, failed = 0, unconfirmed = 0;
  const skip = new Set<string>();
  for (let round = 0; round < 200; round++) {
    const { data, error } = await svc.from("waitlist_signups").select(COLUMNS).is(col, null).order("position", { ascending: true }).limit(100 + skip.size);
    if (error) { console.error("[waitlist] pending read failed:", error.code, error.message); return null; }
    const todo = ((data ?? []) as unknown as WaitlistRow[]).filter((r) => !skip.has(r.id)).slice(0, 100);
    if (!todo.length) break;
    const stamp = new Date().toISOString();
    const { data: claimed, error: claimErr } = await svc.from("waitlist_signups").update({ [col]: stamp }).in("id", todo.map((r) => r.id)).is(col, null).select("id");
    if (claimErr) { console.error("[waitlist] claim failed:", claimErr.code, claimErr.message); return null; }
    const mine = new Set(((claimed ?? []) as { id: string }[]).map((r) => r.id));
    const batch = todo.filter((r) => mine.has(r.id));
    if (!batch.length) continue;
    // The same rows give the same key, so a retry of a batch that timed out but went isn't sent twice.
    const result = await send(batch.map((r) => ({ to: r.email, email: build(r) })), idempotencyKey(kind === "confirmation" ? "welcome" : "launch", batch.map((r) => r.id)));
    if (result === "sent") {
      sent += batch.length;
    } else if (result === "unknown") {
      // No answer in time: it may have gone, so these stay marked sent rather than risk anyone getting two.
      unconfirmed += batch.length;
    } else {
      failed += batch.length;
      batch.forEach((r) => skip.add(r.id));
      await svc.from("waitlist_signups").update({ [col]: null }).in("id", batch.map((r) => r.id)).eq(col, stamp);
    }
  }
  return { sent, failed, unconfirmed };
}
