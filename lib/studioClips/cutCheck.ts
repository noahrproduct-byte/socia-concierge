// SOCIA checks a cut before anyone sees it, and again live in the editor. The
// editing playbook Noah sent (2026-11-10) asks for the finished edit to be
// inspected, never assumed right, and fixed when a fix is safe. Each check is
// something a viewer would notice, from measurements and the transcript only:
//   stutter   two pieces of one shot a fraction of a second apart: the
//             picture skips and stutters (Noah's "worst video", 2026-11-10)
//   repeat    the same moment of footage plays twice
//   sentence  a shot ends while someone is still mid-sentence
//   voice     a dissolve over someone talking: two voices at once
//   ghost     a dissolve between the same shot a moment apart: the same
//             picture twice, one ghosted over the other
//   short     a shot too short for anyone to see what it is
//   black     a measured frame inside a shot is black
//   text      two lines of text on top of each other, text over the ending,
//             words SOCIA had to shorten or that don't fit their look, or an
//             opening line that spills a moment into the next shot
// repairCut fixes the first five when it can without inventing anything: it
// only joins, trims or lengthens a shot inside its own clip, or turns a
// dissolve into a hard cut; it also ends an opening line with its shot. The
// rest are reported for the person to decide.
// Pure, unit-tested (cutCheck.test.ts).
import { apart, without } from "./director";
import { minReadSec } from "./pacing";
import { joinedPunches } from "./punch";
import type { ClipForEdl } from "./edl";
import { EDL_DEFAULTS } from "./edl";
import { timeline } from "./timeline";
import { atLouder, heardAs, joinContinuous, jumpsInTake, meetAtLevels, isTease, CONTINUOUS_GAP_SEC, END_CARD_SEC, TAKE_GAP_SEC } from "./teach";
import { SPEECH_AT_JOIN_SEC, DISSOLVE_MIN_SKIP_SEC } from "./joins";
import { speechJump } from "./speech";
import { joinedTail, losesWords, played, repeatsWords, roomOver, saidElsewhere, saidIn, settleVoices, type Heard } from "./heardWords";
import { linesAfterCut } from "./lineTiming";
import { captionsDrawn, linePlace, linesUnderGraphics } from "./lineClear";
import { DESIGNED_MAX, presetOf, charCount } from "@/lib/textPresets";
import type { Edl, EdlSegment } from "./types";
import { clipLabel, fmtClock } from "./types";

export type CheckId = "stutter" | "jump" | "repeat" | "sentence" | "voice" | "ghost" | "short" | "black" | "text";
export type CutFinding = { id: CheckId; segmentId: string | null; detail: string };
export type CutCheck = { ran: CheckId[]; findings: CutFinding[]; line: string };

export const CHECK = {
  /** two showings of one clip overlapping by this much are the same moment twice */
  repeatSec: 0.3,
  /** a shot shorter than this can't be read */
  shortSec: 0.5,
  /** the next word starting this soon after a shot ends means the sentence was still going */
  sentenceGapSec: 0.6,
  /** how far a shot may be lengthened to let its sentence finish */
  sentenceReachSec: 3,
  /** a measured frame this dark is black */
  blackLuma: 0.03,
  /** a line still up this little after a cut flashes onto the next shot */
  spillSec: 0.6,
  /**
   * A line that comes in this little before a cut and stays on into the next shot belongs to that shot: it
   * starts with it (Noah, 2026-11-25, a pasta Reel: "one creamy bite at a time" came up 0.7 s early, over
   * the penne, and carried onto the plate it was about).
   */
  leadInSec: 0.9,
  /** what is left of a line after it is moved onto its shot must still be readable */
  lineMinSec: 1,
  /**
   * Two pieces of one moving shot this close in the footage: the picture and the
   * sound jump forward mid-motion and read as a glitch, not a cut (Noah,
   * 2026-11-12: "repeated parts/glitches in the video and audio"). Either one
   * continuous stretch, or this far apart.
   */
  sameTakeGapSec: TAKE_GAP_SEC,
  /** Two pieces joined into one continuous stretch may run this long; past it the later piece goes. */
  joinMaxSec: 7,
} as const;

export { jumpsInTake, losesWords, repeatsWords };
const FINISHES_OVER = "finishes its sentence over the next shot", CARRIES_ON = "keeps talking over the next shot, up to where another shot picks the sentence up";

/** The name of each check, as the editor lists what it found. */
export const CHECK_LABEL: Record<CheckId, string> = {
  stutter: "Stutters",
  jump: "Jumps inside one shot",
  repeat: "Plays twice",
  sentence: "Cut off mid-sentence",
  voice: "Transition over speech",
  ghost: "Dissolve doubles the picture",
  short: "Too short to see",
  black: "Black frame",
  text: "Text",
};

/** What the person sees for each check that ran with nothing found. */
const CLEAN: Record<CheckId, string> = {
  stutter: "no shot stutters",
  jump: "no skip inside a moving shot",
  repeat: "nothing plays twice",
  sentence: "no one is cut off mid-sentence",
  voice: "no dissolve runs over speech",
  ghost: "no dissolve doubles the picture",
  short: "every shot is long enough to see",
  black: "no black frames",
  text: "every line fits and nothing overlaps",
};

const SENTENCE_END = /[.!?…]["')\]]?$/;
const r2 = (n: number) => Math.round(n * 100) / 100;

type Word = NonNullable<ClipForEdl["words"]>[number];
const mid = (w: Word) => (w.startMs + w.endMs) / 2000;
const punctuated = (c: ClipForEdl | undefined) => Boolean(c?.words?.some((w) => SENTENCE_END.test(w.text.trim())));

function talking(c: ClipForEdl | undefined, t: number, side: "before" | "after"): boolean {
  const ms = t * 1000, pad = SPEECH_AT_JOIN_SEC * 1000;
  return Boolean(c?.words?.some((w) => (side === "before" ? w.endMs > ms - pad && w.startMs < ms : w.startMs < ms + pad && w.endMs > ms)));
}

/**
 * Where the sentence a shot cuts into ends, in clip seconds; null when the shot
 * ends on a sentence's end, at a pause, or the clip has no punctuated words.
 */
export function sentenceEnd(c: ClipForEdl | undefined, s: Pick<EdlSegment, "in" | "out">): number | null {
  if (!c?.words?.length || !punctuated(c)) return null;
  const words = [...c.words].sort((a, b) => a.startMs - b.startMs);
  const inside = words.filter((w) => mid(w) >= s.in && mid(w) <= s.out);
  const last = inside[inside.length - 1];
  if (!last || SENTENCE_END.test(last.text.trim())) return null;
  const k = words.indexOf(last);
  const next = words[k + 1];
  if (!next || next.startMs / 1000 - s.out > CHECK.sentenceGapSec) return null;
  for (let i = k + 1; i < words.length; i++) {
    if (SENTENCE_END.test(words[i].text.trim())) return r2(Math.min(c.durationSec, words[i].endMs / 1000 + 0.12));
  }
  return null;
}


/** Where the first cut lands in the output, in seconds (the middle of a dissolve); Infinity with one shot. */
export function firstCutSec(edl: Edl): number {
  const tl = timeline(edl);
  const second = tl.segments[1];
  return second ? r2(second.startSec + second.overlapIn / 2 / edl.fps) : Infinity;
}

/** A hard cut inside one take, as taking a pause out makes. */
const samePlace = (a: EdlSegment, b: EdlSegment) => a.clipId === b.clipId && b.in >= a.out - 0.02 && (b.transition ?? "cut") === "cut";

/** Where every cut lands on the cut's own timeline, in seconds (the middle of a join). */
export function cutTimes(edl: Edl): number[] {
  const tl = timeline(edl);
  return tl.segments.slice(1).map((s) => r2(s.startSec + s.overlapIn / 2 / edl.fps));
}

/**
 * Every designed line starts and ends with a shot (Noah, 2026-11-25). A line
 * that comes in just before a cut (under CHECK.leadInSec) and runs on into the
 * next shot starts with that shot instead; a line still up a moment after a
 * cut (under CHECK.spillSec) ends with its own shot. A line placed well across
 * a cut, on purpose, is left alone, and so is one that would be too short to read.
 */
export function fitTextToShots(edl: Edl): { edl: Edl; fixed: string[] } {
  const all = cutTimes(edl);
  if (!all.length || !edl.text.length) return { edl, fixed: [] };
  const fixed: string[] = [];
  const text = edl.text.map((t) => {
    if (!t.text.trim()) return t;
    if (t.byPerson) return t;
    let { at, end } = t;
    // A line on its spoken words isn't moved to a cut that only takes a pause out: the shot goes on (lineTiming.ts).
    const cuts = t.onWords ? all.filter((_, i) => !samePlace(edl.segments[i], edl.segments[i + 1])) : all;
    // What is left of the line must still be readable (pacing.ts minReadSec), not only a second long: until
    // 2026-12-23 a 45-character line could be ended with its shot after 1.2 s.
    // Three quarters of the reading time is enough here: Noah's pasta Reel (2026-11-25) starts a 25-character line
    // with its shot with 1.8 s left, and that stays.
    const need = Math.max(CHECK.lineMinSec, minReadSec(t.text) * 0.75);
    const early = cuts.find((c) => at < c && c - at <= CHECK.leadInSec && end - c >= need);
    if (early != null && at > 0.05) { fixed.push(`“${t.text.replace(/\n/g, " ")}” now starts with its shot instead of ${(early - at).toFixed(1)} s before the cut`); at = early; }
    const spill = cuts.find((c) => at < c - 0.5 && end > c + 0.05 && end - c < CHECK.spillSec);
    if (spill != null && spill - at >= need) {
      fixed.push(spill === all[0] ? `“${t.text}” now ends with the first shot instead of flashing over the second` : `“${t.text.replace(/\n/g, " ")}” now ends with its shot instead of flashing over the next one`);
      end = spill;
    }
    return at === t.at && end === t.end ? t : { ...t, at: r2(at), end: r2(end) };
  });
  return fixed.length ? { edl: { ...edl, text }, fixed } : { edl, fixed };
}

/**
 * An opening line that stays up a moment past the first cut (under
 * CHECK.spillSec) flashes onto the next shot: it ends with its shot instead.
 * A line placed well across the cut is left alone. Since 2026-11-25 every
 * line is fitted to its shot this way (fitTextToShots), the opening included.
 */
export function endOpeningWithShot(edl: Edl): { edl: Edl; fixed: string | null } {
  const all = fitTextToShots(edl);
  if (all.fixed.length) return { edl: all.edl, fixed: all.fixed.join("; ") };
  const cut = firstCutSec(edl);
  let fixed: string | null = null;
  const text = edl.text.map((t) => {
    if (t.role !== "opening" || t.at >= cut - 0.5 || t.end <= cut + 0.05 || t.end - cut >= CHECK.spillSec) return t;
    fixed = `“${t.text}” now ends with the first shot instead of flashing over the second`;
    return { ...t, end: cut };
  });
  return fixed ? { edl: { ...edl, text }, fixed } : { edl, fixed };
}

/** What a viewer would notice in this cut, from measurements and the transcript only. */
export function checkCut(edl: Edl, clips: ClipForEdl[]): CutCheck {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const label = (id: string) => clipLabel(byId.get(id)?.position ?? 0);
  const tl = timeline(edl);
  const at = (i: number) => fmtClock(tl.segments[i]?.startSec ?? 0);
  const segs = edl.segments;
  const findings: CutFinding[] = [];
  const ran: CheckId[] = ["stutter", "jump", "repeat", "short"];
  let shownAgain = false;

  segs.forEach((s, i) => {
    const prev = segs[i - 1];
    if (prev && prev.clipId === s.clipId && s.in - prev.out < CONTINUOUS_GAP_SEC && s.out > prev.in && !(s.in >= prev.out - 0.02 && (apart(prev, s) || (edl.read && (heardAs(prev) !== heardAs(s) || s.in - prev.out <= 0.02)) || (s.playsOn && s.in - prev.out <= 0.02))) && !speechJump(byId.get(s.clipId)?.words, prev.out, s.in)) {
      const skip = s.in - prev.out;
      findings.push({ id: "stutter", segmentId: s.id, detail: skip >= 0
        ? `At ${at(i)} ${label(s.clipId)} skips only ${skip.toFixed(1)} s ahead, so the picture jumps. Join the two into one shot.`
        : `At ${at(i)} ${label(s.clipId)} jumps back ${(-skip).toFixed(1)} s and replays what was just shown.` });
    }
    for (let j = 0; j < i; j++) {
      const o = segs[j];
      if (o.clipId !== s.clipId || j === i - 1 && s.in - o.out < CONTINUOUS_GAP_SEC) continue;
      const overlap = Math.min(o.out, s.out) - Math.max(o.in, s.in);
      // Shown without its sound first and said later is a glimpse of what is coming, not the same moment twice.
      if (edl.read && o.volume === 0 && overlap >= CHECK.repeatSec && losesWords([s], segs.filter((x) => x !== s), byId)) continue;
      // Nor is the look at the result that opens a process video.
      if (edl.read && isTease(o) && overlap >= CHECK.repeatSec) { shownAgain = true; continue; }
      if (overlap >= CHECK.repeatSec) {
        findings.push({ id: "repeat", segmentId: s.id, detail: `${label(s.clipId)} ${fmtClock(Math.max(o.in, s.in))} to ${fmtClock(Math.min(o.out, s.out))} plays twice, at ${at(j)} and again at ${at(i)}.` });
        break;
      }
    }
    if (prev && !s.intent?.join && jumpsInTake(prev, s, byId.get(s.clipId))) {
      findings.push({ id: "jump", segmentId: s.id, detail: `At ${at(i)} ${label(s.clipId)} skips ${(s.in - prev.out).toFixed(1)} s inside one moving shot, so the picture and sound jump like a glitch. Play it through, or skip further.` });
    }
    if (s.out - s.in < CHECK.shortSec) findings.push({ id: "short", segmentId: s.id, detail: `The shot at ${at(i)} lasts ${(s.out - s.in).toFixed(1)} s, too short to see what it is.` });
  });

  if (segs.some((s) => byId.get(s.clipId)?.words?.length)) {
    ran.push("voice");
    segs.forEach((s, i) => {
      // A flash and a light leak are hard cuts with a wash on top: no two sounds overlap.
      if (!i || !s.transition || s.transition === "cut" || s.transition === "flash" || s.transition === "leak") return;
      const prev = segs[i - 1];
      if (prev.voiceTail || talking(byId.get(prev.clipId), prev.out, "before") || talking(byId.get(s.clipId), s.in, "after")) {
        findings.push({ id: "voice", segmentId: s.id, detail: `The ${s.transition === "fade" ? "dissolve" : s.transition} at ${at(i)} runs over someone talking, so two voices play at once. A hard cut keeps the words clear.` });
      }
    });
  }
  if (segs.some((s, i) => i && s.transition && s.transition !== "cut")) {
    ran.push("ghost");
    segs.forEach((s, i) => {
      const prev = segs[i - 1];
      if (!i || s.transition !== "fade" || prev.clipId !== s.clipId || Math.abs(s.in - prev.out) > DISSOLVE_MIN_SKIP_SEC) return;
      findings.push({ id: "ghost", segmentId: s.id, detail: `The dissolve at ${at(i)} joins ${label(s.clipId)} to itself ${Math.abs(s.in - prev.out).toFixed(1)} s later, so the same picture shows twice, one over the other. A hard cut is cleaner.` });
    });
  }
  if (segs.some((s) => punctuated(byId.get(s.clipId)))) {
    ran.push("sentence");
    // Where the kind was read, a voice counts only as far as it is really played.
    (edl.read ? played(segs) : segs).forEach((s, i) => {
      if (s.volume === 0) return;
      const end = sentenceEnd(byId.get(s.clipId), { in: s.in, out: s.out + (s.voiceTail ?? 0) });
      if (end != null) findings.push({ id: "sentence", segmentId: s.id, detail: `The shot at ${at(i)} ends mid-sentence; the sentence finishes at ${fmtClock(end)} in ${label(s.clipId)}.` });
    });
  }
  if (segs.some((s) => byId.get(s.clipId)?.lumaSamples?.length)) {
    ran.push("black");
    segs.forEach((s, i) => {
      const dark = byId.get(s.clipId)?.lumaSamples?.find((f) => f.t >= s.in && f.t <= s.out && f.luma < CHECK.blackLuma);
      if (dark) findings.push({ id: "black", segmentId: s.id, detail: `The shot at ${at(i)} is black around ${fmtClock(dark.t)} in ${label(s.clipId)}.` });
    });
  }
  if (edl.text.length) {
    ran.push("text");
    const cardAt = edl.endCard ? tl.durationSec - END_CARD_SEC : Infinity;
    const firstCut = firstCutSec(edl);
    const words = Object.fromEntries(clips.map((c) => [c.id, c.words]));
    const slotOf = linePlace(edl, captionsDrawn(edl, words));
    const under = new Set(linesUnderGraphics(edl, words));
    edl.text.forEach((t, i) => {
      const clash = edl.text.slice(0, i).find((o) => slotOf(o) === slotOf(t) && Math.min(o.end, t.end) - Math.max(o.at, t.at) > 0.1);
      // A designed line holds a bold lead and its key words, more than Hook Pair's own figure and number.
      const max = t.designed && presetOf(t).id === "hook_pair" ? DESIGNED_MAX : presetOf(t).maxChars;
      if (clash) findings.push({ id: "text", segmentId: null, detail: `“${t.text}” and “${clash.text}” are on screen at the same time in the same place.` });
      else if (under.has(t)) findings.push({ id: "text", segmentId: null, detail: `“${t.text}” shares its time with a graphic, so it is hidden while the graphic is up. Move one of them.` });
      else if (t.end > cardAt + 0.1) findings.push({ id: "text", segmentId: null, detail: `“${t.text}” is still up when the ending comes in at ${fmtClock(cardAt)}.` });
      else if (charCount(t.text) > max) findings.push({ id: "text", segmentId: null, detail: `“${t.text}” is ${charCount(t.text)} characters; its look holds ${max}, so words fall off. Shorten it or pick a roomier look.` });
      else if (t.shortened) findings.push({ id: "text", segmentId: null, detail: `“${t.text}” was shortened to fit. Read it, and rewrite it if it lost its point.` });
      else if (t.role === "opening" && t.at < firstCut && t.end > firstCut + 0.05 && t.end - firstCut < CHECK.spillSec) findings.push({ id: "text", segmentId: null, detail: `“${t.text}” stays up ${(t.end - firstCut).toFixed(1)} s into the second shot, so it flashes over it. End it with the first shot.` });
      else {
        const cuts = cutTimes(edl);
        const early = t.at > 0.05 ? cuts.find((c) => t.at < c && c - t.at <= CHECK.leadInSec && t.end - c >= CHECK.lineMinSec) : undefined;
        if (early != null) findings.push({ id: "text", segmentId: null, detail: `“${t.text}” comes in ${(early - t.at).toFixed(1)} s before the cut at ${fmtClock(early)} and is about the next shot. Start it with that shot.` });
      }
    });
  }

  const found = new Set(findings.map((f) => f.id));
  const clean = ran.filter((id) => !found.has(id) && !(id === "repeat" && shownAgain)).map((id) => CLEAN[id]);
  const line = findings.length
    ? `${findings.length} thing${findings.length === 1 ? "" : "s"} to look at${clean.length ? `; otherwise ${clean.join(", ")}` : ""}.`
    : `Checked: ${clean.join(", ")}.`;
  return { ran, findings, line };
}

/**
 * The safe fixes, applied to SOCIA's own cut: pieces of one shot joined back
 * together, a repeated moment trimmed off the later showing, a shot lengthened
 * (up to 3 s, inside its clip) to let its sentence finish, a dissolve over
 * speech made a hard cut (unless the person named the transitions). One plain
 * line per fix for the cut's notes.
 */
export function repairCut(edl: Edl, clips: ClipForEdl[], opts: { keepTransitions?: boolean } = {}): { edl: Edl; fixed: string[] } {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const label = (id: string) => clipLabel(byId.get(id)?.position ?? 0);
  const fixed: string[] = [];
  const min = EDL_DEFAULTS.minSegmentSec;

  let segments = edl.segments.map((s) => ({ ...s }));
  const joined = joinContinuous(segments, (prev, s) => speechJump(byId.get(s.clipId)?.words, prev.out, s.in), Boolean(edl.read));
  if (joined.length < segments.length) {
    fixed.push(`joined ${segments.length - joined.length} piece${segments.length - joined.length === 1 ? "" : "s"} of the same shot back together so the picture doesn't stutter`);
    segments = joined;
  } else if (joined.some((s, i) => s.in !== segments[i].in || s.out !== segments[i].out)) {
    // Two parts of a take kept as two shots for a reason, one made longer: the other starts where it ends.
    fixed.push("a take in two shots plays straight through, so nothing in it is heard twice");
    segments = joined;
  }

  // Where the kind was read, no repair may take out a word that is heard (losesWords).
  const loses = (before: Heard[], after: Heard[]) => Boolean(edl.read) && losesWords(before, after, byId);

  // The same moment twice: the later showing gives up the part already seen. The last shot is never dropped.
  const keep: EdlSegment[] = [];
  segments.forEach((s, i) => {
    for (const o of keep) {
      if (o.clipId !== s.clipId || Math.min(o.out, s.out) - Math.max(o.in, s.in) < CHECK.repeatSec) continue;
      // The look at the result that opens a process video is shown twice on purpose: the moment itself stays whole.
      if (edl.read && isTease(o)) continue;
      const left = s.out > o.out && s.out - o.out >= min ? [{ ...s, in: o.out }] : s.in < o.in && o.in - s.in >= min ? [{ ...s, out: o.in }] : [];
      // Words that are only heard in this showing: it stays whole.
      if (loses([s], [...keep, ...left])) continue;
      if (s.out > o.out && s.out - o.out >= min) { s.in = r2(o.out); fixed.push(`${label(s.clipId)} no longer replays a moment already shown`); }
      else if (s.in < o.in && o.in - s.in >= min) { s.out = r2(o.in); fixed.push(`${label(s.clipId)} no longer replays a moment already shown`); }
      else if (i < segments.length - 1) { fixed.push(`took out a second showing of ${label(s.clipId)} ${fmtClock(s.in)} to ${fmtClock(s.out)}`); return; }
    }
    keep.push(s);
  });
  segments = keep;

  // A skip of a second or two inside one moving shot reads as a glitch. In order of what keeps most:
  // start the later piece far enough on; play the two through as one stretch; or leave the later piece out.
  const smooth: EdlSegment[] = [];
  const far = CHECK.sameTakeGapSec + (edl.read ? 0.01 : 0);
  segments.forEach((s, idx) => {
    const isLast = idx === segments.length - 1;
    const prev = smooth[smooth.length - 1];
    const c = byId.get(s.clipId);
    if (!prev || s.intent?.join || !jumpsInTake(prev, s, c)) { smooth.push(s); return; }
    const later = r2(prev.out + far), level = edl.read && !apart(prev, s) ? meetAtLevels(prev, s) : null;
    if (s.out - later >= Math.max(min, 1) && !loses([s], [...smooth, { ...s, in: later }])) {
      s.in = later;
      fixed.push(`${label(s.clipId)} skips further on at ${fmtClock(later)}, so one moving shot doesn't jump like a glitch`);
      smooth.push(s);
    } else if (isLast && s.in - far - prev.in >= Math.max(min, 1) && !loses([prev], [...smooth.slice(0, -1), { ...prev, out: s.in - far }])) {
      // The ending stays: the shot before it ends sooner instead.
      prev.out = r2(s.in - far);
      fixed.push(`${label(prev.clipId)} ends at ${fmtClock(prev.out)}, so the last shot doesn't jump a second inside one moving shot`);
      smooth.push(s);
    } else if (apart(prev, s) || (edl.read && heardAs(prev) !== heardAs(s))) {
      // Two parts with their own moves, chosen for a reason: the take plays through and each keeps its own.
      prev.out = s.in;
      fixed.push(`played ${label(s.clipId)} through to ${fmtClock(s.in)} instead of skipping a second inside it`);
      smooth.push(s);
    } else if (level) {
      smooth.splice(-1, 1, ...level);
      fixed.push(`played ${label(s.clipId)} through to ${fmtClock(s.in)} instead of skipping a second inside it`);
    } else if (isLast || s.out - prev.in <= CHECK.joinMaxSec || loses([s], smooth)) {
      const sound = Boolean(prev.sound || s.sound);
      const punches = joinedPunches(prev, s, prev.out);
      smooth[smooth.length - 1] = { ...(edl.read ? atLouder(prev, prev, s) : prev), out: s.out, role: s.role === "ending" ? "ending" : prev.role, ...(sound ? { sound: true } : {}), ...(punches.length ? { punches } : {}) };
      if (sound && !(edl.read && heardAs(prev) === "off" && heardAs(s) === "off")) delete smooth[smooth.length - 1].volume;
      if (edl.read) { const tail = joinedTail(prev, s, s.out); if (tail) smooth[smooth.length - 1].voiceTail = tail; else delete smooth[smooth.length - 1].voiceTail; }
      fixed.push(`played ${label(s.clipId)} ${fmtClock(prev.in)} to ${fmtClock(s.out)} through as one shot instead of skipping a second inside it`);
    } else {
      fixed.push(`left out ${label(s.clipId)} ${fmtClock(s.in)} to ${fmtClock(s.out)}, which sat a second after the shot before it and would jump like a glitch`);
    }
  });
  segments = smooth;

  // Let a sentence finish. Before a quiet shot from another clip, the voice carries over it (an
  // L-cut) and the picture moves on; otherwise the shot runs on, inside its clip and short of
  // the next showing of the same clip.
  let ranTo: number | null = null;
  segments.forEach((s, i) => {
    // A muted shot has no sentence to finish.
    if (s.volume === 0) return;
    const c = byId.get(s.clipId);
    // What another shot of the clip says, or shows without its sound on purpose, is not said here too (STUDIO_CRAFT).
    // The voice stops before those words, never earlier: one said nowhere else is still heard.
    const shared = edl.read && s.voiceTail ? saidElsewhere(s, s.out + s.voiceTail, segments, byId) : null;
    if (shared) {
      const whole = segments.map((x) => ({ ...x })), kept = r2(shared.at - s.out);
      if (kept > 0) s.voiceTail = kept; else delete s.voiceTail;
      if (losesWords(whole, segments, byId)) s.voiceTail = whole[i].voiceTail;
      else fixed.push(`${label(s.clipId)} stops before the words another shot says, so nothing is heard twice`);
      return;
    }
    // With no shot after it there is nothing for the voice to play over: the picture runs on with it instead.
    if (edl.read && s.voiceTail && i === segments.length - 1) { s.out = ranTo = r2(Math.max(s.out, Math.min(c?.durationSec ?? s.out, s.out + s.voiceTail))); delete s.voiceTail; }
    let end = sentenceEnd(c, { in: s.in, out: s.out + (s.voiceTail ?? 0) });
    if (end == null || end - s.out > CHECK.sentenceReachSec) return;
    const other = edl.read ? saidElsewhere(s, end, segments, byId) : null;
    if (other) {
      // A later shot picks the sentence up: the voice runs on to there, so nothing between the two is missing.
      if (other.by.volume === 0 || segments.indexOf(other.by as EdlSegment) < i || other.at - s.out - (s.voiceTail ?? 0) < 0.15) return;
      end = r2(other.at);
    }
    const next = segments[i + 1];
    const tail = r2(end - s.out);
    const nextWords = next ? byId.get(next.clipId)?.words : null;
    const nextQuiet = next && next.clipId !== s.clipId && !nextWords?.some((w) => w.endMs / 1000 > next.in && w.startMs / 1000 < next.in + tail + 0.2);
    if (next && nextQuiet && (edl.read ? roomOver(s, next) : next.out - next.in) >= tail + 0.3) {
      s.voiceTail = tail;
      fixed.push(other ? `${label(s.clipId)} ${CARRIES_ON}` : `${label(s.clipId)} ${FINISHES_OVER}`);
      return;
    }
    const nextSame = segments.filter((o) => o !== s && o.clipId === s.clipId && o.in >= s.out).sort((a, b) => a.in - b.in)[0];
    if (nextSame && end > nextSame.in) return;
    fixed.push(`${label(s.clipId)} runs to ${fmtClock(end)} so its sentence isn't cut off`);
    // What the picture now shows, the voice no longer has to carry: left as it was, it would run on into the next sentence.
    if (edl.read && s.voiceTail) { const left = r2(s.out + s.voiceTail - end); if (left > 0) s.voiceTail = left; else delete s.voiceTail; }
    s.out = end;
  });
  const last = segments[segments.length - 1];
  if (ranTo != null && last?.out === ranTo) fixed.push(`${label(last.clipId)} runs to ${fmtClock(ranTo)} so its sentence isn't cut off`);

  // A dissolve over speech becomes a hard cut, unless the person chose the joins themselves.
  segments.forEach((s, i) => {
    if (!i || opts.keepTransitions || !s.transition || s.transition === "cut" || s.transition === "flash" || s.transition === "leak") return;
    const prev = segments[i - 1];
    if (prev.voiceTail || talking(byId.get(prev.clipId), prev.out, "before") || talking(byId.get(s.clipId), s.in, "after")) {
      delete s.transition;
      segments[i] = without(s, "join");
      fixed.push(`a dissolve over speech at ${label(s.clipId)} is now a hard cut`);
    }
  });

  if (!fixed.length) return { edl, fixed };
  segments.forEach((s, i) => {
    s.id = `s${i + 1}`;
    s.role = i === 0 ? "opener" : segments.length >= 3 && i === segments.length - 1 ? "ending" : "body";
    if (i === 0) delete s.transition;
  });
  return { edl: { ...edl, segments }, fixed };
}

/** Whether a line about a voice over the next shot is true of this cut: one runs on there, and to the end of its sentence where the line says so. Any other line is let be. */
const carriedSo = (line: string, cut: EdlSegment[], clips: ClipForEdl[]): boolean => {
  const ends = line.endsWith(FINISHES_OVER);
  if (!ends && !line.endsWith(CARRIES_ON)) return true;
  return played(cut).some((s) => {
    const c = clips.find((x) => x.id === s.clipId);
    return Boolean(s.voiceTail && line.startsWith(`${clipLabel(c?.position ?? 0)} `) && saidIn(c?.words, s.out, s.out + s.voiceTail)) && !(ends && sentenceEnd(c, { in: s.in, out: s.out + s.voiceTail! }) != null);
  });
};

/** A saved cut's notes without what is no longer so: a voice said to run on over the next shot, where a later move or a removed shot ended that. Pure. */
export function voiceNotes(notes: string[], cut: EdlSegment[], clips: ClipForEdl[]): string[] {
  return notes.flatMap((n) => {
    const m = /^(SOCIA checked the cut before showing it: |Checked and fixed: )(.*?)(?: and (\d+) more)?\.$/.exec(n);
    if (!m) return [n];
    const all = m[2].split("; "), so = all.filter((f) => carriedSo(f, cut, clips));
    if (so.length === all.length) return [n];
    if (so.length) return [`${m[1]}${so.join("; ")}${m[3] ? ` and ${m[3]} more` : ""}.`];
    return m[3] ? [`Checked and fixed ${m[3]} ${m[3] === "1" ? "thing" : "things"}.`] : [];
  });
}

/**
 * SOCIA listening to its own check: repair, check again, and keep going
 * while something is still found and a pass still changes the cut (at most
 * four). What repair cannot fix by itself is fixed here the blunt way: a shot
 * too short to see is dropped (never the opener or the ending; the ending is
 * lengthened inside its clip instead), a dissolve over speech becomes a cut.
 * Returns the cut, every fix made and what is still left for the person.
 */
export function settleCut(edl: Edl, clips: ClipForEdl[], opts: { keepTransitions?: boolean } = {}): { edl: Edl; fixed: string[]; left: CutFinding[] } {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const label = (id: string) => clipLabel(byId.get(id)?.position ?? 0);
  let cur = edl;
  const fixed: string[] = [];
  let left: CutFinding[] = [];
  // Whatever was moved or taken out around it, a voice that runs on is still heard (STUDIO_CRAFT).
  const voices = () => {
    if (!edl.read) return;
    const { cut, ranOn } = settleVoices(cur.segments, byId);
    cur = { ...cur, segments: cut };
    for (const s of ranOn) fixed.push(`${label(s.clipId)} runs to ${fmtClock(s.out)} so its sentence isn't cut off`);
  };
  for (let pass = 0; pass < 4; pass++) {
    const before = JSON.stringify(cur.segments);
    const r = repairCut(cur, clips, opts);
    cur = r.edl; fixed.push(...r.fixed);
    voices();
    left = checkCut(cur, clips).findings;
    if (!left.length) break;
    // Shots too short to see: the ending runs on inside its clip; any other one goes.
    const shorts = left.filter((f) => f.id === "short").map((f) => f.segmentId);
    if (shorts.length) {
      const segments: EdlSegment[] = [];
      cur.segments.forEach((s, i) => {
        if (!shorts.includes(s.id)) { segments.push(s); return; }
        const clip = byId.get(s.clipId);
        const isEdge = i === 0 || i === cur.segments.length - 1;
        if (isEdge && clip && clip.durationSec - s.in >= CHECK.shortSec + 0.3) { segments.push({ ...s, out: r2(Math.min(clip.durationSec, s.in + Math.max(CHECK.shortSec + 0.3, 1))) }); fixed.push(`${label(s.clipId)} runs on so it can be seen`); }
        // A word that is only said here keeps its shot, made just long enough to see.
        else if (edl.read && clip && losesWords([s], [...segments, ...cur.segments.slice(i + 1)], byId)) {
          const out = r2(Math.min(clip.durationSec, s.in + CHECK.shortSec + 0.1)), start = r2(Math.max(0, Math.min(s.in, out - CHECK.shortSec - 0.1)));
          segments.push({ ...s, in: start, out }); fixed.push(`${label(s.clipId)} runs on so it can be seen`);
        }
        else if (cur.segments.length > 1) fixed.push(`left out a ${(s.out - s.in).toFixed(1)} s piece of ${label(s.clipId)}, too short to see`);
        else segments.push(s);
      });
      cur = { ...cur, segments };
    }
    // A dissolve or a blur over speech becomes a hard cut, even when transitions were asked for: two voices at once is worse.
    const overlaps = left.filter((f) => f.id === "voice" || f.id === "ghost").map((f) => f.segmentId);
    if (overlaps.length) {
      cur = { ...cur, segments: cur.segments.map((s) => (overlaps.includes(s.id) ? (({ transition: _t, ...rest }) => { void _t; return without(rest, "join"); })(s) : s)) };
      fixed.push("made a join over speech a hard cut, so one voice plays at a time");
    }
    // A moment shown twice: the later showing goes (repair trims overlaps; a full repeat is dropped here).
    // One at a time where the kind was read: two showings can each be spared only while the other stays.
    const repeats = new Set(left.filter((f) => f.id === "repeat").map((f) => f.segmentId));
    const once = cur.segments.slice(1).reduce((list, s) => {
      const without = list.filter((x) => x !== s);
      return repeats.has(s.id) && !(edl.read && losesWords([s], without, byId)) ? without : list;
    }, cur.segments);
    if (edl.read ? once.length < cur.segments.length : repeats.size > 0 && cur.segments.length > 1) {
      cur = { ...cur, segments: once };
      fixed.push("took out a moment that was already shown");
    }
    voices();
    left = checkCut(cur, clips).findings;
    if (!left.length || JSON.stringify(cur.segments) === before) break;
  }
  // Roles follow the order that is left.
  const segments = cur.segments.map((s, i, all) => ({ ...s, role: i === 0 ? ("opener" as const) : all.length >= 3 && i === all.length - 1 ? ("ending" as const) : s.role === "opener" || s.role === "ending" ? ("body" as const) : s.role }));
  // Every line on its own shot, now the shots are final.
  // A repair that moved or shortened a shot takes the lines on it along (lineTiming.ts).
  const lines = fitTextToShots({ ...cur, segments, text: linesAfterCut({ ...edl, text: cur.text }, { ...cur, segments }) });
  fixed.push(...lines.fixed);
  if (lines.fixed.length) left = checkCut(lines.edl, clips).findings;
  // A line about a voice over the next shot stays only where the finished cut still has one.
  const told = [...new Set(fixed)].filter((f) => !edl.read || carriedSo(f, segments, clips));
  return { edl: lines.edl, fixed: told, left };
}
