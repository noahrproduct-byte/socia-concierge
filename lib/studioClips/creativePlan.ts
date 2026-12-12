// The creative plan a video is made from, handed to the editor as data, not as one note (2026-12-12): the brief, the
// story in beats, which clip the person filmed for each beat (Guided Creation's chosen take) or that they skipped it,
// the words, and how it should be edited. Made by the Planner's video workspace and Guided Creation; kept on the cut's
// brief (EdlBrief.plan), so it survives Tell SOCIA, saves and reopening; read by the request check (requestCheck.ts),
// which checks the finished cut against each beat and fixes what is off with Tell SOCIA's engine.
// Who decided what (docs/editor/CREATIVE_DECISIONS.md): the clip for each beat and the skipped beats are the person's
// own choices and are held to; the rest is SOCIA's plan the person accepted, checked and followed, never read as words
// they typed (so it never makes graphics on its own, askedGraphics.ts). Pure and browser-safe.

import type { PlanBeat } from "@/lib/schema";
import type { WsPlan } from "@/lib/videoWorkspace";

export type CreativePlanBeat = { label: string; from: number; to: number; film: string; say?: string; text?: string; edit?: string; angle?: string; move?: string; clipId?: string | null; skipped?: true };
export type CreativePlan = {
  v: 1; source: "workspace" | "guided";
  /** the weekly plan and post it was made for, when known (the Planner keeps it on the project) */
  ids?: { planId: string | null; postId: string | null };
  /** the concept in SOCIA's words */
  storyline?: string;
  brief: { title: string; objective: string; audience: string; platform: string; format: string; seconds: number; direction: string };
  hook?: { visual: string; text: string; say: string };
  beats: CreativePlanBeat[];
  script?: string; editing?: string; captions?: string; music?: string; graphics?: string; cta?: string; voiceover?: string; caption?: string;
  references?: { name: string; url?: string; creator?: string; platform?: string }[];
  updatedAt?: string;
};

/** The most beats kept: a storyboard longer than this is not a short video. */
export const PLAN_BEATS_MAX = 16;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/\s*—\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const num = (v: unknown, lo: number, hi: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const opt = <K extends string>(k: K, v: string): Partial<Record<K, string>> => (v ? ({ [k]: v } as Record<K, string>) : {});

/**
 * A plan from anywhere (the browser, the stored cut), every field bounded. `clips`: the clip ids that may be named
 * (the project's own); any other id is dropped, so a beat can never point at footage that isn't the person's.
 * Null when there is no beat to follow.
 */
export function cleanPlan(raw: unknown, clips?: Set<string>): CreativePlan | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || o.v !== 1 || !Array.isArray(o.beats)) return null;
  const b = (o.brief && typeof o.brief === "object" ? o.brief : {}) as Record<string, unknown>;
  const beats = o.beats.slice(0, PLAN_BEATS_MAX).flatMap((x): CreativePlanBeat[] => {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
    if (!r) return [];
    const film = str(r.film, 240), label = str(r.label, 60);
    if (!film && !label) return [];
    const from = num(r.from, 0, 600), to = Math.max(from, num(r.to, 0, 600));
    const clipId = typeof r.clipId === "string" && ID.test(r.clipId) && (!clips || clips.has(r.clipId)) ? r.clipId : null;
    const skipped = r.skipped === true && !clipId;
    return [{ label, from, to, film, ...opt("say", str(r.say, 300)), ...opt("text", str(r.text, 120)), ...opt("edit", str(r.edit, 200)), ...opt("angle", str(r.angle, 60)), ...opt("move", str(r.move, 60)), ...(clipId ? { clipId } : {}), ...(skipped ? { skipped: true as const } : {}) }];
  });
  if (!beats.length) return null;
  const h = o.hook && typeof o.hook === "object" ? (o.hook as Record<string, unknown>) : null;
  const hook = h ? { visual: str(h.visual, 200), text: str(h.text, 120), say: str(h.say, 200) } : null;
  const refs = Array.isArray(o.references) ? o.references.slice(0, 5).flatMap((x) => {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
    const name = str(r?.name, 80);
    const url = typeof r?.url === "string" && /^https:\/\//.test(r.url) ? r.url.slice(0, 400) : "";
    return name ? [{ name, ...(url ? { url } : {}), ...opt("creator", str(r?.creator, 80)), ...opt("platform", str(r?.platform, 30)) }] : [];
  }) : [];
  const ids = o.ids && typeof o.ids === "object" ? (o.ids as Record<string, unknown>) : null;
  const idOf = (v: unknown) => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : null);
  const at = typeof o.updatedAt === "string" && !Number.isNaN(Date.parse(o.updatedAt)) ? new Date(o.updatedAt).toISOString() : "";
  return {
    v: 1, source: o.source === "guided" ? "guided" : "workspace",
    ...(ids && (idOf(ids.planId) || idOf(ids.postId)) ? { ids: { planId: idOf(ids.planId), postId: idOf(ids.postId) } } : {}),
    ...opt("storyline", str(o.storyline, 400)),
    brief: { title: str(b.title, 120), objective: str(b.objective, 200), audience: str(b.audience, 160), platform: str(b.platform, 40), format: str(b.format, 60), seconds: num(b.seconds, 0, 600), direction: str(b.direction, 300) },
    ...(hook && (hook.visual || hook.text || hook.say) ? { hook } : {}),
    beats,
    ...opt("script", str(o.script, 1500)), ...opt("editing", str(o.editing, 400)), ...opt("captions", str(o.captions, 200)), ...opt("music", str(o.music, 200)), ...opt("graphics", str(o.graphics, 200)), ...opt("cta", str(o.cta, 120)), ...opt("voiceover", str(o.voiceover, 400)), ...opt("caption", str(o.caption, 600)),
    ...(refs.length ? { references: refs } : {}),
    ...(at ? { updatedAt: at } : {}),
  };
}

/** Every clip id a plan (as sent, not yet cleaned) names. Pure. */
export function planClipIds(raw: unknown): string[] {
  const beats = raw && typeof raw === "object" && Array.isArray((raw as { beats?: unknown }).beats) ? (raw as { beats: unknown[] }).beats : [];
  return [...new Set(beats.slice(0, PLAN_BEATS_MAX).flatMap((b) => { const id = (b as { clipId?: unknown } | null)?.clipId; return typeof id === "string" && ID.test(id) ? [id] : []; }))];
}

/**
 * The plan with each clip id swapped for its copy in this project (Build My Video copies the chosen takes into a new
 * project, and copies get new ids: copyClipsInto). `map`: original id to copy id; an id with no copy is left as it is
 * and cleanPlan drops it. Pure.
 */
export function remapPlanClips(raw: unknown, map: Map<string, string>): unknown {
  if (!map.size || !raw || typeof raw !== "object" || !Array.isArray((raw as { beats?: unknown }).beats)) return raw;
  const o = raw as { beats: unknown[] };
  return { ...o, beats: o.beats.map((b) => { const r = b as { clipId?: unknown } | null; return r && typeof r.clipId === "string" && map.has(r.clipId) ? { ...r, clipId: map.get(r.clipId) } : b; }) };
}

/** The Planner video workspace's plan as a creative plan (no clips are chosen there yet). Pure. */
export function planFromWorkspace(p: WsPlan): CreativePlan | null {
  return cleanPlan({
    v: 1, source: "workspace",
    brief: { title: p.title, objective: p.objective, audience: p.audience, platform: p.platform, format: p.format, seconds: p.seconds, direction: p.direction },
    hook: { visual: p.hook.visual, text: p.hook.text, say: p.hook.say },
    beats: p.shots.map((s, i) => ({ label: `Shot ${i + 1}`, from: s.from, to: s.to, film: s.film, say: s.say, text: s.text, edit: s.edit })),
    script: p.script, editing: p.editing, captions: p.captions, music: p.music, graphics: p.graphics, cta: p.cta,
  });
}

/** A Guided Creation storyboard as a creative plan: each beat with the take the person chose, or skipped. Pure. */
export function planFromGuided(beats: PlanBeat[], opts: { title?: string; direction?: string; editing?: string } = {}): CreativePlan | null {
  return cleanPlan({
    v: 1, source: "guided",
    brief: { title: opts.title ?? "", objective: "", audience: "", platform: "", format: "", seconds: beats.length ? beats[beats.length - 1].to : 0, direction: opts.direction ?? "" },
    beats: beats.map((b) => ({ label: b.label, from: b.from, to: b.to, film: b.show, say: b.say, clipId: b.takes?.chosen ?? null, skipped: b.takes?.skipped === true })),
    editing: opts.editing,
  });
}

/**
 * The plan as lines the request check holds the cut to (requestCheck.ts): first the person's own choices (which clip
 * goes in which beat, in order, and what they skipped), then SOCIA's plan they accepted (the opening, the words on
 * screen and said in each beat, the ending ask). `nameOf` names a clip as the cut description does ("clip 3"). Pure.
 */
export function planLines(plan: CreativePlan, nameOf: (clipId: string) => string | null): { chosen: string[]; plan: string[] } {
  const named = plan.beats.map((b, i) => ({ b, i, name: b.clipId ? nameOf(b.clipId) : null }));
  const order = named.filter((x) => x.name);
  const chosen = [
    ...(order.length > 1 ? [`The shots in this order, one beat each: ${order.map((x) => `${x.name} (${x.b.label || `beat ${x.i + 1}`})`).join(", then ")}.`] : []),
    ...(order.length === 1 ? [`${order[0].name} is the footage for ${order[0].b.label || "its beat"}.`] : []),
    ...named.filter((x) => x.b.skipped).map((x) => `${x.b.label || `Beat ${x.i + 1}`} was skipped: nothing stands in for it.`),
  ];
  const lines = [
    ...(plan.hook?.text ? [`Opens with the words on screen: "${plan.hook.text}".`] : []),
    ...named.flatMap((x) => [
      ...(x.b.text ? [`On screen during ${x.name ?? x.b.label ?? `beat ${x.i + 1}`}: "${x.b.text}".`] : []),
    ]),
    ...(plan.cta ? [`Ends by asking: "${plan.cta}".`] : []),
  ];
  // Bounded so the plan never crowds out what the person asked for (requestCheck.ts MAX_ITEMS).
  return { chosen: chosen.slice(0, 4), plan: lines.slice(0, 4) };
}

/** SOCIA's guidance text for a stored plan, when the editor opens a project without a handoff. Pure. */
export function planGuideText(plan: CreativePlan, nameOf: (clipId: string) => string | null): string {
  const { chosen, plan: rest } = planLines(plan, nameOf);
  const head = [plan.brief.title ? `The video plan: ${plan.brief.title}.` : "The video plan.", plan.brief.objective ? `Goal: ${plan.brief.objective}.` : "", plan.brief.direction ? `Direction: ${plan.brief.direction}.` : ""].filter(Boolean).join(" ");
  return [head, ...chosen, ...rest].join("\n");
}
