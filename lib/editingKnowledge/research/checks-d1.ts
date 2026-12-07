// The checks for research D1's entries (lib/editingKnowledge/seed/research/d1.ts), in ../techniqueChecks.ts's
// vocabulary and built with its own tools, passed in the way ../techniqueChecksPhase4.ts takes them, so every rule is
// registered there when the integration step spreads `d1Checks(...)` into TECHNIQUE_CHECKS. The same rule holds:
// never "met" without the thing the line is about, measured. Every evaluation line of every D1 entry is keyed here by
// its exact words: a line marked `software` gets a measured rule, a line marked `audiovisual` or `human` gets the
// reason no cut's data can settle it (its criteria are in the entry, for Phase 8). Pure.
//
// What a cut's data holds that these read: shot lengths and order, joins, text lines and their times, a shot's voice
// tail (an L-cut), its framing, the B-roll laid over the picture, and the payoff mark SOCIA's plan may give a shot
// (EdlSegment.purpose). A line about the payoff is not checkable when no shot carries that mark.

import { timeline } from "@/lib/studioClips/timeline";
import type { Edl, EdlSegment } from "@/lib/studioClips/types";
import type { CheckSpec, Result, Rule } from "../techniqueChecks";

/** The tools ../techniqueChecks.ts passes in (the same names and shapes as ../techniqueChecksPhase4.ts reads). */
export type D1Tools = {
  measure: (spec: CheckSpec, rule: Rule) => Rule;
  nc: (why: string) => Rule;
  nope: (why: string) => Result;
  met: (why: string, measured?: string, expected?: string) => Result;
  notMet: (why: string, measured?: string, expected?: string) => Result;
  judge: (yes: boolean, why: string, measured: string, expected: string) => Result;
  PICTURE: Rule; SOUND: Rule; MEANING: Rule;
};

/** The same allowance the editor's own rules use when they compare times. */
const TOL = 0.05;
const s1 = (n: number) => `${n.toFixed(1)} s`;
const lens = (edl: Edl) => edl.segments.map((s) => s.out - s.in);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const payoffOf = (edl: Edl) => edl.segments.findIndex((s) => s.purpose === "payoff");
const NO_PAYOFF = "No shot in the cut is marked as the payoff (EdlSegment.purpose), so there is nothing for this line to be about.";
const textLines = (edl: Edl) => edl.text.filter((t) => t.text.trim());
/** A framing as a key; no frame is the clip's own framing (as ../techniqueChecksPhase4.ts reads it). */
const framing = (s: EdlSegment) => (s.frame ? `${s.frame.zoom},${s.frame.x},${s.frame.y}` : "1,0.5,0.5");

export function d1Checks(t: D1Tools): Record<string, Record<string, Rule>> {
  const { measure, nc, nope, met, notMet, judge } = t;
  const JOINS: CheckSpec = { about: "joins", needs: ["joins"] };
  const TEXT: CheckSpec = { about: "text", needs: ["text"] };
  const HUMAN = nc("This is a person's judgement of the cut (its evaluation basis is human); no software check reads it.");
  const LABELS = nc("This needs the footage understood (which shot is the problem, the reaction, the reveal or the result, and what it shows), which the cut's data does not hold.");
  const EVENTS = nc("This needs the events in the footage found (where each action starts and ends), which the cut's data does not hold.");
  const FACES = nc("This needs faces, their size and the subject's place in the frame, which the cut's data does not hold.");
  const NO_LEAD_IN = nc("The editor stores no lead-in for a shot's sound (a J-cut), so the cut's data cannot hold one.");
  const MUSIC_AT = nc("The cut holds one music level for the whole video, not a level at a moment, and what is heard at that moment is in the sound, not the data.");

  const payoffInLastTwo = measure(JOINS, ({ edl }) => {
    const i = payoffOf(edl);
    if (i < 0) return nope(NO_PAYOFF);
    const n = edl.segments.length;
    return judge(i >= n - 2, `The payoff is shot ${i + 1} of ${n}.`, `shot ${i + 1} of ${n}`, `shot ${n - 1} or ${n}`);
  });

  const payoffNotInFirstTwo = measure(JOINS, ({ edl }) => {
    const i = payoffOf(edl);
    if (i < 0) return nope(NO_PAYOFF);
    return judge(i >= 2, `The payoff is shot ${i + 1}.`, `shot ${i + 1}`, "shot 3 or later");
  });

  const payoffInLastThird = measure(JOINS, (c) => {
    const i = payoffOf(c.edl);
    if (i < 0) return nope(NO_PAYOFF);
    const at = timeline(c.edl).segments[i]?.startSec ?? 0;
    const from = (c.durationSec() * 2) / 3;
    return judge(at >= from - TOL, `The payoff starts at ${s1(at)} of ${s1(c.durationSec())}.`, s1(at), `from ${s1(from)}`);
  });

  const runUpShorter = measure(JOINS, ({ edl }) => {
    const i = payoffOf(edl);
    if (i < 0) return nope(NO_PAYOFF);
    if (i < 4) return nope(`The payoff is shot ${i + 1}: fewer than four shots come before it, so the opening and the run-up to it are not two separate pairs.`);
    const l = lens(edl);
    const opening = mean(l.slice(0, 2)), runUp = mean(l.slice(i - 2, i));
    return judge(runUp < opening - TOL, `The first two shots average ${s1(opening)}; the two before the payoff ${s1(runUp)}.`, s1(runUp), `under ${s1(opening)}`);
  });

  const payoffHeld = measure(JOINS, ({ edl }) => {
    const i = payoffOf(edl);
    if (i < 0) return nope(NO_PAYOFF);
    if (i === 0) return nope("The payoff is the first shot, so no shot comes before it.");
    const l = lens(edl);
    return judge(l[i] > l[i - 1] + TOL, `The payoff runs ${s1(l[i])}; the shot before it ${s1(l[i - 1])}.`, s1(l[i]), `over ${s1(l[i - 1])}`);
  });

  const lCut = measure(JOINS, ({ edl }) => {
    const i = edl.segments.slice(0, -1).findIndex((s) => typeof s.voiceTail === "number" && s.voiceTail > 0);
    return i < 0
      ? notMet("No shot's voice runs on over the next shot.", "no voice tail", "at least one")
      : met(`Shot ${i + 1}'s voice runs ${s1(edl.segments[i].voiceTail!)} over shot ${i + 2}.`, `${edl.segments[i].voiceTail} s`, "at least one");
  });

  const hardCutsAroundPayoff = measure(JOINS, ({ edl }) => {
    const i = payoffOf(edl);
    if (i < 0) return nope(NO_PAYOFF);
    const segs = edl.segments;
    const around = [i > 0 ? { at: i, j: segs[i].transition ?? "cut" } : null, i < segs.length - 1 ? { at: i + 1, j: segs[i + 1].transition ?? "cut" } : null].filter((x): x is { at: number; j: NonNullable<EdlSegment["transition"]> } => x != null);
    const off = around.find((x) => x.j !== "cut");
    return judge(!off, off ? `Shot ${off.at + 1} comes in on a ${off.j}.` : `The ${around.length === 1 ? "join" : "joins"} around the payoff ${around.length === 1 ? "is a hard cut" : "are hard cuts"}.`, around.map((x) => x.j).join(", "), "hard cuts");
  });

  const textBy3 = measure(TEXT, ({ edl }) => {
    const first = Math.min(...textLines(edl).map((l) => l.at));
    return judge(first <= 3 + TOL, `The first text line comes in at ${s1(first)}.`, s1(first), "within 3 s");
  });

  const firstLineGoneBeforePayoff = measure(TEXT, ({ edl }) => {
    const i = payoffOf(edl);
    if (i < 0) return nope(NO_PAYOFF);
    const first = [...textLines(edl)].sort((a, b) => a.at - b.at)[0];
    const at = timeline(edl).segments[i]?.startSec ?? 0;
    return judge(first.end <= at + TOL, `The first line ends at ${s1(first.end)}; the payoff starts at ${s1(at)}.`, s1(first.end), `by ${s1(at)}`);
  });

  const notAllSame = measure({ about: "joins", needs: ["joins"] }, ({ edl }) => {
    const l = lens(edl);
    if (l.length < 3) return nope("Fewer than three shots: two lengths do not make a rhythm to vary.");
    const same = l.every((x) => Math.abs(x - l[0]) <= TOL);
    return judge(!same, same ? `All ${l.length} shots run ${s1(l[0])}.` : `Shot lengths run from ${s1(Math.min(...l))} to ${s1(Math.max(...l))}.`, l.map(s1).join(", "), "not all the same");
  });

  const jumpsCovered = measure(JOINS, ({ edl }) => {
    const segs = edl.segments;
    const jumps = segs.map((_, i) => i).filter((i) => i > 0 && segs[i].clipId === segs[i - 1].clipId && (segs[i].transition ?? "cut") === "cut");
    if (!jumps.length) return nope("The cut has no jump cut (two pieces of one clip joined by a hard cut), so there is nothing to cover.");
    const tl = timeline(edl);
    const broll = edl.broll ?? [];
    const covered = (i: number) => {
      const at = tl.segments[i]?.startSec ?? 0;
      return framing(segs[i]) !== framing(segs[i - 1]) || broll.some((b) => b.at <= at + TOL && b.at + (b.out - b.in) >= at - TOL);
    };
    const bare = jumps.find((i) => !covered(i));
    return judge(bare === undefined, bare === undefined ? `All ${jumps.length} jump cut${jumps.length === 1 ? "" : "s"} covered.` : `Shot ${bare + 1} joins shot ${bare} by a jump cut at the same framing with no B-roll over the join.`, `${jumps.length - (bare === undefined ? 0 : 1)} of ${jumps.length} covered`, "every jump cut covered");
  });

  return {
    // ---- Storytelling ----
    "setup-and-payoff-shape": {
      "The shot marked as the payoff is one of the last two shots": payoffInLastTwo,
      "The opening poses something the payoff answers": t.MEANING,
    },
    "problem-solution-shape": {
      "The first shot shows the problem and the last shows the result": LABELS,
      "No result is claimed beyond what the footage shows": HUMAN,
    },
    "transformation-shape": {
      "The first and last shots show the same subject from the same position at different moments": t.PICTURE,
    },
    "one-turn-anecdote": {
      "Exactly one turn, shown when it happens, near the end": HUMAN,
    },
    "delayed-reveal-with-clues": {
      "The shot marked as the payoff is not among the first two shots": payoffNotInFirstTwo,
      "A viewer cannot guess the answer before it is shown": HUMAN,
    },
    "one-idea-per-video": {
      "The video's idea can be written in one sentence and every shot and line serves it": HUMAN,
    },
    "ending-answers-the-opening": {
      "The last shot or line answers the question the opening posed": t.MEANING,
      "The shot marked as the payoff is one of the last two shots": payoffInLastTwo,
    },
    "show-cause-before-effect": {
      "Every cut falls between events, not inside one, and causes come before effects": EVENTS,
    },
    "emotional-arc-moves": {
      "The feeling at the end differs from the feeling at the start, and the change happens at one point": HUMAN,
    },
    // ---- Emotion ----
    "emotion-first-cut-criterion": {
      "Where cut choices conflicted, the one kept protects the feeling of the moment": HUMAN,
    },
    "reaction-shot-carries-the-feeling": {
      "A face reacting follows the event, held until the reaction lands": LABELS,
    },
    "shot-before-a-face-sets-the-reading": {
      "The shot before the face is its real cause, and the pairing claims nothing the footage does not show": HUMAN,
    },
    "bigger-face-for-the-feeling": {
      "The face that carries the feeling fills enough of the frame to read": FACES,
    },
    "hold-the-feeling-moment": {
      "The held shot carries a feeling and ends after it settles, not before": t.PICTURE,
    },
    "silence-at-the-feeling": {
      "At the moment, the music is gone or very low and the room or action sound is still heard": MUSIC_AT,
    },
    "l-cut-carries-feeling-over": {
      "At least one shot's voice runs on over the start of the next shot (an L-cut)": lCut,
      "The voice carried over belongs to the feeling of the next picture": HUMAN,
    },
    "restrained-transitions-for-feeling": {
      "The joins into and out of the shot marked as the payoff are hard cuts": hardCutsAroundPayoff,
    },
    // ---- Attention ----
    "eye-trace-continuity": {
      "Across each join the subject sits where the eye already was, or motion leads it there": FACES,
    },
    "visible-or-invisible-cut": {
      "Each join is either matched in motion and position or clearly deliberate": t.PICTURE,
    },
    "break-at-event-boundaries": {
      "Each mid-video text line or section change starts where an action or step ends": EVENTS,
    },
    "edit-rate-raises-arousal": {
      "The cut's rate suits the content and the brand's calm or energy": HUMAN,
    },
    "uncluttered-frame-for-the-point": {
      "The thing to read stands clear of its background": t.PICTURE,
    },
    "steer-attention-with-direction": {
      "Every viewer's eye is led to the detail by framing, motion or sound": FACES,
    },
    // ---- Retention ----
    "hook-opening-promise-and-proof": {
      "A text line is on screen within the first 3 s": textBy3,
      "The first shot shows the subject": t.PICTURE,
      "The opening says what the viewer gets": t.MEANING,
    },
    "re-hook-at-the-lull": {
      "Where the middle goes flat, something new gives a reason to keep watching, about the same idea": HUMAN,
    },
    "pace-from-content": {
      "Shots with strong motion run shorter and shots carrying feeling or information run longer": t.PICTURE,
    },
    "speed-up-toward-the-climax": {
      "The two shots before the shot marked as the payoff are shorter on average than the first two shots": runUpShorter,
      "The shot marked as the payoff runs longer than the shot just before it": payoffHeld,
    },
    "payoff-placement": {
      "The shot marked as the payoff starts in the last third of the cut": payoffInLastThird,
    },
    // ---- Cutting ----
    "rule-of-six-priority": {
      "Where a cut's reasons conflicted, the higher one in the order was kept": HUMAN,
    },
    "l-cut-for-a-spoken-line": {
      "At least one shot's voice runs on over the start of the next shot (an L-cut)": lCut,
      "Every sentence carried over is heard whole": t.SOUND,
    },
    "j-cut-previews-the-next-shot": {
      "The next shot's sound starts before its picture": NO_LEAD_IN,
    },
    "cover-a-jump-with-a-cutaway": {
      "Each jump cut (two pieces of one clip joined by a hard cut) is covered by B-roll over the join or a change of framing": jumpsCovered,
      "The cutaway is relevant to what is being said": t.MEANING,
    },
    "vary-shot-length": {
      "Shot lengths are not all the same": notAllSame,
    },
    "hold-wide-shots-longer": {
      "Wide shots run longer than close shots of the same scene": FACES,
    },
    // ---- Hooks ----
    "curiosity-gap-hook": {
      "A text line is on screen within the first 3 s": textBy3,
      "The shot marked as the payoff is not among the first two shots": payoffNotInFirstTwo,
      "The video answers the gap it opened": t.MEANING,
    },
    "story-hook": {
      "The first line drops the viewer into a real event": t.MEANING,
    },
    "spoken-line-matches-picture": {
      "The first shot shows what the first spoken line says": t.PICTURE,
    },
    "result-first-transformation-hook": {
      "The first shot shows the end state and a later shot the start state": LABELS,
    },
    "demonstration-hook": {
      "The first shot shows the action in progress": t.PICTURE,
    },
    "emotional-face-hook": {
      "The first shot is a close face with a real feeling, explained soon after": FACES,
    },
    "hook-works-without-sound": {
      "A text line is on screen within the first 3 s": textBy3,
      "With the sound off, the opening still says what the video is": HUMAN,
    },
    "text-states-the-proposition": {
      "A text line is on screen within the first 3 s": textBy3,
      "The first text line is gone before the shot marked as the payoff starts": firstLineGoneBeforePayoff,
      "It says what the picture does not": t.MEANING,
    },
    // ---- Combinations ----
    "result-first-with-a-question": {
      "The shot marked as the payoff is one of the last two shots": payoffInLastTwo,
      "The question asked at the start is answered by the last beat": t.MEANING,
    },
    "open-loop-to-the-reveal": {
      "The shot marked as the payoff is not among the first two shots": payoffNotInFirstTwo,
      "The reveal answers the gap the opening made": HUMAN,
    },
    "problem-to-proof": {
      "The first shot shows the problem and the last the result, in the same framing": LABELS,
    },
    "a-feeling-held": {
      "The joins into and out of the shot marked as the payoff are hard cuts": hardCutsAroundPayoff,
      "The feeling is held, and heard without music at its peak": MUSIC_AT,
    },
    "transformation-told-result-first": {
      "The first shot shows the end state and a later shot the start state": LABELS,
    },
    "fast-then-hold": {
      "Shot lengths are not all the same": notAllSame,
      "The two shots before the shot marked as the payoff are shorter on average than the first two shots": runUpShorter,
    },
    "talking-head-covered": {
      "Each jump cut (two pieces of one clip joined by a hard cut) is covered by B-roll over the join or a change of framing": jumpsCovered,
      "At least one shot's voice runs on over the start of the next shot (an L-cut)": lCut,
    },
  };
}
