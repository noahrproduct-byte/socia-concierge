// The checks for research workstream C's techniques (../seed/research/c.ts), in ../techniqueChecks.ts's vocabulary
// and built with its own tools, passed in exactly as ../techniqueChecksPhase4.ts receives them, so the integration step
// only has to spread `researchCChecks(tools)` into TECHNIQUE_CHECKS. Every evaluation line of every entry in
// RESEARCH_C is keyed here: a measured rule where the cut's data can settle it, otherwise a fixed reason. The rule
// every check keeps: never "met" without the thing the line is about, measured. A line about something the cut does
// not have (no flash join, no speed change) is "not checkable", never met: none of these lines is in MET_BY_ABSENCE.
// Pure.

import { cutSpeaks } from "@/lib/music/taste";
import { charCount, presetOf } from "@/lib/textPresets";
import { FPS, timeline } from "@/lib/studioClips/timeline";
import { cutTimes } from "@/lib/studioClips/cutCheck";
import type { EdlSegment, EdlText } from "@/lib/studioClips/types";
import type { CheckSpec, Cut, Result, Rule } from "../techniqueChecks";

/** The tools ../techniqueChecks.ts passes to ../techniqueChecksPhase4.ts, the same shape. */
export type CheckTools = {
  measure: (spec: CheckSpec, rule: Rule) => Rule;
  nc: (why: string) => Rule;
  nope: (why: string) => Result;
  met: (why: string, measured?: string, expected?: string) => Result;
  notMet: (why: string, measured?: string, expected?: string) => Result;
  judge: (yes: boolean, why: string, measured: string, expected: string) => Result;
  PICTURE: Rule; SOUND: Rule; MEANING: Rule; NOT_A_CUT: Rule;
};

/** WCAG 2.3.1: more than three flashes in any one second fails (../seed/research/c.ts flash-rate-limit). */
export const MAX_FLASHES_PER_SEC = 3;
/** WCAG 2.2.2: moving content over five seconds (../seed/research/c.ts limit-large-and-sustained-motion). */
export const MAX_SUSTAINED_MOTION_SEC = 5;
/** WCAG 1.4.8: lines no more than 80 characters (../seed/research/c.ts open-leading-and-no-justification). */
export const MAX_LINE_CHARS = 80;

const lines = (c: Cut) => c.edl.text.filter((t) => t.text.trim());
const quote = (t: EdlText) => `"${t.text.replace(/\s+/g, " ").trim()}"`;
/** A slow zoom that really moves: its scale changes over the shot. */
const zooms = (s: EdlSegment) => Boolean(s.motion?.zoom && s.motion.zoom.from !== s.motion.zoom.to);
/** Pairs of text lines on screen at the same time. */
const overlapping = (ls: EdlText[]) => {
  const out: [EdlText, EdlText][] = [];
  for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) if (ls[i].at < ls[j].end && ls[j].at < ls[i].end) out.push([ls[i], ls[j]]);
  return out;
};
/** Where a line sits: its own slot, or its preset's. */
const slotOf = (t: EdlText) => t.slot ?? presetOf(t).slot;

export function researchCChecks(t: CheckTools): Record<string, Record<string, Rule>> {
  const { measure, nc, nope, judge } = t;
  const SHOTS: CheckSpec = { about: "shots" };
  const JOINS: CheckSpec = { about: "joins", needs: ["joins"] };
  const TEXT: CheckSpec = { about: "text", needs: ["text"] };
  const SPEECH: CheckSpec = { about: "speech", needs: ["clips"] };

  const HUMAN = nc("This is a matter of taste that a person judges by watching; no software check reads it.");
  const MOTION_SEEN = nc("How a move looks as it plays (its curve, its settle, its length against its size) is seen in the drawn frames; the cut's data stores no curve or duration for text and graphic motion.");
  const PAGES = nc("Caption pages are laid out, timed and placed when the video is drawn (lib/studioClips/timeline.ts); the cut's data holds no caption pages.");
  const FACES = nc("The faces a video's text is drawn in are worked out when it is drawn, from its style and each line's preset; the cut's data does not list them.");
  const BEFORE_AFTER = nc("This compares a cut before and after a shot is moved; one cut cannot show it.");
  const SPOKEN = nc("This compares the caption words with what is heard; the cut's data holds the transcript, not the audio it came from.");

  /** "No slow zoom on a shot moves at a constant speed": the stored ease of each moving zoom. */
  const noLinearZoom = measure(SHOTS, (c) => {
    const moving = c.edl.segments.map((s, i) => ({ s, i })).filter(({ s }) => zooms(s));
    if (!moving.length) return nope("No shot in the cut carries a moving slow zoom, so there is nothing for this line to be about.");
    const linear = moving.find(({ s }) => s.motion!.zoom!.ease === "linear");
    return judge(!linear, linear ? `Shot ${linear.i + 1}'s slow zoom is linear.` : `All ${moving.length} slow zoom${moving.length === 1 ? "" : "s"} ease.`, moving.map(({ s }) => s.motion!.zoom!.ease).join(", "), "no linear zoom");
  });

  /** "Every speed change on a shot ramps in and out over more than 0 s". */
  const rampedSpeed = measure(SHOTS, (c) => {
    const changed = c.edl.segments.map((s, i) => ({ s, i })).filter(({ s }) => s.motion?.speed && s.motion.speed.rate !== 1);
    if (!changed.length) return nope("No shot in the cut changes speed, so there is nothing for this line to be about.");
    const bad = changed.find(({ s }) => !(Number.isFinite(s.motion!.speed!.rampSec) && s.motion!.speed!.rampSec > 0));
    return judge(!bad, bad ? `Shot ${bad.i + 1} changes to ${bad.s.motion!.speed!.rate}x with no ramp.` : `All ${changed.length} speed change${changed.length === 1 ? "" : "s"} ramp in and out.`, changed.map(({ s }) => `${s.motion!.speed!.rampSec} s`).join(", "), "a ramp over 0 s");
  });

  /** "No shot carries a slow zoom or handheld shake for more than 5 s": each moving shot's length on the cut. */
  const sustainedMotion = measure(SHOTS, (c) => {
    const tl = timeline(c.edl).segments;
    const moving = c.edl.segments.map((s, i) => ({ s, i, sec: tl[i].durationFrames / FPS })).filter(({ s }) => zooms(s) || (s.motion?.shake ?? 0) > 0);
    if (!moving.length) return nope("No shot in the cut carries a slow zoom or handheld shake, so there is nothing for this line to be about.");
    const long = moving.find(({ sec }) => sec > MAX_SUSTAINED_MOTION_SEC + 1e-9);
    const longest = Math.max(...moving.map((m) => m.sec));
    return judge(!long, long ? `Shot ${long.i + 1} moves for ${long.sec.toFixed(1)} s.` : `${moving.length} moving shot${moving.length === 1 ? "" : "s"}, the longest ${longest.toFixed(1)} s.`, `${longest.toFixed(1)} s`, `at most ${MAX_SUSTAINED_MOTION_SEC} s`);
  });

  /** "No more than three flash joins fall within any one second": every one-second window from a flash join. */
  const flashRate = measure(JOINS, (c) => {
    const times = cutTimes(c.edl);
    const flashes = c.edl.segments.slice(1).map((s, i) => ({ kind: s.transition ?? "cut", at: times[i] })).filter((j) => j.kind === "flash").map((j) => j.at).sort((a, b) => a - b);
    if (!flashes.length) return nope("The cut has no flash join, so there is nothing for this line to be about.");
    let most = 0, from = 0;
    for (let i = 0; i < flashes.length; i++) {
      const n = flashes.filter((x) => x >= flashes[i] && x < flashes[i] + 1).length;
      if (n > most) { most = n; from = flashes[i]; }
    }
    return judge(most <= MAX_FLASHES_PER_SEC, `${flashes.length} flash join${flashes.length === 1 ? "" : "s"}; at most ${most} in one second (from ${from.toFixed(2)} s).`, `${most} in one second`, `at most ${MAX_FLASHES_PER_SEC}`);
  });

  /** "The video uses at most two kinds of transition besides the cut". */
  const twoKinds = measure(JOINS, (c) => {
    const kinds = Array.from(new Set(c.edl.segments.slice(1).map((s) => s.transition ?? "cut").filter((k) => k !== "cut")));
    if (!kinds.length) return nope("Every join is a hard cut, so there is no other transition for this line to be about.");
    return judge(kinds.length <= 2, `The cut uses ${kinds.length} kind${kinds.length === 1 ? "" : "s"} of transition besides the cut: ${kinds.join(", ")}.`, String(kinds.length), "at most 2");
  });

  /** "Two text lines on screen at the same time use different presets". */
  const differentPresets = measure(TEXT, (c) => {
    const pairs = overlapping(lines(c));
    if (!pairs.length) return nope("No two text lines are on screen at the same time, so there is nothing for this line to be about.");
    const same = pairs.find(([a, b]) => presetOf(a).id === presetOf(b).id);
    return judge(!same, same ? `${quote(same[0])} and ${quote(same[1])} share the preset ${presetOf(same[0]).id}.` : `${pairs.length} pair${pairs.length === 1 ? "" : "s"} on screen together, each with two presets.`, same ? "same preset" : "different presets", "different presets");
  });

  /** "No two text lines on screen at the same time sit in the same slot". */
  const differentSlots = measure(TEXT, (c) => {
    const pairs = overlapping(lines(c));
    if (!pairs.length) return nope("No two text lines are on screen at the same time, so there is nothing for this line to be about.");
    const same = pairs.find(([a, b]) => slotOf(a) === slotOf(b));
    return judge(!same, same ? `${quote(same[0])} and ${quote(same[1])} both sit at the ${slotOf(same[0])}.` : `${pairs.length} pair${pairs.length === 1 ? "" : "s"} on screen together, each in its own slot.`, same ? "same slot" : "own slots", "one line a slot");
  });

  /** "No text line is longer than 80 characters". */
  const lineLength = measure(TEXT, (c) => {
    const ls = lines(c);
    const long = ls.find((x) => charCount(x.text.trim()) > MAX_LINE_CHARS);
    const most = Math.max(...ls.map((x) => charCount(x.text.trim())));
    return judge(!long, long ? `${quote(long)} has ${charCount(long.text.trim())} characters.` : `All ${ls.length} line${ls.length === 1 ? "" : "s"} have at most ${most} characters.`, `${most} characters`, `at most ${MAX_LINE_CHARS}`);
  });

  /** "In a cut where someone is heard, captions are on". */
  const captionsOn = measure(SPEECH, (c) => {
    const words = Object.fromEntries(c.clips!.map((x) => [x.id, x.words]));
    if (!cutSpeaks(c.edl.segments, words, 1)) return nope("No word is heard in the cut, so there is no speech to caption.");
    if (c.edl.captionsOff) return nope("The person switched the captions off themselves; this line is about SOCIA's own choice.");
    return judge(c.edl.captions != null, c.edl.captions ? "Someone is heard and the captions are on (from the transcript)." : "Someone is heard and the cut has no captions.", c.edl.captions ? "captions on" : "captions off", "captions on");
  });

  return {
    // ---- Animation ----
    "ease-never-linear": {
      "No slow zoom on a shot moves at a constant speed": noLinearZoom,
      "No move looks mechanical": MOTION_SEEN,
      "The motion feels natural to a person watching": HUMAN,
    },
    "entrance-decelerates-exit-accelerates": {
      "Each move's curve matches its role: arriving, leaving or moving": MOTION_SEEN,
      "Arrivals settle and exits do not linger": MOTION_SEEN,
      "The motion feels right to a person watching": HUMAN,
    },
    "duration-scales-with-distance-and-size": {
      "Each move lasts in proportion to its size": MOTION_SEEN,
      "No move reads as rushed or slow": MOTION_SEEN,
      "The pace of the motion feels right to a person watching": HUMAN,
    },
    "exits-shorter-than-entrances": {
      "Each text or graphic leaves faster than it arrived": MOTION_SEEN,
      "No exit overlaps the next entrance": MOTION_SEEN,
    },
    "quiet-or-expressive-motion-tier": {
      "Expressive motion appears at no more than one or two moments": MOTION_SEEN,
      "The video does not feel busy to a person watching": HUMAN,
    },
    "one-thing-moves-at-a-time": {
      "No text line comes in while a punch-in or zoom is moving": MOTION_SEEN,
      "The eye lands first on the intended element": t.PICTURE,
      "Nothing competes for attention, to a person watching": HUMAN,
    },
    "motion-has-a-job": {
      "Every move can be given a purpose": nc("Why a move was made is not recorded in the cut's data."),
      "No move feels decorative to a person watching": HUMAN,
    },
    "anticipation-before-emphasis": {
      "A pause or a dip comes just before the emphasised moment": nc("Which moment is the emphasised one, and whether the picture or sound pauses before it, is seen and heard, not held in the cut's data."),
      "The emphasis lands harder, to a person watching": HUMAN,
    },
    "kinetic-type-follows-the-speech": {
      "Each phrase comes in with its spoken word": PAGES,
      "Every phrase is readable while it moves": MOTION_SEEN,
      "The type helps the delivery, to a person watching": HUMAN,
    },
    "speed-ramp-eased-not-stepped": {
      "Every speed change on a shot ramps in and out over more than 0 s": rampedSpeed,
      "The ramped motion has no judder": t.PICTURE,
      "The ramp marks a moment worth marking, to a person watching": HUMAN,
    },
    "callout-or-zoom-to-explain": {
      "The highlighted thing is the one being named": t.PICTURE,
      "The viewer finds the detail at once, to a person watching": HUMAN,
    },
    "limit-large-and-sustained-motion": {
      "No shot carries a slow zoom or handheld shake for more than 5 s": sustainedMotion,
      "No large whole-frame motion runs long": t.PICTURE,
    },
    "flash-rate-limit": {
      "No more than three flash joins fall within any one second": flashRate,
      "The picture itself has no more than three flashes in any second": nc("Flashes in the footage itself need the brightness of each frame, which the cut's data does not hold."),
    },
    // ---- Transitions ----
    "transition-chosen-for-meaning": {
      "The video uses at most two kinds of transition besides the cut": twoKinds,
      "Each transition that is not a cut fits what the join means": HUMAN,
    },
    "match-cut-on-a-real-match": {
      "The shared shape, movement or sound lines up across the cut": t.PICTURE,
      "The join feels intended, to a person watching": HUMAN,
    },
    "smash-cut-needs-contrast-and-context": {
      "The smash is a hard cut": nc("Which join is meant as the smash is not recorded in the cut's data."),
      "The contrast is strong and the setup is there, to a person watching": HUMAN,
    },
    // ---- Timeline ----
    "j-cut-leads-the-next-shot": {
      "A shot's sound starts before its picture": nc("The editor has no J-cut: no field in the cut's data lets a shot's sound start before its picture."),
      "The lead draws the viewer forward, to a person watching": HUMAN,
    },
    "anchor-overlays-to-their-shot": {
      "After a shot is moved, its text is still on it": BEFORE_AFTER,
    },
    "keep-the-way-back": {
      "An earlier version of the cut can be restored": nc("Whether earlier versions of a cut are kept is not part of the cut's data."),
    },
    // ---- Fundamentals ----
    "cut-for-emotion-then-story-then-rhythm": { "Each cut serves the moment's feeling and story before its continuity": HUMAN },
    "give-the-viewer-what-they-need-before-they-ask": { "Each cut arrives as the viewer wants the next thing, to a person watching": HUMAN },
    "cut-on-the-thought": { "A cut out of a talking head falls at the end of a thought, near a blink": t.PICTURE },
    "continuity-and-the-line": { "A subject keeps its screen direction across cuts unless the cross is shown": t.PICTURE },
    // ---- Typography ----
    "text-contrast-over-footage": {
      "Each line's text holds its contrast against every frame behind it": t.PICTURE,
      "Every line reads easily, to a person watching on a phone": HUMAN,
    },
    "two-level-text-hierarchy": {
      "Two text lines on screen at the same time use different presets": differentPresets,
      "The eye reads the intended line first, to a person watching": HUMAN,
    },
    "reading-rate-budget": {
      "A line too long for its time is shortened rather than flashed": HUMAN,
      "Every line can be read in full, to a person watching": HUMAN,
    },
    "size-and-weight-tested-on-the-device": {
      "Every line reads easily on a phone at arm's length": t.PICTURE,
    },
    "caps-for-short-text-with-letterspacing": {
      "Text in capitals is a label or a short hit, not a sentence": t.MEANING,
      "Capital text looks well spaced, to a person watching": HUMAN,
    },
    "one-or-two-typefaces-by-role": {
      "The video's text and captions use at most two typefaces": FACES,
      "The pairing looks intended, to a person watching": HUMAN,
    },
    "open-leading-and-no-justification": {
      "No text line is longer than 80 characters": lineLength,
      "Stacked lines have room between them and are not justified": t.PICTURE,
    },
    "calm-colour-pairs": {
      "No coloured text vibrates against what is behind it, to a person watching": t.PICTURE,
    },
    // ---- Captions ----
    "mixed-case-for-sentences": {
      "Captions that carry sentences are not in capitals": PAGES,
      "The captions read easily, to a person watching": HUMAN,
    },
    "captions-present-in-sync-and-complete": {
      "In a cut where someone is heard, captions are on": captionsOn,
      "The caption words match what is said": SPOKEN,
    },
    "non-speech-sound-and-speakers": {
      "Each sound that carries meaning has a cue": t.SOUND,
      "Each unseen speaker is identified": t.PICTURE,
    },
    "caption-line-breaks-by-phrase": {
      "No caption page ends on an article, a conjunction or a preposition, or splits a name": PAGES,
    },
    "edit-captions-by-deletion-not-rewording": {
      "Every caption word is a word that was said": SPOKEN,
      "The captions keep what the speaker meant, to a person reading them": HUMAN,
    },
    "design-for-sound-off": {
      "The premise is clear with the sound off, to a person watching on mute": HUMAN,
    },
    "caption-minimum-time-and-audio-alignment": {
      "Every caption page is up at least 20 frames and starts within 2 frames of its audio": PAGES,
      "There are at least 2 frames between consecutive pages": PAGES,
    },
    "caption-pages-respect-the-cut": {
      "No caption page starts or ends within half a second of a cut unless its speech crosses the cut": PAGES,
    },
    "captions-never-block-faces-or-featured-text": {
      "No caption page covers a face, on-screen text or a key graphic": t.PICTURE,
    },
    "check-auto-captions-for-meaning-flips": {
      "Every negation, number, price and name in the captions matches the audio": SPOKEN,
    },
    "numbers-consistent-in-captions": {
      "Numbers are written the same way in every caption and text line": PAGES,
    },
    // ---- Composition ----
    "thirds-then-break-on-purpose": {
      "The subject's place in the frame is a choice: thirds, centre or edge": t.PICTURE,
      "The framing serves the shot, to a person watching": HUMAN,
    },
    "reframe-landscape-to-vertical-by-subject": {
      "The subject stays in the vertical frame throughout the shot": t.PICTURE,
      "No burnt-in text is cut off": t.PICTURE,
    },
    "punch-in-purpose": {
      "Each punch-in has a reason that can be named": nc("Why a punch-in was made is not recorded in the cut's data."),
      "The face stays clear of the text and is not clipped in the tight frame": t.PICTURE,
    },
    "one-focal-point-per-moment": {
      "No two text lines on screen at the same time sit in the same slot": differentSlots,
      "The eye has one place to go, to a person watching": HUMAN,
    },
    "eyes-on-the-upper-third": {
      "A person's eyes sit near the upper third line, with headroom fitting the shot size": t.PICTURE,
    },
    "lead-room-follows-the-gaze": {
      "A subject looking or moving sideways has more room ahead than behind": t.PICTURE,
    },
    "plan-the-text-zone-first": {
      "Every text line sits in a slot the platform's interface leaves clear": nc("Where a line lands against the platform's interface is worked out when the video is drawn (lib/textRender.ts, inside the safe zone); the cut's data does not hold the result."),
      "No caption or text line covers the face": t.PICTURE,
    },
    "fit-with-bars-when-the-crop-loses-the-shot": {
      "A wide shot whose point is its width is shown whole": t.PICTURE,
      "The bars look intended, to a person watching": HUMAN,
    },
    "layers-direct-the-eye": {
      "The focal layer is the sharpest and most contrasted in the frame": t.PICTURE,
      "The eye lands on the subject, to a person watching": HUMAN,
    },
    // ---- Combinations ----
    "screen-demo-that-explains": {
      "Each step is held long enough to follow": HUMAN,
      "The zoom or callout lands on the thing each step names": t.PICTURE,
    },
    "join-with-meaning": {
      "Each join that is not a plain cut has a meaning that can be named": HUMAN,
      "No more than three flash joins fall within any one second": flashRate,
    },
    "readable-text-stack": {
      "Two text lines on screen at the same time use different presets": differentPresets,
      "No two text lines on screen at the same time sit in the same slot": differentSlots,
    },
    "sound-off-caption-stack": {
      "In a cut where someone is heard, captions are on": captionsOn,
      "No caption page covers a face, on-screen text or a key graphic": t.PICTURE,
    },
    "subject-and-text-share-the-frame": {
      "No caption or text line covers the face": t.PICTURE,
      "The person and the words both read, to a person watching": HUMAN,
    },
    "motion-that-settles": {
      "No shot carries a slow zoom or handheld shake for more than 5 s": sustainedMotion,
      "The motion feels calm and designed, to a person watching": HUMAN,
    },
    "legible-type-kit": {
      "The video's text and captions use at most two typefaces": FACES,
      "Every line reads easily on a phone at arm's length": t.PICTURE,
    },
  };
}

