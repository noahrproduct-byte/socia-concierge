// Server side of the active-brand rule (lib/backgroundAi/rule.ts): record that a person opened a brand, read
// which brands are in use, and give each scheduled job a gate it asks before any paid AI call for a brand.
//
// Where the facts live, all in tables that already exist (no new SQL):
//   - a brand opened: product_events "brand_opened", one row per brand per day, under the owner, written by
//     the signed-in app shell (app/(app)/layout.tsx) and the workspace switch;
//   - the "Automatic AI analysis" switch: brand_detail.backgroundAi on the brand's own row (the workspace for
//     a non-default brand, the profile for the default one), the same place other brand choices live;
//   - a pause the screen should mention: niche_trends "<owner>[:<workspace>]:bgai:v1", the per-brand cache
//     table playbooks and profiles already use;
//   - what each run skipped: a log line and a product_events "background_ai_run" row with the counts.
//
// Service role; server only.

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

/** The brand a context reads through: a non-default workspace's id, or "default". */
export const brandOf = (ctx: Pick<Ctx, "workspace">): string => brandWorkspace(ctx)?.id ?? "default";

/** The niche_trends key of a brand's pause notes (it starts with the owner's id, as the table's policy needs). */
export const notesKey = (ownerId: string, brand: string): string => (brand === "default" ? `${ownerId}:bgai:v1` : `${ownerId}:${brand}:bgai:v1`);

/**
 * Note that a person opened this brand: at most one row per brand per day. Best effort, never throws; a
 * member of the owner's team opening the brand counts for it (the row is the owner's).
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
  } catch {
    /* a missed note only makes the brand look older; the next page view tries again tomorrow */
  }
}

type Activity = { brands: Map<string, number>; accounts: Map<string, number>; coveredSince: number | null };

/** Every brand opened in the window, and since when opens are recorded. null when it can't be read. */
export async function loadActivity(svc: Supa, now: Date, windowDays = ACTIVE_WINDOW_DAYS): Promise<Activity | null> {
  try {
    const since = new Date(now.getTime() - windowDays * DAY_MS).toISOString();
    const rows: { user_id: string | null; created_at: string; props: unknown }[] = [];
    // Every page must read: a partial read would make the brands on the missing pages look unused.
    for (let from = 0; from < 500_000; from += PAGE) {
      const { data, error } = await svc.from("product_events").select("user_id, created_at, props")
        .eq("name", OPENED).gte("created_at", since).order("id", { ascending: true }).range(from, from + PAGE - 1);
      if (error) return null;
      rows.push(...((data ?? []) as typeof rows));
      if ((data ?? []).length < PAGE) break;
    }
    const { data: first, error } = await svc.from("product_events").select("created_at").eq("name", OPENED).order("created_at", { ascending: true }).limit(1);
    if (error) return null;
    const at = ((first ?? []) as { created_at: string }[])[0]?.created_at;
    return { ...activityIndex(rows), coveredSince: at ? Date.parse(at) : null };
  } catch {
    return null;
  }
}

/** The brand's "Automatic AI analysis" switch from its details: off only when it says so. */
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
  /** Look these workspaces up in one read, before checking many brands. */
  prime(workspaceIds: (string | null)[]): Promise<void>;
  /** Write the run's counts (log line + product_events) and return them. */
  finish(extra?: Record<string, unknown>): Promise<RunCounts>;
  readonly counts: RunCounts;
};

/** A gate for one run of one job. Reads lazily: a run that asks about no brand reads nothing. */
export function openGate(svc: Supa, job: BackgroundJob, now = new Date()): Gate {
  const counts = emptyCounts();
  let activity: Promise<Activity | null> | null = null;
  let notes: Promise<Map<string, PauseNotes> | null> | null = null;
  const spaces = new Map<string, Workspace | null>();
  const profileSwitch = new Map<string, boolean | null>();

  const workspace = async (id: string): Promise<Workspace | null> => {
    if (!spaces.has(id)) spaces.set(id, (await workspacesByIds(svc, [id]).catch(() => new Map<string, Workspace>())).get(id) ?? null);
    return spaces.get(id) ?? null;
  };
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
  const allNotes = (): Promise<Map<string, PauseNotes> | null> => {
    notes ??= (async () => {
      try {
        const { data, error } = await svc.from("niche_trends").select("niche, data").like("niche", "%:bgai:v1");
        if (error) return null;
        return new Map(((data ?? []) as { niche: string; data: PauseNotes | null }[]).map((r) => [r.niche, r.data ?? {}]));
      } catch { return null; }
    })();
    return notes;
  };

  async function prime(ids: (string | null)[]): Promise<void> {
    const want = [...new Set(ids.filter((x): x is string => Boolean(x) && !spaces.has(x as string)))];
    if (!want.length) return;
    const got = await workspacesByIds(svc, want).catch(() => new Map<string, Workspace>());
    for (const id of want) spaces.set(id, got.get(id) ?? null);
  }

  async function check(b: JobBrand, opts: CheckOpts = {}): Promise<Decision> {
    let d: Decision;
    let brand = "default";
    try {
      const ws = b.workspaceId ? await workspace(b.workspaceId) : null;
      // A workspace that's gone, paused or not the owner's is never spent on.
      const gone = Boolean(b.workspaceId) && (!ws || ws.suspended || ws.ownerId !== b.ownerId);
      brand = ws && !ws.isDefault ? ws.id : "default";
      activity ??= loadActivity(svc, now);
      const a = await activity;
      const act: BrandActivity | null = a
        ? { lastUsedAt: a.brands.get(brandKey({ ownerId: b.ownerId, brand })) ?? null, accountLastUsedAt: a.accounts.get(b.ownerId) ?? null, coveredSince: a.coveredSince }
        : null;
      const base = { now, activity: act, isDefault: brand === "default", paused: gone, promised: opts.promised, resultAt: opts.resultAt ? Date.parse(opts.resultAt) : null };
      // In use at all? Decided first from what's already read, so a run over many unused brands reads nothing more.
      d = decide({ ...base, switchOff: false, changed: null });
      if (d.run && !opts.promised) {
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
    await notePause(b.ownerId, brand, d, opts.resultAt ?? null).catch(() => null);
    return d;
  }

  async function notePause(ownerId: string, brand: string, d: Decision, resultAt: string | null): Promise<void> {
    if (!d.run && d.reason !== "inactive" && d.reason !== "switched_off") return;
    const all = await allNotes();
    if (!all) return;
    const key = notesKey(ownerId, brand);
    const next = nextNotes(all.get(key) ?? {}, job, d, now, resultAt);
    if (!next) return;
    all.set(key, next);
    const { error } = await svc.from("niche_trends").upsert({ niche: key, data: next, updated_at: now.toISOString() }, { onConflict: "niche" });
    if (error) console.error("[background-ai] note not saved:", error.message);
  }

  async function finish(extra: Record<string, unknown> = {}): Promise<RunCounts> {
    if (counts.considered > 0) {
      console.log(`[background-ai] ${job}`, JSON.stringify({ ...counts, ...extra }));
      try {
        await svc.from("product_events").insert({ user_id: null, name: RUN, props: { job, ...counts, ...extra } });
      } catch { /* the log line above is the record */ }
    }
    return counts;
  }

  return { check, prime, finish, counts };
}

/** A brand's pause notes, for the screen that shows a gated job's result. Empty when none or unreadable. */
export async function readPauseNotes(client: Supa, ownerId: string, brand: string): Promise<PauseNotes> {
  try {
    const db = createServiceClient() ?? client;
    const { data } = await db.from("niche_trends").select("data").eq("niche", notesKey(ownerId, brand)).maybeSingle();
    return ((data as { data?: PauseNotes } | null)?.data ?? {}) as PauseNotes;
  } catch {
    return {};
  }
}

/** One job's pause for the brand a context reads through, or null. */
export async function pauseFor(ctx: Pick<Ctx, "client" | "ownerId" | "workspace">, job: BackgroundJob): Promise<PauseNote | null> {
  return (await readPauseNotes(ctx.client, ctx.ownerId, brandOf(ctx)))[job] ?? null;
}

/** Whether the brand's "Automatic AI analysis" switch is on (the default). */
export async function automaticAiOn(ctx: Pick<Ctx, "client" | "ownerId" | "workspace">): Promise<boolean> {
  const ws = brandWorkspace(ctx);
  if (ws) return !switchOffIn(ws.brand_detail);
  const { data } = await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
  return !switchOffIn((data as { brand_detail?: BrandDetail } | null)?.brand_detail);
}

/** Turn the switch on or off, merged into the brand's details as saved right now. false when it couldn't be saved. */
export async function setAutomaticAi(ctx: Pick<Ctx, "client" | "ownerId" | "workspace">, on: boolean, now = new Date()): Promise<boolean> {
  try {
    const ws = brandWorkspace(ctx);
    const { data } = ws
      ? await ctx.client.from("workspaces").select("brand_detail").eq("owner_id", ctx.ownerId).eq("id", ws.id).maybeSingle()
      : await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
    const detail = ((data as { brand_detail?: BrandDetail } | null)?.brand_detail ?? (ws?.brand_detail ?? {})) as BrandDetail;
    const next: BrandDetail = { ...detail, backgroundAi: { off: !on, at: now.toISOString() } };
    if (ws) return await updateWorkspace(ctx.client, ctx.ownerId, ws.id, { brand_detail: next });
    const { error } = await ctx.client.from("profiles").upsert({ user_id: ctx.ownerId, brand_detail: next, updated_at: now.toISOString() }, { onConflict: "user_id" });
    return !error;
  } catch {
    return false;
  }
}
