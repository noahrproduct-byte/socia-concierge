// "Help me make a video" in the Planner (components/plan/VideoWorkspace.tsx): a
// person's own video idea, researched and made into a production plan, in
// stages so nothing is paid for before it's wanted:
//   1. research: real short videos that made a similar idea work (the Reels
//      SOCIA has read across Discover, plus YouTube Shorts by topic), the ones
//      that truly match picked by concept and structure, not by keyword, and two
//      or three directions to take it;
//   2. plan: for the direction chosen, the full production plan (hook, script,
//      shot list, editing, sound, caption), changed one part at a time after;
//   3. make: the plan goes to the video editor as its brief, with the chosen
//      Reel as the reference, or into the weekly plan.
// Types, sanitizers and the editor brief. Pure and browser-safe.
import { cutClean } from "./cutClean";
import { PROMPT_MAX } from "./studioClips/reference";

/** A real video SOCIA found for the idea. Its words are its caption or title, never claimed as what is said or shown. */
export type WsRef = {
  key: string;
  url: string;
  platform: "instagram" | "youtube";
  creator: string;
  thumb: string | null;
  views: number | null;
  /** against the creator's own median; null when there is no baseline */
  multiplier: number | null;
  basis: string;
  format: string;
  /** the post's caption or video title, as published */
  caption: string | null;
  /** why it matches the idea, from what SOCIA could read of it */
  why: string;
  /** what to take from it */
  adapt: string[];
  /** the file, for the editor's reference slot (Instagram, when official data gives it) */
  video?: string | null;
  refToken?: string | null;
};

export type WsDirection = {
  id: string;
  title: string;
  concept: string;
  hook: string;
  seconds: number;
  filming: string;
  editing: string;
  why: string;
  refKeys: string[];
  recommended: boolean;
};

export type WsShot = { from: number; to: number; film: string; angle: string; move: string; say: string; text: string; edit: string };

export type WsPlan = {
  title: string; objective: string; audience: string; seconds: number; platform: string; format: string; direction: string;
  hook: { visual: string; say: string; text: string; sound: string };
  script: string;
  shots: WsShot[];
  editing: string;
  music: string;
  voiceover: string;
  caption: string;
  hashtags: string[];
  cta: string;
  postTime: string;
};

export type WsResearch = { refs: WsRef[]; directions: WsDirection[]; note: string | null };

/**
 * A reference counts as evidence that an idea works only when SOCIA has the creator's usual to compare with and it
 * did clearly better (at least 2x). Views alone say how big an account is, not whether this video worked.
 */
export const PROVEN_VS_USUAL = 2;
export const provenRef = (r: Pick<WsRef, "multiplier">): boolean => r.multiplier != null && r.multiplier >= PROVEN_VS_USUAL;

/** A reference's numbers in words: its views, and how it did against the creator's usual when SOCIA knows that. */
export function refNumbers(r: Pick<WsRef, "views" | "multiplier" | "basis">): string {
  const views = r.views == null ? null : `${r.views >= 1_000_000 ? `${(r.views / 1_000_000).toFixed(1)}M` : r.views >= 1000 ? `${Math.round(r.views / 100) / 10}K` : r.views} views`;
  const vs = r.multiplier == null ? null : r.basis === "channel average" ? `${r.multiplier.toFixed(1)}x the channel's average` : `${r.multiplier.toFixed(1)}x their usual ${r.basis}`;
  if (vs) return [views, vs].filter(Boolean).join(", ");
  return views ? `${views}, no usual to compare with` : "Numbers not shared";
}

/** Where this browser keeps the workspace for one brand: research and plans never cross brands. */
export const workspaceStoreKey = (brandKey: string) => `socia.videoWorkspace.v2.${brandKey}`;

// ---------------------------------------------------------------------------
// The research kept for a day in SOCIA's private storage, one small file per idea under the brand's own folder
// (lib/videoWorkspaceServer.ts savedResearch, keepResearch), so asking again is free on any server and a changed
// brand profile asks again. Not on the brand's row: research is several thousand characters and brand details are
// capped and loaded everywhere (P27.1 review, 2026-12-01). At most RESEARCH_KEEP ideas per brand.

export const RESEARCH_TTL_MS = 24 * 3600_000;
export const RESEARCH_KEEP = 8;

/** The brand's research folder: the owner's own folder, then the Brand Workspace (or "default"). */
export const researchFolder = (ownerId: string, wsId: string | null) => `${ownerId}/plan-research/${wsId ?? "default"}`;

/**
 * Research as it is kept: the reference links signed for one viewer are dropped (they work only for that person, and
 * another team member may read it back), and signed again for whoever reads it (withViewerTokens).
 */
export function forKeeping(v: WsResearch): WsResearch {
  return { ...v, refs: v.refs.map(({ refToken: _t, ...r }) => { void _t; return r; }) };
}

/** Kept research made ready for this viewer: each Reel's file link signed for them, when its file can be served. */
export function withViewerTokens(v: WsResearch, sign: (video: string) => string | null): WsResearch {
  return { ...v, refs: v.refs.map((r) => { const t = r.video ? sign(r.video) : null; return t ? { ...r, refToken: t } : { ...r, refToken: null }; }) };
}

/**
 * A reference as it comes from outside this code (a browser's request, or a kept research file, which the brand
 * owner's own browser session could also write): only an https link, every field cut to size, the file link kept only
 * when it is a platform's own media link. The cover image is the platform's https image or nothing.
 */
export function sanitizeRef(v: unknown): WsRef | null {
  const o = (v ?? {}) as Record<string, unknown>;
  if (typeof o.url !== "string" || !/^https:\/\//.test(o.url)) return null;
  const s = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : "");
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  return {
    key: s(o.key, 400) || o.url.slice(0, 400), url: o.url.slice(0, 400), platform: o.platform === "youtube" ? "youtube" : "instagram", creator: s(o.creator, 80),
    thumb: typeof o.thumb === "string" && /^https:\/\//.test(o.thumb) ? o.thumb.slice(0, 1000) : null,
    views: n(o.views), multiplier: n(o.multiplier), basis: s(o.basis, 30), format: s(o.format, 30),
    caption: s(o.caption, 300) || null, why: s(o.why, 300), adapt: Array.isArray(o.adapt) ? o.adapt.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 160)).slice(0, 3) : [],
    ...(typeof o.video === "string" && /^https:\/\//.test(o.video) ? { video: o.video.slice(0, 2000) } : {}),
  };
}

/** One kept research file, read back and cleaned like anything from outside: null when malformed or older than a day. */
export function keptResearch(raw: unknown, now: number): WsResearch | null {
  const o = (raw ?? {}) as { at?: unknown; v?: unknown };
  const r = (o.v ?? {}) as Partial<WsResearch>;
  if (typeof o.at !== "string" || !Array.isArray(r.refs) || !Array.isArray(r.directions)) return null;
  if (!(now - Date.parse(o.at) < RESEARCH_TTL_MS)) return null;
  const refs = (r.refs as unknown[]).map(sanitizeRef).filter((x): x is WsRef => x != null).slice(0, 6);
  const keys = new Set(refs.map((x) => x.key));
  const directions = (r.directions as unknown[]).map((d, i) => sanitizeDirection(d, i, keys)).filter((d): d is WsDirection => d != null).slice(0, 3);
  if (!directions.length) return null;
  return { refs, directions, note: typeof r.note === "string" ? r.note.slice(0, 240) : null };
}

/** A short stable key for the idea under this brand profile (FNV-1a over the normalised text). */
export function researchKey(idea: string, account: string): string {
  const text = `${idea.toLowerCase().replace(/\s+/g, " ").trim()}\u0000${account}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/** The kept files to remove: anything older than a day, and beyond the newest RESEARCH_KEEP. */
export function researchToPrune(files: { name: string; at: string | null }[], now: number): string[] {
  const dated = files.map((f) => ({ name: f.name, t: f.at ? Date.parse(f.at) : NaN }));
  const fresh = dated.filter((f) => now - f.t < RESEARCH_TTL_MS).sort((x, y) => y.t - x.t);
  const keep = new Set(fresh.slice(0, RESEARCH_KEEP).map((f) => f.name));
  return dated.filter((f) => !keep.has(f.name)).map((f) => f.name);
}

/** The one change a person can ask of a plan, each rewriting only its part. */
export const PLAN_CHANGES = {
  hook: "Improve the hook only: a stronger opening visual and first line. Keep everything else.",
  script: "Rewrite the script only, keeping the shots' timing.",
  engaging: "Make it more engaging: sharper hook, a turn in the middle, a reason to keep watching each scene.",
  cinematic: "Make it more cinematic: slower, more visual shots, camera movement, atmosphere.",
  simpler: "Simplify the filming: fewer shots, one location, one person with a phone.",
  shorter: "Shorten the video to about two thirds of its length, keeping the hook and the ending.",
} as const;
export type PlanChange = keyof typeof PLAN_CHANGES;
export const isPlanChange = (v: unknown): v is PlanChange => typeof v === "string" && v in PLAN_CHANGES;

const str = (v: unknown, n: number) => (typeof v === "string" ? cutClean(v.replace(/\s*[—–]\s*/g, ", ").replace(/[ \t]+/g, " ").trim(), n) : "");
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 10) / 10)) : d);
const list = (v: unknown, n: number, len: number) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, n) : []);

export function sanitizeDirection(v: unknown, i: number, refKeys: Set<string>): WsDirection | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const title = str(o.title, 60), concept = str(o.concept, 300);
  if (!title || !concept) return null;
  return {
    id: str(o.id, 8) || String.fromCharCode(65 + i), title, concept,
    hook: str(o.hook, 200), seconds: num(o.seconds, 6, 90, 30), filming: str(o.filming, 300), editing: str(o.editing, 300), why: str(o.why, 300),
    refKeys: list(o.refKeys, 4, 400).filter((k) => refKeys.has(k)), recommended: o.recommended === true,
  };
}

export function sanitizePlan(v: unknown): WsPlan | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const h = (o.hook ?? {}) as Record<string, unknown>;
  const shots = (Array.isArray(o.shots) ? o.shots : []).flatMap((s) => {
    const x = (s ?? {}) as Record<string, unknown>;
    const film = str(x.film, 240);
    return film ? [{ from: num(x.from, 0, 120, 0), to: num(x.to, 0, 120, 0), film, angle: str(x.angle, 80), move: str(x.move, 80), say: str(x.say, 240), text: str(x.text, 80), edit: str(x.edit, 160) }] : [];
  }).slice(0, 14);
  const title = str(o.title, 80);
  if (!title || !shots.length) return null;
  return {
    title, objective: str(o.objective, 200), audience: str(o.audience, 160), seconds: num(o.seconds, 6, 90, 30), platform: str(o.platform, 30) || "Instagram",
    format: str(o.format, 30) || "Reel", direction: str(o.direction, 80),
    hook: { visual: str(h.visual, 240), say: str(h.say, 200), text: str(h.text, 80), sound: str(h.sound, 120) },
    script: str(o.script, 1500), shots, editing: str(o.editing, 800), music: str(o.music, 300), voiceover: str(o.voiceover, 300),
    caption: str(o.caption, 1200), hashtags: list(o.hashtags, 5, 40).map((t) => (t.startsWith("#") ? t : `#${t}`).replace(/\s+/g, "")),
    cta: str(o.cta, 160), postTime: str(o.postTime, 120),
  };
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * The plan as the video editor's prompt: what to make, the opening, each shot in order, how to cut it and the sound.
 * Never the reference's link, numbers or caption: the reference itself travels in the editor's reference slot.
 */
export function editorPromptOf(p: WsPlan): string {
  const parts = [
    `Make my ${p.format.toLowerCase()}, about ${Math.round(p.seconds)} seconds: "${p.title}". ${p.direction ? `Direction: ${p.direction}.` : ""}`.trim(),
    [p.hook.visual && `Open on: ${p.hook.visual}`, p.hook.text && `On screen first: "${p.hook.text}"`, p.hook.say && `First words: "${p.hook.say}"`].filter(Boolean).join(" "),
    `Shots in order:\n${p.shots.map((s) => `- ${clock(s.from)} to ${clock(s.to)}: ${s.film}${s.text ? ` On screen: "${s.text}".` : ""}${s.edit ? ` Edit: ${s.edit}` : ""}`).join("\n")}`,
    p.script && `The words, as written:\n${p.script}`,
    p.editing && `How to edit it: ${p.editing}`,
    p.music && `Music: ${p.music}`,
    "Use my clips for each shot; where a shot has no clip, keep going without it.",
  ].filter(Boolean);
  return cutClean(parts.join("\n"), PROMPT_MAX);
}

/** The plan as a copyable filming brief. */
export function briefText(p: WsPlan): string {
  return [
    `${p.title} (${p.format}, about ${Math.round(p.seconds)} s, ${p.platform})`,
    p.objective && `Goal: ${p.objective}`,
    `Hook: ${[p.hook.visual, p.hook.text && `text "${p.hook.text}"`, p.hook.say && `say "${p.hook.say}"`].filter(Boolean).join("; ")}`,
    p.script && `Script:\n${p.script}`,
    `Shots:\n${p.shots.map((s) => `${clock(s.from)}-${clock(s.to)} ${s.film}${s.angle ? ` [${s.angle}${s.move ? `, ${s.move}` : ""}]` : ""}${s.say ? ` Say: "${s.say}"` : ""}${s.text ? ` Text: "${s.text}"` : ""}`).join("\n")}`,
    p.editing && `Editing: ${p.editing}`,
    p.caption && `Caption:\n${p.caption}${p.hashtags.length ? `\n${p.hashtags.join(" ")}` : ""}`,
  ].filter(Boolean).join("\n\n");
}

/** The plan as one post of the weekly plan, on the day chosen (lib/planItems.ts sanitizes it on save). */
export function planItemOf(p: WsPlan, day: string): Record<string, unknown> {
  return {
    day, concept: p.objective ? `${p.title}. ${p.objective}` : p.title, hook: p.hook.say || p.hook.text || p.hook.visual, format: p.format,
    rationale: p.direction ? `Your own idea, made as: ${p.direction}.` : "Your own idea.", evidence: "Researched in Help me make a video.", predictedPerformance: "Your idea",
    title: p.title, audience: p.audience, platform: p.platform, direction: p.editing, cta: p.cta, editing: p.editing,
    beats: p.shots.map((s) => ({ label: s.film.split(/[.,]/)[0].slice(0, 40), from: s.from, to: s.to, show: s.film, ...(s.say || s.text ? { say: s.say || s.text } : {}) })),
    source: "own",
  };
}
