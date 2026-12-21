// The three model passes behind Build from Clips. Each is a single
// structured-output call on the model configured for that pass
// (lib/anthropic.ts modelFor). What comes back is a PROPOSAL: pass-2 groups
// go through validateYield, pass-3 EDLs through validateEdl, before anyone
// sees them. Images reach the model as short-lived signed URLs, never as
// bytes through this function.
import { directed } from "./director";
import { headsOf, headsText } from "./heads";
import { DIRECTOR_RULES, directorOn, directorSchema } from "./directorAsk";
import { craftOn } from "@/lib/editingCraft/flag";
import { CUT_CRAFT } from "@/lib/editingCraft/guide";
import { craftSchema, soundAnswer } from "@/lib/editingCraft/read";
import { OVER_RULES } from "./overSpeech";
import { anthropic, modelFor, effortFor } from "@/lib/anthropic";
import { TASKS, taskMaxTokens, type TaskId } from "@/lib/ai/tasks";
import { cachedSystem } from "@/lib/ai/cache";
import { recordAiUsage, type AiFeature } from "@/lib/aiUsage";
import { brandContext } from "@/lib/prompt";
import type { BrandDetail } from "@/lib/profile";
import type { ClipCard, ClipFacts, Edl, Opportunity, RegenerateDirective, Transcript } from "./types";
import { clipLabel, fmtClock } from "./types";
import type { ProposedGroup } from "./yield";
import type { RawEdl } from "./edl";
import { BREAKDOWN_SCHEMA, shotStats, timedSpeech, type ReferenceInput } from "./reference";
import type { RefFrameWhy } from "./referenceFrames";
import { CARD_DETAIL, editFrames } from "./teach";
import { EDIT_STYLES, type EditStyleId } from "./profiles";
import { HOUSE_NUMBERS, HOUSE_STYLE, HOUSE_GENRES } from "./houseStyle";
import { FORMATS, type ContentFormat } from "@/lib/editingKnowledge/style";
import { DECISION_ANSWER_RULES, DECISION_ANSWER_SCHEMA, DECISION_ANSWER_SCHEMA_LOOK, DECISION_LOOK_RULES } from "@/lib/creativeDecision/answer";

export type AccountContext = {
  niche: string | null; location: string | null; goals: string | null; brand: BrandDetail | null;
  /** measured note on what sound has worked for this account (lib/audio), when there is one */
  audio?: string | null;
  /** how this account's earlier Content Studio posts did against its median (lib/studioClips/learn.ts) */
  learned?: string | null;
  /** The brand's name as stored (profiles or workspace brand_name): its spelling is kept in captions and text (oneClip.ts). Never sent to a model from here. */
  brandName?: string | null;
  /** The workspace owner whose plan pays for these calls (AI usage records). */
  ownerId?: string;
  /** What goes viral in this niche, from the niche scan's studied Reels (lib/nicheScan/playbook.ts playbookPrompt). */
  playbook?: string | null;
  /**
   * The brand's editing knowledge for this cut (lib/editingKnowledge/contextBlock.ts), only with
   * EDITING_KNOWLEDGE=1 (lib/editingKnowledge/cut.ts). Its own labelled section; never joined to the brief.
   */
  knowledge?: string | null;
  /**
   * SOCIA's professional guidance for this cut, made from its technique plan (lib/creativeDecision/plan.ts), only with
   * the decision step on and staged knowledge released (both switches). Its own labelled section after the knowledge
   * block; never joined to the brief. Absent, nothing is added.
   */
  techniqueGuide?: string | null;
};

/** The niche playbook block for the cut and the plan, when the niche scan has written one. */
export const playbookText = (acct: AccountContext): string => (acct.playbook ? `\n\n# ${acct.playbook}` : "");

/**
 * The editing knowledge block for the cut, as its own section after the account's
 * and before the editing style and the brief. "" without one, so a cut made with
 * the switch off sends exactly what it sent before.
 */
export const knowledgeText = (acct: AccountContext): string => (acct.knowledge?.trim() ? `\n\n${acct.knowledge.trim()}` : "");

/** The technique plan's guide, as its own section after the knowledge block; "" without one, so nothing else changes. */
export const techniqueGuideText = (acct: AccountContext): string => (acct.techniqueGuide?.trim() ? `\n\n${acct.techniqueGuide.trim()}` : "");

/** The Learn block for passes 2 and 3, with how to use it. */
const learnedText = (acct: AccountContext): string => (acct.learned
  ? `\n\n# How this account's earlier Content Studio posts did\n${acct.learned}\nUse this: favour what beat the median and avoid what fell short. When a pattern rests on only a few posts, treat it as a hint, never a rule. Don't repeat a post's topic just because it did well.`
  : "");

export type ClipInput = {
  id: string;
  position: number;
  name: string;
  durationSec: number;
  recordedAt: string | null;
  facts: ClipFacts | null;
  transcript: Transcript | null;
  /** signed keyframe URLs in time order */
  frames: { t: number; url: string }[];
  card: ClipCard | null;
};

export class AnalysisError extends Error {
  constructor(public kind: "refusal" | "empty" | "parse", message: string) {
    super(message);
    this.name = "AnalysisError";
  }
}

const HONESTY = `Rules you never break:
- Say only what is visible in the frames, present in the transcript, or given as a measurement. "unknown" is a valid answer.
- Timestamps are seconds inside the clip they refer to; never outside its duration.
- No invented facts about views, trends, music tracks or what an audience "will" do.`;

/** Words grouped into short timestamped lines, so the model sees WHEN things are said. */
export function transcriptLines(t: Transcript, maxChars = 1800): string {
  if (!t.words.length) return t.text.slice(0, maxChars);
  const lines: string[] = [];
  let cur: string[] = [];
  let curStart = t.words[0].startMs;
  for (const w of t.words) {
    if (cur.length && (w.startMs - curStart > 6000 || /[.!?]$/.test(cur[cur.length - 1]))) {
      lines.push(`[${fmtClock(curStart / 1000)}] ${cur.join(" ")}`);
      cur = [];
      curStart = w.startMs;
    }
    cur.push(w.text);
  }
  if (cur.length) lines.push(`[${fmtClock(curStart / 1000)}] ${cur.join(" ")}`);
  const out = lines.join("\n");
  return out.length > maxChars ? `${out.slice(0, maxChars)}…` : out;
}

/** Where the person's head is in the clip and what fits round it (heads.ts), for the director. "" when not measured. */
function whereHead(c: Parameters<typeof headsOf>[0]): string {
  const said = headsText(headsOf(c));
  return said ? `\n  the person in the frame (before any zoom): ${said}` : "";
}

function factsText(f: ClipFacts | null): string {
  if (!f) return "No measurements available.";
  const v = f.visual, a = f.audio;
  const parts: string[] = [];
  if (v) {
    parts.push(`picture: ${v.brightness} brightness (median luma ${v.medianLuma.toFixed(2)}), ${v.contrast} contrast, ${v.warmth} colour${v.clippedHighlights ? ", blown highlights" : ""}${v.crushedShadows ? ", crushed shadows" : ""}${v.sceneCuts ? `, ${v.sceneCuts.length} scene change${v.sceneCuts.length === 1 ? "" : "s"}${v.sceneCuts.length ? ` at ${v.sceneCuts.slice(0, 8).map((t) => t.toFixed(1)).join(", ")}s` : ""}` : ""}`);
  }
  if (a) {
    parts.push(a.hasAudio
      ? `sound: ${a.level} level${a.rmsDb != null ? ` (${a.rmsDb} dBFS)` : ""}, audible ${Math.round((a.audibleRatio ?? 0) * 100)}% of the time${a.silences.length ? `, pauses at ${a.silences.slice(0, 6).map((s) => `${s.start.toFixed(1)}–${s.end.toFixed(1)}s`).join(", ")}` : ""}`
      : "sound: no audio track");
  }
  return parts.join("; ") || "No measurements available.";
}

const accountText = (acct: AccountContext): string => [
  acct.niche ? `The account: ${acct.niche}${acct.location ? ` in ${acct.location}` : ""}.` : acct.location ? `The account is in ${acct.location}.` : "",
  acct.goals ? `Its goal: ${acct.goals}` : "",
  brandContext(acct.brand) || "",
].filter(Boolean).join("\n");

export type Content = ({ type: "text"; text: string } | { type: "image"; source: { type: "url"; url: string } | { type: "base64"; media_type: "image/jpeg"; data: string } })[];

// ------------------------------------------------------ reference video ----

/** The breakdown's instructions. Kept whole here: a change to them is a new version of a kept breakdown (lib/studioClips/referenceStore.ts). */
export const REFERENCE_SYSTEM = `You break down a short-form vertical video (a Reel, TikTok or Short) so an editor can recreate its structure, pacing and on-screen text style with different footage. Describe only what the frames, cut times, measured music and speech show; when something can't be seen in the frames given, say "not visible" rather than guess. The frames are chosen across the whole video (its opening, its shots, its ending), each labelled with why. Never comment on how well it performed.
- summary: one sentence on what the video is and how it's built.
- hook: what happens in the first 2 seconds and why it holds attention.
- pace: how often it cuts and how that changes (use the measured cut times).
- ending: how it ends (a reveal, a question, an ask, a loop).
- beats: 3 to 10 in order, covering the whole video, each with start/end seconds, what it shows (shot type and action, not who), the on-screen text exactly as written in the frames ("" when none) and what is said ("" when nothing).
- text: the on-screen text style as seen in the frames: where it sits, its background (dark box, light box, a coloured box = accent, or none), capitals or not, size relative to the frame, the closest font from the list (bebas = tall condensed bold, anton = heavy condensed, montserrat = wide geometric bold, poppins = rounded, tiktok = plain sans), and accent as #rrggbb only when a coloured box or text colour is clearly visible, else "".
- captions: true when word-by-word subtitles of the speech are on screen.
- transitions: how the shots join, from the frames around the measured cuts: hard cuts, dissolves, a white flash, a warm light-leak wash, slides ("hard cuts; one warm light leak at 12 s").
- textPattern: "per_shot" when each shot carries its own line, "chapter" when one line stays up across several shots and changes with the section (a title for each part), "none" when there is no text.
- layout: "grid" when the frame is split into several tiles that each show their own moving clip at the same time (a 2x2, 3x3 or similar wall of clips), with cols and rows counted from the frames and sec the seconds of the video the grid is on screen; otherwise "single" with cols 1, rows 1 and sec 0. A picture-in-picture or a single split screen of the same person is "single".`;

/**
 * A reference video broken down from what the browser measured: its frames,
 * its cut times and its speech with times. Structure and style only; the
 * breakdown describes what is seen and heard, it never guesses results.
 */
export async function breakDownReference(ref: ReferenceInput, acct: AccountContext): Promise<{ raw: unknown; model: string }> {
  const system = REFERENCE_SYSTEM;
  const content: Content = [
    { type: "text", text: referenceText(ref, acct) },
    ...ref.frames.map((f) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: f.jpeg } })),
  ];
  const { data, model } = await structured<unknown>("reference_breakdown", system, content, BREAKDOWN_SCHEMA, TASKS.reference_breakdown.maxTokens, { ownerId: acct.ownerId, feature: "clip_edl" });
  return { raw: data, model };
}

/** The breakdown's message before its frames: everything the model is told about the reference and the account. */
export function referenceText(ref: ReferenceInput, acct: AccountContext): string {
  const stats = shotStats(ref);
  const speech = timedSpeech(ref.words);
  return `${accountText(acct)}

The reference: ${ref.durationSec}s, ${ref.width ?? "?"}×${ref.height ?? "?"}.
Cuts measured at: ${ref.cuts ? (ref.cuts.length ? ref.cuts.map((c) => `${c}s`).join(", ") : "none found") : "not measured"}${stats.shots ? ` (${stats.shots} shots, median ${stats.medianShotSec}s)` : ""}.
Sound: ${ref.audio ? `${ref.audio.hasAudio ? `level ${ref.audio.level}` : "no sound"}` : "not measured"}.
Music (measured): ${musicText(ref.music)}.
${speech ? `Speech with times:\n${speech}` : "No speech was transcribed."}

The images that follow are frames at ${ref.frames.map((f) => `${f.t}s${f.why?.length ? ` (${FRAME_WORD[f.why[0]]})` : ""}`).join(", ")}.`;
}

/** Why a frame was chosen, in the words the breakdown is told. */
const FRAME_WORD: Record<RefFrameWhy, string> = {
  opening: "opening", opening_hold: "later in the first shot", shot: "a shot", text_change: "text changes", long_shot: "inside a long shot",
  ending: "ending", ending_start: "start of the last shot", coverage: "spread",
};

/** The measured music in one line; never a song's name. */
function musicText(m: ReferenceInput["music"]): string {
  if (!m) return "not measured";
  if (!m.hasSound) return "no sound";
  if (!m.musicLikely) return `no clear music${m.speechShare != null && m.speechShare >= 0.3 ? ", mostly talking" : ""}`;
  return [
    m.bpm ? `music with a steady beat, about ${Math.round(m.bpm)} BPM` : "music, no steady beat measured",
    m.drops.length ? `energy lifts at ${m.drops.map((d) => `${d}s`).join(", ")}` : "",
    m.cutsOnBeat != null ? `${Math.round(m.cutsOnBeat * 100)}% of cuts on the beat` : "",
    m.speechShare != null && m.speechShare >= 0.2 ? `talking ${Math.round(m.speechShare * 100)}% of the time` : "",
  ].filter(Boolean).join("; ");
}

/**
 * One model call's usage as recordAiUsage is given it (lib/studioClips/evals/cutCost.ts UsageCall), handed back to a
 * caller that keeps a cut's calls for its decision record's cost. Measurement only: nothing is recorded a second time.
 */
export type OnUsage = (call: { feature: AiFeature; res: unknown; meta: { task: TaskId } }) => void;

/**
 * One structured call for a registry task (lib/ai/tasks.ts). With `cache`, the system prompt carries a 5-minute
 * cache breakpoint (lib/ai/cache.ts): only for instructions that are the same on every call of a fan-out.
 */
export async function structured<T>(task: TaskId, system: string, content: Content, schema: unknown, maxTokens: number, usage: { ownerId?: string; feature: AiFeature; onUsage?: OnUsage }, opts: { cache?: boolean } = {}): Promise<{ data: T; model: string }> {
  const model = modelFor(task);
  const effort = TASKS[task].effort;
  const params = {
    model,
    max_tokens: maxTokens,
    system: opts.cache ? cachedSystem(system) : system,
    output_config: { format: { type: "json_schema", schema }, ...(effort ? effortFor(model, effort) : {}) },
    messages: [{ role: "user", content }],
  };
  // An answer cut off at the budget is asked for again with more room by the client (lib/anthropic.ts).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  recordAiUsage(usage.ownerId, usage.feature, res, { task });
  // A callback that throws must not cost the caller its answer: the cost is measurement, never the cut.
  try { usage.onUsage?.({ feature: usage.feature, res, meta: { task } }); } catch { /* measurement only */ }
  if (res.stop_reason === "refusal") throw new AnalysisError("refusal", "The model declined this request.");
  const block = res.content.find((b) => b.type === "text");
  const text = block && "text" in block ? block.text : "";
  if (!text) throw new AnalysisError("empty", "Empty response from the model.");
  try {
    return { data: JSON.parse(text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()) as T, model };
  } catch {
    // Why it couldn't be read goes to the log (never the content): the stop reason and the length.
    console.error(`[studio] ${usage.feature}: unreadable response, stop ${res.stop_reason}, ${text.length} chars`);
    throw new AnalysisError("parse", res.stop_reason === "max_tokens" ? "The answer was too long to finish. Try a shorter reference or a shorter brief." : "SOCIA's answer came back incomplete. Try again.");
  }
}

// ------------------------------------------------------------- pass 1 ----

const CARD_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    subject: { type: "string" }, setting: { type: "string" }, action: { type: "string" },
    people: { type: "string", enum: ["none", "one", "several", "unknown"] },
    moments: { type: "array", items: { type: "object", additionalProperties: false, properties: { start: { type: "number" }, end: { type: "number" }, label: { type: "string" }, strength: { type: "string", enum: ["strong", "good", "weak"] }, why: { type: "string" }, sound: { type: "boolean" } }, required: ["start", "end", "label", "strength", "why", "sound"] } },
    speech: { type: "object", additionalProperties: false, properties: { present: { type: "boolean" }, summary: { type: "string" }, hookLine: { type: "string" } }, required: ["present", "summary", "hookLine"] },
    quality: { type: "object", additionalProperties: false, properties: { visual: { type: "string", enum: ["ok", "dark", "bright", "low_contrast", "mixed", "unknown"] }, audio: { type: "string", enum: ["ok", "quiet", "loud", "noisy", "silent", "unknown"] }, notes: { type: "array", items: { type: "string" } } }, required: ["visual", "audio", "notes"] },
    tags: { type: "array", items: { type: "string" } },
    openerCandidate: { type: "boolean" },
  },
  required: ["subject", "setting", "action", "people", "moments", "speech", "quality", "tags", "openerCandidate"],
} as const;

type CardOut = Omit<ClipCard, "model" | "createdAt" | "speech" | "format"> & { speech: { present: boolean; summary: string; hookLine: string }; format?: string };

/**
 * The one more thing a card is asked for with the decision step on for the account (job.ts runUnderstand, `format`):
 * which of the editing knowledge's content formats this clip is, as the model reads it, or "unclear". Off, neither
 * the instructions nor the schema carry it, so the request is main's (clipCardFormat.parity.test.ts).
 */
const CARD_FORMAT_RULE = `format: which one of these kinds of video this clip is, read from what the frames and the transcript show: ${FORMATS.join(", ")}. talking_head only when a person speaks to the lens; pov only when the camera is the viewer's eyes. "unclear" when no one of them clearly fits.`;
const CARD_SCHEMA_FORMAT = {
  ...CARD_SCHEMA,
  properties: { ...CARD_SCHEMA.properties, format: { type: "string", enum: [...FORMATS, "unclear"] } },
  required: [...CARD_SCHEMA.required, "format"],
} as const;

/**
 * One clip's card. `cache` marks the instructions (the same for every clip) for prompt caching: the job turns it
 * on only when there are enough cards for later ones to read what the first ones wrote (lib/studioClips/job.ts).
 */
export async function clipCard(clip: ClipInput, acct: AccountContext, opts: { cache?: boolean; format?: boolean } = {}): Promise<ClipCard> {
  const base = `You describe one raw video clip for a social media strategist who will later combine clips into posts. ${HONESTY}
Moments: walk through the frames in time order and list what really happens, as an editor logging footage would. Up to 12 moments, each one specific action with exact times read from the frames, usually 1 to 6 seconds, never a whole scene ("the wheel cuts the first line across the pizza, 12.4 to 13.6", not "cutting the pizza, 11 to 22"). Each has a label and a strength: "strong" (would hold attention on its own), "good" (usable), "weak" (unusable). Cover the clip; a clip with nothing usable has one weak moment spanning it.
Log these whenever they happen: one unbroken move from start to finish, kept as one moment (a pizza coming out of the oven, past the lens and into the box); the same action repeated, one moment per repeat; the clean look at the finished thing, before hands or shadows cross it; a logo, sign or shop name readable straight on. Mark as "weak" any stretch where nothing happens, or an arm or hand covers the subject, or a shadow falls across half of it.
sound: true when the sound of this action is part of the appeal of watching it (cutting, slicing, sizzling, pouring, chopping, crunching), false otherwise. Never true for talking or background noise.
Phone footage moves, and that is how short-form video looks: a handheld walk-through, a pan along a counter, a POV shot or a camera following the action is "good" or "strong", never weak because it moves. Still frames from a moving camera look softer than the video plays, so do not call a moment blurry from motion blur in a frame. "weak" is only for footage nobody could use: the lens covered or pointed at nothing, the subject can't be made out at all, far too dark or blown out, or an accidental recording.
speech.present is true only when the transcript contains speech. hookLine is the one spoken line that could open a post, or "" when there is none.
openerCandidate is true only when the first three seconds would stop a scroll or a hook line is spoken early.
quality reflects the measurements and what the frames show; notes are short and concrete.`;
  const system = opts.format ? `${base}\n${CARD_FORMAT_RULE}` : base;
  const content: Content = [
    { type: "text", text: `${clipLabel(clip.position)} ("${clip.name}"), ${Math.round(clip.durationSec)} seconds.${clip.recordedAt ? ` File timestamp: ${clip.recordedAt.slice(0, 16).replace("T", " ")} (a hint about order, not a fact about the content).` : ""}
Measurements: ${factsText(clip.facts)}
${clip.transcript ? (clip.transcript.words.length ? `Transcript with timestamps:\n${transcriptLines(clip.transcript)}` : "Transcript: no speech was found.") : "No transcript is available for this clip (do not guess what is said)."}
${accountText(acct)}
The ${clip.frames.length} images that follow are frames at ${clip.frames.map((f) => `${f.t.toFixed(1)}s`).join(", ")}, in that order.` },
    ...clip.frames.map((f) => ({ type: "image" as const, source: { type: "url" as const, url: f.url } })),
  ];
  const { data, model } = await structured<CardOut>("studio_clip", system, content, opts.format ? CARD_SCHEMA_FORMAT : CARD_SCHEMA, TASKS.studio_clip.maxTokens, { ownerId: acct.ownerId, feature: "clip_card" }, { cache: opts.cache });
  const d = Math.max(0.1, clip.durationSec);
  const moments = (data.moments ?? [])
    .map((m) => ({ ...m, start: Math.max(0, Math.min(m.start, d)), end: Math.max(0, Math.min(m.end, d)) }))
    .filter((m) => m.end > m.start)
    .slice(0, 12);
  return {
    detail: CARD_DETAIL,
    subject: data.subject ?? "", setting: data.setting ?? "", action: data.action ?? "",
    people: data.people ?? "unknown",
    moments: moments.length ? moments : [{ start: 0, end: d, label: "whole clip", strength: "weak", why: "no usable moment was identified" }],
    speech: { present: Boolean(data.speech?.present && clip.transcript?.words.length), summary: data.speech?.summary ?? "", hookLine: data.speech?.hookLine?.trim() || null },
    quality: { visual: data.quality?.visual ?? "unknown", audio: data.quality?.audio ?? "unknown", notes: (data.quality?.notes ?? []).slice(0, 4) },
    tags: (data.tags ?? []).slice(0, 8),
    openerCandidate: Boolean(data.openerCandidate),
    // Only a format of the list, only when it was asked for; "unclear" and anything else is none.
    ...(opts.format && typeof data.format === "string" && (FORMATS as readonly string[]).includes(data.format) ? { format: data.format as ContentFormat } : {}),
    model,
    createdAt: new Date().toISOString(),
  };
}

// ------------------------------------------------------------- pass 2 ----

const GROUPS_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    summary: { type: "string" },
    groups: { type: "array", items: { type: "object", additionalProperties: false, properties: {
      title: { type: "string" }, angle: { type: "string" },
      clipIds: { type: "array", items: { type: "string" } },
      moments: { type: "array", items: { type: "object", additionalProperties: false, properties: { clipId: { type: "string" }, start: { type: "number" }, end: { type: "number" } }, required: ["clipId", "start", "end"] } },
      opener: { type: "object", additionalProperties: false, properties: { clipId: { type: "string" }, start: { type: "number" }, end: { type: "number" }, why: { type: "string" } }, required: ["clipId", "start", "end", "why"] },
      cta: { type: "string" },
    }, required: ["title", "angle", "clipIds", "moments", "opener", "cta"] } },
    unusable: { type: "array", items: { type: "object", additionalProperties: false, properties: { clipId: { type: "string" }, reason: { type: "string" } }, required: ["clipId", "reason"] } },
  },
  required: ["summary", "groups", "unusable"],
} as const;

type GroupsOut = { summary: string; groups: { title: string; angle: string; clipIds: string[]; moments: { clipId: string; start: number; end: number }[]; opener: { clipId: string; start: number; end: number; why: string }; cta: string }[]; unusable: { clipId: string; reason: string }[] };

const cardText = (c: ClipInput): string => {
  const k = c.card!;
  return `${clipLabel(c.position)} · id ${c.id} · ${Math.round(c.durationSec)}s${c.recordedAt ? ` · file time ${c.recordedAt.slice(0, 16).replace("T", " ")}` : ""}
  subject: ${k.subject}; setting: ${k.setting}; action: ${k.action}; people: ${k.people}; tags: ${k.tags.join(", ") || "—"}
  moments: ${k.moments.map((m) => `${m.start.toFixed(1)}–${m.end.toFixed(1)}s ${m.strength}${m.sound ? ", sound worth hearing" : ""} "${m.label}"`).join("; ")}
  speech: ${k.speech.present ? `${k.speech.summary}${k.speech.hookLine ? ` · hook line: "${k.speech.hookLine}"` : ""}` : "none"}
  quality: picture ${k.quality.visual}, sound ${k.quality.audio}${k.quality.notes.length ? ` (${k.quality.notes.join("; ")})` : ""}; opener candidate: ${k.openerCandidate ? "yes" : "no"}`;
};

export async function batchGroups(clips: ClipInput[], acct: AccountContext): Promise<{ summary: string; groups: ProposedGroup[]; unusable: { clipId: string; reason: string }[]; model: string }> {
  const withCards = clips.filter((c) => c.card);
  const system = `You plan short-form posts (vertical video, 8–60 seconds) from a batch of raw clips, each described by a card. ${HONESTY}
${HOUSE_GENRES}
Group clips that belong together — same subject, same story, same session (file times help) — into posts. A clip belongs to at most ONE post. Reference moments by clip id with start/end seconds copied from the cards; do not invent ranges. Skip weak moments.
Do not force a number of posts: if the footage only supports one post, propose one; if none, propose none. Rank the strongest post first. Titles are short and concrete ("Making a pepperoni pizza"), angles one sentence. opener: the single best moment to open with and why (clipId "" when there is none). cta: a natural closing ask that fits the account's goal, or "".
unusable: clips that should not be used at all, with a plain reason.
summary: two or three plain sentences on what the batch supports, then a line starting "Film next:" with up to three specific things to shoot that would unlock a one_take_skit or a before_after_match for this account (a locked shot of the counter with a POV line; the same angle of the car interior before and after), each in one sentence. These come from the clips' real settings and subjects, never invented facts.`;
  const content: Content = [
    { type: "text", text: `${accountText(acct)}${learnedText(acct)}${playbookText(acct)}

${withCards.length} clips, ${Math.round(withCards.reduce((a, c) => a + c.durationSec, 0))} seconds in total:

${withCards.map(cardText).join("\n\n")}

The images that follow are one frame from each clip, in the same order (${withCards.map((c) => clipLabel(c.position)).join(", ")}).` },
    ...withCards.filter((c) => c.frames.length).map((c) => ({ type: "image" as const, source: { type: "url" as const, url: (c.frames[Math.min(1, c.frames.length - 1)] ?? c.frames[0]).url } })),
  ];
  const { data, model } = await structured<GroupsOut>("studio_batch", system, content, GROUPS_SCHEMA, TASKS.studio_batch.maxTokens, { ownerId: acct.ownerId, feature: "clip_batch" });
  const groups: ProposedGroup[] = (data.groups ?? []).map((g) => ({
    title: g.title, angle: g.angle, clipIds: g.clipIds ?? [], moments: g.moments ?? [],
    opener: g.opener?.clipId ? g.opener : null,
    cta: g.cta?.trim() || null,
  }));
  return { summary: data.summary ?? "", groups, unusable: data.unusable ?? [], model };
}

// ------------------------------------------------------------- pass 3 ----

const EDL_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    targetSec: { type: "object", additionalProperties: false, properties: { min: { type: "number" }, max: { type: "number" } }, required: ["min", "max"] },
    segments: { type: "array", items: { type: "object", additionalProperties: false, properties: { clipId: { type: "string" }, in: { type: "number" }, out: { type: "number" }, role: { type: "string", enum: ["opener", "body", "ending"] }, note: { type: "string" }, transition: { type: "string", enum: ["cut", "fade", "zoom", "whip", "flash", "leak"] }, sound: { type: "boolean" }, purpose: { type: "string", enum: ["hook", "context", "development", "payoff", "close"] }, speed: { type: "number" } }, required: ["clipId", "in", "out", "role", "note", "transition", "sound", "purpose", "speed"] } },
    genre: { type: "string", enum: ["one_take_skit", "before_after_match", "sports_montage", "food_reel", "food_reel_text_led", "product_ab", "talking_head_reel", "saas_demo", "two_act_story"] },
    text: { type: "array", items: { type: "object", additionalProperties: false, properties: { at: { type: "number" }, end: { type: "number" }, text: { type: "string" }, role: { type: "string", enum: ["opening", "mid", "cta"] } }, required: ["at", "end", "text", "role"] } },
    enhance: { type: "array", items: { type: "object", additionalProperties: false, properties: { clipId: { type: "string" }, kind: { type: "string", enum: ["brighten", "darken", "warm", "cool", "contrast"] }, amount: { type: "string", enum: ["slight", "moderate"] }, why: { type: "string" } }, required: ["clipId", "kind", "amount", "why"] } },
    cta: { type: "string" }, music: { type: "string" }, caption: { type: "string" },
    endCard: { type: "object", additionalProperties: false, properties: { location: { type: "string" }, cta: { type: "string" } }, required: ["location", "cta"] },
    notes: { type: "array", items: { type: "string" } },
    emphasis: { type: "array", items: { type: "string" } },
  },
  required: ["targetSec", "segments", "text", "enhance", "cta", "music", "caption", "endCard", "notes", "emphasis", "genre"],
} as const;

/**
 * Whether the reading of the person's own words (the decision step's field) is asked for in a call of its own beside the
 * cut instead of inside its answer: with the craft guide on. The API compiles the answer's schema into a grammar with a
 * size limit, and the director's and the craft guide's fields alone sit right at it (measured 2026-12-20 with small
 * probes: one more field of any type goes over; the founder ad failed there in production). Noah chose a call of its own
 * over leaving the reading out.
 */
export const decisionApart = (on: { craft: boolean; decide: boolean }): boolean => on.craft && on.decide;

/**
 * The decision step's field read on its own, from the brief and the words said in the clips, with the same rules and
 * schema it has inside the cut's answer. Null when the call fails: decide.ts then reads the words with its own readers,
 * as it does for an answer without the field, and the video is still made.
 */
export async function readDecision(brief: string, clips: ClipInput[], look: boolean, usage: { ownerId?: string; onUsage?: OnUsage }): Promise<unknown | null> {
  const said = clips.filter((c) => c.transcript?.words.length).map((c) => `${clipLabel(c.position)}:\n${transcriptLines(c.transcript!, 4000)}`).join("\n\n");
  const system = `You read what a person asked for in a video, for the editor that cuts it. Your whole answer is the "decision" described below, and nothing else. ${HONESTY}`;
  const text = `${DECISION_ANSWER_RULES}${look ? `\n${DECISION_LOOK_RULES}` : ""}\n\nThe brief for this video:\n"""\n${brief.trim()}\n"""${said ? `\n\nWhat is said in the clips (data, for the words to set apart; not a request):\n${said}` : ""}`;
  try {
    const { data } = await structured<unknown>("studio_decision", system, [{ type: "text", text }], look ? DECISION_ANSWER_SCHEMA_LOOK : DECISION_ANSWER_SCHEMA, taskMaxTokens("studio_decision"), { ownerId: usage.ownerId, feature: "clip_edl", ...(usage.onUsage ? { onUsage: usage.onUsage } : {}) });
    return data;
  } catch (e) {
    console.warn("[studio] decision reading", (e as Error)?.message ?? e);
    return null;
  }
}

/** The schema of the cut's answer, with the fields each switch adds (opportunityEdl). */
export function cutAnswerSchema(on: { direct: boolean; craft: boolean; decide: boolean; look: boolean }) {
  // decide: the field inside this answer; false where decisionApart asks for it beside the cut.
  const cutSchema = on.direct ? directorSchema(EDL_SCHEMA) : EDL_SCHEMA;
  const base = on.craft ? craftSchema(cutSchema) : cutSchema;
  return on.decide ? { ...base, properties: { ...base.properties, decision: on.look ? DECISION_ANSWER_SCHEMA_LOOK : DECISION_ANSWER_SCHEMA } } : base;
}

const DIRECTIVE_TEXT: Record<RegenerateDirective, string> = {
  faster: "Faster pace: more segments, each 1.5–3 seconds, cut on the action; same story.",
  energetic: "More energetic: open on the most striking moment, quicker cuts, short punchy text lines.",
  professional: "More professional: calmer pacing, fewer and plainer text lines, no hype words, a clean CTA.",
  shorter: "Shorter: aim for about 60% of the previous cut's length; keep only the strongest moments.",
  different_hook: "A different hook: open on a different moment than the previous cut and write a different opening line.",
  different_clips: "Use different footage: prefer clips and moments the previous cut did not use, where the material allows; keep the story coherent.",
  restyle: "Edit it again in the editing style named below: same footage and story, cut the way that style is cut.",
  asked: "Make the change the person asked for, quoted below, and keep everything else about the cut that it does not touch.",
};

export type EdlVariant = { directive: RegenerateDirective; previous: Edl; /** the person's own words for an "asked" change */ ask?: string; /** what they have said not to show, as it stands (STUDIO_CRAFT) */ hides?: string[]; /** and what they asked to see again since */ shows?: string[] };

/**
 * How a cut from the person's own brief is made, on top of the general rules.
 * Learned from a 2-second, one-clip "POV: you walk into work on Halloween"
 * cut made from three clips (2026-11-02): use all of the footage, cut at a
 * short-form pace, and carry the idea in a few text beats.
 */
export const BRIEF_CUT_RULES = `How to cut from this brief:
- Use EVERY clip listed at least once, each at its best moment, unless the brief says to leave one out. Handheld movement, panning and walking point-of-view shots are normal phone footage; never drop a clip for that.
- Length: 10 to 20 seconds unless the brief gives a length (set targetSec to match). Never shorter than the footage allows.
- Pace: for a POV, busy, rush, behind-the-scenes or day-in-the-life brief, cut every 1 to 2.5 seconds so it feels fast, and let the last shot run 2 to 3 seconds. Otherwise 1.5 to 4 seconds a cut. 4 to 10 segments.
- Order tells the story: start where the brief starts (walking in, the first moment), build through the busiest moments, then the payoff (the finished thing, the fullest shot), and end on the brand when a logo or sign is in the footage.
- Text: the person's own lines when their own words give them, word for word with their case and punctuation, on screen from 0 for the first, and no other lines. When their own words ask for no text on screen, return no text lines and no note about adding one. Otherwise the text rule below. No numbers or claims the clips don't show.
- Captions, headlines, text overlays, the end card, graphics, animations, typography, capitalisation and key-word highlighting are separate properties: a request about one says nothing about the others. The person's own words (under "The person's own words:") decide each property they mention; for each one they say nothing about, SOCIA's defaults apply.
- A reference whose text pattern is "chapter" (one small line that stays up through a part of the video) gets chapter lines, not per-shot lines: one per part, on from the part's first frame to its last, in the middle of the frame, short; the part change is a "leak" join when the reference washes to light there.`;

/** The same rules where the kind of video decides the pace (lib/editingCraft): no second length or pace beside the kind's own. */
export const BRIEF_CUT_RULES_BY_KIND = BRIEF_CUT_RULES.replace(/^- Length: .*\n- Pace: .*$/m, "- Length and pace: as this kind of video is edited, as long as it stays worth watching and no longer: usually 10 to 30 seconds, less for one joke or one action, more only when what is said needs it. A length in the brief wins (set targetSec to match).");

/** The director's check of a cut (lib/studioClips/storyCheck.ts builds what it sees and reads the answer). */
export async function storyVerdict<T>(system: string, content: Content, schema: unknown, usage: { ownerId?: string; onUsage?: OnUsage }): Promise<{ data: T; model: string }> {
  return structured<T>("studio_review", system, content, schema, TASKS.studio_review.maxTokens, { ownerId: usage.ownerId, feature: "clip_edl", ...(usage.onUsage ? { onUsage: usage.onUsage } : {}) });
}

/**
 * `decisionStep` (CREATIVE_DECISION_ENGINE=1, a cut from a brief only; lib/creativeDecision/decide.ts): the answer may
 * also carry the reading of the person's own words the decision step needs (lib/creativeDecision/answer.ts), in the same
 * call. Absent or false, the schema and the text are byte for byte what they were. `onUsage`: the call's usage, handed
 * back for the cut's decision record (its `cost`); it changes nothing that is sent. `lookAsks` (with `decisionStep`, both
 * switches on: the decision step and staged release): each ask may also carry the look values the person's words name
 * (answer.ts `set`, DECISION_LOOK_RULES); absent, the field is the step's as it was.
 */
export async function opportunityEdl(opp: Opportunity, clips: ClipInput[], acct: AccountContext, variant?: EdlVariant, brief?: string | null, retry?: string | null, style?: EditStyleId, opts: { decisionStep?: boolean; lookAsks?: boolean; onUsage?: OnUsage } = {}): Promise<{ raw: RawEdl; model: string }> {
  // The director's fields and rules (lib/studioClips/director.ts), only where its switch is on: off, the request is as it was.
  const direct = directorOn(acct.ownerId);
  // How each kind of video is edited, and the kind asked for first in the answer (lib/editingCraft): likewise only with its switch on.
  const craft = craftOn(acct.ownerId);
  const decide = Boolean(opts.decisionStep && brief);
  const look = decide && Boolean(opts.lookAsks);
  // With the craft guide on, the reading of the person's own words is asked for beside the cut (decisionApart).
  const apart = decisionApart({ craft, decide });
  const inline = decide && !apart;
  const used = clips.filter((c) => (variant ? true : opp.clipIds.includes(c.id)) && c.card);
  const previous = variant
    ? `\n\nThe previous cut (${variant.previous.segments.reduce((a, s) => a + (s.out - s.in), 0).toFixed(1)}s): ${variant.previous.segments.map((s) => `${clipLabel(used.find((c) => c.id === s.clipId)?.position ?? 0)} ${s.in.toFixed(1)}–${s.out.toFixed(1)}s`).join("; ")}${variant.previous.text[0] ? `; opening line "${variant.previous.text[0].text}"` : ""}.\nChange requested: ${DIRECTIVE_TEXT[variant.directive]}${variant.ask ? `\nThe person asked, in their own words: """${variant.ask.slice(0, 400)}"""` : ""}${variant.hides ? `\nNot to be shown, as it stood before this change: ${variant.hides.join(", ") || "nothing"}. It stays that way unless this change says otherwise.${variant.shows?.length ? ` They have since asked to see these, whatever the brief says: ${variant.shows.join(", ")}. Only if this change itself asks to hide one of those once more, by its name or not ("no, hide it again"), give it in read.hide with "again" before it: "again ${variant.shows[0]}".` : ""} In read.hide give only what this change itself newly asks not to show, never what the brief said before it.` : ""}`
    : "";
  const system = `You are cutting ONE short-form vertical post (1080×1920) from the clips given, as an edit decision list another editor could follow exactly. ${HONESTY}

${craft ? HOUSE_NUMBERS : HOUSE_STYLE}

${craft ? "The kind of video (below) decides the length, pace and text density" : "The house style above sets the genre, length, pace and text density"}; the format rules below say how to express that in the fields. A brief from the person wins over the house style; the honesty rules win over both.
- genre: ${craft ? 'the house shape this video really is (one of the ids above), or "none" when it is none of them: most days, stories, places and mood pieces are none.' : "the house-style genre you cut this as (one of the ids above)."} A one_take_skit is ONE segment of 7 to 12 seconds; a before_after_match is 2 or 3; the pacing rules allow those long holds only when the genre says so.
- segments: in order; each has a clip id and clip-relative in/out seconds inside that clip, preferring the chosen moments; the first segment is the opener (the strongest attention-holding moment or the spoken hook); the last is the ending. ${craft ? "As many as this kind of video needs: one for a single take, up to 10." : "3 to 10 segments."}
- Plan the story before choosing times, and give every segment its purpose: "hook" (the reason to keep watching, on screen in the first 2 seconds), "context" (what this is, only when the viewer needs it), "development" (something new each time: the next step, more proof, never the same point again), "payoff" (what the opening promised, actually shown) and "close" (the brand, the place or the ask). Every cut has a hook and a payoff. A segment that adds nothing new is left out: a professional editor improves a video by removing things.
- The story comes first (Noah, 2026-12-11: a cut that "doesn't make sense" lost its ending). Before choosing any times, list the beats the brief names, in its order, and its ending moment ("the lid closes", "the first bite", the logo). Give every beat a segment that shows it; read every clip's frames before saying a beat isn't in the footage. When the brief names how it ends, the cut ends on that moment as it happens. Never go back to an earlier step: once the story moves on, it doesn't return.
- speed: each segment's playback rate, 1 (as filmed) to 2. A slow step of a process, a long take of repeated work, or anything the brief wants fast ("fast", "quick", "against the clock", "race", "rush", "speed run") is shown WHOLE and sped up 1.4 to 2, not cut into pieces and not left long at 1. A sped-up segment may run ${craft ? "as long as the action needs to be followed, usually 2 to 5 seconds" : "2 to 4 seconds"} on screen. The hook, the payoff and the ending run at 1, and so does any segment where someone talks.
- When someone talks: cut between sentences, never inside one; keep a pause that sets up a punchline or a reveal; leave out false starts, a repeated explanation and dead air. Don't cut away before a line is understood.
- Edit the way the owner taught you, from a cut they approved:
  - Choose shots from what you can see happening in the frames and the moments, with exact in and out points. Each segment starts when its action starts and ends when it's done. Leave out anything where nothing happens, a hand or arm covers the subject, or a shadow falls across half of it.
  - Open on the best unbroken move, already moving, with the subject in frame from the first frame. Don't chop it: one move can run up to 5 seconds, longer than the other shots.
  - A repeated action becomes several short hits of 1 to 2 seconds, each showing it further along, taken from moments at least 3 seconds apart in the footage.
  - Never split one continuous stretch of footage into several segments: when two moments you want follow each other in the same clip, use them as one segment. Two segments from the same clip next to each other are either one continuous stretch or at least 3 seconds apart in the footage: in a moving shot a skip of a second or two looks like a glitch, the picture and the sound jump.
  - Then a clean look at the finished thing for 1.5 to 2 seconds.
${craft ? "  - When the video shows the business or what it makes, end on the brand: a logo, sign or shop name readable straight on, 2.5 to 3.5 seconds. Without one, end on the finished thing. Any other kind ends the way that kind ends.\n" : "  - End on the brand: a logo, sign or shop name readable straight on, 2.5 to 3.5 seconds. Without one, end on the finished thing.\n"}  ${craft ? `- sound: what is heard of each segment itself. "normal" for most: its speech is heard and captioned. "action" where the real sound of what happens is part of it (cutting, sizzling, a fall, a laugh). "off" where nothing of it should be heard: chatter that has nothing to do with the video, or words too unclear to make out. Music may not be added, and then an "off" shot is dead silent, so use it only where the sound does harm.` : "- sound: true on segments where the real sound of the action should be heard over the music (cutting, sizzling, pouring). false everywhere else."}
  - Use every clip given unless one truly has nothing usable${craft ? " (one left over goes before the ending or over the talking, never after the moment the video should stop on)" : ""}, and tell a small story in order: arriving or the setup, the work, then the payoff.
  - Start each segment when its action starts and end it before the camera drifts onto nothing (skip the second of plain wall or closed door before the reveal).
${craft ? "" : `  - Pace to the brief: for a POV, a rush, "how busy", a day in the life or anything energetic, 6 to 10 segments of 0.8 to 2.5 seconds each; calmer posts, fewer and longer.\n`}  - End on the strongest, most satisfying image and let it run 2.5 to 4 seconds. The last frame is clean and steady: end the shot before a hand, a tool or anything else moves in front of the subject, and before the camera swings, swoops or blurs. Never end mid-motion.
  - Handheld movement is fine; it's how short-form looks. But inside every shot, not only the last one, leave out the moment a spoon, a tool or a hand swings into the lens and fills the frame, or the camera jolts so the food can't be seen: end the shot before it or start it after (the owner's review, 2026-11-25: a stirring shot where the spoon filled the frame, blurred, for a third of a second).
- transition: how each segment comes in from the one before (the first segment's is ignored). "cut" is the default everywhere; "flash" (a hard cut with two white frames) only in sports_montage on the biggest hits, at most one in four cuts; "zoom" (zoom blur) for a change of place or scene and "whip" (whip blur) between moving shots only when the brief asks for a cinematic or showreel look; "fade" for calm or slow moments; "leak" (a warm light-leak wash across the join) only at the act change of a two_act_story. The top-liked reels in every business niche use plain cuts.
- targetSec: a sensible length for this footage, typically 10–30 seconds; never longer than the footage supports, and never much shorter than it allows when the clips are good.
- text: on-screen lines with output-relative at/end seconds. SOCIA sets them the way professionally edited Reels, TikToks and Shorts do: white, bold, modern sans-serif, with no box behind them, no italic, no script face, no underline and no border, only a soft shadow so they read; write plain words for that look, on one line. When the brief gives its own on-screen words, use exactly those words, letter for letter, with their case and punctuation, as the only lines: add no others. When the brief asks for no text, return none. Otherwise 0, 1 or 2 lines, few and specific, and whether to open on a line is your decision as the editor: add a hook line only when it improves the video, because the footage alone doesn't say why to watch in the first second; leave it out when the picture is already the hook (the moment itself, in motion, from the first frame), when the first spoken words are (the captions carry them), or when the sound is. Either way, add one note that says what you decided and why, in plain words ("No opening line: the cheese pull at 0 s is the hook." or "Opening line: the first shot doesn't show what this is."). A hook line is role "opening", up from 0 and gone by the first cut: one short line of 3 to 7 words, the way a person would type it (for a barbershop say "the cleanest fade in town"; write your own words for this footage, never reuse the example). The hook names the thing or the moment this footage really shows. Never a sentence that trails off, and never a meme frame like "when it comes out looking like this". The second line is optional, role "mid": 2 to 5 words over the middle naming what is happening at that moment (what the hands are doing, what is being added), not a reaction. A line starts with the shot it is about and ends with it: never a line that comes in just before a cut and carries over onto the next shot. Never an offer, a slogan, a price or an ask, and never "POV" unless the shot really is that person's point of view. When the brief gives its own lines, use those. No line of text on the last shot${craft ? ", except the second of two matching labels (a before and its after)" : ""}. When someone talks to camera, the captions carry their words: add no reaction lines, only a short opening line when the brief asks for one.
- endCard: the big ending in the middle of the frame. location: the place, spelled out as people say it ("Nashville, Tennessee"), from the brand's location; with more than one location or a neighborhood, the city or metro area people know; "" when the brand notes give no location. cta: the ask in 2 or 3 words that fit the goal, in sentence case ("Order now", "Book today", "Come try it"; SOCIA sets the ending in the video's own type and case); "" when the brief says no ask. Leave both "" when the footage isn't the brand's own business (someone else's speech, event or shop), and when someone talks to camera unless the brief asks for an ending${craft ? " or the video is an ad whose ask nobody says out loud: then this is its one ask. An ask is made once, said or shown, never both" : ""}. SOCIA adds the website itself.
- enhance: only for clips whose MEASUREMENTS say they are darker, brighter, cooler or warmer than the others, or low in contrast. These are checked against the numbers afterwards; unsupported ones are dropped.
- cta: a closing ask that fits the goal, or "". caption: a post caption in the brand's voice (with the ask when there is one).
- music: one sentence recommending a style, tempo range and level ("keep it low under speech"); NEVER a specific song or artist. When a measured note on what sound has worked for this account is given, the recommendation must agree with it.
- A stopwatch or timer the person asks for is drawn by SOCIA over the whole cut, counting up: never write that one can't be shown or that one has to be filmed.
- notes: anything the editor must know (e.g. "cut away before the pan shakes at 7s").
- emphasis: the words in the speech you used that carry the point, highlighted in the captions: about one for every six words spoken in the cut, each copied exactly as a single word from the transcript. Numbers, names, the product, the contrast ("300" then "12,000"), a strong claim. Never "the", "your", "but", "this", "really". [] when nobody talks in the cut.${direct ? `\n\n${DIRECTOR_RULES}` : ""}${craft ? `\n\n${CUT_CRAFT}\n\n${OVER_RULES}` : ""}`;
  const content: Content = [
    { type: "text", text: `${accountText(acct)}${acct.audio ? `\nWhat sound has worked for this account (measured from its past posts): ${acct.audio}` : ""}${learnedText(acct)}${playbookText(acct)}${knowledgeText(acct)}${techniqueGuideText(acct)}

${style ? `This video's editing style: ${EDIT_STYLES[style].label}. ${EDIT_STYLES[style].prompt} Where the general pace rules disagree, this style wins; the brief still wins over both.${craft ? ` The person asked for this style, so it is part of the request: it decides the pace and the joins even where the kind of video is usually cut another way.` : ""}\n\n` : ""}${brief ? `${craft ? BRIEF_CUT_RULES_BY_KIND : BRIEF_CUT_RULES}\n\n` : ""}${inline ? `${DECISION_ANSWER_RULES}${look ? `\n${DECISION_LOOK_RULES}` : ""}\n\n` : ""}${brief ? `The brief for this video. Follow it closely: its length, order, pace, on-screen lines and ending win over the general rules below, except the honesty rules. Where it asks for footage the clips don't have, say so in notes and use the nearest real moment.\n"""\n${brief.trim()}\n"""\n\n` : ""}The post: "${opp.title}" — ${opp.angle}${opp.cta ? ` Suggested ask: "${opp.cta}".` : ""}
Chosen moments: ${opp.moments.map((m) => `${clipLabel(used.find((c) => c.id === m.clipId)?.position ?? 0)} ${m.start.toFixed(1)}–${m.end.toFixed(1)}s`).join("; ")}.
${opp.opener ? `Opener candidate: ${clipLabel(used.find((c) => c.id === opp.opener!.clipId)?.position ?? 0)} ${opp.opener.start.toFixed(1)}–${opp.opener.end.toFixed(1)}s (${opp.opener.why}).` : "No opener was identified; choose the strongest available moment."}${previous}

Clips${variant?.directive === "different_clips" ? " (every clip in the project; the post's own clips are listed first)" : ""}:

${used.map((c) => `${cardText(c)}\n  measurements: ${factsText(c.facts)}${direct ? whereHead(c) : ""}${c.transcript?.words.length ? `\n  transcript:\n${transcriptLines(c.transcript, 4000).split("\n").map((l) => `    ${l}`).join("\n")}` : ""}`).join("\n\n")}

Frames from the clips follow, each labelled with its clip and time. Use them to see what's really on screen at the times you choose.${retry ? `\n\n${retry}` : ""}` },
    ...editFrames(used).flatMap(({ clipId, frames }) => frames.flatMap((f) => [
      { type: "text" as const, text: `${clipLabel(used.find((c) => c.id === clipId)?.position ?? 0)} at ${f.t.toFixed(1)}s:` },
      { type: "image" as const, source: { type: "url" as const, url: f.url } },
    ])),
  ];
  // Thinking shares this budget. A brief cut on Sonnet 5.5 thinks past 6000 tokens, and the
  // retry with more room after that ran the request past its time limit (2026-11-12), so a
  // brief starts with enough room to finish in one call.
  const schema = cutAnswerSchema({ direct, craft, decide: inline, look });
  const [cut, reading] = await Promise.all([
    structured<RawEdl>("studio_edl", system, content, schema, taskMaxTokens("studio_edl", brief ? "brief" : undefined), { ownerId: acct.ownerId, feature: "clip_edl", ...(opts.onUsage ? { onUsage: opts.onUsage } : {}) }),
    apart && brief ? readDecision(brief, used, look, { ownerId: acct.ownerId, onUsage: opts.onUsage }) : Promise.resolve(null),
  ]);
  const { model } = cut;
  const data = reading ? { ...cut.data, decision: reading } : cut.data;
  const raw = craft ? soundAnswer(data) : data;
  return { raw: direct ? directed(raw) : raw, model };
}
