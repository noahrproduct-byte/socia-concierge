// SOCIA promises that people don't read what it gets from a customer's YouTube channel (app/privacy, "Google user data
// and Limited Use"). A channel's results reach the prompts by many ways: what worked before, Autopilot's ideas, and
// whatever an earlier answer wrote into the cut, which later steps are given again. So the step record doesn't look for
// them in a text: it asks whether the account has, or has used, a YouTube channel at all. If so, no words are kept.
// Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminEmails } from "../admin";
import type { CutSummary } from "./cut";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** In a step's detail, in place of its words. */
export const WITHHELD = "youtube";
const GONE = "not kept";
/** A table or column not made yet: nothing can be linked there. */
const NOT_MADE = new Set(["42P01", "PGRST205", "42703"]);

/**
 * Whether this account has a YouTube channel connected, or had one: a post sent to YouTube, or one linked to a video,
 * stays after the channel is disconnected. True when it can't be told.
 */
export async function usesYouTube(svc: Supa, ownerId: string): Promise<boolean> {
  try {
    const found = await Promise.all([
      svc.from("youtube_connections").select("user_id").eq("user_id", ownerId).limit(1),
      svc.from("post_destinations").select("id").eq("user_id", ownerId).eq("platform", "youtube").limit(1),
      svc.from("autopilot_opportunities").select("id").eq("user_id", ownerId).eq("posted->>platform", "youtube").limit(1),
      svc.from("plans").select("id").eq("user_id", ownerId).contains("data", { weeklyPlan: [{ posted: { platform: "youtube" } }] }).limit(1),
    ]);
    const broken = found.find((r) => r.error && !NOT_MADE.has(r.error.code ?? ""))?.error;
    if (broken) console.error("[studio-steps] YouTube use not read, words left out:", broken.code ?? "", broken.message ?? "");
    return Boolean(broken) || found.some((r) => !r.error && (!Array.isArray(r.data) || r.data.length > 0));
  } catch { return true; }
}

/**
 * Whether the words of this account's steps may be kept. An admin's own account is kept whole, so SOCIA's own videos can
 * be looked into; only that admin is shown its words (lib/studioTrace/load.ts).
 */
export async function keepsWords(svc: Supa, ownerId: string): Promise<boolean> {
  if (!(await usesYouTube(svc, ownerId))) return true;
  try {
    const { data, error } = await svc.auth.admin.getUserById(ownerId);
    const email = data?.user?.email?.toLowerCase();
    return !error && Boolean(email) && adminEmails().includes(email!);
  } catch { return false; }
}

const cutWithoutWords = (c: CutSummary): CutSummary => ({
  ...c, lines: c.lines.map((l) => ({ ...l, text: GONE })), graphics: c.graphics.map((g) => ({ ...g, text: g.text ? GONE : "" })), ending: c.ending ? GONE : null,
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
