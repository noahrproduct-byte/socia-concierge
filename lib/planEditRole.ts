// Who may change what in a saved Content Plan (Noah, 2026-12-20, decision D5 of docs/plans/today-content-2026-12-20.md):
// plan edits follow the same rule as the rest of SOCIA (lib/context.ts). The owner and Admins change the plan itself:
// its posts, ideas, days and shots, skipping a post, and "Already posted" marks. A Member makes drafts, so on the plan
// they do the making: footage for each shot (Guided Creation takes), the shots' "filmed" ticks, the post's footage and
// video project, the "filmed" / "edited" marks, putting a post on the Calendar as a draft (decision "approved", as
// /api/schedule lets them) and hiding a "looks like you've already posted this" suggestion.
//
// A Member's save is merged onto the stored plan: their making is always kept, everything else comes from the stored
// plan. When the save also tried to change the plan, the route answers 403 with the plan as saved, so the screen puts
// the refused change back and later saves (an upload finishing after it) never carry it again. Pure.
import { sanitizePlanItems } from "./planItems";

/** Item fields a Member's save may change (the decision only as `decisionOk` allows). */
const MEMBER_ITEM_FIELDS = ["footage", "built", "made", "postedDismissed"] as const;
/** Shot fields a Member's save may change: the footage and the filmed tick. */
const MEMBER_BEAT_FIELDS = ["takes", "filmed"] as const;
/** Never compared: the post id, Autopilot's draft link the server keeps (keepAutopilotDraft), the decision (checked on
 *  its own) and the Studio guide, which Members can already edit through PUT /api/studio/guide (a save from the
 *  browser stores the guide it sends, for every role). */
const NOT_COMPARED = new Set<string>(["id", "autopilot", "guide", "decision", ...MEMBER_ITEM_FIELDS]);
/** Shot drawings are finished by the server and kept by keepFrames, so a shot's drawing never counts as a change. */
const BEAT_NOT_COMPARED = new Set<string>(["frame", "frameJob", ...MEMBER_BEAT_FIELDS]);

type Raw = Record<string, unknown>;

/** A key-order-free copy of a value, for comparing. */
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().flatMap((k) => ((v as Raw)[k] === undefined ? [] : [[k, stable((v as Raw)[k])]])));
  return v;
}
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));
const beatPart = (b: Raw) => JSON.stringify(stable(Object.fromEntries(Object.entries(b).filter(([k]) => !BEAT_NOT_COMPARED.has(k)))));
/** The part of a post only the owner and Admins may change. */
function planPart(item: Raw): string {
  const rest = Object.fromEntries(Object.entries(item).filter(([k]) => !NOT_COMPARED.has(k)));
  if (Array.isArray(item.beats)) rest.beats = (item.beats as Raw[]).map(beatPart);
  return JSON.stringify(stable(rest));
}
const statusOf = (d: unknown) => (d && typeof d === "object" ? (d as { status?: unknown }).status : undefined);
/** A Member may put a post on the Calendar (no decision, or approved), never skip it or undo someone's skip. */
const decisionOk = (incoming: unknown, stored: unknown) => {
  const a = statusOf(incoming), b = statusOf(stored);
  return (a === undefined || a === "approved") && (b === undefined || b === "approved");
};

export const MEMBER_PLAN_REFUSAL = "Only the workspace owner or an admin can change the plan. You can still film and make the videos for its posts.";
/** The same refusal, when the save also carried footage and all of it was kept. */
export const MEMBER_PLAN_REFUSAL_KEPT = "Only the workspace owner or an admin can change the plan. Your footage is saved.";

/**
 * A Member's save, merged onto the stored plan. Returns the plan to save (the stored posts, in their stored order, with
 * the Member's making on them) and the refusal sentence when the save also tried to change anything else.
 * Posts are matched by id, or by position for a plan saved before posts had ids.
 */
export function memberMerge(incoming: unknown[], stored: unknown[]): { weeklyPlan: Raw[]; refused: string | null; kept: boolean } {
  const inc = incoming.filter((x): x is Raw => Boolean(x) && typeof x === "object");
  const sto = stored.filter((x): x is Raw => Boolean(x) && typeof x === "object");
  const byId = new Map(inc.flatMap((x) => (typeof x.id === "string" ? [[x.id, x] as const] : [])));
  const used = new Set<Raw>();
  const match = (s: Raw, k: number): Raw | undefined => {
    const hit = typeof s.id === "string" ? byId.get(s.id) : undefined;
    if (hit) return hit;
    // A plan saved before posts had ids: the same position, when nothing was added or removed.
    const atK = inc.length === sto.length ? inc[k] : undefined;
    return atK && !used.has(atK) && (typeof atK.id !== "string" || typeof s.id !== "string") ? atK : undefined;
  };
  // Only real changes count: both sides are compared as the route will store them.
  const clean = (x: Raw) => (sanitizePlanItems([x])[0] as unknown as Raw | undefined) ?? null;
  let refused = inc.length !== sto.length;
  // The Member's making in this save: whether any was kept, and whether any could not be (a post or shot that is no
  // longer the stored one). Only then may the refusal say their footage is saved.
  let changed = false, lost = false;
  const weeklyPlan = sto.map((s, k) => {
    const m = match(s, k);
    if (!m) { refused = true; return s; }
    used.add(m);
    const cs = clean(s), cm = clean(m);
    if (!cs || !cm || planPart(cs) !== planPart(cm)) refused = true;
    const out: Raw = { ...s };
    for (const f of MEMBER_ITEM_FIELDS) {
      if (!same(m[f], s[f])) changed = true;
      if (m[f] === undefined) delete out[f];
      else out[f] = m[f];
    }
    if (decisionOk(m.decision, s.decision)) {
      if (m.decision === undefined) delete out.decision;
      else out.decision = m.decision;
    } else if (!same(cm?.decision, cs?.decision)) refused = true;
    // Footage goes on a shot only while it is the same shot the stored plan has.
    if (Array.isArray(s.beats)) {
      const mb = Array.isArray(m.beats) ? (m.beats as unknown[]) : [];
      out.beats = (s.beats as Raw[]).map((b, j) => {
        const x = mb[j];
        const differs = (y: unknown) => Boolean(y) && typeof y === "object" && MEMBER_BEAT_FIELDS.some((f) => !same((y as Raw)[f], b[f]));
        if (!x || typeof x !== "object" || beatPart(b) !== beatPart(x as Raw)) {
          if (differs(x)) lost = true;
          return b;
        }
        if (differs(x)) changed = true;
        const nb: Raw = { ...b };
        for (const f of MEMBER_BEAT_FIELDS) {
          if ((x as Raw)[f] === undefined) delete nb[f];
          else nb[f] = (x as Raw)[f];
        }
        return nb;
      });
    }
    return out;
  });
  // A post that matched nothing stored: any footage on it is not kept.
  for (const x of inc) if (!used.has(x)) { refused = true; if (MEMBER_ITEM_FIELDS.some((f) => x[f] !== undefined) || (Array.isArray(x.beats) && (x.beats as Raw[]).some((b) => b && (b.takes || b.filmed)))) lost = true; }
  const kept = changed && !lost;
  return { weeklyPlan, refused: refused ? (kept ? MEMBER_PLAN_REFUSAL_KEPT : MEMBER_PLAN_REFUSAL) : null, kept };
}
