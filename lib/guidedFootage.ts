// Guided Creation, footage against its shots (Noah's final sprint, 2026-12-12): feedback on a clip for the shot it was
// filmed for, and where a batch of uploads goes. Read only from what SOCIA already has for a clip: the facts measured
// in the browser on upload (length, size, light, sound) and, when the clip was understood before, its clip card (what
// it shows). Nothing here analyses footage or calls a model. Never blocks: feedback is advice, the person decides. Pure.
import type { ClipCard, ClipFacts } from "@/lib/studioClips/types";
import { contentWords } from "@/lib/shotDetail";
import { planFromGuided, type CreativePlan } from "@/lib/studioClips/creativePlan";
import type { PlanBeat } from "@/lib/schema";
import { addTake } from "@/lib/guidedCreation";
import { analysisCharged, type WatchableClip } from "@/lib/studioClips/analysisCharge";
import { clipWords } from "@/lib/studioClips/speechTrust";
import type { TranscriptWord } from "@/lib/transcribe/types";

export type FootageClip = {
  id: string;
  name: string;
  durationSec: number | null;
  width?: number | null;
  height?: number | null;
  facts?: ClipFacts | null;
  card?: ClipCard | null;
  /** the words heard in it, when the same footage was transcribed before (reused on upload, free); only the words
   * SOCIA trusts are used (lib/studioClips/speechTrust.ts clipWords), so noise read as words never places a clip */
  transcript?: { words: TranscriptWord[]; languageConfidence?: number | null } | null;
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
    const fit = matchOf(shot, clip).content;
    out.push(fit > 0
      ? { tone: "good", text: `Shows: ${clip.card.subject}. That fits this shot.` }
      : { tone: "note", text: `Shows: ${clip.card.subject}. Check it is what this shot asks for.` });
  }
  return out;
}

/** The words SOCIA trusts were said in a clip (none when it has no transcript). */
const heardIn = (clip: FootageClip) => (clip.transcript ? clipWords(clip.transcript, clip.facts?.audio) : []);

/**
 * How many content words a shot and a clip share: what the clip shows (its card) against what the shot films, and
 * what is heard in it (its transcript) against what the shot says; with neither, its file name. Pure.
 */
export function matchScore(shot: FootageShot, clip: FootageClip): number {
  const m = matchOf(shot, clip);
  return m.content || m.name;
}

/** The two ways a clip can match a shot: by what SOCIA knows it shows or says, and by its file name. Pure. */
function matchOf(shot: FootageShot, clip: FootageClip): { content: number; name: number } {
  const share = (a: Set<string>, b: Set<string>) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };
  const want = contentWords(`${shot.label ?? ""} ${shot.show}`);
  const c = clip.card;
  const words = heardIn(clip);
  const heard = words.length ? contentWords(words.map((w) => w.text).join(" ")) : null;
  const content = (c ? share(contentWords(`${c.subject} ${c.action} ${c.setting} ${c.tags.join(" ")}`), want) : 0) + (heard && shot.say ? share(heard, contentWords(shot.say)) : 0);
  return { content, name: share(contentWords(clip.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ")), want) };
}

export type Placement = { shot: number; clip: string; by: "content" | "name" | "order" };

/**
 * Where a batch of new clips goes: each to the open shot (no footage, not skipped) it matches best, by what the clip
 * shows when SOCIA knows it, else by its file name; clips that match nothing fill the remaining open shots in the
 * order the person chose them. Deterministic: the same clips and shots always give the same placement. Pure.
 */
export function placeClips(shots: FootageShot[], open: boolean[], clips: FootageClip[]): Placement[] {
  const free = new Set(shots.map((_, k) => k).filter((k) => open[k]));
  const out: Placement[] = [];
  const left: FootageClip[] = [];
  // Best match first across all pairs, ties to the earlier shot then the earlier clip.
  // What a clip shows or says counts before its name: a name match only ranks among clips SOCIA knows nothing better of.
  const pairs = clips.flatMap((c, ci) => shots.map((s, k) => { const m = free.has(k) ? matchOf(s, c) : { content: 0, name: 0 }; return { ci, k, by: (m.content ? "content" : "name") as Placement["by"], score: m.content * 100 + m.name }; })).filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.k - b.k || a.ci - b.ci);
  const used = new Set<number>();
  for (const p of pairs) {
    if (used.has(p.ci) || !free.has(p.k)) continue;
    used.add(p.ci); free.delete(p.k);
    out.push({ shot: p.k, clip: clips[p.ci].id, by: p.by });
  }
  clips.forEach((c, ci) => { if (!used.has(ci)) left.push(c); });
  // The rest in the order the person chose them (a file's date is when it was saved, not filmed, so it isn't used).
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

/**
 * Upload all: new clips placed on the shots still waiting for footage. A shot that has a chosen take or was skipped is
 * never touched (the person's choice stands), however often this runs. Returns the new beats and where each clip went. Pure.
 */
export function placeIntoBeats(beats: PlanBeat[], added: FootageClip[]): { beats: PlanBeat[]; placed: Placement[] } {
  const open = beats.map((x) => !x.takes?.chosen && !x.takes?.skipped);
  const placed = placeClips(beats.map((x) => ({ from: x.from, to: x.to, show: x.show, say: x.say, label: x.label })), open, added);
  const at = new Map(placed.map((p) => [p.shot, p.clip]));
  return { beats: beats.map((x, k) => (at.has(k) ? { ...x, takes: addTake(x.takes ?? null, at.get(k)!) } : x)), placed };
}

/** What Upload all says it did: how each clip was placed, honestly, and that the person checks. Pure. */
export function placedNoteOf(placed: Placement[], added: number): string {
  if (!placed.length) return "No shot is waiting for footage. Your new clips are in your footage, for any shot.";
  const n = (by: Placement["by"]) => placed.filter((p) => p.by === by).length;
  const parts = [
    n("content") ? `${n("content")} by what SOCIA knows ${n("content") === 1 ? "it shows or says" : "they show or say"}` : "",
    n("name") ? `${n("name")} by ${n("name") === 1 ? "its name" : "their names"}` : "",
    n("order") ? `${n("order")} in the order you chose ${n("order") === 1 ? "it" : "them"}` : "",
  ].filter(Boolean);
  const rest = added - placed.length;
  return `Placed ${placed.length} ${placed.length === 1 ? "clip" : "clips"}: ${parts.join(", ")}. Check each shot and change any.${rest > 0 ? ` ${rest} more ${rest === 1 ? "is" : "are"} in your footage, for any shot.` : ""}`;
}

/**
 * Match by what's in them: whether SOCIA must watch any of these clips first (the footage analysis the editor also
 * uses, priced before it runs and counted per run). Clips it already understood, here or in an earlier upload of the
 * same footage, need nothing. Pure.
 */
export const needsWatching = (clips: WatchableClip[]): boolean => analysisCharged(clips);

/**
 * Before matching by content: shots that Upload all filled just now by name or order, and that still hold only that
 * clip as their choice, open again (the person hasn't touched them); every other shot, chosen or skipped by the
 * person, stays exactly as it is. The freed clips are returned to be placed again by what is in them. Pure.
 */
export function reopenGuesses(beats: PlanBeat[], guesses: { shot: number; clip: string }[]): { beats: PlanBeat[]; freed: string[] } {
  const freed: string[] = [];
  const out = beats.map((x, k) => {
    const g = guesses.find((p) => p.shot === k);
    const t = x.takes;
    if (!g || !t || t.skipped || t.chosen !== g.clip || t.clips.length !== 1 || t.clips[0] !== g.clip) return x;
    freed.push(g.clip);
    const { takes: _t, ...rest } = x;
    return rest as PlanBeat;
  });
  return { beats: out, freed };
}
