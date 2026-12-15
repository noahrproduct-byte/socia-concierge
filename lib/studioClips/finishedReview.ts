// The finished-video review and the Creative Review (Noah's brief 2026-12-12, sections 6, 7, 20, 21 and 23).
//
// The other checks each look at one layer: the story check (storyCheck.ts) the shots against the request, the
// request check (requestCheck.ts) each ask, the cut check (cutCheck.ts) the joins, and renderCheck.ts the exported
// file (black frames, freezes, silence, clipping). This one looks at the layers together, as the viewer gets them:
// the words on screen against the speech and each other, the sound mix against who is talking, and the footage
// against what a stronger video needs. Two kinds of result, kept apart:
//   technical  measured, deterministic: captions with no speech under them, a line running past the end, two
//              lines on top of each other, loud music over speech, a pile of sound effects. Each has a fix SOCIA
//              makes itself, once (repairCut), and the affected part is checked again.
//   creative   advice from what SOCIA saw in the clips: a darker clip, noisy speech, a stronger opening moment
//              left unused, no ending shot. Never applied on its own; shown to the person in the Creative Review,
//              each specific to a clip and a moment, never generic, and every one optional.
// No model call: it reads the cut and the clip cards SOCIA already made. Pure, unit-tested.

import { trustedWords } from "./speechTrust";
import { sfxClips } from "./audioOps";
import { sfxOf } from "./sfxLibrary";
import { hideTerms, respell, spelled, uncoveredShown, unusableSpans, withCovers } from "./oneClip";
import { storedAskedOf } from "./briefParts";
import { boxUnreadable, readableBox } from "./captionContrast";
import { asksCleanLook, asksKeepAll, bareCovers, cameraMoments, cleanLook, commentWord, coverBeats, endsOnComment, keepEveryWord, lookDrift, stageCaptions, uncarried, withCommentEnding, wordsCut } from "./keepWords";
import { askedSeconds } from "./profiles";
import { MAX_BEATS, sceneSpans } from "./scenes";
import { linesClearOfGraphics } from "./captionClear";
import { resolveTheme } from "./themes/apply";
import { asksMonochrome, colourParts, monochrome, monochromeNote } from "./palette";
import { outputSpans } from "./outputTime";
import { timeline } from "./timeline";
import { setClip, removeClip, moveClip } from "./audioMix";
import { clipLabel, type ClipCard, type Edl, type TranscriptWord } from "./types";

export type ReviewClip = {
  id: string; position: number; durationSec: number;
  words: TranscriptWord[] | null;
  card?: ClipCard | null;
  /** measured at upload */
  brightness?: "dark" | "ok" | "bright" | null;
};

export type Finding = { id: string; area: "captions" | "text" | "audio" | "picture"; text: string; at?: number; /** the line or sound the fix changes */ target?: string };
export type TipKind = "light" | "sound" | "opening" | "ending" | "shot" | "speech";
/** One piece of creative advice. `optional`: the video is fine without it; `recommended`: a clear gain. */
export type Tip = { id: string; kind: TipKind; level: "optional" | "recommended"; text: string; filming?: string; clipId?: string; at?: number; /** what to ask Tell SOCIA, when the editor can do something about it */ ask?: string };
export type CreativeReview = { made: string[]; tips: Tip[]; checks: Finding[] };

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const overlap = (a: { at: number; end: number }, b: { at: number; end: number }) => Math.min(a.end, b.end) - Math.max(a.at, b.at);

/** Where each cut plays (output seconds) and which clip it is. */
function placed(edl: Edl) {
  const spans = outputSpans(edl);
  return edl.segments.map((s, i) => ({ s, i, start: spans[i].start, end: spans[i].end }));
}

/** Seconds of trusted speech inside the cut's shots. */
function spokenSec(edl: Edl, byId: Map<string, ReviewClip>): number {
  let ms = 0;
  for (const s of edl.segments) for (const w of trustedWords(byId.get(s.clipId)?.words ?? [])) ms += Math.max(0, Math.min(w.endMs, s.out * 1000) - Math.max(w.startMs, s.in * 1000));
  return ms / 1000;
}

const lineSlot = (t: Edl["text"][number]) => t.slot ?? (t.role === "opening" ? "top" : t.role === "cta" ? "bottom" : "middle");

/** A sound effect this close to an event is on it; this far, it is moved onto it. */
const SFX_ON = 0.08, SFX_SNAP = 0.45;
/** A line that starts while a soft transition is still moving, and when that transition has settled. */
function lineInJoin(edl: Edl, at: number): number | null {
  const j = outputSpans(edl).slice(1).find((x) => x.overlapIn > 0 && at > x.start + 0.02 && at < x.start + x.overlapIn - 0.02);
  return j ? j.start + j.overlapIn : null;
}
/** Where something happens on screen: every join and every text line coming in (output seconds). A line that will
 *  itself be moved (it starts inside a soft transition) is no moment to snap a sound to. */
function eventTimes(edl: Edl): number[] {
  return [...outputSpans(edl).slice(1).map((j) => j.start), ...edl.text.filter((t) => t.text.trim() && lineInJoin(edl, t.at) == null).map((t) => t.at)];
}
/** When a sound effect is heard: a whoosh starts early so its loudest part lands on the moment (sfxLibrary lead). */
const hitOf = (c: { at: number; src: { kind: string; id?: string } }) => c.at + (c.src.kind === "sfx" && c.src.id ? sfxOf(c.src.id as Parameters<typeof sfxOf>[0]).lead : 0);

/** The technical findings: each one measured, each with a fix repairCut can make. */
export function technicalFindings(edl: Edl, clips: ReviewClip[]): Finding[] {
  const byId = new Map(clips.map((c) => [c.id, c]));
  // The real length: soft joins overlap, so the sum of the shots is longer than the video.
  const total = edl.segments.length ? timeline(edl).durationSec : 0;
  const out: Finding[] = [];
  const spoken = spokenSec(edl, byId);
  // Captions come from speech; with none trusted under the cut, they would be noise read as words.
  // A clip whose words were never read (null) is unknown, not silent: nothing is said until every shot has been read.
  const allRead = edl.segments.length > 0 && edl.segments.every((s) => Array.isArray(byId.get(s.clipId)?.words));
  if (edl.captions && !edl.captionsOff && allRead && spoken < 0.5) out.push({ id: "captions-no-speech", area: "captions", text: "Captions were on with no one talking in the cut" });
  if (boxUnreadable(edl)) out.push({ id: "caption-box-unreadable", area: "captions", text: "The spoken word's box was white like its text, so it showed as a blank box" });
  edl.text.forEach((t, i) => {
    if (t.end > total + 0.05) out.push({ id: `text-late-${t.id}`, target: t.id, area: "text", text: `Line ${i + 1} ran past the end of the video`, at: t.at });
    if (t.end - t.at < 0.6 && t.text.trim()) out.push({ id: `text-short-${t.id}`, target: t.id, area: "text", text: `Line ${i + 1} was on screen too briefly to read`, at: t.at });
  });
  const clear = linesUnderGraphics(edl, clips);
  edl.text.forEach((t, i) => { if (t.text.trim() && clear.get(t.id) !== "same") out.push({ id: `text-over-graphic-${t.id}`, target: t.id, area: "text", text: `Line ${i + 1} sat on top of a graphic or another line`, at: t.at }); });
  for (let i = 0; i < edl.text.length; i++) for (let j = i + 1; j < edl.text.length; j++) {
    const a = edl.text[i], b = edl.text[j];
    if (a.text.trim() && b.text.trim() && lineSlot(a) === lineSlot(b) && overlap(a, b) > 0.2) out.push({ id: `text-overlap-${a.id}-${b.id}`, target: b.id, area: "text", text: `Lines ${i + 1} and ${j + 1} sat on top of each other`, at: b.at });
  }
  // The voice should lead: music loud over a cut that is mostly talking, and not lowered under it.
  const share = total > 0 ? spoken / total : 0;
  if (edl.soundtrack && edl.soundtrack.musicVolume > 0.45 && share > 0.3 && !edl.soundtrack.duck) out.push({ id: "music-over-speech", area: "audio", text: `The music was at ${Math.round(edl.soundtrack.musicVolume * 100)}% over the talking` });
  // Sound effects: two of one sound almost together, or more than three in two seconds, read as noise.
  const sfx = sfxClips(edl.audioMix);
  for (let i = 1; i < sfx.length; i++) {
    const a = sfx[i - 1], b = sfx[i];
    if (a.src.kind === "sfx" && b.src.kind === "sfx" && a.src.id === b.src.id && b.at - a.at < 0.25) out.push({ id: `sfx-double-${b.id}`, target: b.id, area: "audio", text: `The same sound played twice at ${r1(b.at)}s`, at: b.at });
  }
  for (let i = 3; i < sfx.length; i++) if (sfx[i].at - sfx[i - 3].at < 2) { out.push({ id: `sfx-crowd-${sfx[i].id}`, area: "audio", text: `Four sound effects within two seconds around ${r1(sfx[i].at)}s`, at: sfx[i].at }); break; }
  // An effect loud over someone talking covers the words.
  for (const c of sfx) {
    if (c.volume <= 0.7 || c.src.kind !== "sfx" || c.src.id === "ticks") continue;
    const p = placed(edl).find((x) => c.at >= x.start && c.at < x.end);
    if (!p) continue;
    const t = p.s.in + (c.at - p.start) * (p.s.motion?.speed?.rate ?? 1);
    if (trustedWords(byId.get(p.s.clipId)?.words ?? []).some((w) => w.startMs / 1000 <= t + 0.3 && w.endMs / 1000 >= t - 0.1)) out.push({ id: `sfx-over-speech-${c.id}`, target: c.id, area: "audio", text: `A sound effect at ${r1(c.at)}s was loud over the talking`, at: c.at });
  }
  // SOCIA's own sound effects land on something: one just off a join or a line coming in (a beat late or early) is
  // heard as a mistake. Within SFX_SNAP of an event and not on it: moved onto it.
  const events = eventTimes(edl);
  for (const c of sfx) {
    if (c.by !== "socia") continue;
    const hit = hitOf(c);
    const near = events.reduce((b, e) => (Math.abs(e - hit) < Math.abs(b - hit) ? e : b), Infinity);
    const off = Math.abs(near - hit);
    // at: where the effect starts so it is heard on the moment.
    if (off > SFX_ON && off <= SFX_SNAP) out.push({ id: `sfx-off-event-${c.id}`, target: c.id, area: "audio", text: `A sound effect at ${r1(hit)}s was heard ${Math.round(off * 1000)} ms off the moment it marks`, at: r2(Math.max(0, near - (hit - c.at))) });
  }
  // Footage that must not be seen (the person asked not to show it, or nobody could use it; oneClip.ts) still shown
  // somewhere: each stretch said, and covered by the repair while the voice plays on.
  const asked = edl.brief ? storedAskedOf(edl.brief) : null;
  const spans = new Map(clips.map((c) => [c.id, unusableSpans(c.card, hideTerms(asked), c.words)] as const).filter(([, v]) => v.length));
  uncoveredShown(edl, spans).forEach((u, i) => out.push({ id: `footage-shown-${i + 1}`, area: "picture", text: `Footage ${u.why.startsWith("you asked") ? "you asked not to show" : "that can't be used"} plays from ${r1(u.at)}s to ${r1(u.end)}s`, at: u.at }));
  // The brand's own spelling, in the text and graphics added after the cut was made.
  if (edl.spellings?.length) {
    const sp = (t: string | undefined) => (t ? respell(t, edl.spellings!) !== t : false);
    if (edl.text.some((t) => sp(t.text)) || (edl.scenes ?? []).some((c) => sp(c.text) || sp(c.label) || (c.lines ?? []).some(sp) || (c.items ?? []).some((x) => sp(x.text)))) out.push({ id: "brand-spelling", area: "text", text: `The brand's name isn't spelled ${edl.spellings.join(", ")} everywhere` });
  }
  // What the person's words ask of the whole video (keepWords.ts): every word kept, a new beat over covered footage,
  // one clean look.
  const talking = clips.map((c) => ({ id: c.id, words: trustedWords(c.words ?? []), durationSec: c.durationSec }));
  if (asksKeepAll(asked)) {
    const n = wordsCut(edl, talking).reduce((a, m) => a + m.words.length, 0);
    if (n) out.push({ id: "words-cut", area: "audio", text: `${n} word${n === 1 ? "" : "s"} you asked to keep ${n === 1 ? "was" : "were"} cut` });
  }
  // Once the stage has been made, the captions carry a covered stretch where words are said (keepWords.ts uncarried);
  // a stretch with nothing said for a while, a cover with no stage at all, or no captions is still bare.
  const staged = (edl.scenes ?? []).some((c) => c.beat);
  (staged ? uncarried(edl, talking) : bareCovers(edl, talking)).forEach((g, i) => out.push({ id: `cover-bare-${i + 1}`, area: "picture", text: `Nothing new on screen over the covered footage from ${r1(g.at)}s to ${r1(g.end)}s`, at: g.at }));
  const ask = commentWord(asked, edl.spellings ?? []);
  if (ask && !endsOnComment(edl, ask)) out.push({ id: "comment-ending", area: "text", text: `You asked people to comment ${ask}, and the ending doesn't ask them to` });
  if (asksCleanLook(asked)) {
    const drift = lookDrift(edl, resolveTheme(edl)?.layout.outro === "lockup");
    if (drift.length) out.push({ id: "look-drift", area: "text", text: `The clean look you asked for has ${drift.join(" and ")}` });
  }
  // A black and white look drawn in a colour (founder ad rerun, 2026-12-14: yellow cards, counter and highlights).
  if (asksMonochrome(asked)) {
    if (colourParts(edl).length) out.push({ id: "look-colour", area: "text", text: "The black and white look you asked for has colour in it" });
  }
  // A line that comes in while a soft transition is still moving is hard to read: it waits for the join to settle,
  // when the line still fits before the video ends and doesn't land on another line in its place on screen.
  edl.text.forEach((t, i) => {
    const settled = t.text.trim() ? lineInJoin(edl, t.at) : null;
    if (settled == null) return;
    const at = r1(settled), end = Math.max(t.end, r1(at + 1.2));
    const clash = edl.text.some((o) => o.id !== t.id && lineSlot(o) === lineSlot(t) && o.at < end && o.end > at);
    if (end <= total && !clash) out.push({ id: `text-in-join-${t.id}`, target: t.id, area: "text", text: `Line ${i + 1} came in during a transition`, at });
  });
  return out;
}

/** One targeted fix per finding; the rest of the cut is left exactly as it was. Words the person asked to keep go back
 *  in first (it moves the shots), and the other fixes are made on that cut. */
export function repairCut(edl: Edl, clips: ReviewClip[], opts: RepairOpts = {}): { edl: Edl; fixed: string[]; left: Finding[] } {
  if (technicalFindings(edl, clips).some((f) => f.id === "words-cut")) {
    const asked = edl.brief ? storedAskedOf(edl.brief) : null;
    const kept = keepEveryWord(edl, clips.map((c) => ({ id: c.id, words: trustedWords(c.words ?? []), durationSec: c.durationSec })), askedSeconds(asked));
    if (kept) {
      const rest = repairRest(kept.edl, clips, opts);
      return { edl: rest.edl, fixed: [`every word you asked to keep is back in (${kept.restored} word${kept.restored === 1 ? "" : "s"}), only the pauses shortened${kept.longer ? `; ${kept.longer}` : ""}`, ...rest.fixed], left: rest.left };
    }
  }
  return repairRest(edl, clips, opts);
}

/**
 * What a caller lets the repair make beyond fixes. `moments`: designed moments on camera (keepWords.ts cameraMoments),
 * only where the face check runs on the result before anyone sees it (QuickEdit's make flow: /check, then lookAtCut and
 * placeClear), so a new card never sits on the face.
 */
export type RepairOpts = { moments?: boolean };

function repairRest(edl: Edl, clips: ReviewClip[], opts: RepairOpts = {}): { edl: Edl; fixed: string[]; left: Finding[] } {
  const findings = technicalFindings(edl, clips);
  // Designed moments on camera are made here without being a finding (below), so a cut with only those to make goes on.
  if (!findings.length && !(opts.moments && cameraMoments(edl, clips.map((c) => ({ id: c.id, words: trustedWords(c.words ?? []), durationSec: c.durationSec }))).length)) return { edl, fixed: [], left: [] };
  let out: Edl = { ...edl, text: [...edl.text] };
  const total = edl.segments.length ? timeline(edl).durationSec : 0;
  const fixed: string[] = [];
  // Every stretch of footage that must not be seen, covered at once (one cover over neighbouring stretches).
  if (findings.some((f) => f.id.startsWith("footage-shown-"))) {
    const asked = edl.brief ? storedAskedOf(edl.brief) : null;
    const spans = new Map(clips.map((c) => [c.id, unusableSpans(c.card, hideTerms(asked), c.words)] as const).filter(([, v]) => v.length));
    out = withCovers(out, spans);
    fixed.push("footage that shouldn't be seen is covered while the voice plays");
  }
  if (findings.some((f) => f.id === "brand-spelling") && out.spellings?.length) {
    out = spelled(out);
    fixed.push(`the brand's name spelled ${out.spellings!.join(", ")} in the text and graphics`);
  }
  if (findings.some((f) => f.id === "look-drift")) {
    const lockup = resolveTheme(out)?.layout.outro === "lockup";
    const drift = lookDrift(out, lockup);
    const wasBold = out.endCard?.look === "bold";
    out = cleanLook(out, lockup);
    const done = [drift.includes("a rubber stamp graphic") ? "the stamp is a plain line" : "", drift.includes("a script font") ? "the script font is a bold sans" : "", drift.includes("a script ending") || (out.endCard && !wasBold) ? "the ending is the bold one" : "", drift.includes("small text lines") ? "short lines are bold headlines" : ""].filter(Boolean);
    fixed.push(`held to the one clean look you asked for: ${done.join(", ")}`);
  }
  if (findings.some((f) => f.id === "look-colour")) {
    fixed.push(monochromeNote(out, colourParts(out)));
    out = monochrome(out);
  }
  for (const f of findings) {
    if (f.id === "captions-no-speech") { out = { ...out, captions: null }; fixed.push("captions off: no one talks in this video"); continue; }
    if (f.id === "caption-box-unreadable") { const r = readableBox(out); if (r) { out = r; fixed.push("captions: the spoken word's box is black, so the word can be read"); } continue; }
    if (f.id.startsWith("text-late-")) { const id = f.target; out.text = out.text.map((t) => { if (t.id !== id) return t; const at = Math.min(t.at, Math.max(0, r1(total - 0.6))); return { ...t, at, end: r1(total) }; }); fixed.push(`${f.text.toLowerCase().replace(/ ran past.*/, "")} now ends with the video`); continue; }
    if (f.id.startsWith("text-short-")) { const id = f.target; out.text = out.text.map((t) => (t.id === id ? { ...t, end: Math.min(r1(total), Math.max(t.end, r1(t.at + 1.2))) } : t)); fixed.push(`${f.text.toLowerCase().replace(/ was on screen.*/, "")} stays up long enough to read`); continue; }
    if (f.id.startsWith("text-overlap-")) {
      const id = f.target;
      const t = out.text.find((x) => x.id === id);
      if (!t) continue;
      const slots = ["top", "middle", "bottom"] as const;
      const busy = new Set(out.text.filter((x) => x.id !== id && overlap(x, t) > 0.2).map(lineSlot));
      const free = slots.find((sl) => !busy.has(sl));
      if (free) { out.text = out.text.map((x) => (x.id === id ? { ...x, slot: free } : x)); fixed.push(`${f.text.toLowerCase().replace(/ sat on top.*/, "")} no longer overlap`); }
      continue;
    }
    if (f.id === "music-over-speech" && out.soundtrack) { out = { ...out, soundtrack: { ...out.soundtrack, duck: true } }; fixed.push("music lowered while someone talks"); continue; }
    if (f.id.startsWith("sfx-double-") && out.audioMix && f.target) { out = { ...out, audioMix: removeClip(out.audioMix, f.target) }; fixed.push(f.text.toLowerCase().replace("played twice", "now plays once")); continue; }
    if (f.id.startsWith("sfx-off-event-") && out.audioMix && f.target && f.at != null) { out = { ...out, audioMix: moveClip(out.audioMix, f.target, f.at, total) }; fixed.push("sound effect moved so it is heard on its moment"); continue; }
    if (f.id.startsWith("text-in-join-") && f.target && f.at != null) { const id = f.target, at = f.at; out.text = out.text.map((t) => (t.id === id ? { ...t, at, end: Math.max(t.end, r1(at + 1.2)) } : t)); fixed.push(`${f.text.toLowerCase().replace(/ came in during.*/, "")} now comes in once the transition has settled`); continue; }
    // Only SOCIA's own effects are turned down; a level the person set stays theirs (the finding still says it).
    if (f.id.startsWith("sfx-over-speech-") && out.audioMix && f.target && out.audioMix.clips.find((c) => c.id === f.target)?.by === "socia") { out = { ...out, audioMix: setClip(out.audioMix, f.target, { volume: 0.45 }, total) }; fixed.push(`sound effect at ${r1(f.at ?? 0)}s turned down under the talking`); continue; }
  }
  // The comment the person asked for, as the ending: after the look is settled, so it is the bold card.
  if (findings.some((f) => f.id === "comment-ending")) {
    const ended = withCommentEnding(out, out.brief ? storedAskedOf(out.brief) : null, resolveTheme(out)?.layout.outro);
    if (ended) { out = ended; fixed.push(`the video ends on "${ended.endCard!.cta}"`); }
  }
  // Covered footage with nothing new on screen: the stage from the words said there (coverStage.ts), last, once
  // every line is where it ends up.
  if (findings.some((f) => f.id.startsWith("cover-bare-"))) {
    const have = (out.scenes ?? []).filter((c) => c.beat).length;
    const beats = coverBeats(out, clips.map((c) => ({ id: c.id, words: trustedWords(c.words ?? []), durationSec: c.durationSec }))).slice(0, Math.max(0, MAX_BEATS - have)).map((b, i) => ({ ...b, id: `beat-${have + i + 1}`, ...(out.spellings?.length ? { text: respell(b.text, out.spellings), ...(b.label ? { label: respell(b.label, out.spellings) } : {}), ...(b.items ? { items: b.items.map((x) => ({ ...x, text: respell(x.text, out.spellings!) })) } : {}) } : {}) }));
    if (beats.length) { out = { ...out, scenes: [...(out.scenes ?? []), ...beats] }; fixed.push(`${beats.length} graphic${beats.length === 1 ? "" : "s"} made from your words over the covered footage${out.captions ? ", with the captions carrying the rest" : ""}`); }
    // What the stage still leaves bare, the words said there fill, large in the middle of the frame.
    const staged = stageCaptions(out, clips.map((c) => ({ id: c.id, words: trustedWords(c.words ?? []), durationSec: c.durationSec })));
    if (staged) { out = staged; fixed.push("over the covered footage, the words said where no graphic fits are set large in the middle of the frame"); }
  }
  // Designed moments on camera (keepWords.ts cameraMoments), once the covered stretches are settled (they count as
  // taken there). Made, not a finding: a stretch the person leaves plain is never an open check. Where they sit on the
  // picture is the face check's job afterwards (placement.ts placeClear), so the note doesn't claim it.
  if (opts.moments) {
    const sp = out.spellings ?? [];
    const moments = cameraMoments(out, clips.map((c) => ({ id: c.id, words: trustedWords(c.words ?? []), durationSec: c.durationSec })))
      .map((b) => (sp.length ? { ...b, text: respell(b.text, sp), ...(b.label ? { label: respell(b.label, sp) } : {}), ...(b.items ? { items: b.items.map((x) => ({ ...x, text: respell(x.text, sp) })) } : {}) } : b));
    if (moments.length) { out = { ...out, scenes: [...(out.scenes ?? []), ...moments] }; fixed.push(`${moments.length} graphic${moments.length === 1 ? "" : "s"} on camera where a list, a figure or the name is said`); }
  }
  // Title lines clear of every graphic, last, once all of them are placed (founder ad, 2026-12-14): the graphic stays,
  // the line keeps the stretch no graphic is on, or goes.
  const clear = linesUnderGraphics(out, clips);
  const moved = out.text.filter((t) => t.text.trim() && clear.get(t.id) !== "same");
  if (moved.length) {
    const kept = new Map(linesClearOfGraphics(out.text, graphicSecs(out, clips), lineSlot).map((t) => [t.id, t]));
    out = { ...out, text: out.text.flatMap((t) => { const k = kept.get(t.id); return !k ? [] : k === t ? [t] : [{ ...k, at: Math.ceil(k.at * 100) / 100, end: Math.floor(k.end * 100) / 100 }]; }) };
    const gone = moved.filter((t) => !kept.has(t.id)).length, shorter = moved.length - gone;
    fixed.push([gone ? `${gone} text line${gone === 1 ? "" : "s"} that sat on top of a graphic or another line taken out` : "", shorter ? `${shorter} text line${shorter === 1 ? "" : "s"} shortened so ${shorter === 1 ? "it is" : "they are"} never on top of a graphic or another line` : ""].filter(Boolean).join(", and "));
  }
  // The affected parts are checked again: what is still there is said, never fixed in a loop.
  const after = technicalFindings(out, clips);
  return { edl: fixed.length ? out : edl, fixed, left: after };
}

/** Where the graphics are on screen, in output seconds (the same spans the renderer draws). */
function graphicSecs(edl: Edl, clips: ReviewClip[]): { at: number; end: number }[] {
  const fps = edl.fps;
  return sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), fps).map((sp) => ({ at: sp.from / fps, end: (sp.from + sp.durationInFrames) / fps }));
}

/** Each title line against the graphics: "same" when no graphic is on while it is, else "moved" (shortened or left out). */
function linesUnderGraphics(edl: Edl, clips: ReviewClip[]): Map<string, "same" | "moved"> {
  const kept = new Map(linesClearOfGraphics(edl.text, graphicSecs(edl, clips), lineSlot).map((t) => [t.id, t]));
  return new Map(edl.text.map((t) => [t.id, kept.get(t.id) === t ? "same" : "moved"] as const));
}

/** A grade that really lifted the picture, not one that only corrected a colour cast. */
const brightened = (g: { before: { luma: number }; after: { luma: number } } | undefined) => Boolean(g && g.after.luma > g.before.luma + 0.01);

const lightWord = (c: ClipCard | null | undefined, b: ReviewClip["brightness"]) => (c?.quality.visual === "dark" || b === "dark" ? "dark" : c?.quality.visual === "bright" || b === "bright" ? "bright" : c?.quality.visual === "low_contrast" ? "flat" : null);

/** Creative advice from what SOCIA saw in the clips the cut uses. Specific to a clip and a moment; never applied on its own. */
export function creativeTips(edl: Edl, clips: ReviewClip[]): Tip[] {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const shots = placed(edl);
  const used = new Set(edl.segments.map((s) => s.clipId));
  const tips: Tip[] = [];
  const seen = new Set<string>();
  for (const p of shots) {
    const c = byId.get(p.s.clipId);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    const subject = (c.card?.subject ?? "").trim();
    const light = lightWord(c.card, c.brightness);
    if (light === "dark") tips.push({ id: `light-${c.id}`, kind: "light", level: "recommended", clipId: c.id, at: p.start, text: `${clipLabel(c.position)} is darker than the rest${subject ? `, so ${subject} is harder to see` : ""}.${edl.finish && edl.finish.look !== "off" && brightened(edl.finish.grades[c.id]) ? " SOCIA brightened it where it could." : ""}`, filming: "Next time, film facing a window or a bright light, with the light behind the camera, not behind the subject." });
    else if (light === "bright") tips.push({ id: `light-${c.id}`, kind: "light", level: "optional", clipId: c.id, at: p.start, text: `${clipLabel(c.position)} is very bright and some detail is lost.`, filming: "Next time, step out of direct sun or tap the screen on the subject to set the exposure." });
    const talks = trustedWords(c.words ?? []).length > 0;
    if (talks && (c.card?.quality.audio === "noisy" || c.card?.quality.audio === "quiet")) tips.push({ id: `sound-${c.id}`, kind: "sound", level: "recommended", clipId: c.id, at: p.start, text: c.card.quality.audio === "noisy" ? `There is background noise while you talk in ${clipLabel(c.position)}.${edl.cleanSound ? " SOCIA reduced it where it could." : ""}` : `Your voice is quiet in ${clipLabel(c.position)}.${edl.finish?.sound && (edl.finish.sounds[c.id]?.gainDb ?? 0) > 0 ? " SOCIA raised it, which also raises the room sound." : ""}`, filming: "Next time, hold the phone closer while you talk, or record where it's quieter.", ...(c.card.quality.audio === "noisy" ? { ask: "Reduce the background noise under the talking." } : {}) });
  }
  // A stronger opening moment that the cut doesn't use.
  const first = shots[0];
  const firstClip = first ? byId.get(first.s.clipId) : undefined;
  const firstStrong = Boolean(firstClip?.card?.moments.some((m) => m.strength === "strong" && m.start < first!.s.out && m.end > first!.s.in));
  if (first && !firstStrong) {
    const better = clips.find((c) => c.card?.openerCandidate && c.card.moments.some((m) => m.strength === "strong" && !edl.segments.some((s) => s.clipId === c.id && s.in < m.end && s.out > m.start)));
    const m = better?.card?.moments.find((x) => x.strength === "strong");
    if (better && m) tips.push({ id: `opening-${better.id}-${m.start}`, kind: "opening", level: "optional", clipId: better.id, text: `${clipLabel(better.position)} at ${r1(m.start)} to ${r1(m.end)}s (${m.label}) could make a stronger opening than the current first shot.`, ask: `Open the video on ${clipLabel(better.position)} from ${r1(m.start)} to ${r1(m.end)}s (${m.label}).` });
  }
  // The payoff: a cut that ends on nothing worth waiting for.
  const last = shots.at(-1);
  const lastClip = last ? byId.get(last.s.clipId) : undefined;
  const endsStrong = Boolean(lastClip?.card?.moments.some((m) => m.strength !== "weak" && m.start < last!.s.out && m.end > last!.s.in));
  const hasEnding = Boolean(edl.endCard && (edl.endCard.cta || edl.endCard.location)) || edl.segments.some((s) => s.purpose === "payoff");
  if (last && lastClip?.card && !endsStrong && !hasEnding) {
    const what = (lastClip.card.subject || "the result").trim();
    tips.push({ id: `ending-${lastClip.id}`, kind: "ending", level: "recommended", clipId: lastClip.id, at: last.start, text: `The video ends without a clear finish. A three to five second close-up of ${what}, finished, would give it a stronger ending.`, filming: `Film ${what} up close, steady, for five seconds once it's done.` });
  }
  // Clips the person gave that SOCIA judged weak and left out are not criticised: only what is in the video is.
  void used;
  return tips.slice(0, 5);
}

/** What SOCIA did to the video, in plain words, from the cut itself (only what is really there). */
export function improvementsMade(edl: Edl, clips: ReviewClip[]): string[] {
  const made: string[] = [];
  const byId = new Map(clips.map((c) => [c.id, c]));
  const takes = new Set(edl.segments.map((s) => s.clipId)).size;
  if (clips.length > takes && takes > 0) made.push(`picked ${takes === 1 ? "one" : takes} of the ${clips.length} clips you gave`);
  const graded = Object.values(edl.finish?.grades ?? {}).filter((g) => g.reasons.length).length;
  if (edl.finish && edl.finish.look !== "off" && graded) made.push(`evened out the light and colour on ${graded === 1 ? "one clip" : `${graded} clips`}`);
  if (edl.finish?.pausesCut?.count) made.push(`cut ${edl.finish.pausesCut.count} long pause${edl.finish.pausesCut.count === 1 ? "" : "s"}`);
  if (edl.cleanSound && edl.segments.some((s) => trustedWords(byId.get(s.clipId)?.words ?? []).length)) made.push("reduced background noise under the talking");
  const fast = edl.segments.filter((s) => (s.motion?.speed?.rate ?? 1) > 1.05).length;
  if (fast) made.push(`sped up ${fast === 1 ? "one shot" : `${fast} shots`}`);
  const sfx = sfxClips(edl.audioMix).filter((c) => c.by === "socia").length;
  if (sfx) made.push(`added ${sfx === 1 ? "a sound effect" : `${sfx} sound effects`} timed to the moments they belong to`);
  if (edl.soundtrack?.duck) made.push("kept the music under your voice");
  return made;
}

/** The whole review of a cut as it stands: what was made, the checks still open, and the creative tips not dismissed. */
export function reviewCut(edl: Edl, clips: ReviewClip[]): CreativeReview {
  const dismissed = new Set(edl.reviewDismissed ?? []);
  return { made: improvementsMade(edl, clips), tips: creativeTips(edl, clips).filter((t) => !dismissed.has(t.id)), checks: technicalFindings(edl, clips) };
}
