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
import { EDIT_OPS, handList, isEditOp, opSupport, type EditOp, type HandItem } from "./videoEditOps";

/** A real video SOCIA found for the idea. Its words are its caption or title, never claimed as what is said or shown. */
export type WsRef = {
  key: string;
  url: string;
  platform: "instagram" | "youtube";
  creator: string;
  thumb: string | null;
  views: number | null;
  likes?: number | null;
  comments?: number | null;
  /** against the creator's own median; null when there is no baseline */
  multiplier: number | null;
  basis: string;
  format: string;
  /** the post's caption or video title, as published */
  caption: string | null;
  /** "direct": the same kind of video for a similar subject; "inspiration": another field, borrowed for one named technique */
  kind?: "direct" | "inspiration";
  /** the technique an inspiration is borrowed for */
  technique?: string;
  /** why it matches the idea, from what SOCIA could read of it */
  why: string;
  /** what appears to make it work: a reading of its caption and numbers, never of its footage */
  effective?: string;
  /** what to take from it */
  adapt: string[];
  /** where what SOCIA says of it comes from: its caption, title and numbers; "watched" only once the video itself is analysed (P27.6) */
  known?: "caption" | "watched";
  /** the file, for the editor's reference slot (Instagram, when official data gives it) */
  video?: string | null;
  refToken?: string | null;
};

/** What the references' captions, titles and numbers suggest about one part of the video, and how to use it in yours. */
// Only what a caption, a title and numbers can show: nothing about footage, editing or sound, which SOCIA hasn't seen
// (P27.6 decides whether references are watched).
export const LESSON_AREAS = ["hook", "story", "series", "ending", "results"] as const;
export type LessonArea = (typeof LESSON_AREAS)[number];
export type WsLesson = { area: LessonArea; insight: string; apply: string; refKeys: string[] };

/** A segment's production details, opened from the timeline. Every field may be "" when it doesn't apply. */
export type WsSegmentDetails = { say: string; film: string; framing: string; voiceover: string; text: string; captions: string; editing: string; animation: string; audio: string };
export const SEGMENT_DETAIL_FIELDS: [keyof WsSegmentDetails, string][] = [
  ["say", "What to say"], ["film", "What to film"], ["framing", "Camera framing"], ["voiceover", "Voiceover"], ["text", "On-screen text"],
  ["captions", "Captions"], ["editing", "Editing"], ["animation", "Animation"], ["audio", "Music and sound"],
];

/** One part of a direction's timeline, left to right. */
export type WsSegment = {
  title: string;
  from: number;
  to: number;
  /** what is seen, in a few words */
  footage: string;
  /** how it is edited, in a few words */
  edit: string;
  /** on-screen text, when the segment shows some */
  text: string;
  details: WsSegmentDetails | null;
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
  /** the video left to right; [] only on research kept before timelines (2026-12-02) */
  segments: WsSegment[];
};

/** What the research searched and read, said plainly on the page. */
export type WsSources = {
  /** the YouTube Shorts searches that ran */
  youtube: string[];
  /** Instagram accounts read by name through SOCIA's research account */
  instagram: string[];
  /** Reels SOCIA already reads for this brand (Discover) */
  followed: number;
  /** videos read in all, before choosing */
  read: number;
  /** a search that couldn't run, in plain words */
  missed: string[];
};

/**
 * One shot of the production plan. `angle` and `move` are the camera's, written by the plan as their own fields (never
 * read from sentences); `ops` the editing it asks for, from the fixed list of lib/videoEditOps.ts ([] on plans made
 * before 2026-12-05).
 */
export type WsShot = { from: number; to: number; film: string; angle: string; move: string; say: string; text: string; edit: string; ops: EditOp[] };

export type WsPlan = {
  title: string; objective: string; audience: string; seconds: number; platform: string; format: string; direction: string;
  hook: { visual: string; say: string; text: string; sound: string };
  script: string;
  shots: WsShot[];
  editing: string;
  music: string;
  voiceover: string;
  /** How to record: gear, light, sound, where (P27.5; "" on plans made before). */
  recording: string;
  /** How the spoken words are captioned ("" when nothing is said, or on plans made before). */
  captions: string;
  /** Graphics, logos or animation beyond words on screen ("" when there are none). */
  graphics: string;
  /** The editing the whole video asks for (captions, music, a grade...), from the same fixed list as a shot's ops. */
  wholeOps: EditOp[];
  caption: string;
  hashtags: string[];
  cta: string;
  postTime: string;
};

export type WsResearch = { refs: WsRef[]; learned: WsLesson[]; directions: WsDirection[]; note: string | null; sources: WsSources | null };

/** References shown at first; the rest behind Show more. */
export const REFS_SHOWN = 5;
/** The most references research keeps. */
export const REFS_MAX = 10;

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
  return views ? `${views}, no usual to compare with` : "Views not shared";
}

/** Where this browser keeps the workspace for one brand: research and plans never cross brands. */
export const workspaceStoreKey = (brandKey: string) => `socia.videoWorkspace.v3.${brandKey}`;

/** The weekly plan post the video workspace kept in this browser is filmed on, if any. Client only; never throws. */
export function workspacePostId(brandKey: string): string | null {
  try {
    const raw = window.localStorage.getItem(workspaceStoreKey(brandKey));
    const id = raw ? (JSON.parse(raw) as { postId?: unknown }).postId : null;
    return typeof id === "string" && id ? id : null;
  } catch { return null; }
}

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
    likes: n(o.likes), comments: n(o.comments), kind: o.kind === "inspiration" ? "inspiration" : "direct", technique: s(o.technique, 120), effective: s(o.effective, 240),
    known: o.known === "watched" ? "watched" : "caption",
    ...(typeof o.video === "string" && /^https:\/\//.test(o.video) ? { video: o.video.slice(0, 2000) } : {}),
  };
}

/** A lesson as it comes from the model or a kept file: a known area, both lines, references it knows. */
export function sanitizeLesson(v: unknown, refKeys: Set<string>): WsLesson | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const area = LESSON_AREAS.find((a) => a === o.area);
  const insight = str(o.insight, 160), apply = str(o.apply, 200);
  const keys = list(o.refKeys, 4, 400).filter((k) => refKeys.has(k));
  // A lesson no found video supports is not a lesson from these videos.
  if (!area || !insight || !keys.length) return null;
  return { area, insight, apply, refKeys: keys };
}

/** The sources line, cut to size. */
export function sanitizeSources(v: unknown): WsSources | null {
  const o = (v ?? null) as Record<string, unknown> | null;
  if (!o) return null;
  const c = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.round(x)) : 0);
  return { youtube: list(o.youtube, 4, 80), instagram: list(o.instagram, 6, 40), followed: c(o.followed), read: c(o.read), missed: list(o.missed, 4, 160) };
}

/** One kept research file, read back and cleaned like anything from outside: null when malformed or older than a day. */
export function keptResearch(raw: unknown, now: number): WsResearch | null {
  const o = (raw ?? {}) as { at?: unknown; v?: unknown };
  const r = (o.v ?? {}) as Partial<WsResearch>;
  if (typeof o.at !== "string" || !Array.isArray(r.refs) || !Array.isArray(r.directions)) return null;
  if (!(now - Date.parse(o.at) < RESEARCH_TTL_MS)) return null;
  const refs = (r.refs as unknown[]).map(sanitizeRef).filter((x): x is WsRef => x != null).slice(0, REFS_MAX);
  const keys = new Set(refs.map((x) => x.key));
  const directions = (r.directions as unknown[]).map((d, i) => sanitizeDirection(d, i, keys)).filter((d): d is WsDirection => d != null).slice(0, 3);
  // Research kept before timelines (2026-12-02) is researched again rather than shown without them.
  if (!directions.length || directions.some((d) => !d.segments.length)) return null;
  const learned = (Array.isArray(r.learned) ? r.learned : []).map((l) => sanitizeLesson(l, keys)).filter((l): l is WsLesson => l != null)
    .filter((l, i, a) => a.findIndex((x) => x.area === l.area) === i).slice(0, LESSON_AREAS.length);
  return { refs, learned, directions, note: typeof r.note === "string" ? r.note.slice(0, 240) : null, sources: sanitizeSources(r.sources) };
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

/** The most segments a timeline shows: enough for any short video, few enough to read left to right. */
export const SEGMENTS_MAX = 7;
/** The longest a direction's timeline runs, in seconds. */
export const SEGMENT_END_MAX = 90;

function sanitizeDetails(v: unknown): WsSegmentDetails | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const d = Object.fromEntries(SEGMENT_DETAIL_FIELDS.map(([k]) => [k, str(o[k], 240)])) as WsSegmentDetails;
  return Object.values(d).some(Boolean) ? d : null;
}

/**
 * A timeline as it comes from the model or a kept file: segments in time order, each starting where the last ended,
 * none shorter than a second, the whole within the video's length.
 */
export function sanitizeSegments(v: unknown): WsSegment[] {
  const raw = (Array.isArray(v) ? v : []).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const title = str(o.title, 40), footage = str(o.footage, 160);
    if (!title || !footage) return [];
    return [{ title, from: num(o.from, 0, 600, 0), to: num(o.to, 0, 600, 0), footage, edit: str(o.edit, 160), text: str(o.text, 80), details: sanitizeDetails(o.details) }];
  }).sort((a, b) => a.from - b.from).slice(0, SEGMENTS_MAX);
  let at = 0;
  // End to end, never past the longest video a direction may be; a part that would start there is dropped.
  return raw.flatMap((g) => {
    if (at >= SEGMENT_END_MAX) return [];
    const from = at, to = Math.min(SEGMENT_END_MAX, Math.max(from + 1, g.to));
    at = to;
    return [{ ...g, from, to }];
  });
}

export function sanitizeDirection(v: unknown, i: number, refKeys: Set<string>): WsDirection | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const title = str(o.title, 60), concept = str(o.concept, 300);
  if (!title || !concept) return null;
  const segments = sanitizeSegments(o.segments);
  return {
    id: str(o.id, 8) || String.fromCharCode(65 + i), title, concept,
    hook: str(o.hook, 200) || segments[0]?.footage || "", seconds: segments.length ? segments[segments.length - 1].to : num(o.seconds, 6, 90, 30),
    filming: str(o.filming, 300), editing: str(o.editing, 300), why: str(o.why, 300),
    refKeys: list(o.refKeys, 4, 400).filter((k) => refKeys.has(k)), recommended: o.recommended === true, segments,
  };
}

export function sanitizePlan(v: unknown): WsPlan | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const h = (o.hook ?? {}) as Record<string, unknown>;
  const shots = (Array.isArray(o.shots) ? o.shots : []).flatMap((s) => {
    const x = (s ?? {}) as Record<string, unknown>;
    const film = str(x.film, 240);
    const ops = Array.isArray(x.ops) ? [...new Set((x.ops as unknown[]).filter(isEditOp))].slice(0, 6) : [];
    return film ? [{ from: num(x.from, 0, 120, 0), to: num(x.to, 0, 120, 0), film, angle: str(x.angle, 80), move: str(x.move, 80), say: str(x.say, 240), text: str(x.text, 80), edit: str(x.edit, 160), ops }] : [];
  }).slice(0, 14);
  const title = str(o.title, 80);
  if (!title || !shots.length) return null;
  return {
    title, objective: str(o.objective, 200), audience: str(o.audience, 160), seconds: num(o.seconds, 6, 90, 30), platform: str(o.platform, 30) || "Instagram",
    format: str(o.format, 30) || "Reel", direction: str(o.direction, 80),
    hook: { visual: str(h.visual, 240), say: str(h.say, 200), text: str(h.text, 80), sound: str(h.sound, 120) },
    script: str(o.script, 1500), shots, editing: str(o.editing, 800), music: str(o.music, 300), voiceover: str(o.voiceover, 300),
    recording: str(o.recording, 400), captions: str(o.captions, 200), graphics: str(o.graphics, 300),
    wholeOps: Array.isArray(o.wholeOps) ? [...new Set((o.wholeOps as unknown[]).filter(isEditOp))].slice(0, 6) : [],
    caption: str(o.caption, 1200), hashtags: list(o.hashtags, 5, 40).map((t) => (t.startsWith("#") ? t : `#${t}`).replace(/\s+/g, "")),
    cta: str(o.cta, 160), postTime: str(o.postTime, 120),
  };
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * What the plan asks of the editor that it doesn't fully do (`hand`) or does in part (`part`): each shot's ops, the
 * whole video's ops (shot 0), and its graphics, which no capability of the editor covers ("other", shot 0). Pure.
 */
export function planHand(p: Pick<WsPlan, "shots" | "wholeOps" | "graphics">, which: "hand" | "part"): HandItem[] {
  const whole = [...(p.wholeOps ?? []), ...(p.graphics ? (["other"] as EditOp[]) : [])];
  const items = handList([{ ops: whole }, ...p.shots.map((s) => ({ ops: s.ops ?? [] }))], which);
  // handList counts from 1; the whole video is entry 1 here, so every shot moves down one and the whole video is 0.
  return items.flatMap((h) => {
    const shots = h.shots.map((n) => n - 1);
    if (h.op !== "other") return [{ ...h, shots }];
    // An edit off the list is described only by its words (the graphics, or the shot's edit): without words there is
    // nothing to name, so it isn't listed.
    const said = shots.filter((n) => (n === 0 ? p.graphics.trim() : p.shots[n - 1]?.edit.trim()));
    return said.length ? [{ ...h, shots: said }] : [];
  });
}

/** How long the plan runs: where its last shot ends, else the length it states. Pure. */
export const planSeconds = (p: Pick<WsPlan, "shots" | "seconds">) => p.shots[p.shots.length - 1]?.to || p.seconds;

/**
 * A checklist tick's key for each shot: its words, so a tick stays on the same shot when a change rewrites others, and
 * which time those words appear, so two shots with the same words ("You talking to camera") keep their own ticks.
 */
export function shotCheckKeys(shots: Pick<WsShot, "film">[]): string[] {
  const seen = new Map<string, number>();
  return shots.map((s) => {
    const n = (seen.get(s.film) ?? 0) + 1;
    seen.set(s.film, n);
    return `shot:${s.film}#${n}`;
  });
}

/** The ticks that still name something in the plan; the rest belong to shots a change rewrote. Pure. */
export function keptChecks(checks: string[], p: Pick<WsPlan, "shots" | "recording" | "voiceover">): string[] {
  const live = new Set([...shotCheckKeys(p.shots), ...(p.recording ? ["setup"] : []), ...(p.voiceover ? ["voice"] : [])]);
  return checks.filter((k) => live.has(k));
}

/**
 * The plan for the video editor, in two parts kept apart (docs/editor/CREATIVE_DECISIONS.md): `prompt` is the
 * person's own idea, as they typed it; `guide` is SOCIA's production plan, sent as SOCIA's guidance, with every
 * operation the editor can't do named so it isn't attempted. Never the reference's link, numbers or caption: the
 * reference travels in the editor's reference slot.
 */
export function editorHandoffOf(p: WsPlan, idea: string): { prompt: string | null; guide: string } {
  const ops = (s: WsShot) => s.ops.filter((o) => opSupport(o) !== "hand" && o !== "other").map((o) => EDIT_OPS[o].label.toLowerCase());
  const hand = planHand(p, "hand");
  const part = planHand(p, "part");
  const shotsWord = (n: number[]) => n.map((x) => (x === 0 ? "the whole video" : `shot ${x}`)).join(", ");
  const parts = [
    `SOCIA's production plan for this video: ${p.format.toLowerCase()}, about ${Math.round(planSeconds(p))} seconds, "${p.title}".${p.direction ? ` Direction: ${p.direction}.` : ""}`,
    [p.hook.visual && `Open on: ${p.hook.visual}`, p.hook.text && `On screen first: "${p.hook.text}"`, p.hook.say && `First words: "${p.hook.say}"`].filter(Boolean).join(" "),
    // Before the shots, so a plan cut to size never loses it.
    hand.length ? `Not done in this editor (the person does these by hand; don't attempt them): ${hand.map((h) => h.op === "other"
      ? h.shots.map((n) => (n === 0 ? p.graphics && `the graphics ("${p.graphics}")` : p.shots[n - 1]?.edit && `shot ${n}'s "${p.shots[n - 1].edit}"`)).filter(Boolean).join("; ")
      : `${h.label.toLowerCase()} (${shotsWord(h.shots)})`).filter(Boolean).join("; ")}.` : "",
    part.length ? `Only partly possible in this editor: ${part.map((h) => `${h.label.toLowerCase()} (${shotsWord(h.shots)}): ${h.note}`).join(" ")}` : "",
    `Shots in order:\n${p.shots.map((s) => {
      const e = ops(s);
      return `- ${clock(s.from)} to ${clock(s.to)}: ${s.film}${s.text ? ` On screen: "${s.text}".` : ""}${s.say ? ` Said: "${s.say}".` : ""}${s.edit ? ` Edit: ${s.edit}` : ""}${e.length ? ` (${e.join(", ")})` : ""}`;
    }).join("\n")}`,
    p.script && `The words, as written:\n${p.script}`,
    p.editing && `How to edit it: ${p.editing}`,
    p.captions && `Captions: ${p.captions}`,
    p.music && `Music: ${p.music}`,
    "Use the person's clips for each shot; where a shot has no clip, keep going without it.",
  ].filter(Boolean);
  return { prompt: idea.trim() ? cutClean(idea.trim(), PROMPT_MAX) : null, guide: cutClean(parts.join("\n"), PLAN_GUIDE_MAX) };
}

/** The longest the plan may be as guidance for the editor. */
// The editor's route keeps guidance to 2,000 characters (lib/studioClips/reference.ts PROMPT_MAX); the one-screen
// editor adds its general guide and the settings it recommends, and fitPlanGuide shortens the plan to make room.
export const PLAN_GUIDE_MAX = 1500;

/**
 * Brief parts built around a plan, with the plan shortened until the guidance fits `max` (the editor's route cuts the
 * end of anything longer, which would lose the general guide or the recommended settings after the plan). Pure.
 */
export function fitPlanGuide<T extends { guide?: string | null }>(plan: string | null, build: (plan: string | null) => T, max: number): T {
  let p = plan;
  let out = build(p);
  for (let i = 0; i < 6 && p && (out.guide?.length ?? 0) > max; i++) {
    const over = (out.guide?.length ?? 0) - max;
    const keep = p.length - over - 40;
    p = keep > 200 ? cutClean(p, keep) : null;
    out = build(p);
  }
  return out;
}

/** The plan as a copyable filming brief. */
export function briefText(p: WsPlan): string {
  return [
    `${p.title} (${p.format}, about ${Math.round(p.seconds)} s, ${p.platform})`,
    p.objective && `Goal: ${p.objective}`,
    `Hook: ${[p.hook.visual, p.hook.text && `text "${p.hook.text}"`, p.hook.say && `say "${p.hook.say}"`].filter(Boolean).join("; ")}`,
    p.script && `Script:\n${p.script}`,
    `Shots:\n${p.shots.map((s) => `${clock(s.from)}-${clock(s.to)} ${s.film}${s.angle ? ` [${s.angle}${s.move ? `, ${s.move}` : ""}]` : ""}${s.say ? ` Say: "${s.say}"` : ""}${s.text ? ` Text: "${s.text}"` : ""}`).join("\n")}`,
    p.recording && `Recording: ${p.recording}`,
    p.voiceover && `Voiceover: ${p.voiceover}`,
    p.editing && `Editing: ${p.editing}`,
    p.captions && `Captions: ${p.captions}`,
    p.graphics && `Graphics: ${p.graphics}`,
    p.music && `Music: ${p.music}`,
    p.caption && `Caption:\n${p.caption}${p.hashtags.length ? `\n${p.hashtags.join(" ")}` : ""}`,
  ].filter(Boolean).join("\n\n");
}

/**
 * The plan around the shots, for the video Build My Video makes (lib/studioClips/creativePlan.ts): only the person's
 * own idea is theirs; the rest is SOCIA's plan. References are the Reels they picked, by their public link. Pure.
 */
export function creativeBaseOf(p: WsPlan, idea: string, refs: Pick<WsRef, "url" | "creator" | "platform" | "format">[], ids: { planId: string | null; postId: string | null }) {
  return {
    source: { kind: "guided" as const, planId: ids.planId, postId: ids.postId },
    brief: { idea: idea.trim(), ideaIsTheirs: Boolean(idea.trim()), title: p.title, objective: p.objective || undefined, audience: p.audience || undefined, platform: p.platform, seconds: planSeconds(p) },
    storyline: p.direction,
    hook: { say: p.hook.say || undefined, text: p.hook.text || undefined, visual: p.hook.visual || undefined },
    script: p.script,
    references: refs.slice(0, 5).map((r) => ({ name: `${r.creator} ${r.format}`.trim(), url: r.url || null, creator: r.creator, platform: r.platform })),
    editing: p.editing, music: p.music || undefined, voiceover: p.voiceover || undefined, caption: p.caption || undefined, cta: p.cta || undefined,
    shotExtras: p.shots.map((x) => ({ ...(x.text ? { text: x.text } : {}), ...(x.edit ? { edit: x.edit } : {}), ...(x.angle ? { angle: x.angle } : {}), ...(x.move ? { move: x.move } : {}) })),
  };
}

/** A shot's short name: its first phrase, cut at a word (never mid-word) to fit 40 characters. Pure. */
export function shortLabel(film: string): string {
  const first = film.split(/[.,;:]/)[0].trim();
  if (first.length <= 40) return first;
  const cut = first.slice(0, 40);
  const space = cut.lastIndexOf(" ");
  return (space > 15 ? cut.slice(0, space) : cut).replace(/\s+(and|or|with|the|a|an|of|on|to|in)$/i, "");
}

/** The plan as one post of the weekly plan, on the day chosen (lib/planItems.ts sanitizes it on save). */
export function planItemOf(p: WsPlan, day: string): Record<string, unknown> {
  return {
    day, concept: p.objective ? `${p.title}. ${p.objective}` : p.title, hook: p.hook.say || p.hook.text || p.hook.visual, format: p.format,
    rationale: p.direction ? `Your own idea, made as: ${p.direction}.` : "Your own idea.", evidence: "Researched in Help me make a video.", predictedPerformance: "Your idea",
    title: p.title, audience: p.audience, platform: p.platform, direction: p.editing, cta: p.cta, editing: p.editing,
    beats: p.shots.map((s) => ({ label: shortLabel(s.film), from: s.from, to: s.to, show: s.film, ...(s.say || s.text ? { say: s.say || s.text } : {}) })),
    source: "own",
  };
}

/** How hard a video is to film, from the parts it has. Stated as what it is based on, never as a score. Pure. */
export function filmingDifficulty(d: { segments: { title: string }[] }): string {
  const n = d.segments.length;
  if (n === 0) return "Easy to film";
  return n <= 3 ? "Easy to film" : n <= 5 ? "A bit more work: about " + n + " parts" : "More work: about " + n + " parts";
}

/**
 * The weekly plan post a video is filmed on: the post with the id it was given, else the post the same video made
 * earlier (own, same title), so a refresh or a second click finds it and never makes a second. Pure.
 */
export function findVideoPost<T extends { id?: string; source?: string; title?: string }>(items: T[], postId: string | null, title: string | null): T | undefined {
  if (postId) return items.find((i) => i.id === postId);
  if (!title) return undefined;
  return items.find((i) => i.source === "own" && i.title === title);
}

