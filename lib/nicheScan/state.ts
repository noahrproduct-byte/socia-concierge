// The niche scan's saved state (intelligence_jobs.result) as untrusted input.
// Server only. docs/security/intelligence-jobs-2026-12-07.md is the one
// explanation.
//
// Until supabase/intelligence-jobs-server-only.sql runs, the brand owner's own
// session can insert, update and delete their intelligence_jobs rows
// (supabase/intelligence.sql gave the owner those policies). So the state is
// never believed as it is read back:
//   - one strict schema reads all of it: unknown keys refused, every field
//     bounded in type, length and count. A state that fails ends the job as
//     failed with a fixed reason;
//   - the server signs every state it writes with a key only the server holds
//     (the service role key, which lib/studioClips/refToken.ts and
//     exportToken.ts already use for signing), bound to the job's id, owner,
//     brand and kind. A state the server did not write for this very job, or a
//     row the server never started, carries no valid signature and is not run;
//   - what a signature cannot stop (the owner putting back an older state the
//     server wrote for the same job) is held by counters only the server
//     writes (lib/nicheScan/run.ts SCAN_CAPS), and by the signed start time.

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { scanLookState } from "../editingKnowledge/references/scanLook";
import { FRAME_FAILURES } from "./frameFailures";
import { PHASE_ORDER, READ_CAP, type ScanState } from "./plan";

/** The most of each list a state may hold (well above what an honest scan writes). */
export const STATE_LIMITS = { accounts: 40, reels: READ_CAP, picked: 60, watched: 60, notes: 30 } as const;

const count = z.number().int().min(0).max(1_000_000);
const metric = z.number().finite().min(0).max(1e13).nullable();
const text = (max: number) => z.string().max(max);
const link = z.string().max(4096);
const when = z.string().max(40).nullable();

/** An Instagram handle; a YouTube handle or channel id. */
export const IG_HANDLE = /^[a-z0-9._]{1,30}$/;
export const YT_HANDLE = /^[\p{L}\p{N}._-]{1,100}$/u;

const account = z.union([
  z.object({ platform: z.literal("instagram"), handle: z.string().regex(IG_HANDLE) }).strict(),
  z.object({ platform: z.literal("youtube"), handle: z.string().regex(YT_HANDLE) }).strict(),
]);

/** A read Reel (lib/trendSignals.ts TrendingReel). */
export const trendingReel = z.object({
  url: link,
  platform: text(20),
  accountName: text(300),
  accountHandle: text(100).nullable(),
  accountAvatar: link.nullable(),
  title: text(300).nullable(),
  thumb: link.nullable(),
  publishedAt: when,
  views: metric,
  likes: metric,
  comments: metric,
  multiplier: metric,
  basis: z.enum(["views", "likes and comments"]),
  format: text(40),
  video: link.nullable().optional(),
}).strict();

const scanReelShape = {
  id: z.string().regex(/^R\d{1,3}$/),
  url: link,
  platform: text(20),
  account: text(300),
  handle: text(100).nullable(),
  thumb: link.nullable(),
  video: link.nullable().optional(),
  caption: text(300).nullable(),
  publishedAt: when,
  views: metric,
  likes: metric,
  comments: metric,
  multiplier: metric,
  basis: z.enum(["views", "likes and comments"]),
  proven: z.boolean(),
  weak: z.boolean().optional(),
};
const scanReel = z.object(scanReelShape).strict();

const seconds = z.number().finite().min(0).max(3600);
const editing = z.object({
  durationSec: seconds.nullable(),
  measuredSec: seconds,
  cuts: z.array(seconds).max(600),
  cutsPer10s: z.number().finite().min(0).max(1000),
  medianShotSec: seconds,
  firstCutSec: seconds.nullable(),
}).strict();

const FORMATS = ["one_action", "process", "pov", "share_bait", "tag_a_friend", "experiment", "list", "reaction", "before_after", "talking", "behind_the_scenes", "taste_test", "comparison", "other"] as const;
const CTAS = ["send_to", "tag", "comment_for", "follow", "visit", "save", "none"] as const;
const watchedReel = z.object({
  ...scanReelShape,
  format: z.enum(FORMATS),
  onScreenText: text(140).nullable(),
  textSeen: z.boolean(),
  hook: text(140).nullable(),
  cta: z.object({ kind: z.enum(CTAS), text: text(120).nullable() }).strict(),
  textStyle: text(120).nullable(),
  framing: text(120).nullable(),
  read: z.enum(["frames", "cover", "caption"]),
  editing: editing.nullable().optional(),
  frameFailure: z.enum(FRAME_FAILURES).nullable().optional(),
  evidence: z.object({
    v: z.literal(1), frames: z.boolean(), frameCount: z.number().int().min(0).max(100).nullable(), framesToSec: z.number().min(0).max(36_000).nullable(),
    cover: z.boolean(), caption: z.boolean(), numbers: z.boolean(), measured: z.boolean(), audio: z.boolean(), transcript: z.boolean(),
  }).strict().nullable().optional(),
}).strict();

const counts = z.object({
  accounts: count, accountsRead: count, reelsRead: count, proven: count, toWatch: count, watched: count,
  withFrames: count.optional(), reused: count.optional(), notRelevant: count.optional(), patterns: count,
  frameFailures: z.object(Object.fromEntries(FRAME_FAILURES.map((f) => [f, count.optional()])) as Record<(typeof FRAME_FAILURES)[number], z.ZodOptional<typeof count>>).strict().optional(),
}).strict();

const stateShape = {
  v: z.literal(1),
  size: z.enum(["full", "lite"]),
  niche: text(200).nullable(),
  phase: z.enum(PHASE_ORDER as [ScanState["phase"], ...ScanState["phase"][]]),
  counts,
  accounts: z.array(account).max(STATE_LIMITS.accounts),
  scope: z.string().regex(/^[0-9a-f-]{36}$/i).nullable().optional(),
  igRead: z.number().int().min(0).max(STATE_LIMITS.accounts),
  reels: z.array(trendingReel).max(STATE_LIMITS.reels),
  ytRead: z.boolean(),
  picked: z.array(scanReel).max(STATE_LIMITS.picked),
  watched: z.record(z.string().regex(/^R\d{1,3}$/), watchedReel).refine((w) => Object.keys(w).length <= STATE_LIMITS.watched),
  notes: z.array(text(300)).max(STATE_LIMITS.notes),
  startedAt: z.iso.datetime(),
  look: scanLookState.optional(),
};

/** A state as the server writes it, without its signature. */
export const scanStateSchema = z.object(stateShape).strict();
/** A state as stored: the server's state and its signature. */
const storedSchema = z.object({ ...stateShape, sig: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

/** Whether a read Reel fits the schema (a Reel that doesn't is left out when it is read, so an honest state always fits). */
export const reelFits = (r: unknown): boolean => trendingReel.safeParse(r).success;
/** Whether an account fits the schema. */
export const accountFits = (a: unknown): boolean => account.safeParse(a).success;

/** The job a state belongs to: its row's id, owner, brand and kind, as the server wrote them. */
export type StateBinding = { id: string; user_id: string; workspace_id: string | null; kind: string };

function key(): string | null {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (k) return k;
  // Tests and local development only; a production server without its key signs and runs nothing.
  return process.env.NODE_ENV === "production" ? null : "socia-dev-niche-scan-state-key";
}

/** JSON with every object's keys in order: the database gives a stored object's keys back in its own order. */
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));

const mac = (k: string, b: StateBinding, state: unknown) =>
  createHmac("sha256", k).update(`niche-scan-state:v1:${b.id}:${b.user_id}:${b.workspace_id ?? "-"}:${b.kind}:${stable(state)}`).digest("hex");

/**
 * The state as the server stores it for this job: trimmed to its limits, checked against the schema it will be read
 * with, and signed. Null when the server has no key or the state does not fit (then it is not saved).
 */
export function sealState(b: StateBinding, state: ScanState): (ScanState & { sig: string }) | null {
  const k = key();
  if (!k) return null;
  // Through JSON first, as the database will hold it (no undefined, no NaN), so the signature reads back the same.
  const plain = JSON.parse(JSON.stringify({ ...state, notes: state.notes.slice(0, STATE_LIMITS.notes) })) as ScanState;
  if (!scanStateSchema.safeParse(plain).success) return null;
  return { ...plain, sig: mac(k, b, plain) };
}

/** Why a stored state is not run. Fixed words only: nothing from the state is ever echoed. */
export type StateRefusal = "invalid" | "unsigned" | "too_old";

/**
 * The stored state of this job, when it holds to the schema and the server signed it for this very job, and it
 * started no longer than `maxAgeMs` ago (by the signed start time, never the row's created_at). Pure but for the key.
 */
export function openState(b: StateBinding, stored: unknown, now: Date, maxAgeMs: number): { ok: true; state: ScanState } | { ok: false; reason: StateRefusal } {
  const p = storedSchema.safeParse(stored);
  if (!p.success) return { ok: false, reason: "invalid" };
  const { sig, ...state } = p.data;
  const k = key();
  if (!k) return { ok: false, reason: "unsigned" };
  const want = Buffer.from(mac(k, b, state));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: "unsigned" };
  const started = Date.parse(state.startedAt);
  if (!Number.isFinite(started) || started > now.getTime() + 60_000 || now.getTime() - started > maxAgeMs) return { ok: false, reason: "too_old" };
  return { ok: true, state: state as ScanState };
}

/** A stored state for showing progress on the card (the owner's own view): to the schema, signature not needed. */
export function viewState(stored: unknown): ScanState | null {
  const p = storedSchema.partial({ sig: true }).safeParse(stored);
  if (!p.success) return null;
  const { sig: _sig, ...state } = p.data;
  return state as ScanState;
}
