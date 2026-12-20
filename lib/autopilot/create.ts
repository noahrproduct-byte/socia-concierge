// Making an Autopilot video. Nothing new does the editing: the opportunity's clips are copied into a fresh Content
// Studio project (copyClipsInto, as "Make a new video" from the clip library does) and the cut is made by
// buildFromBrief, the same story-first pipeline as a video from a prompt (story, strongest moments, base timeline,
// hook and pacing, graphics, captions, music and colour, the story check and the request check), and saved as an
// editable draft. SOCIA's plan for the video goes in as SOCIA's guidance, never as the customer's request.
//
// Money: before anything paid runs, the video's credits are taken from the account's balance with a reference made
// of the brand, the opportunity and the attempt, so a retried job never charges twice (socia_credit_spend is
// idempotent per reference); a failed attempt is refunded by that same reference. Automatic videos also stay within
// the customer's weekly number and monthly Autopilot budget, the plan's AI ceiling and the shared job ceiling.
import { getEntitlements, canUseFeature, type Entitlements } from "@/lib/entitlements";
import { aiBudgetDenied } from "@/lib/aiSpend";
import { actionCredits } from "@/lib/credits/config";
import { creditBalance, refundCredits, spendCredits, CreditsError } from "@/lib/credits/ledger";
import { getWorkspace } from "@/lib/workspaces";
import { markCutCounted } from "@/lib/studioClips/cutMeter";
import { withCostContext } from "@/lib/costLedger/guard";
import { cutAfter, runSteps } from "@/lib/studioTrace/record";
import { buildCostRef } from "./cost";
import { accountContext, buildFromBrief, copyClipsInto, createProject, clipRows, saveBuildEdl } from "@/lib/studioClips/server";
import { loadTrack, playlistForEdit } from "@/lib/music/tracks";
import { pickByMood, trackMoods } from "@/lib/music/mood";
import { autopilotPlan, finishAutopilotCut, isMontage, makingLines } from "./montage";
import { monthKey } from "@/lib/aiSpend";
import { budgetNotice, failedNotice, notifyBrand, readyNotice } from "./notify";
import { brandKey, creditRefId, linkPlanItem, spentThisMonth, startedThisWeek, weekStart, noteLibraryChanged } from "./server";
import { oppFromRow, typeLabel, type AutopilotSettings, type Beat, type Opportunity } from "./types";
import type { Observation } from "./observations";
import type { Edl } from "@/lib/studioClips/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export const MAX_ATTEMPTS = 2;
/** A video still "being made" after this long died with its function: it is retried or failed, and refunded. */
export const STALE_CREATING_MS = 15 * 60_000;

export type HoldWhy = "weekly" | "budget" | "credits" | "plan" | "ai_ceiling" | "mode" | "busy" | "not_ready" | "unread";

/** Why a video wasn't started, for the person who asked. Nothing is charged in any of these. */
export const HOLD_COPY: Record<HoldWhy, string> = {
  weekly: "Autopilot reached this week's automatic videos.",
  budget: "Autopilot reached this month's credit budget.",
  credits: "Your account doesn't have enough credits for this video. Nothing was charged.",
  plan: "Your plan doesn't include more AI-made videos this month. Nothing was charged.",
  ai_ceiling: "Your account reached this month's AI limit. Nothing was charged.",
  mode: "Turn on Autopilot first.",
  busy: "SOCIA is already making this video.",
  not_ready: "SOCIA is still looking at your newest footage. Try again in a few minutes. Nothing was charged.",
  unread: "SOCIA couldn't check your credits just now. Nothing was charged. Try again in a minute.",
};

export type CreateOutcome =
  | { status: "created"; projectId: string; buildId: string; seconds: number; costRef: { kind: string; id: string } }
  | { status: "held"; why: HoldWhy }
  | { status: "failed"; error: string };

/** The cost of one video: the existing price of an AI-made video (lib/credits/config.ts video_builds). No new price. */
export const videoCredits = (): number => actionCredits("video_builds");

/** Whether an automatic video may start now under the customer's limits. Pure. */
export function withinLimits(s: Pick<AutopilotSettings, "mode" | "weeklyMax" | "monthlyCredits">, used: { week: number | null; spent: number | null }, cost: number): "ok" | "mode" | "weekly" | "budget" | "unread" {
  if (s.mode !== "auto_create") return "mode";
  // Usage that couldn't be read never counts as nothing used.
  if (used.week == null || used.spent == null) return "unread";
  if (used.week >= s.weeklyMax) return "weekly";
  if (used.spent + cost > s.monthlyCredits) return "budget";
  return "ok";
}

const ROLE_WORD: Record<Beat["role"], string> = { hook: "Opening", step: "Step", talk: "Talking", detail: "Detail", payoff: "Ending", broll: "Cutaway" };

/** SOCIA's guidance for the cut: the concept and the beats in order, each with its clip and seconds. Pure. */
export function guideFor(o: Pick<Opportunity, "title" | "summary" | "hook" | "kind" | "beats" | "planRef">, names: Map<string, string>, platforms: string[]): string {
  const lines = [
    `Autopilot found this video in the brand's footage: ${o.title}.`,
    o.summary ? `Story: ${o.summary}` : "",
    o.hook ? `Open with: ${o.hook}` : "",
    `Kind of video: ${typeLabel(o.kind).toLowerCase()}.`,
    o.beats.length ? "Use these moments in this order, trimming freely inside them:" : "",
    ...o.beats.map((b, i) => `${i + 1}. ${ROLE_WORD[b.role]}: ${b.label || "moment"} (clip "${names.get(b.clipId) ?? "?"}", ${b.start} to ${b.end} s)`),
    o.planRef ? `It is the brand's planned video "${o.planRef.title}".` : "",
    platforms.length ? `For ${platforms.join(", ")}: vertical, short, paced to keep people watching to the end.` : "Vertical, short, paced to keep people watching to the end.",
    "Make the opening grab attention in the first second and end on the payoff.",
  ];
  return lines.filter(Boolean).join("\n").slice(0, 1800);
}

/** Suggestions that go with a finished video: the shots that would make the next one stronger. Pure. */
export function afterNotes(o: Pick<Opportunity, "missing" | "beats">, obs: Map<string, Observation>): string | null {
  const extra = o.missing.find((m) => !m.essential);
  const weak = o.beats.map((b) => obs.get(b.clipId)).find((c) => c && (c.quality !== "good" || c.feedback === "weak"));
  const parts = [
    extra ? `Next time, also record ${extra.shot.replace(/^(record|film)\s+/i, "")}${extra.why ? ` (${extra.why})` : ""}.` : "",
    weak ? `The "${weak.subject}" shot is ${weak.qualityNotes[0] ?? "weaker than the rest"}; a steadier, brighter retake would lift this video.` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

/**
 * The words naming the footage in the ready notice: "pizza-making footage", from the opportunity's kind and the
 * clips' own subjects, never a guess. Pure.
 */
export function footageWords(o: Pick<Opportunity, "kind" | "beats">, obs: Map<string, Observation>): string | null {
  const subjects = o.beats.map((b) => obs.get(b.clipId)?.subject).filter((s): s is string => Boolean(s));
  if (!subjects.length) return null;
  const first = subjects[0].toLowerCase().replace(/^(a|an|the)\s+/, "").split(/\s+/).slice(0, 3).join(" ");
  return o.kind === "process" ? `${first} footage` : `${first} clips`;
}

type Ctx = { svc: Supa; ownerId: string; wsId: string | null; settings: AutopilotSettings; observations: Map<string, Observation>; manual?: { viewerId: string } };

/** Claim the opportunity (one maker at a time): ready (or failed, for a manual retry) becomes creating. */
async function claim(svc: Supa, ownerId: string, id: string, manual: boolean): Promise<Opportunity | null> {
  const from = manual ? ["ready", "failed"] : ["ready"];
  const { data: cur } = await svc.from("autopilot_opportunities").select("attempts").eq("id", id).eq("user_id", ownerId).maybeSingle();
  if (!cur) return null;
  const now = new Date().toISOString();
  const attempts = (manual ? 0 : (cur.attempts ?? 0)) + 1;
  const { data } = await svc.from("autopilot_opportunities").update({ status: "creating", started_at: now, attempts, last_error: null, updated_at: now })
    .eq("id", id).eq("user_id", ownerId).in("status", from).select("*");
  const row = (data ?? [])[0];
  return row ? oppFromRow(row) : null;
}

async function release(svc: Supa, ownerId: string, id: string, patch: Record<string, unknown>): Promise<void> {
  await svc.from("autopilot_opportunities").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", ownerId);
}

/**
 * Everything checked before anything is claimed or charged: plan, limits (automatic only), the AI ceiling and the
 * balance. An automatic video also waits while footage changed since the last discovery pass, so a deleted or new
 * clip is looked at before a video is made from it.
 */
export async function precheck(c: Ctx, now = new Date()): Promise<{ ok: true; ent: Entitlements } | { ok: false; why: HoldWhy }> {
  const { svc, ownerId, wsId, settings } = c;
  const ent: Entitlements = await getEntitlements(svc, ownerId);
  if (!canUseFeature(ent, "autopilot")) return { ok: false, why: "plan" };
  if ((ent.config.meters.video_builds ?? 0) <= 0) return { ok: false, why: "plan" };
  const cost = videoCredits();
  const month = monthKey(now);
  const owner = { userId: ownerId, workspaceId: wsId };
  if (!c.manual) {
    if (settings.libraryChangedAt && (!settings.discoveredAt || settings.libraryChangedAt > settings.discoveredAt)) return { ok: false, why: "not_ready" };
    const [week, spent] = await Promise.all([startedThisWeek(svc, ownerId, wsId, now), spentThisMonth(svc, ownerId, wsId, now)]);
    const lim = withinLimits(settings, { week, spent }, cost);
    if (lim !== "ok") {
      if (lim === "weekly" || lim === "budget") await notifyBrand(svc, owner, settings.notify, [{ kind: "budget", alert: budgetNotice(month, lim, weekStart(now).toISOString().slice(0, 10)) }]);
      return { ok: false, why: lim };
    }
  }
  if (await aiBudgetDenied(ownerId, ent)) return { ok: false, why: "ai_ceiling" };
  const balance = await creditBalance(ownerId, ent, now).catch(() => null);
  if (balance == null) return { ok: false, why: "unread" };
  if (balance < cost) {
    if (!c.manual) await notifyBrand(svc, owner, settings.notify, [{ kind: "budget", alert: budgetNotice(month, "credits") }]);
    return { ok: false, why: "credits" };
  }
  return { ok: true, ent };
}

export async function createVideo(c: Ctx, oppId: string, now = new Date()): Promise<CreateOutcome> {
  const { svc, ownerId, wsId, settings } = c;
  const pre = await precheck(c, now);
  if (!pre.ok) {
    // Asked for by a person: the reason shows on the idea itself, so the button never just stops.
    if (c.manual) await svc.from("autopilot_opportunities").update({ last_error: HOLD_COPY[pre.why], updated_at: new Date().toISOString() }).eq("id", oppId).eq("user_id", ownerId).in("status", ["ready", "failed"]);
    return { status: "held", why: pre.why };
  }
  const ent = pre.ent;
  const cost = videoCredits();
  const owner = { userId: ownerId, workspaceId: wsId };

  const o = await claim(svc, ownerId, oppId, Boolean(c.manual));
  if (!o) return { status: "held", why: "busy" };
  // A clip with text from an earlier edit on its picture belongs to another video: it is never copied in. Checked
  // before anything is spent or made; with no beat left the idea can't be made from this footage, said plainly.
  const beats = o.beats.filter((b) => !c.observations.get(b.clipId)?.burnedText);
  if (!beats.length) {
    await release(svc, ownerId, o.id, { status: "failed", last_error: BURNED_ONLY });
    return { status: "failed", error: BURNED_ONLY };
  }
  const ref = { kind: "autopilot" as const, id: creditRefId(wsId, o.id, o.startedAt ?? now.toISOString(), Boolean(c.manual)) };
  try {
    await spendCredits(ownerId, cost, ref, `Autopilot video: ${o.title}`.slice(0, 120));
  } catch (e) {
    await release(svc, ownerId, o.id, { status: "ready", attempts: Math.max(0, o.attempts - 1) });
    if (e instanceof CreditsError && e.code === "insufficient_credits") return { status: "held", why: "credits" };
    return { status: "failed", error: "Credits couldn't be read just now." };
  }

  try {
    const createdBy = c.manual?.viewerId ?? ownerId;
    const project = await createProject(svc, ownerId, wsId, createdBy, o.title);
    await svc.from("studio_projects").update({ autopilot: "video" }).eq("id", project.id).eq("user_id", ownerId);
    await release(svc, ownerId, o.id, { project_id: project.id });
    const clipIds = o.clipIds.filter((id) => beats.some((b) => b.clipId === id));
    const copied = await copyClipsInto(svc, { ownerId, viewerId: createdBy, wsId, ent, project, clipIds });
    if (!copied.added) throw new Error(copied.skipped[0] ?? "The clips couldn't be copied into the new video.");
    // The beats name the library's clips; the cut works on the copies, which keep each clip's name.
    const montage = isMontage({ beats });
    // A montage has no one talking to the viewer: whatever the clips' sound holds (a radio, a song, the kitchen) is not
    // speech for this video, so the cut reads it as none (buildFromBrief noSpeech) and is never captioned from it.
    const copies = await clipRows(svc, project.id, ownerId);
    const names = new Map<string, string>();
    for (const b of o.beats) names.set(b.clipId, c.observations.get(b.clipId)?.name ?? "");
    const ws = wsId ? await getWorkspace(svc, ownerId, wsId).catch(() => null) : null;
    const acct = await accountContext(svc, ownerId, ws && !ws.isDefault ? ws : null, wsId);
    const guide = [guideFor({ ...o, beats }, names, settings.platforms), ...makingLines({ ...o, beats }, acct.goals)].join("\n").slice(0, 2400);
    const seconds = beats.reduce((a, b) => a + Math.max(0, b.end - b.start), 0);
    const plan = autopilotPlan({ ...o, beats }, acct.goals, seconds);
    // The build's paid calls go into the cost ledger under the attempt's own reference (lib/autopilot/cost.ts), so
    // what one Autopilot video really costs can be read back by provider.
    const build = await runSteps("cut", { ownerId, wsId, projectId: project.id }, async () => {
      const b = await withCostContext({ ownerId, workspaceId: wsId, source: c.manual ? "user" : "background", creditsPaid: true, ref: buildCostRef(ref.id) },
        () => buildFromBrief(svc, { ownerId, wsId, project: { ...project, status: "ready" }, acct, prompt: null, guide, plan, reference: null, noSpeech: montage }));
      await finishCut(svc, ownerId, wsId, b.id, beats, copies, c.observations, montage, o.kind).catch((e) => console.error("[autopilot] finishing the cut failed:", (e as Error)?.message));
      return b;
    }, (b) => b.id);
    // The video was paid for here: opening it in the editor must not count it again (lib/studioClips/cutMeter.ts).
    await markCutCounted(svc, ownerId, wsId, build.id);
    const notes = afterNotes(o, c.observations);
    await release(svc, ownerId, o.id, { status: "created", build_id: build.id, credits: cost, recommendation: notes, reason: `Made from ${copies.length} clip${copies.length === 1 ? "" : "s"}.`, last_error: null });
    if (o.planRef) await linkPlanItem(svc, ownerId, wsId, o.planRef, project.id);
    await notifyBrand(svc, owner, settings.notify, [{ kind: "ready", alert: readyNotice({ ...o, projectId: project.id }, build.durationSec, footageWords(o, c.observations)) }]);
    await noteLibraryChanged(ownerId, wsId);
    return { status: "created", projectId: project.id, buildId: build.id, seconds: build.durationSec, costRef: buildCostRef(ref.id) };
  } catch (e) {
    const msg = (e as Error)?.message ?? "The video didn't come out.";
    console.error("[autopilot] create failed:", msg);
    const refunded = (await refundCredits(ownerId, ref, "Autopilot video didn't finish")) != null;
    const last = c.manual || o.attempts >= MAX_ATTEMPTS;
    await release(svc, ownerId, o.id, { status: last ? "failed" : "ready", last_error: friendly(msg, refunded) });
    if (last) await notifyBrand(svc, owner, settings.notify, [{ kind: "failed", alert: failedNotice(o, refunded, c.manual ? 1 : o.attempts) }]);
    return { status: "failed", error: friendly(msg, refunded) };
  }
}

/** Why an idea can't be made when every take of it carries text from an earlier edit. */
export const BURNED_ONLY = "Every take for this video has text from an earlier edit on it. Film it again without text and Autopilot will use that.";

/** A failure the customer can read: plan and storage messages as they are, anything technical as a plain sentence. */
export function friendly(msg: string, refunded: boolean): string {
  if (/plan|storage|limit|clip|credits?/i.test(msg) && msg.length < 200 && !/\b(TypeError|undefined|null|stack|ECONN|fetch failed)\b/.test(msg)) return msg;
  return refunded ? "The video didn't come out this time. The credits were given back." : "The video didn't come out this time. If credits were taken, they will be given back.";
}

/**
 * Videos left "being made" by a function that died: back to ready for one more try, or failed after the last
 * attempt, refunded by the same ledger reference either way.
 */
export async function recoverStale(svc: Supa, now = Date.now()): Promise<number> {
  const before = new Date(now - STALE_CREATING_MS).toISOString();
  const { data, error } = await svc.from("autopilot_opportunities").select("*").eq("status", "creating").lt("started_at", before).limit(20);
  if (error) return 0;
  let n = 0;
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const o = oppFromRow(row);
    const ownerId = String(row.user_id), wsId = typeof row.workspace_id === "string" ? row.workspace_id : null;
    // Automatic or asked for: whichever was spent is refunded (a refund without a matching spend does nothing).
    let refunded = true;
    for (const manual of [false, true]) if ((await refundCredits(ownerId, { kind: "autopilot", id: creditRefId(wsId, o.id, o.startedAt ?? "", manual) }, "Autopilot video didn't finish")) == null) refunded = false;
    const last = o.attempts >= MAX_ATTEMPTS;
    await svc.from("autopilot_opportunities").update({ status: last ? "failed" : "ready", last_error: refunded ? "The video didn't finish. The credits were given back." : "The video didn't finish. If credits were taken, they will be given back.", updated_at: new Date(now).toISOString() }).eq("id", o.id).eq("user_id", ownerId).eq("status", "creating");
    n++;
  }
  return n;
}

/**
 * Automatic videos waiting to be made, oldest first, one per brand on Auto create, so a brand held by its own limits
 * never blocks the others: the job tries them in turn until one starts.
 */
export async function readyQueue(svc: Supa, limit = 10): Promise<{ id: string; ownerId: string; wsId: string | null }[]> {
  const { data: brands } = await svc.from("autopilot_settings").select("user_id, workspace_id").eq("mode", "auto_create").limit(500);
  const owners = Array.from(new Set(((brands ?? []) as { user_id: string }[]).map((b) => b.user_id)));
  if (!owners.length) return [];
  const { data } = await svc.from("autopilot_opportunities").select("id, user_id, workspace_id").eq("status", "ready").in("user_id", owners.slice(0, 200)).order("updated_at").limit(200);
  const on = new Set(((brands ?? []) as { user_id: string; workspace_id: string | null }[]).map((b) => `${b.user_id}:${b.workspace_id ?? ""}`));
  const seen = new Set<string>();
  const out: { id: string; ownerId: string; wsId: string | null }[] = [];
  for (const r of (data ?? []) as { id: string; user_id: string; workspace_id: string | null }[]) {
    const key = `${r.user_id}:${r.workspace_id ?? ""}`;
    if (!on.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: r.id, ownerId: r.user_id, wsId: r.workspace_id });
    if (out.length >= limit) break;
  }
  return out;
}

export { brandKey };

/**
 * The cut finished in code (montage.ts finishAutopilotCut): the plan's order, a montage's sound and music, one call to
 * action. Saved as a SOCIA step, not as the person's edit (no lesson is drawn from it).
 */
export async function finishCut(svc: Supa, ownerId: string, wsId: string | null, buildId: string, beats: Beat[], copies: { id: string; fingerprint: string }[], obs: Map<string, Observation>, montage: boolean, kind: Opportunity["kind"]): Promise<void> {
  const copyOf = new Map(copies.map((r) => [r.fingerprint, r.id]));
  const onCopy = beats.flatMap((b) => { const id = copyOf.get(obs.get(b.clipId)?.fingerprint ?? ""); return id ? [{ ...b, clipId: id }] : []; });
  let track: { trackId: string; name: string; path: string; known: boolean } | null = null;
  let unread = false, noFit = false;
  if (montage) {
    const tracks = await playlistForEdit(svc, ownerId, wsId).catch(() => null);
    const pick = tracks ? pickByMood(tracks, "upbeat warm playful") : null;
    const t = pick?.track ?? tracks?.find((x) => !trackMoods(x).some((m) => m === "dark" || m === "dramatic" || m === "romantic"));
    // Checked the way saving checks it (saveBuildEdl), so the note never names music the cut doesn't have.
    const ok = t ? await loadTrack(svc, ownerId, wsId, t.id).then((x) => Boolean(x?.ready)).catch(() => false) : false;
    if (t && ok) track = { trackId: t.id, name: t.name, path: t.path, known: Boolean(pick) };
    else if (tracks === null || (t && !ok)) unread = true;
    else if (tracks.length) noFit = true;
  }
  const { data } = await svc.from("studio_builds").select("edl").eq("id", buildId).eq("user_id", ownerId).maybeSingle();
  const edl = (data as { edl: Edl | null } | null)?.edl;
  if (!edl) return;
  const done = finishAutopilotCut(edl, { montage, beats: onCopy, track, musicUnread: unread, noFit, process: kind === "process" });
  const saved = await saveBuildEdl(svc, ownerId, wsId, buildId, { ...done.edl, notes: [...(done.edl.notes ?? []), ...done.notes].slice(-12) }, undefined, undefined, undefined, { moved: true });
  cutAfter("Put in the plan's order and finished", saved.edl);
}
