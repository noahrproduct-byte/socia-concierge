// SOCIA promises that people don't read what it gets from a customer's YouTube channel (app/privacy, "Google user data
// and Limited Use"). A channel's results reach the prompts by many ways: what worked before, Autopilot's ideas, and
// whatever an earlier answer wrote into the cut, which later steps are given again. So the step record doesn't look for
// them in a text: it asks whether the account has ever had a YouTube channel connected. If so, no words are kept.
// Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminEmails } from "../admin";
import type { CutSummary } from "./cut";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** In a step's detail, in place of its words. */
export const WITHHELD = "youtube";
/** Whether this account has, or ever had, a YouTube channel connected (supabase/studio-build-steps.sql marks it). True when it can't be read. */
export async function usesYouTube(svc: Supa, ownerId: string): Promise<boolean> {
  try {
    const { data, error } = await svc.from("youtube_accounts").select("user_id").eq("user_id", ownerId).limit(1);
    if (error) console.error("[studio-steps] YouTube use not read, words left out:", error.code ?? "", error.message ?? "");
    return Boolean(error) || !Array.isArray(data) || data.length > 0;
  } catch { return true; }
}

/**
 * Whether the words of this account's steps may be kept. An account that belongs to an admin is kept whole, so SOCIA's
 * own videos can be looked into; only that admin is shown its words (lib/studioTrace/load.ts).
 */
export async function keepsWords(svc: Supa, ownerId: string): Promise<boolean> {
  if (!(await usesYouTube(svc, ownerId))) return true;
  try {
    const { data, error } = await svc.auth.admin.getUserById(ownerId);
    const email = data?.user?.email?.toLowerCase();
    return !error && Boolean(email) && adminEmails().includes(email!);
  } catch { return false; }
}

/** The cut's shots, and where its text and graphics are, marked as having lost its words so nothing is said about them. */
const cutWithoutWords = (c: CutSummary): CutSummary => ({
  ...c, wordless: true, lines: c.lines.map((l) => ({ ...l, text: "" })), graphics: c.graphics.map((g) => ({ ...g, text: "" })), ending: null, music: null, theme: null,
});
/** What went wrong can quote an answer; only the API's own reason for stopping is kept. */
const errorWithoutWords = (e: string): string => (/^Stopped early: [a-z_]+$/.test(e) ? e : "Failed. The message was not kept.");

type Worded = { kind: string; instructions?: string | null; input?: string | null; output?: string | null; reasoning?: string | null; cut?: CutSummary | null; detail?: unknown; error?: string | null };
/** A step with its time, tokens, cost and the shape of its cut, and none of its words. Pure. */
export function withoutWords<T extends Worded>(s: T): T {
  const out: T = { ...s };
  for (const k of ["instructions", "input", "output", "reasoning"] as const) if (k in out) out[k] = null;
  if (out.cut) out.cut = cutWithoutWords(out.cut);
  if (out.error) out.error = errorWithoutWords(out.error);
  if ("detail" in out) out.detail = out.kind === "ai" ? { withheld: WITHHELD } : null;
  return out;
}
