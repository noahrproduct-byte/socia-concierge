// Guided Creation, footage against its shots (Noah's final sprint, 2026-12-12): feedback on a clip for the shot it was
// filmed for, and where a batch of uploads goes. Read only from what SOCIA already has for a clip: the facts measured
// in the browser on upload (length, size, light, sound) and, when the clip was understood before, its clip card (what
// it shows). Nothing here analyses footage or calls a model. Never blocks: feedback is advice, the person decides. Pure.
import type { ClipCard, ClipFacts } from "@/lib/studioClips/types";
import { contentWords } from "@/lib/shotDetail";
import { planFromGuided, type CreativePlan } from "@/lib/studioClips/creativePlan";
import type { PlanBeat } from "@/lib/schema";

export type FootageClip = {
  id: string;
  name: string;
  durationSec: number | null;
  width?: number | null;
  height?: number | null;
  facts?: ClipFacts | null;
  card?: ClipCard | null;
};
export type FootageShot = { from: number; to: number; show: string; say?: string; label?: string };

export type FeedbackLine = { tone: "good" | "note"; text: string };

const round1 = (n: number) => Math.round(n * 10) / 10;

/** What SOCIA can say about a clip for its shot, from what it measured. Lines are short and plain; empty when it knows nothing. */
export function clipFeedback(clip: FootageClip, shot: FootageShot): FeedbackLine[] {
  const out: FeedbackLine[] = [];
  const need = Math.max(1, shot.to - shot.from);
  const len = clip.durationSec;
  if (len != null && len > 0) {
    if (len + 0.05 < need) out.push({ tone: "note", text: `${round1(len)} s long; this shot needs about ${round1(need)} s. Film a little longer, or it will be held or cut short.` });
    else out.push({ tone: "good", text: `${round1(len)} s long, enough for the ${round1(need)} s this shot needs.` });
  }
  if (clip.width && clip.height) {
    if (clip.width > clip.height * 1.05) out.push({ tone: "note", text: "Filmed sideways (landscape): the sides will be cropped for a vertical video." });
  }
  const v = clip.facts?.visual;
  if (v) {
    if (v.brightness === "dark") out.push({ tone: "note", text: "Looks dark. More light, or facing a window, will help." });
    else if (v.brightness === "bright" || v.clippedHighlights) out.push({ tone: "note", text: "Some parts are very bright and may lose detail." });
    if (v.contrast === "low") out.push({ tone: "note", text: "Looks flat (low contrast)." });
  }
  const a = clip.facts?.audio;
  if (shot.say?.trim()) {
    if (a && (!a.hasAudio || a.level === "silent")) out.push({ tone: "note", text: "No sound recorded, and this shot has a line to say. Add a voiceover in the editor, or film it again." });
    else if (a?.level === "quiet") out.push({ tone: "note", text: "The sound is quiet for a line that is said here. Film closer to the phone." });
    else if (clip.card?.speech && !clip.card.speech.present) out.push({ tone: "note", text: "Nobody speaks in this clip, and this shot has a line to say." });
  }
  // What it shows: only when the clip was understood before (its card), never guessed from the file.
  if (clip.card?.subject) {
    const fit = matchScore(shot, clip);
    out.push(fit > 0
      ? { tone: "good", text: `Shows: ${clip.card.subject}. That fits this shot.` }
      : { tone: "note", text: `Shows: ${clip.card.subject}. Check it is what this shot asks for.` });
  }
  return out;
}

/** How many content words a shot and a clip share: the clip card's words when it has one, else its file name. Pure. */
export function matchScore(shot: FootageShot, clip: FootageClip): number {
  const want = contentWords(`${shot.label ?? ""} ${shot.show}`);
  const c = clip.card;
  const have = contentWords(c ? `${c.subject} ${c.action} ${c.setting} ${c.tags.join(" ")}` : clip.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " "));
  let n = 0;
  for (const w of have) if (want.has(w)) n++;
  return n;
}

export type Placement = { shot: number; clip: string; by: "content" | "name" | "order" };

/**
 * Where a batch of new clips goes: each to the open shot (no footage, not skipped) it matches best, by what the clip
 * shows when SOCIA knows it, else by its file name; clips that match nothing fill the remaining open shots in the
 * order they were given (the order the person chose the files). Deterministic: the same clips and shots always give the same placement. Pure.
 */
export function placeClips(shots: FootageShot[], open: boolean[], clips: FootageClip[]): Placement[] {
  const free = new Set(shots.map((_, k) => k).filter((k) => open[k]));
  const out: Placement[] = [];
  const left: FootageClip[] = [];
  // Best match first across all pairs, ties to the earlier shot then the earlier clip.
  const pairs = clips.flatMap((c, ci) => shots.map((s, k) => ({ ci, k, score: free.has(k) ? matchScore(s, c) : 0 }))).filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.k - b.k || a.ci - b.ci);
  const used = new Set<number>();
  for (const p of pairs) {
    if (used.has(p.ci) || !free.has(p.k)) continue;
    used.add(p.ci); free.delete(p.k);
    out.push({ shot: p.k, clip: clips[p.ci].id, by: clips[p.ci].card ? "content" : "name" });
  }
  clips.forEach((c, ci) => { if (!used.has(ci)) left.push(c); });
  const order = [...free].sort((a, b) => a - b);
  left.forEach((c, i) => { if (order[i] != null) out.push({ shot: order[i], clip: c.id, by: "order" }); });
  return out.sort((a, b) => a.shot - b.shot);
}

/**
 * The plan kept on the video Build My Video makes (lib/studioClips/creativePlan.ts, the editor's shape): the full
 * workspace plan when there is one and its shots line up with the post's, else the storyboard alone; each beat with
 * the take chosen for it, or skipped. The person's own idea is never in it (it travels as their words). Pure.
 */
export function planWithTakes(base: CreativePlan | null | undefined, beats: PlanBeat[], opts: { title?: string; direction?: string; editing?: string; ids?: { planId: string | null; postId: string | null } }): CreativePlan | null {
  const take = (k: number) => ({ clipId: beats[k]?.takes?.chosen ?? null, ...(beats[k]?.takes?.skipped && !beats[k]?.takes?.chosen ? { skipped: true as const } : {}) });
  // The workspace plan is used only when its shots are the post's shots: same count and the same times (the post keeps
  // them rounded to whole seconds). Otherwise the storyboard alone, so a take never lands on another shot.
  const lined = base && base.beats.length === beats.length && base.beats.every((b, k) => Math.round(b.from) === Math.round(beats[k].from) && Math.round(b.to) === Math.round(beats[k].to));
  const plan = lined
    ? { ...base!, beats: base!.beats.map((b, k) => ({ ...b, label: beats[k].label || b.label, ...take(k) })) }
    : planFromGuided(beats, { title: opts.title, direction: opts.direction, editing: opts.editing });
  return plan ? { ...plan, ...(opts.ids ? { ids: opts.ids } : {}) } : null;
}
