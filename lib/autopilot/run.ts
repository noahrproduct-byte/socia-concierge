// The Autopilot job (app/api/jobs/autopilot, every 10 minutes by pg_cron). It works only where something happened:
//   1. footage added from the Autopilot page whose analysis never started (the browser closed between the upload
//      and the analysis): analysed once, charged like any analysis;
//   2. brands whose footage library changed since SOCIA last looked (the event flag set by uploads, finished
//      analysis, deletions, preferences and results): one discovery pass each, at most once per DEBOUNCE_MS;
//   3. (lib/autopilot/create.ts) at most one automatic video per run, for brands on Auto create.
// Every brand is locked while it is worked on, so two runs never process it together.
import { loadLessons } from "../growthEngine/store";
import { lessonsForAutopilot } from "../growthEngine/lessons";
import { managerLines } from "../manager/memory";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { aiBudgetDenied } from "@/lib/aiSpend";
import { getWorkspace } from "@/lib/workspaces";
import { accountContext, clipRows } from "@/lib/studioClips/server";
import { runUnderstand } from "@/lib/studioClips/job";
import { requireUsage } from "@/lib/planGuard";
import { DiscoveryCutOff, discover } from "./discover";
import { decide, footageSig, nextStatus, type Proposal } from "./classify";
import { missingNotice, notifyBrand, suggestNotice, type NoticeKind } from "./notify";
import { brandKey, latestPlan, noteLibraryChanged, readLibrary, readOpportunities, readSettings, UPLOAD_GRACE_MS } from "./server";
import { discoverCostRef, passAllowed } from "./cost";
import { withCostContext } from "@/lib/costLedger/guard";
import { runSteps } from "@/lib/studioTrace/record";
import { learnedLines, readLearning, resultLines } from "./learning";
import { cleanMemory, OPEN_STATUSES, type AutopilotSettings, type OppStatus } from "./types";
import type { AlertCandidate } from "@/lib/alertDetectors";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** The shortest time between two discovery passes of one brand: a burst of uploads is read once, and the model is called at most 72 times a day per brand. */
export const DEBOUNCE_MS = 20 * 60_000;
export const LOCK_MS = 6 * 60_000;
/** Footage added from Autopilot whose analysis hasn't started after this long is analysed by the job. */
export const ORPHAN_AFTER_MS = 10 * 60_000;

export type Brand = { settingsId: string; ownerId: string; wsId: string | null; settings: AutopilotSettings };

/** Take the brand's lock; false when another run holds it. */
export async function lockBrand(svc: Supa, settingsId: string, now = Date.now()): Promise<boolean> {
  const nowIso = new Date(now).toISOString();
  const { data, error } = await svc.from("autopilot_settings").update({ lock_until: new Date(now + LOCK_MS).toISOString() })
    .eq("id", settingsId).or(`lock_until.is.null,lock_until.lt.${nowIso}`).select("id");
  return !error && (data ?? []).length === 1;
}

export async function unlockBrand(svc: Supa, settingsId: string): Promise<void> {
  await svc.from("autopilot_settings").update({ lock_until: null }).eq("id", settingsId).then(() => null, () => null);
}

/** Brands whose library changed after the last discovery, oldest change first. Two columns can't be compared in one filter, so the last step is here. */
export function dueBrands(rows: Record<string, unknown>[], now = Date.now()): Record<string, unknown>[] {
  return rows.filter((r) => {
    const changed = typeof r.library_changed_at === "string" ? Date.parse(r.library_changed_at) : NaN;
    const looked = typeof r.discovered_at === "string" ? Date.parse(r.discovered_at) : 0;
    return Number.isFinite(changed) && changed > looked && now - looked >= DEBOUNCE_MS;
  });
}

export type DiscoverOutcome = { status: "done" | "skipped"; why?: string; opportunities?: number; notices?: number };

/**
 * One discovery pass for one brand: read the library, ask the model what it can make, decide each opportunity's
 * readiness in code, save, and send at most the notices that are new.
 */
/** `source`: "user" for a refresh the person asked for, "background" for the job (the cost guard treats them differently). */
export async function discoverBrand(svc: Supa, b: Brand, now = new Date(), source: "user" | "background" = "background"): Promise<DiscoverOutcome> {
  const startedAt = now.toISOString();
  const done = (patch: Record<string, unknown> = {}) => svc.from("autopilot_settings").update({ discovered_at: startedAt, updated_at: startedAt, ...patch }).eq("id", b.settingsId);
  const ent = await getEntitlements(svc, b.ownerId);
  if (!canUseFeature(ent, "autopilot")) { await done(); return { status: "skipped", why: "plan" }; }
  if (await aiBudgetDenied(b.ownerId, ent)) return { status: "skipped", why: "ai_ceiling" };
  // A background limit whatever the footage does: past it the pass waits for tomorrow (the change stays flagged).
  const pass = passAllowed(b.settings.memory, now);
  if (!pass.ok) return { status: "skipped", why: "daily_limit" };

  const lib = await readLibrary(svc, b.ownerId, b.wsId);
  const existing = await readOpportunities(svc, b.ownerId, b.wsId);
  if (!lib.observations.length) { await done({ memory: cleanMemory({ ...b.settings.memory, lookIssue: null }) }); return { status: "done", opportunities: 0 }; }
  // Counted before the paid call, so a pass that fails (and is picked up again next run) still uses up the day's limit.
  const counted = cleanMemory({ ...b.settings.memory, passes: pass.next });
  const { error: countErr } = await svc.from("autopilot_settings").update({ memory: counted }).eq("id", b.settingsId);
  if (countErr) return { status: "skipped", why: "unread" };

  const ws = b.wsId ? await getWorkspace(svc, b.ownerId, b.wsId).catch(() => null) : null;
  const acct = await accountContext(svc, b.ownerId, ws && !ws.isDefault ? ws : null).catch(() => null);
  const plan = await latestPlan(svc, b.ownerId, b.wsId).catch(() => null);
  const made = existing.filter((o) => o.status === "created" || o.status === "creating");
  const learning = await readLearning(svc, b.ownerId, b.wsId, existing).catch(() => null);
  // What finished experiments taught (growth engine stage 6); none when it can't be read.
  const lessons = lessonsForAutopilot(await loadLessons(svc, b.ownerId, b.wsId, acct?.brand?.strategy ?? null, now, svc).catch(() => null));

  // Every paid call of the pass is recorded under its own reference in the cost ledger (lib/autopilot/cost.ts).
  let result: Awaited<ReturnType<typeof discover>>;
  try {
    result = await withCostContext({ ownerId: b.ownerId, workspaceId: b.wsId, source, ref: discoverCostRef(b.ownerId, brandKey(b.wsId), now) }, () => discover({
    observations: lib.observations,
    existing: existing.filter((o) => o.status !== "created" && o.status !== "creating").slice(0, 30).map((o) => ({ key: o.conceptKey, title: o.title, status: o.status })),
    made: made.slice(0, 30).map((o) => ({ key: o.conceptKey, title: o.title })),
    plan: plan?.posts ?? [],
    memory: b.settings.memory,
    preferences: { contentTypes: b.settings.contentTypes, platforms: b.settings.platforms, reuse: b.settings.reuse },
    business: { niche: acct?.niche ?? null, goals: acct?.goals ?? null },
    told: managerLines(acct?.brand?.manager),
    learned: [...(learning ? learnedLines(learning) : []), ...(lessons ? [lessons] : [])],
  }, b.ownerId));
  } catch (e) {
    if (!(e instanceof DiscoveryCutOff)) throw e;
    console.error("[autopilot]", e.message);
    await done({ memory: cleanMemory({ ...counted, lookIssue: { at: startedAt, kind: "cut_off" } }) });
    return { status: "skipped", why: "cut_off" };
  }

  const obs = new Map(lib.observations.map((o) => [o.clipId, o] as const));
  const clipUse = new Map(lib.observations.map((o) => [o.clipId, o.usedIn] as const));
  const byKey = new Map(existing.map((o) => [o.conceptKey, o] as const));
  const madeKeys = new Set(made.map((o) => o.conceptKey));
  const notices: { kind: NoticeKind; alert: AlertCandidate }[] = [];
  let saved = 0;

  for (const p of result.proposals) {
    const d = decide(p, obs, { keys: madeKeys, clipUse }, b.settings.reuse);
    const prev = byKey.get(p.key) ?? null;
    if (prev && !OPEN_STATUSES.has(prev.status) && prev.status !== "failed") continue; // dismissed, creating, created: the customer's or creation's
    const status: OppStatus = nextStatus(prev?.status ?? null, d.status) ?? prev?.status ?? d.status;
    const beats = p.beats.filter((x) => obs.has(x.clipId));
    const sig = footageSig(beats, p.missing);
    const fields = oppFields(p, beats, status, d.reason, d.recommendation, sig, plan);
    let id = prev?.id ?? null;
    if (prev) {
      await svc.from("autopilot_opportunities").update({ ...fields, updated_at: startedAt }).eq("id", prev.id).eq("user_id", b.ownerId);
    } else {
      const { data } = await svc.from("autopilot_opportunities").insert({ user_id: b.ownerId, workspace_id: b.wsId, concept_key: p.key, ...fields, created_at: startedAt, updated_at: startedAt }).select("id").single();
      id = data?.id ?? null;
    }
    if (!id) continue;
    saved++;
    const sigChanged = !prev || prev.footageSig !== sig;
    if (status === "almost" && (prev?.status !== "almost" || sigChanged)) notices.push({ kind: "missing", alert: missingNotice({ id, title: p.title, recommendation: d.recommendation }, sig) });
    if (status === "ready" && prev?.status !== "ready" && b.settings.mode === "suggest") notices.push({ kind: "ready", alert: suggestNotice({ id, title: p.title, summary: p.story }) });
  }

  // Open opportunities the pass no longer proposes: no longer relevant (their footage changed or a better concept took over).
  const proposed = new Set(result.proposals.map((p) => p.key));
  for (const o of existing) {
    if (proposed.has(o.conceptKey) || !OPEN_STATUSES.has(o.status)) continue;
    const next = nextStatus(o.status, null);
    if (next) await svc.from("autopilot_opportunities").update({ status: next, reason: "SOCIA no longer sees this video in your footage.", updated_at: startedAt }).eq("id", o.id).eq("user_id", b.ownerId);
  }

  const wrong = new Set(b.settings.memory.wrong.map((w) => w.toLowerCase()));
  const memory = cleanMemory({ ...counted, lookIssue: null, inferred: result.memory.filter((m) => !wrong.has(m.text.toLowerCase())), ...(learning?.resultsRead ? { results: resultLines(learning), resultsAt: startedAt } : {}), passes: pass.next });
  await done({ memory });

  // No unnecessary notifications: at most one filming request and two "ready to make" notices per pass.
  const picked = [...notices.filter((n) => n.kind === "missing").slice(0, 1), ...notices.filter((n) => n.kind === "ready").slice(0, 2)];
  const sent = await notifyBrand(svc, { userId: b.ownerId, workspaceId: b.wsId }, b.settings.notify, picked);
  return { status: "done", opportunities: saved, notices: sent };
}

function oppFields(p: Proposal, beats: Proposal["beats"], status: OppStatus, reason: string, recommendation: string | null, sig: string, plan: { planId: string; posts: { index: number; title: string }[] } | null) {
  const post = plan && p.planIndex != null ? plan.posts.find((x) => x.index === p.planIndex) : null;
  return {
    title: p.title, summary: p.story, kind: p.kind, hook: p.hook, status, reason, recommendation,
    clip_ids: Array.from(new Set(beats.map((x) => x.clipId))), beats, missing: p.missing, footage_sig: sig,
    plan_ref: post && plan ? { planId: plan.planId, index: post.index, title: post.title } : null,
    ...(status === "ready" ? { attempts: 0, last_error: null } : {}),
  };
}

/** How often the results of published Autopilot videos are worked out again without new footage. */
export const RESULTS_EVERY_MS = 24 * 3_600_000;

/** Whether a brand's results are due: never worked out, or older than RESULTS_EVERY_MS. Pure. */
export const resultsDue = (memory: { resultsAt?: string | null }, now = Date.now()): boolean => {
  const at = memory.resultsAt ? Date.parse(memory.resultsAt) : NaN;
  return !Number.isFinite(at) || now - at >= RESULTS_EVERY_MS;
};

/**
 * Published results settle days after a video is made, usually with no new footage in between: once a day the job
 * works them out again for a few brands (reads only, no model call) so the page and the next discovery pass see them.
 */
export async function refreshResults(svc: Supa, limit = 5, now = new Date()): Promise<number> {
  const { data } = await svc.from("autopilot_settings").select("*").neq("mode", "off").limit(2000);
  // Longest waiting first, so no brand is left behind however many there are.
  const waited = (r: Record<string, unknown>) => { const at = cleanMemory(r.memory).resultsAt; return at ? Date.parse(at) : 0; };
  const due = ((data ?? []) as Record<string, unknown>[]).filter((r) => resultsDue(cleanMemory(r.memory), now.getTime())).sort((a, b) => waited(a) - waited(b)).slice(0, limit);
  let n = 0;
  for (const row of due) {
    if (!(await lockBrand(svc, String(row.id)))) continue;
    try {
      const b = await brandFromRow(svc, row);
      const opps = await readOpportunities(svc, b.ownerId, b.wsId);
      const made = opps.some((o) => o.status === "created" && o.buildId);
      const learning = made ? await readLearning(svc, b.ownerId, b.wsId, opps, now).catch(() => null) : null;
      // Nothing made yet, or a read that failed: the date alone moves (results kept as they were), tried again tomorrow.
      const read = Boolean(learning?.resultsRead);
      const memory = cleanMemory({ ...b.settings.memory, ...(read && learning ? { results: resultLines(learning) } : {}), resultsAt: now.toISOString() });
      await svc.from("autopilot_settings").update({ memory }).eq("id", b.settingsId);
      if (read || !made) n++;
    } catch (e) {
      console.error("[autopilot] results refresh failed:", (e as Error)?.message ?? e);
    } finally {
      await unlockBrand(svc, String(row.id));
    }
  }
  return n;
}

/**
 * Footage added from the Autopilot page whose analysis never started: the job starts it, charged exactly like the
 * Studio's own "understand" (one footage analysis), given back if nothing came of it.
 */
export async function finishOrphanFootage(svc: Supa, deadlineAt: number, now = Date.now()): Promise<number> {
  const before = new Date(now - ORPHAN_AFTER_MS).toISOString();
  const { data, error } = await svc.from("studio_projects").select("id, user_id, workspace_id, status, updated_at").eq("autopilot", "footage").eq("status", "collecting").lt("updated_at", before).order("updated_at").limit(20);
  if (error) return 0;
  let started = 0;
  for (const p of (data ?? []) as { id: string; user_id: string; workspace_id: string | null }[]) {
    if (started >= 3 || Date.now() > deadlineAt - 200_000) break;
    const all = await clipRows(svc, p.id, p.user_id);
    const clips = all.filter((c) => c.status === "uploaded" || c.status === "ready");
    // Nothing was uploaded and nothing is still uploading: closed, so it never holds the queue (looked past otherwise).
    if (!clips.length) {
      const uploading = all.some((c) => c.status === "registered" && Date.now() - Date.parse(c.created_at) < UPLOAD_GRACE_MS);
      if (!uploading) await svc.from("studio_projects").update({ status: "failed", error: "None of these clips finished uploading. Add them again." }).eq("id", p.id).eq("status", "collecting");
      continue;
    }
    // Every clip already read (copies of read footage): nothing to read, so it leaves the queue (ready, no results;
    // Content Studio treats a project without results as not yet understood).
    if (clips.every((c) => c.card)) { await svc.from("studio_projects").update({ status: "ready", error: null }).eq("id", p.id).eq("status", "collecting"); continue; }
    const ent = await getEntitlements(svc, p.user_id);
    if (!canUseFeature(ent, "autopilot")) {
      await svc.from("studio_projects").update({ status: "failed", error: "Autopilot isn't on your plan, so SOCIA didn't read these clips." }).eq("id", p.id).eq("status", "collecting");
      continue;
    }
    const usage = await requireUsage(svc, p.user_id, "content_build", { feature: "build_from_clips", ent });
    if (usage.denied) {
      // No credits or allowance: leave it for the customer, and don't try again every run.
      await svc.from("studio_projects").update({ status: "failed", error: "SOCIA couldn't analyse these clips: not enough credits or analyses left this month." }).eq("id", p.id);
      continue;
    }
    const ws = p.workspace_id ? await getWorkspace(svc, p.user_id, p.workspace_id).catch(() => null) : null;
    const acct = await accountContext(svc, p.user_id, ws && !ws.isDefault ? ws : null, p.workspace_id);
    const r = await withCostContext({ ownerId: p.user_id, workspaceId: p.workspace_id, source: "background", creditsPaid: true, ref: { kind: "autopilot_footage", id: p.id } }, () => runSteps("watch", { ownerId: p.user_id, wsId: p.workspace_id, projectId: p.id }, () => runUnderstand(svc, { projectId: p.id, ownerId: p.user_id, acct, deadlineAt })));
    if (!r.ok) await usage.release();
    else await noteLibraryChanged(p.user_id, p.workspace_id);
    started++;
  }
  return started;
}

/** Brand rows into Brand, with the settings parsed. */
export async function brandFromRow(svc: Supa, r: Record<string, unknown>): Promise<Brand> {
  const ownerId = String(r.user_id), wsId = typeof r.workspace_id === "string" ? r.workspace_id : null;
  const { settings } = await readSettings(svc, ownerId, wsId);
  return { settingsId: String(r.id), ownerId, wsId, settings };
}
