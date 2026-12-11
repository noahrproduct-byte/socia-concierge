// Server side of the active-brand rule (lib/backgroundAi/rule.ts): record that a person opened a brand, read
// whether brands are in use, and give each scheduled job a gate it asks before any paid AI call for a brand.
//
// Where the facts live, all in tables that already exist (no new SQL):
//   - a brand opened: product_events "brand_opened", one row per brand per day, under the owner, written by
//     the signed-in app shell (app/(app)/layout.tsx) and the workspace switch;
//   - the "Automatic niche research" switch: brand_detail.backgroundAi on the brand's own row (the workspace for
//     a non-default brand, the profile for the default one), the same place other brand choices live. Screens
//     read it where they show it; it is never copied;
//   - a job's last "not in use" decision for the screen: niche_trends "<owner>[:<workspace>]:bgai:v1", the
//     per-brand cache table playbooks and profiles already use, read and written by exact key only. Opening
//     the brand clears it;
//   - what each run skipped: a log line, and a product_events "background_ai_run" row when something ran, the
//     counts changed, or once a day.
//
// A job reads only what the brands it is looking at need: the opens of those brands' owners, their notes and
// their workspaces, in batches. Service role; server only.

import { createServiceClient } from "../supabase/service";
import { workspacesByIds, updateWorkspace, type Workspace } from "../workspaces";
import { brandWorkspace, type Ctx } from "../context";
import { onceEvery } from "../background";
import type { BrandDetail } from "../profile";
import {
  ACTIVE_WINDOW_DAYS, activityIndex, brandKey, count, decide, emptyCounts, nextNotes,
  type BackgroundJob, type BrandActivity, type Decision, type PauseNote, type PauseNotes, type RunCounts,
} from "./rule";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

const OPENED = "brand_opened";
const RUN = "background_ai_run";
const DAY_MS = 86_400_000;
const PAGE = 1000;
/** Owners or keys per `in (...)` filter: keeps each request's address short. */
const BATCH = 100;

/** The brand a context reads through: a non-default workspace's id, or "default". */
export const brandOf = (ctx: Pick<Ctx, "workspace">): string => brandWorkspace(ctx)?.id ?? "default";

/** The niche_trends key of a brand's pause notes (it starts with the owner's id, as the table's policy needs). */
export const notesKey = (ownerId: string, brand: string): string => (brand === "default" ? `${ownerId}:bgai:v1` : `${ownerId}:${brand}:bgai:v1`);

const chunks = <T,>(xs: T[], n = BATCH): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** A brand's notes; {} when it has none; null when they couldn't be read. */
async function readNotes(svc: Supa, key: string): Promise<PauseNotes | null> {
  try {
    const { data, error } = await svc.from("niche_trends").select("data").eq("niche", key).maybeSingle();
    if (error) return null;
    return ((data as { data?: PauseNotes } | null)?.data ?? {}) as PauseNotes;
  } catch { return null; }
}

/** Drop the notes `drop` picks from a brand's row. Best effort. */
async function dropNotes(svc: Supa, key: string, drop: (job: string, note: unknown) => boolean, now: Date): Promise<void> {
  const notes = await readNotes(svc, key);
  if (!notes) return;
  const next: Record<string, unknown> = {};
  for (const [job, note] of Object.entries(notes)) if (!drop(job, note)) next[job] = note;
  if (Object.keys(next).length === Object.keys(notes).length) return;
  await svc.from("niche_trends").upsert({ niche: key, data: next, updated_at: now.toISOString() }, { onConflict: "niche" });
}

/**
 * Note that a person opened this brand: at most one row per brand per day. Opening is what makes a paused
 * brand in use again, so its "not in use" notes go with it. Best effort, never throws; a member of the
 * owner's team opening the brand counts for it (the row is the owner's).
 */
export async function noteBrandOpened(ctx: Pick<Ctx, "ownerId" | "viewerId" | "workspace">, now = new Date()): Promise<void> {
  const svc = createServiceClient();
  if (!svc) return;
  const brand = brandOf(ctx);
  const day = now.toISOString().slice(0, 10);
  if (!onceEvery(`brand-opened:${ctx.ownerId}:${brand}:${day}`, DAY_MS, now.getTime())) return;
  try {
    const { data, error } = await svc.from("product_events").select("id")
      .eq("user_id", ctx.ownerId).eq("name", OPENED).eq("props->>brand", brand).gte("created_at", `${day}T00:00:00.000Z`).limit(1);
    if (error || (data ?? []).length) return;
    await svc.from("product_events").insert({ user_id: ctx.ownerId, name: OPENED, props: { brand, by: ctx.viewerId === ctx.ownerId ? "owner" : "team" } });
    await dropNotes(svc, notesKey(ctx.ownerId, brand), () => true, now);
  } catch {
    /* a missed note only makes the brand look older; the next page view tries again tomorrow */
  }
}

// When opens began to be recorded never changes once known: kept for the life of the server.
let coveredCache: number | null = null;

/** Since when opens are recorded: a time, null when none is recorded yet, undefined when it can't be read. */
async function coveredSince(svc: Supa): Promise<number | null | undefined> {
  if (coveredCache != null) return coveredCache;
  try {
    const { data, error } = await svc.from("product_events").select("created_at").eq("name", OPENED).order("created_at", { ascending: true }).limit(1);
    if (error) return undefined;
    const at = ((data ?? []) as { created_at: string }[])[0]?.created_at;
    coveredCache = at ? Date.parse(at) : null;
    return coveredCache;
  } catch { return undefined; }
}

/** Forget the cached start of the records (tests). */
export const resetCoveredCache = (): void => { coveredCache = null; };

type Activity = { brands: Map<string, number>; accounts: Map<string, number>; coveredSince: number | null };

/** These owners' brand opens in the window, and since when opens are recorded. null when it can't be read. */
export async function loadActivity(svc: Supa, now: Date, owners: string[], windowDays = ACTIVE_WINDOW_DAYS): Promise<Activity | null> {
  try {
    const since = new Date(now.getTime() - windowDays * DAY_MS).toISOString();
    const rows: { user_id: string | null; created_at: string; props: unknown }[] = [];
    for (const batch of chunks([...new Set(owners)])) {
      // Every page must read: a partial read would make the brands on the missing pages look unused.
      for (let from = 0; from < 100_000; from += PAGE) {
        const { data, error } = await svc.from("product_events").select("user_id, created_at, props")
          .eq("name", OPENED).in("user_id", batch).gte("created_at", since).order("id", { ascending: true }).range(from, from + PAGE - 1);
        if (error) return null;
        rows.push(...((data ?? []) as typeof rows));
        if ((data ?? []).length < PAGE) break;
      }
    }
    const covered = await coveredSince(svc);
    if (covered === undefined) return null;
    return { ...activityIndex(rows), coveredSince: covered };
  } catch {
    return null;
  }
}

/** The brand's "Automatic niche research" switch from its details: off only when it says so. */
export const switchOffIn = (detail: BrandDetail | null | undefined): boolean => detail?.backgroundAi?.off === true;

/** A brand as a job knows it: the owner and the workspace id (null, or the default workspace's id, for the default brand). */
export type JobBrand = { ownerId: string; workspaceId: string | null };
export type CheckOpts = {
  /** The customer turned this automation on themselves (rule.ts RuleInput.promised). */
  promised?: boolean;
  /** Anything new since the last result; null or absent when unknown. A function is asked only for a brand in use. */
  changed?: boolean | null | (() => Promise<boolean | null>);
  /** When the result on screen was made (ISO). */
  resultAt?: string | null;
};

export type Gate = {
  /** Ask before any paid AI for this brand. Never throws: a fault reads as "can't see, don't spend". */
  check(b: JobBrand, opts?: CheckOpts): Promise<Decision>;
  /** Read what these brands need (workspaces, their owners' opens, their notes) in a few batched reads. */
  prime(brands: JobBrand[]): Promise<void>;
  /** Log the run's counts and record them when worth it; return them. */
  finish(extra?: Record<string, unknown>): Promise<RunCounts>;
  readonly counts: RunCounts;
};

// The last counts recorded per job on this server, so a frequent job doesn't add an identical row every run.
const lastRecorded = new Map<string, { day: string; sig: string }>();

/** Whether a run's counts are worth a product_events row: something ran, the counts changed, or not yet today. Pure. */
export function worthRecording(job: string, counts: RunCounts, now: Date, last: Map<string, { day: string; sig: string }> = lastRecorded): boolean {
  if (counts.considered === 0) return false;
  const day = now.toISOString().slice(0, 10);
  const sig = JSON.stringify(counts);
  const prev = last.get(job);
  const worth = counts.ran > 0 || !prev || prev.day !== day || prev.sig !== sig;
  if (worth) last.set(job, { day, sig });
  return worth;
}

/** A gate for one run of one job. Reads lazily, and only for the brands it is asked about. */
export function openGate(svc: Supa, job: BackgroundJob, now = new Date()): Gate {
  const counts = emptyCounts();
  const spaces = new Map<string, Workspace | null>();
  const ownersRead = new Set<string>();
  const ownersUnreadable = new Set<string>();
  const brands = new Map<string, number>();
  const accounts = new Map<string, number>();
  let covered: number | null = null;
  const notes = new Map<string, PauseNotes | null>();
  const profileSwitch = new Map<string, boolean | null>();

  const brandFor = (b: JobBrand): string => {
    const ws = b.workspaceId ? spaces.get(b.workspaceId) : null;
    return ws && !ws.isDefault ? ws.id : "default";
  };

  async function prime(list: JobBrand[]): Promise<void> {
    const wsIds = [...new Set(list.map((b) => b.workspaceId).filter((x): x is string => Boolean(x) && !spaces.has(x as string)))];
    for (const batch of chunks(wsIds)) {
      const got = await workspacesByIds(svc, batch).catch(() => new Map<string, Workspace>());
      for (const id of batch) spaces.set(id, got.get(id) ?? null);
    }
    const owners = [...new Set(list.map((b) => b.ownerId))].filter((o) => !ownersRead.has(o));
    if (owners.length) {
      const a = await loadActivity(svc, now, owners);
      for (const o of owners) { ownersRead.add(o); if (!a) ownersUnreadable.add(o); }
      if (a) {
        for (const [k, t] of a.brands) brands.set(k, t);
        for (const [k, t] of a.accounts) accounts.set(k, t);
        covered = a.coveredSince;
      }
    }
    const keys = [...new Set(list.map((b) => notesKey(b.ownerId, brandFor(b))))].filter((k) => !notes.has(k));
    for (const batch of chunks(keys)) {
      try {
        const { data, error } = await svc.from("niche_trends").select("niche, data").in("niche", batch);
        const found = new Map(((data ?? []) as { niche: string; data: PauseNotes | null }[]).map((r) => [r.niche, r.data ?? {}]));
        for (const k of batch) notes.set(k, error ? null : found.get(k) ?? {});
      } catch {
        for (const k of batch) notes.set(k, null);
      }
    }
  }

  const defaultSwitch = async (ownerId: string): Promise<boolean | null> => {
    if (!profileSwitch.has(ownerId)) {
      let v: boolean | null = null;
      try {
        const { data, error } = await svc.from("profiles").select("brand_detail").eq("user_id", ownerId).maybeSingle();
        v = error ? null : switchOffIn((data as { brand_detail?: BrandDetail } | null)?.brand_detail);
      } catch { v = null; }
      profileSwitch.set(ownerId, v);
    }
    return profileSwitch.get(ownerId) ?? null;
  };

  async function check(b: JobBrand, opts: CheckOpts = {}): Promise<Decision> {
    let d: Decision;
    let brand = "default";
    try {
      await prime([b]);
      const ws = b.workspaceId ? spaces.get(b.workspaceId) ?? null : null;
      // A workspace that's gone, paused or not the owner's is never spent on.
      const gone = Boolean(b.workspaceId) && (!ws || ws.suspended || ws.ownerId !== b.ownerId);
      brand = brandFor(b);
      const act: BrandActivity | null = ownersUnreadable.has(b.ownerId)
        ? null
        : { lastUsedAt: brands.get(brandKey({ ownerId: b.ownerId, brand })) ?? null, accountLastUsedAt: accounts.get(b.ownerId) ?? null, coveredSince: covered };
      const base = { now, activity: act, isDefault: brand === "default", paused: gone, promised: opts.promised, resultAt: opts.resultAt ? Date.parse(opts.resultAt) : null };
      // In use at all? Decided first from what's already read, so a run over many unused brands reads nothing more.
      d = decide({ ...base, switchOff: false, changed: null });
      if (d.run && !opts.promised) {
        // A switch that can't be read is not "on": decide() treats null as "don't spend".
        const switchOff = brand === "default" ? await defaultSwitch(b.ownerId) : switchOffIn(ws?.brand_detail);
        d = decide({ ...base, switchOff, changed: null });
      }
      if (d.run && opts.changed != null) {
        const changed = typeof opts.changed === "function" ? await opts.changed().catch(() => null) : opts.changed;
        d = decide({ ...base, switchOff: false, changed });
      }
    } catch {
      d = { run: false, reason: "unreadable" };
    }
    count(counts, d);
    await notePause(b.ownerId, brand, d).catch(() => null);
    return d;
  }

  async function notePause(ownerId: string, brand: string, d: Decision): Promise<void> {
    const key = notesKey(ownerId, brand);
    if (!notes.has(key)) notes.set(key, await readNotes(svc, key));
    const prev = notes.get(key);
    if (!prev) return;
    const next = nextNotes(prev, job, d, now);
    if (!next) return;
    notes.set(key, next);
    const { error } = await svc.from("niche_trends").upsert({ niche: key, data: next, updated_at: now.toISOString() }, { onConflict: "niche" });
    if (error) console.error("[background-ai] note not saved:", error.message);
  }

  async function finish(extra: Record<string, unknown> = {}): Promise<RunCounts> {
    if (counts.considered > 0) console.log(`[background-ai] ${job}`, JSON.stringify({ ...counts, ...extra }));
    if (worthRecording(job, counts, now)) {
      try {
        await svc.from("product_events").insert({ user_id: null, name: RUN, props: { job, ...counts, ...extra } });
      } catch { /* the log line above is the record */ }
    }
    return counts;
  }

  return { check, prime, finish, counts };
}

/** One job's "not in use" note for the brand a context reads through, or null (also when unreadable). */
export async function pauseFor(ctx: Pick<Ctx, "client" | "ownerId" | "workspace">, job: BackgroundJob): Promise<PauseNote | null> {
  const notes = await readNotes(createServiceClient() ?? ctx.client, notesKey(ctx.ownerId, brandOf(ctx)));
  return notes?.[job] ?? null;
}

/** Whether the brand's "Automatic niche research" switch is on (the default). Throws when it can't be read: unknown is not "on". */
export async function automaticAiOn(ctx: Pick<Ctx, "client" | "ownerId" | "workspace">): Promise<boolean> {
  const ws = brandWorkspace(ctx);
  const { data, error } = ws
    ? await ctx.client.from("workspaces").select("brand_detail").eq("owner_id", ctx.ownerId).eq("id", ws.id).maybeSingle()
    : await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
  if (error) throw new Error(`automatic AI switch unreadable: ${(error as { message?: string }).message ?? "error"}`);
  if (ws && !data) throw new Error("automatic AI switch unreadable: workspace not found");
  return !switchOffIn((data as { brand_detail?: BrandDetail } | null)?.brand_detail);
}

/** Turn the switch on or off, merged into the brand's details as saved right now. false when it couldn't be saved. */
export async function setAutomaticAi(ctx: Pick<Ctx, "client" | "ownerId" | "workspace">, on: boolean, now = new Date()): Promise<boolean> {
  try {
    const ws = brandWorkspace(ctx);
    const { data, error: readErr } = ws
      ? await ctx.client.from("workspaces").select("brand_detail").eq("owner_id", ctx.ownerId).eq("id", ws.id).maybeSingle()
      : await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
    // Never merge into details that couldn't be read: that would wipe them.
    if (readErr) return false;
    const detail = ((data as { brand_detail?: BrandDetail } | null)?.brand_detail ?? {}) as BrandDetail;
    const next: BrandDetail = { ...detail, backgroundAi: { off: !on, at: now.toISOString() } };
    let ok: boolean;
    if (ws) ok = await updateWorkspace(ctx.client, ctx.ownerId, ws.id, { brand_detail: next });
    else ok = !(await ctx.client.from("profiles").upsert({ user_id: ctx.ownerId, brand_detail: next, updated_at: now.toISOString() }, { onConflict: "user_id" })).error;
    // Screens read the switch itself; any switched-off state a note still carries goes, so nothing can contradict it.
    const svc = createServiceClient();
    if (ok && svc) await dropNotes(svc, notesKey(ctx.ownerId, brandOf(ctx)), (_job, n) => (n as { reason?: string } | null)?.reason === "switched_off", now).catch(() => null);
    return ok;
  } catch {
    return false;
  }
}
