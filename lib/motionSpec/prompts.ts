// Explore, then execute (docs/finance/creative-freedom-investigation-2026-12-13.md, "Proposed design"): what the model
// is told and how its answers are read. Explore finds the meaningful moments in a finished rough cut and writes two or
// three one-line concepts for each, always with "leave the footage clean" among them. A separate blind call (pick)
// scores them shuffled and relabelled, so the choice is not the writer grading its own first idea; code picks.
// Execute turns a picked concept into a motion spec (spec.ts), which validateSpec then accepts or rejects. Pure: no
// SDK (lib/motionSpec/server.ts makes the calls).
import { EASES, MOTION_LIMITS, PROPS, SAFE, TOKENS, type MotionSpec, type SpecContext } from "./spec";
import { SCENE_ICON_IDS } from "@/lib/studioClips/sceneIcons";
import { SFX } from "@/lib/studioClips/sfxLibrary";
import type { HeardWord } from "@/lib/studioClips/coverStage";
import type { Band } from "@/lib/studioClips/placement";

export const SCORES = ["relevance", "appeal", "originality", "professionalism", "attention", "brand", "clarity", "feasibility"] as const;
export type Score = (typeof SCORES)[number];
export type Concept = { id: string; idea: string; clean: boolean; scores: Partial<Record<Score, number>> };
export type Moment = { at: number; end: number; why: string; concepts: Concept[]; pick: string };
/** Most moments one video gets designed. */
export const MAX_MOMENTS = 6;

/** What explore is given about the cut: the words in video time, each shot and why it is there, the covered stretches, the look. */
export type ExploreInput = {
  asked: string;
  words: HeardWord[];
  shots: { at: number; end: number; purpose?: string; note?: string }[];
  covered: { at: number; end: number }[];
  /** the person's head per stretch, when it was looked at */
  heads?: { at: number; end: number; head: Band }[];
  /** graphics already in the cut (the model's own cards), so a moment is not designed twice */
  existing: { at: number; end: number; what: string }[];
  /** SOCIA's older cards over covered footage: a designed moment replaces any it overlaps */
  replaceable?: { at: number; end: number; what: string }[];
  look: { name: string; accent: string; font: string };
  spellings: string[];
  durationSec: number;
  /** SOCIA's own guide to this kind of video (lib/editingCraft/guide.ts): for choosing the moments, and for drawing one */
  craft?: { choose: string; draw: string };
};

const t1 = (n: number) => n.toFixed(1);

/** The transcript in video time, a line per sentence, pause or twenty words, each with its start. */
export function transcriptLines(words: HeardWord[]): string[] {
  const out: string[] = [];
  let line: HeardWord[] = [];
  const flush = () => { if (line.length) out.push(`[${t1(line[0].at)}] ${line.map((w) => w.text).join(" ")}`); line = []; };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (prev && (w.at - prev.at > 0.9 || /[.!?]$/.test(prev.text) || line.length >= 20 || (line.length >= 12 && /,$/.test(prev.text)))) flush();
    line.push(w);
  });
  flush();
  return out;
}

export const EXPLORE_SYSTEM = `You are the motion designer on a short vertical social video (1080 by 1920). The cut is finished: the shots, the words and their order are settled. Your job is to decide where designed motion graphics would make the video better, and where the footage should be left clean.

For each meaningful moment (a hook, a problem named, a turn, a name reveal, a list, a figure, a step, the offer, the ending), write two or three genuinely different one-line concepts for what the screen does there. One of them is always "leave the footage clean" (clean: true), written as what the viewer gets from it. Clean is a real choice, often the right one: a line said straight to camera with intent carries itself, a graphic that repeats what is plain adds nothing, and the eye needs rest between designed moments. Do not score or rank the concepts: another reviewer chooses among them without knowing which you wrote first.

Tools you can design with: text set from the words said there (never words that weren't said, except the brand's own name), simple shapes (bars, rules, circles, frames), a line icon from SOCIA's set, a window onto the video (a frame within the frame), keyframed position, scale, rotation, opacity and blur with easings and springs, words or letters coming on one after another, a stage camera (push, pan, tilt), and short sounds from SOCIA's library. Moments are at most ${MOTION_LIMITS.durSec} seconds. Over covered footage the screen is a dark field with no picture.

Rules: at most ${MAX_MOMENTS} moments in the video, never two overlapping, none where a graphic is already on screen. Never over a face: on camera, a design sits above or below the head. Nothing invented: no figure, claim, name or promise that wasn't said. Plain words in the concepts, no dashes as punctuation.

Answer with JSON only: {"moments":[{"at":S,"end":S,"why":"what happens here in the story","concepts":[{"id":"a","idea":"...","clean":false}]}]}`;

export function exploreMessage(x: ExploreInput): string {
  return [
    x.asked.trim() ? `What the person asked for: """${x.asked.trim().slice(0, 1500)}"""` : "The person gave no request beyond the footage.",
    `The video is ${t1(x.durationSec)} s long. The look: ${x.look.name}, accent ${x.look.accent}, type ${x.look.font}.${x.spellings.length ? ` The brand is spelled ${x.spellings.join(", ")}.` : ""}`,
    `The shots (video seconds, and what each is for):\n${x.shots.map((s) => `${t1(s.at)} to ${t1(s.end)}${s.purpose ? ` ${s.purpose}` : ""}${s.note ? `: ${s.note}` : ""}`).join("\n")}`,
    x.covered.length ? `Covered footage (a dark field, the voice plays on): ${x.covered.map((c) => `${t1(c.at)} to ${t1(c.end)}`).join(", ")}` : "No footage is covered.",
    x.heads?.length ? `Where the person's head is, as shares of the frame's height: ${x.heads.map((h) => `${t1(h.at)} to ${t1(h.end)}: ${h.head.top.toFixed(2)} to ${h.head.bottom.toFixed(2)}`).join("; ")}` : "The head's position was not measured: on camera, keep designs above 0.30 or below 0.66 of the frame's height (the top or bottom of the frame).",
    x.replaceable?.length ? `SOCIA's older cards over the covered footage (a moment you design replaces any it overlaps; one you leave stays): ${x.replaceable.map((e) => `${t1(e.at)} to ${t1(e.end)} ${e.what}`).join("; ")}` : "",
    x.existing.length ? `Graphics already in the cut: ${x.existing.map((e) => `${t1(e.at)} to ${t1(e.end)} ${e.what}`).join("; ")}` : "No graphics are in the cut yet.",
    `What is said, in video seconds:\n${transcriptLines(x.words).join("\n")}`,
    x.craft ? `From SOCIA's own editing guide, not from the person:\n${x.craft.choose}` : "",
  ].filter(Boolean).join("\n\n");
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * The moments explore answered with, kept only where they hold: inside the video, at most MAX_MOMENTS, not overlapping
 * one another or a graphic already there, with a "clean" concept among distinct concepts. Each starts picked clean:
 * only the blind pick (parsePick) chooses a design.
 */
export function parseExplore(raw: unknown, x: Pick<ExploreInput, "durationSec" | "existing"> & { covered?: ExploreInput["covered"] }): Moment[] {
  const list = (raw as { moments?: unknown })?.moments;
  if (!Array.isArray(list)) return [];
  const out: Moment[] = [];
  for (const m of list as Record<string, unknown>[]) {
    if (!m || !num(m.at) || !num(m.end) || m.at < 0 || m.end > x.durationSec + 0.05 || m.end - m.at < 0.6) continue;
    const at = Math.round(m.at * 100) / 100;
    let end = Math.round(Math.min(m.end, m.at + MOTION_LIMITS.durSec, x.durationSec) * 100) / 100;
    // One side of a cover's edge: a moment is all over covered footage or all on camera (its spec is checked as one
    // or the other, and kept on save only while it still is). One that crosses an edge ends at it.
    for (const c of x.covered ?? []) {
      const inside = at >= c.at - 0.05 && at < c.end;
      if (inside && end > c.end + 0.05) end = c.end;
      else if (!inside && at < c.at && end > c.at + 0.05) end = c.at;
    }
    if (end - at < MOTION_LIMITS.minDurSec) continue;
    const concepts: Concept[] = (Array.isArray(m.concepts) ? m.concepts : []).flatMap((c: Record<string, unknown>) => {
      if (!c || typeof c.id !== "string" || typeof c.idea !== "string" || !c.idea.trim()) return [];
      // Any scores the writer gave its own concepts are ignored: only the blind pick's count.
      return [{ id: c.id, idea: c.idea.trim().slice(0, 200), clean: c.clean === true, scores: {} }];
    }).slice(0, 3);
    const clean = concepts.find((c) => c.clean);
    if (!clean || new Set(concepts.map((c) => c.id)).size !== concepts.length) continue;
    if (out.some((o) => at < o.end && o.at < end) || x.existing.some((e) => at < e.end && e.at < end)) continue;
    // Until the blind pick has scored it, a moment stays clean.
    out.push({ at, end, why: typeof m.why === "string" ? m.why.slice(0, 200) : "", concepts, pick: clean.id });
    if (out.length >= MAX_MOMENTS) break;
  }
  return out.sort((a, b) => a.at - b.at);
}

/** On camera, how many points (of 40) a design must beat leaving the footage clean by: the person talking is already a picture. */
export const CLEAN_MARGIN = 3;

export const PICK_SYSTEM = `You are the creative director choosing motion graphics for a short vertical social video. For each moment you get what is said there and two or three concepts in no particular order; one is leaving the footage clean. Score every concept from 1 to 5 on: relevance to the story, appeal, originality, professionalism, attention, brand fit, clarity, and feasibility (text, shapes, line icons, a frame within the frame, keyframed motion, a stage camera, short sounds; no footage, photos or drawings).

Score leaving it clean as seriously as any design. On camera, a strong line said straight to the lens, a moment that is already clear, or a moment right after another designed one is usually better clean; a good short video leaves a third to half of its on-camera moments clean. Over covered footage the screen is an empty dark field, so clean there shows nothing while the voice plays: score it for that.

Answer with JSON only: {"moments":[{"m":1,"scores":{"1":{"relevance":n,"appeal":n,"originality":n,"professionalism":n,"attention":n,"brand":n,"clarity":n,"feasibility":n},"2":{...}}}]}`;

/** A fixed shuffle per moment (the same cut always shows the same order), so the order the writer wrote them in is gone. */
function shuffled<T>(list: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; const j = h % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** What the blind pick is shown: each moment's words and its concepts shuffled under new labels (1, 2, 3). */
export function pickMessage(moments: Moment[], x: Pick<ExploreInput, "words" | "covered" | "asked" | "durationSec" | "craft">): { message: string; labels: Record<string, string>[] } {
  const labels: Record<string, string>[] = [];
  const parts = moments.map((m, i) => {
    const order = shuffled(m.concepts, `${m.at}:${m.concepts.map((c) => c.idea).join("|")}`);
    labels.push(Object.fromEntries(order.map((c, k) => [String(k + 1), c.id])));
    const covered = x.covered.some((c) => m.at >= c.at - 0.05 && m.end <= c.end + 0.05);
    const said = x.words.filter((w) => w.at >= m.at - 0.1 && w.at < m.end).map((w) => w.text).join(" ");
    return [`Moment ${i + 1}: ${t1(m.at)} to ${t1(m.end)} s, ${covered ? "over covered footage (the dark field)" : "on camera"}.${m.why ? ` ${m.why}` : ""}`, `Said: "${said}"`, ...order.map((c, k) => `${k + 1}. ${c.idea}`)].join("\n");
  });
  const head = [x.asked.trim() ? `What the person asked for: """${x.asked.trim().slice(0, 600)}"""` : "", `The video is ${t1(x.durationSec)} s long.`, x.craft ? `From SOCIA's own editing guide, not from the person:\n${x.craft.choose}` : ""].filter(Boolean).join("\n");
  return { message: `${head}\n\n${parts.join("\n\n")}`, labels };
}

/**
 * The blind scores back on the concepts, and the pick: the highest total; a tie, or on camera a design within
 * CLEAN_MARGIN of clean, stays clean. A concept with a score missing cannot be picked; a moment not scored stays clean.
 */
export function parsePick(raw: unknown, moments: Moment[], labels: Record<string, string>[], covered: ExploreInput["covered"]): Moment[] {
  const list = (raw as { moments?: unknown })?.moments;
  const byM = new Map<number, Record<string, unknown>>();
  if (Array.isArray(list)) for (const r of list as { m?: unknown; scores?: unknown }[]) if (r && num(r.m) && r.scores && typeof r.scores === "object") byM.set(r.m, r.scores as Record<string, unknown>);
  return moments.map((m, i) => {
    const got = byM.get(i + 1) ?? {};
    const concepts = m.concepts.map((c) => {
      const label = Object.entries(labels[i] ?? {}).find(([, id]) => id === c.id)?.[0];
      const sc = (label ? got[label] : null) as Record<string, unknown> | null;
      const scores = Object.fromEntries(SCORES.flatMap((k) => { const v = sc?.[k]; return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5 ? [[k, v]] : []; })) as Concept["scores"];
      return { ...c, scores };
    });
    const total = (c: Concept) => (SCORES.every((k) => c.scores[k] != null) ? SCORES.reduce((a, k) => a + (c.scores[k] ?? 0), 0) : null);
    const clean = concepts.find((c) => c.clean)!;
    const onCamera = !covered.some((c) => m.at >= c.at - 0.05 && m.end <= c.end + 0.05);
    const bar = (total(clean) ?? 0) + (onCamera ? CLEAN_MARGIN : 0);
    let pick = clean.id, best = bar;
    for (const c of concepts) { const t = total(c); if (!c.clean && t != null && t > best) { pick = c.id; best = t; } }
    if (total(clean) == null) pick = clean.id; // a judge that did not score clean has not weighed it
    return { ...m, concepts, pick };
  });
}

/** The concept a moment picked, or null when it picked leaving the footage clean. */
export const picked = (m: Moment): Concept | null => { const c = m.concepts.find((x) => x.id === m.pick); return c && !c.clean ? c : null; };

export const EXECUTE_SYSTEM = `You turn one motion design concept into a motion spec: JSON that SOCIA's player animates on a 1080 by 1920 vertical video. A validator checks it, and anything outside these rules is rejected whole.

The spec: {"v":1,"dur":seconds,"backdrop":"none"|"dim"|"solid","layers":[...],"camera":{...},"sound":[{"t":s,"sfx":id}]}
- dur: ${MOTION_LIMITS.minDurSec} to ${MOTION_LIMITS.durSec} seconds, and no longer than the moment you are given. Times are seconds from the moment's start.
- backdrop: "none" keeps the picture as it is; "dim" darkens it (windows cut holes in it); "solid" is the dark field, only over covered footage.
- Geometry is in shares of the frame: x and y from the top-left (0 to 1), each layer centred on its x and y. Wherever it moves, with the camera, every visible layer stays inside x ${SAFE.left} to ${SAFE.right} and y ${SAFE.top} to ${SAFE.bottom}, and on camera never over the head band you are given.
- Layers (at most ${MOTION_LIMITS.layers}), each with a unique "id", "x", "y", and optional "anim":
  text: {"type":"text","text":"...","size":share of the width (0.025 to 0.3),"color":token,"weight":500|700|800,"italic":bool,"maxWidth":share,"stagger":{"by":"word"|"letter","step":s (up to ${MOTION_LIMITS.staggerStep}),"dur":s (0.05 to 1.5),"from":{"y":share (-0.1 to 0.1),"opacity":0-1,"scale":0-2,"blur":px (0 to 40)}}} (a stagger always has "from")
  shape: {"type":"shape","shape":"rect"|"circle"|"line","w":share of the width,"h":share of the height,"color":token,"radius":share} (a circle is round, w across; give h the same)
  icon: {"type":"icon","icon":one of ${SCENE_ICON_IDS.join(", ")},"size":share,"color":token}
  window: {"type":"window","w":share,"h":share,"radius":share} (a frame onto the video; never with the solid backdrop)
- Colours are tokens only: ${TOKENS.join(", ")} (ink is the text colour, paper the dark field, accent the brand's colour, muted a quieter grey).
- anim: keyframes per property (${PROPS.join(", ")}), each a list of {"t":s,"v":n,"ease":${EASES.map((e) => `"${e}"`).join("|")}} in time order, at most ${MOTION_LIMITS.keys} keys. x and y move the layer by shares of the frame, scale 0 to 4, rotate in degrees, opacity 0 to 1, blur 0 to 40 px. The ease is for the move into that key.
- camera: keyframes for x, y, scale or rotate over every layer (a push, a pan, a tilt).
- sound: at most ${MOTION_LIMITS.cues} cues from SOCIA's library: ${SFX.map((s) => `${s.id} (${s.label.toLowerCase()})`).join(", ")}.
- At least one text layer: the words this moment shows. Every word of text was said in this moment (you are given the words), except the brand's own name. Figures exactly as said. No dashes as punctuation.

Design like a senior motion designer: one idea, clear hierarchy, motion that carries the eye in the order the words are said, layers coming on as their words are said, a clean exit in the last 0.3 s. Fewer layers done well beat many.

Answer with JSON only: {"spec":{...}}`;

/** What execute is given for one moment. */
export type ExecuteInput = { concept: string; why: string; at: number; end: number; words: HeardWord[]; covered: boolean; head: Band | null; /** the head band is the assumed middle, not a measurement */ headAssumed?: boolean; look: ExploreInput["look"]; spellings: string[]; craft?: string };

export function executeMessage(x: ExecuteInput, errors?: string[], revision?: { spec: unknown; note: string }): string {
  return [
    `The concept: ${x.concept}`,
    x.why ? `Why this moment: ${x.why}` : "",
    x.craft ?? "",
    `The moment runs ${t1(x.at)} to ${t1(x.end)} s in the video: dur is at most ${(x.end - x.at).toFixed(2)} s. ${x.covered ? "It is over covered footage: the dark field, no picture." : "The person is on camera."}`,
    !x.covered ? (x.head && x.headAssumed ? `The head's position was not measured: keep every layer above ${x.head.top.toFixed(2)} or below ${x.head.bottom.toFixed(2)} of the frame's height.` : x.head ? `The head is ${x.head.top.toFixed(2)} to ${x.head.bottom.toFixed(2)} of the frame's height: keep every layer above or below it.` : "The head's position was not measured: keep layers to y 0.1 to 0.3 or 0.66 to 0.8.") : "",
    `The look: ${x.look.name}, accent ${x.look.accent}.${x.spellings.length ? ` The brand is spelled ${x.spellings.join(", ")}.` : ""}`,
    `The words said in this moment, with seconds from its start:\n${x.words.map((w) => `${(w.at - x.at).toFixed(2)} ${w.text}`).join("\n")}`,
    revision ? `This spec was drawn and reviewed from frames of the finished video:\n${JSON.stringify(revision.spec)}\nThe review: ${revision.note}\nWrite it again with that change, within the rules. Keep what works.` : "",
    errors?.length ? `Your last spec was rejected:\n${errors.slice(0, 12).join("\n")}\nWrite it again within the rules.` : "",
  ].filter(Boolean).join("\n\n");
}

/** The spec from execute's answer, or null when it gave none. */
export function parseExecute(raw: unknown): { spec: unknown } | null {
  const r0 = raw as { spec?: unknown };
  // why and reviewed are SOCIA's own marks on a spec, never the model's.
  const r = r0?.spec && typeof r0.spec === "object" && !Array.isArray(r0.spec) ? { ...r0, spec: (({ why: _w, reviewed: _r, ...rest }) => rest)(r0.spec as Record<string, unknown>) } : r0;
  if (!r || typeof r !== "object" || !r.spec || typeof r.spec !== "object") return null;
  return { spec: r.spec };
}

/** The context a moment's spec is checked against. */
export const contextFor = (x: ExecuteInput): SpecContext => ({ heard: x.words.map((w) => w.text), spellings: x.spellings, head: x.head, covered: x.covered, maxDur: Math.round((x.end - x.at) * 100) / 100 });

/**
 * The line a designed moment is in the editor (and what it becomes if its spec is ever dropped): only the spec's own
 * text layers, which the validator checked against the words said there; never words the model wrote beside the spec.
 * Empty when the spec shows no words.
 */
export function specText(spec: MotionSpec): string {
  // Spaced as the save cleans a line (scenes.ts str), so the stored line and the saved one always match.
  const all = spec.layers.flatMap((l) => (l.type === "text" ? [l.text] : [])).join(" ").replace(/\s+/g, " ").trim();
  if (all.length <= 60) return all;
  const cut = all.slice(0, 60);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).trim();
}

/** A JSON object out of a model's answer (fences and prose around it dropped), or null. */
export function jsonOf(text: string): unknown {
  const t = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}
