// Who may start and change a weekly plan (docs/plans/team-assignments-2026-12-20.md). Pure; the server side, which
// reads the plan's maker, the brand's time zone and the person's tasks, is lib/planPermissionsServer.ts.
//
//   - The owner and admins start, replace and change any plan.
//   - A member starts a plan only for a week the workspace has no plan for, and changes only a plan they made.
//   - On a plan made by the owner or an admin a member may only add footage to the videos and shots handed to them.
//     Plans made before plans had a maker (created_by empty) count as the owner's.

import type { Deliverable } from "./schema";
import { planWeekStart } from "./dailyRecs";
import { weekMade } from "./planWeek";

export type PlanRole = "owner" | "admin" | "member";
type Item = Deliverable["weeklyPlan"][number];

/** A plan post, or one of its shots, handed to the viewer. `shot` is the beat index, -1 for the whole video. */
export type Assignment = { itemId: string; shot: number };

export const PLAN_COPY = {
  change: "The owner or an admin made this plan, so only they can change it. You can still add footage to the videos given to you.",
  footageOnly: "On this plan you can only add footage to the videos and shots given to you. Nothing else was saved. Reload the plan to see it as it is.",
  notYours: "That video isn't given to you, so you can't add footage to it. Ask the owner or an admin to hand it to you.",
  guide: "The owner or an admin made this plan, so only they can write a guide for this video. You can write guides for the videos given to you.",
  reload: "Someone added footage to this video while you had it open, so yours wasn't saved. The plan now shows theirs. Add your clips again.",
  startLater: "Only the owner or an admin can start a plan in this workspace for now. Ask them to make this week's plan.",
  weekTaken: (week: string) => `This workspace already has a plan for the week of ${week}. Only the owner or an admin can replace it. Open that plan from the plan list, or ask them.`,
} as const;

/** Whether this person may change a plan with this maker. */
export function mayChangePlan(role: PlanRole, viewerId: string, createdBy: string | null | undefined): boolean {
  return role !== "member" || (typeof createdBy === "string" && createdBy === viewerId);
}

/** The Monday (a day number in the zone) of the week a new plan would be for: the week asked for, else today's rule. */
export function targetWeek(now: Date, weekOf: string | null | undefined, tz: string): number {
  return planWeekStart(weekMade({ created_at: now.toISOString(), data: { weekOf: weekOf ?? undefined } }), tz);
}

/** The plan already there for that week, if any. */
export function planForWeek<T extends { created_at: string; data?: { weekOf?: unknown } | null }>(plans: T[], week: number, tz: string): T | null {
  return plans.find((p) => planWeekStart(weekMade(p), tz) === week) ?? null;
}

/** "Dec 21" for a week's Monday day number. */
export function weekLabel(week: number): string {
  return new Date(week * 86_400_000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

// ------------------------------------------------------------ footage only

/** Fields of a plan post a member adds footage through. Everything else on a protected plan stays as stored. */
const FOOTAGE_FIELDS = new Set(["footage", "built"]);
/** The rest of a Member's making (lib/planEditRole.ts, D5), allowed on a post handed whole to them (Noah, 2026-12-21): the
 *  filmed and edited marks, hiding an "already posted" suggestion, and putting it on the Calendar as a draft. */
const MAKING_FIELDS = new Set(["made", "postedDismissed", "decision"]);
const statusOf = (d: unknown) => (d && typeof d === "object" ? (d as { status?: unknown }).status : undefined);
/** A Member may put a post on the Calendar (no decision, or approved), never skip it or undo someone's skip. */
const decisionOk = (incoming: unknown, stored: unknown) => {
  const a = statusOf(incoming), b = statusOf(stored);
  return (a === undefined || a === "approved") && (b === undefined || b === "approved");
};
/** Fields SOCIA itself keeps on a plan post (drawings, Autopilot's link, the Studio guide): never a member's to send. */
const SERVER_FIELDS = new Set(["autopilot", "guide"]);
const BEAT_FOOTAGE = new Set(["takes", "filmed"]);
const BEAT_SERVER = new Set(["frame", "frameJob"]);

/** JSON with sorted keys and without undefined, so two copies of the same post compare equal. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** A post without what a member may send or what SOCIA keeps: what must not change. */
function fixedPart(it: Item): unknown {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(it as Record<string, unknown>)) {
    if (k === "id" || FOOTAGE_FIELDS.has(k) || SERVER_FIELDS.has(k) || MAKING_FIELDS.has(k)) continue;
    if (k === "beats" && Array.isArray(v)) {
      o.beats = v.map((b) => Object.fromEntries(Object.entries((b ?? {}) as Record<string, unknown>).filter(([bk]) => !BEAT_FOOTAGE.has(bk) && !BEAT_SERVER.has(bk))));
      continue;
    }
    o[k] = v;
  }
  return o;
}

export type FootageMerge =
  | { ok: true; weeklyPlan: Item[]; /** the assignments whose footage changed */ touched: Assignment[] }
  | { ok: false; error: string };

/**
 * A member's save of a plan made by the owner or an admin. Refused when anything but footage differs; otherwise the
 * result is the STORED plan with only the footage on posts and shots handed to them copied over, so nothing else can
 * be changed however the request is written, and footage elsewhere stays as stored (a teammate's newer upload to
 * another shot is never undone by an older page). Both copies must have gone through the same clean-up
 * (lib/planItems.ts).
 */
export function mergeMemberFootage(stored: Item[], incoming: Item[], mine: Assignment[], base: Item[] = stored, others: Assignment[] = []): FootageMerge {
  // `others`: shots of this plan handed to someone else. A whole-video task covers every shot except those.
  // `stored` and `incoming` are compared after the same clean-up; the result is built on `base`, the plan exactly as
  // it is stored, so a field the clean-up would drop is kept as it was.
  if (incoming.length !== stored.length || base.length !== stored.length) return { ok: false, error: PLAN_COPY.footageOnly };
  const touched: Assignment[] = [];
  const out: Item[] = [];
  for (let i = 0; i < stored.length; i++) {
    const s = stored[i];
    const n = incoming[i];
    const b0 = base[i];
    if ((s.id ?? null) !== (n.id ?? null) || (b0.id ?? null) !== (s.id ?? null) || canon(fixedPart(s)) !== canon(fixedPart(n))) return { ok: false, error: PLAN_COPY.footageOnly };
    const whole = Boolean(s.id) && mine.some((a) => a.itemId === s.id && a.shot < 0);
    const shots = new Set(s.id ? mine.filter((a) => a.itemId === s.id && a.shot >= 0).map((a) => a.shot) : []);
    const theirs = new Set(s.id ? others.filter((a) => a.itemId === s.id && a.shot >= 0).map((a) => a.shot) : []);
    const mayWrite = (k: number) => shots.has(k) || (whole && !theirs.has(k));
    let next: Item = b0;
    // Footage outside what was handed to the viewer is never theirs to change: the stored copy is kept as it is. Their
    // page may simply be older than a teammate's upload to another shot, so this is not refused, only left alone.
    // The post's footage project: set once, by whoever first adds footage; a member never swaps or clears it.
    if (canon(s.footage) !== canon(n.footage) && (whole || shots.size) && !s.footage && n.footage) next = { ...next, footage: n.footage };
    if (canon(s.built) !== canon(n.built) && whole) next = { ...next, built: n.built };
    // The rest of the making, by the person the whole video was handed to (as `built`): a shot's person never changes
    // the post's marks, so they can't undo the video person's. On any other post a change to it is refused, as before.
    for (const f of MAKING_FIELDS) {
      const was = (s as Record<string, unknown>)[f], now = (n as Record<string, unknown>)[f];
      if (canon(was) === canon(now)) continue;
      if (!whole || (f === "decision" && !decisionOk(now, was))) return { ok: false, error: PLAN_COPY.footageOnly };
      const { [f]: _old, ...rest } = next as Record<string, unknown>;
      void _old;
      next = (now === undefined ? rest : { ...rest, [f]: now }) as Item;
    }
    const sb = s.beats ?? [];
    const nb = n.beats ?? [];
    const bb = b0.beats ?? [];
    let beats = bb;
    for (let k = 0; k < sb.length; k++) {
      const changed = canon(sb[k].takes) !== canon(nb[k]?.takes) || canon(sb[k].filmed) !== canon(nb[k]?.filmed);
      if (!changed || !mayWrite(k)) continue;
      if (bb.length !== sb.length) return { ok: false, error: PLAN_COPY.footageOnly };
      // A take lives in the post's footage project. A page that started its own project because it hadn't seen a
      // teammate's would save takes nobody can find: refused, so the person reloads and adds them to the real one.
      if (s.footage && n.footage && canon(s.footage) !== canon(n.footage)) return { ok: false, error: PLAN_COPY.reload };
      if (beats === bb) beats = [...bb];
      const { takes: _t, filmed: _f, ...rest } = bb[k];
      void _t; void _f;
      beats[k] = { ...rest, ...(nb[k].takes ? { takes: nb[k].takes } : {}), ...(nb[k].filmed ? { filmed: nb[k].filmed } : {}) };
      if (canon(sb[k].takes) !== canon(nb[k]?.takes)) touched.push({ itemId: s.id!, shot: shots.has(k) ? k : -1 });
    }
    if (beats !== bb) next = { ...next, beats };
    out.push(next);
  }
  // One entry per assignment.
  const seen = new Set<string>();
  return { ok: true, weeklyPlan: out, touched: touched.filter((a) => { const k = `${a.itemId}:${a.shot}`; if (seen.has(k)) return false; seen.add(k); return true; }) };
}

/** The shots whose footage changed between two copies of a plan, by post id and the shot's place in its storyboard. */
export function footageChanges(before: Item[], after: Item[]): Assignment[] {
  const was = new Map(before.filter((it) => it.id).map((it) => [it.id!, it]));
  const out: Assignment[] = [];
  for (const it of after) {
    const old = it.id ? was.get(it.id) : undefined;
    if (!it.id) continue;
    (it.beats ?? []).forEach((b, k) => {
      if (b.takes?.clips?.length && canon(b.takes) !== canon(old?.beats?.[k]?.takes)) out.push({ itemId: it.id!, shot: k });
    });
  }
  return out;
}

/**
 * What a Member may film on one plan, for the screens that offer it (Home's Today card, the Planner): everything on
 * their own plan or while nothing on it is handed out, otherwise only what was handed to them. The server rule is
 * app/api/plans PATCH; null (the owner and admins) means everything.
 */
export type FootageAccess = { open: true } | { open: false; mine: Assignment[]; others: Assignment[] };
export const offersFootage = (a: FootageAccess | null | undefined, itemId: string | undefined): boolean => !a || a.open || (!!itemId && a.mine.some((t) => t.itemId === itemId));
export const mayBuildVideo = (a: FootageAccess | null | undefined, itemId: string | undefined): boolean => !a || a.open || (!!itemId && a.mine.some((t) => t.itemId === itemId && t.shot < 0));
export function mayFilmShot(a: FootageAccess | null | undefined, itemId: string | undefined, k: number): boolean {
  if (!a || a.open) return true;
  if (!itemId) return false;
  return a.mine.some((t) => t.itemId === itemId && t.shot === k) || (mayBuildVideo(a, itemId) && !a.others.some((t) => t.itemId === itemId && t.shot === k));
}

