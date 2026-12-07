// The checks for the techniques added in Phase 4 (2026-12-07), in ./techniqueChecks.ts's vocabulary and built with
// its own tools (passed in, so every rule here is registered there: measured lines need what they read, and a line
// no cut can settle is fixed). The same rule holds: never "met" without the thing the line is about, measured. Pure.

import { cutSpeaks } from "@/lib/music/taste";
import { fitTextToShots } from "@/lib/studioClips/cutCheck";
import { isAutoFrame } from "@/lib/studioClips/jumpCuts";
import { LIMITS as GRADE_LIMITS } from "@/lib/studioClips/grade";
import { shotHasSpeech } from "@/lib/studioClips/shotSound";
import { findTakes, type TakeClip } from "@/lib/studioClips/takes";
import { QUIET_ROOM_VOLUME } from "@/lib/studioClips/teach";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { EdlSegment } from "@/lib/studioClips/types";
import type { CheckSpec, Cut, Result, Rule } from "./techniqueChecks";

type Tools = {
  measure: (spec: CheckSpec, rule: Rule) => Rule;
  nc: (why: string) => Rule;
  nope: (why: string) => Result;
  met: (why: string, measured?: string, expected?: string) => Result;
  notMet: (why: string, measured?: string, expected?: string) => Result;
  judge: (yes: boolean, why: string, measured: string, expected: string) => Result;
  PICTURE: Rule; SOUND: Rule; MEANING: Rule; NOT_A_CUT: Rule;
  openingByTime: Rule; openingEndsBeforePayoff: Rule;
};

const wordsOf = (clips: ClipForEdl[]) => Object.fromEntries(clips.map((c) => [c.id, c.words]));
const takeClip = (c: ClipForEdl): TakeClip => ({ id: c.id, position: c.position, durationSec: c.durationSec, words: c.words });
/** A framing as a key; no frame is the clip's own framing. */
const framing = (s: EdlSegment) => (s.frame ? `${s.frame.zoom},${s.frame.x},${s.frame.y}` : "1,0.5,0.5");
/** A piece the person framed: a frame that is neither the punch-in jumpCuts.ts sets nor the identity. */
const personFramed = (s: EdlSegment) => Boolean(s.frame) && !isAutoFrame(s.frame) && framing(s) !== "1,0.5,0.5";

export function phase4Checks(t: Tools): Record<string, Record<string, Rule>> {
  const { measure, nc, nope, met, notMet, judge } = t;
  const SPEECH: CheckSpec = { about: "speech", needs: ["clips"] };
  const SHOTS: CheckSpec = { about: "shots" };

  const quietBroll = measure(SPEECH, (c: Cut) => {
    const words = wordsOf(c.clips!);
    const spoken = c.edl.segments.map((s) => shotHasSpeech(words[s.clipId], s.in, s.out));
    if (!c.edl.segments.some((s, i) => spoken[i] && s.volume !== 0)) return nope("No one is heard in this cut, so its shots keep their sound and this line is not about it.");
    const silent = c.edl.segments.map((s, i) => ({ s, i })).filter(({ s, i }) => !spoken[i] && s.volume == null && !s.sound);
    const kept = c.edl.segments.map((s, i) => ({ s, i })).filter(({ s, i }) => !spoken[i] && (s.volume != null || s.sound));
    if (!silent.length && !kept.length) return nope("Every shot has words of its own, so there is no shot without words for this line to be about.");
    return judge(!silent.length, silent.length ? `Shot ${silent[0].i + 1} has no words of its own and plays its camera sound.` : `${kept.length} shot${kept.length === 1 ? "" : "s"} without words, each muted, set by the person or marked for its sound.`, `${silent.length} with camera sound`, "none");
  });

  const roomLow = measure(SHOTS, (c: Cut) => {
    if (!c.edl.actionSound) return nope("The action's sound does not lead in this cut (it is not set), so this line is not about it.");
    const others = c.edl.segments.map((s, i) => ({ s, i })).filter(({ s }) => !s.sound);
    if (!others.length) return nope("Every shot is marked for its sound, so there is no other shot to play low.");
    const off = others.find(({ s }) => s.volume !== QUIET_ROOM_VOLUME);
    return judge(!off, off ? `Shot ${off.i + 1} plays at ${off.s.volume ?? 1} of its level.` : `${others.length} shot${others.length === 1 ? "" : "s"} at ${QUIET_ROOM_VOLUME}.`, off ? String(off.s.volume ?? 1) : String(QUIET_ROOM_VOLUME), String(QUIET_ROOM_VOLUME));
  });

  const voiceLeads = measure(SPEECH, (c: Cut) => {
    if (!cutSpeaks(c.edl.segments, wordsOf(c.clips!))) return nope("Fewer than 8 words are heard, so no one is talking for this line to be about.");
    return judge(!c.edl.actionSound, c.edl.actionSound ? "Someone talks and the action's sound is set to lead." : "Someone talks and the action's sound does not lead.", c.edl.actionSound ? "action sound leads" : "voice leads", "voice leads");
  });

  const jumpFraming = measure({ about: "joins", needs: ["joins"] }, (c: Cut) => {
    const segs = c.edl.segments;
    const jumps = segs.map((s, i) => i).filter((i) => i > 0 && segs[i].clipId === segs[i - 1].clipId && (segs[i].transition ?? "cut") === "cut" && !(personFramed(segs[i]) && personFramed(segs[i - 1])));
    if (!jumps.length) return nope("The cut has no jump cut (two pieces of one clip joined by a hard cut) that SOCIA framed, so there is nothing for this line to be about.");
    const same = jumps.find((i) => framing(segs[i]) === framing(segs[i - 1]));
    return judge(same === undefined, same === undefined ? `All ${jumps.length} jump cut${jumps.length === 1 ? "" : "s"} change the framing.` : `Shot ${same + 1} joins shot ${same} by a jump cut at the same framing.`, `${jumps.length - (same === undefined ? 0 : 1)} of ${jumps.length} change`, "every jump cut changes the framing");
  });

  const textFits = measure({ about: "text", needs: ["text", "joins"] }, (c: Cut) => {
    const r = fitTextToShots(c.edl);
    return judge(!r.fixed.length, r.fixed.length ? `The text fit would move a line: ${r.fixed[0]}.` : "Every line starts and ends with its shot, or is placed well across a cut.", `${r.fixed.length} to move`, "none to move");
  });

  /** The clips the cut uses, as takes. */
  const used = (c: Cut) => { const ids = new Set(c.edl.segments.map((s) => s.clipId)); return c.clips!.filter((x) => ids.has(x.id)); };
  const oneTake = measure(SPEECH, (c: Cut) => {
    const u = used(c);
    if (!u.some((x) => (x.words?.length ?? 0) >= 3)) return nope("No clip in the cut says 3 words or more, so no two can be takes of one line.");
    const g = findTakes(u.map(takeClip)).groups[0];
    return judge(!g, g ? `${g.clipIds.length} clips in the cut say the same line.` : "No two clips in the cut say the same line.", g ? `${g.clipIds.length} takes of one line` : "one take a line", "one take a line");
  });
  const cleanestTake = measure(SPEECH, (c: Cut) => {
    const ids = new Set(c.edl.segments.map((s) => s.clipId));
    const groups = findTakes(c.clips!.map(takeClip)).groups.filter((g) => g.clipIds.some((id) => ids.has(id)));
    if (!groups.length) return nope("No line in the cut was filmed more than once among the clips given.");
    const off = groups.find((g) => !ids.has(g.keep));
    return judge(!off, off ? `A take of one line is in the cut, but not the cleanest (${off.why}).` : `The cleanest take of each of ${groups.length} line${groups.length === 1 ? "" : "s"} filmed more than once is the one used.`, off ? "another take" : "the cleanest", "the cleanest take");
  });

  const duckOn = measure(SPEECH, (c: Cut) => {
    const st = c.edl.soundtrack;
    if (!st) return nope("The cut has no music, so there is nothing to duck.");
    if (!cutSpeaks(c.edl.segments, wordsOf(c.clips!), 1)) return nope("No word is heard in the cut, so there is no speech to duck under.");
    return judge(st.duck === true, st.duck ? "Ducking is on: the renderer holds the music at 0.4 of its level under each word (lib/studioClips/musicDuck.ts)." : "Someone is heard and the music plays at one level.", st.duck ? "ducking on" : "ducking off", "ducking on");
  });

  const peaksUnder = measure(SHOTS, (c: Cut) => {
    const f = c.edl.finish;
    if (!f?.sound) return nope("Audio cleanup is not on in this cut.");
    const peaks = Object.values(f.sounds ?? {}).map((x) => x?.after?.peakDb).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
    if (!peaks.length) return nope("Audio cleanup is on, but no clip's sound was measured after it.");
    const top = Math.max(...peaks);
    return judge(top <= -1 + 0.05, `The highest measured peak after cleanup is ${top} dB.`, `${top} dB`, "at most -1 dB");
  });

  const gradeInLimits = measure(SHOTS, (c: Cut) => {
    const grades = Object.values(c.edl.finish?.grades ?? {});
    if (!grades.length) return nope("No colour correction is on this cut.");
    for (const g of grades) for (const [k, [lo, hi]] of Object.entries(GRADE_LIMITS) as [keyof typeof GRADE_LIMITS, readonly [number, number]][]) {
      const v = g?.params?.[k];
      if (typeof v !== "number" || !Number.isFinite(v)) return nope(`A correction's ${k} is not a number, so the corrections cannot be measured.`);
      if (v < lo - 1e-9 || v > hi + 1e-9) return notMet(`A correction sets ${k} to ${v}, outside ${lo} to ${hi}.`, `${k} ${v}`, `${lo} to ${hi}`);
    }
    return met(`${grades.length} correction${grades.length === 1 ? "" : "s"}, each inside SOCIA's limits.`, `${grades.length} inside`, "every correction inside the limits");
  });

  const RENDERED = nc("This is about the rendered file (its frames and sound), which the cut's data does not hold; the render check reads it in the browser (lib/studioClips/renderCheck.ts).");
  const DRAWN = (what: string) => nc(`${what} is worked out when the video is drawn, from the cut's settings; the cut's data does not hold the result.`);

  return {
    // ---- In the seed: editor rules ----
    "voice-first-quiet-b-roll": {
      "In a cut where someone is heard, every shot with no words of its own plays without its camera sound, unless the person set its level or the shot is marked for its sound": quietBroll,
    },
    "action-sound-leads": {
      "With no one talking and a shot marked for its sound, every other shot plays at 0.08 of its level": roomLow,
      "With someone talking (8 words or more heard), the action's sound does not lead": voiceLeads,
    },
    "punch-in-for-variety": {
      "Each jump cut (two pieces of one clip joined by a hard cut) changes the framing, unless the person framed both pieces": jumpFraming,
    },
    "text-starts-and-ends-with-its-shot": {
      "No text line comes in under 0.9 s before a cut and runs on into the next shot, and none spills under 0.6 s past a cut": textFits,
    },
    "one-take-per-line": {
      "No two clips that say the same line are both in the cut": oneTake,
      "The take in the cut is the cleanest of its line": cleanestTake,
    },
    "safe-zone-for-text": {
      "Every text line is laid out inside the zone Instagram Reels and TikTok leave clear": DRAWN("Where a line lands in pixels (lib/textRender.ts layoutTextLayer, inside the safe zone)"),
    },
    // ---- In the seed: combinations ----
    "hero-shot-with-action-sound": {
      "The opening shot shows the result in motion within 2 s": t.PICTURE,
      "The action's sound is heard at that moment, over the music": t.SOUND,
    },
    "hero-shot-with-premise-line": {
      "The opening line is on screen by 0.3 s": t.openingByTime,
      "The line ends before the payoff": t.openingEndsBeforePayoff,
    },
    // ---- Held back (./seed/heldBack.ts) ----
    "cuts-land-on-musical-moments": {
      "A cut lands within 0.08 s of each place the music lifts, where one is within 0.6 s of it": nc("Where a reference's music lifts is measured from that music in the browser and is not kept in the cut's data."),
    },
    "music-ducks-under-speech": {
      "With someone heard over music, ducking is on, so the music sits at 0.4 of its level under the speech": duckOn,
    },
    "music-levels-by-speech": {
      "A track added to a talking cut starts at 0.35 with the clips at 1; to a cut without talk at 0.85 with the clips at 0.2": nc("The levels a track started at are not kept: the cut holds its levels as they are now, which the person may have changed since."),
    },
    "music-starts-on-lift": {
      "The music starts on its strongest measured stretch, on a beat when the track has one": nc("This needs the track's measured levels and beat, which the cut's data does not hold (only where its music starts)."),
    },
    "caption-motion-in-emphasis-out": {
      "Each motion caption keeps a still hold of at least 10 frames, its entrance and exit never under 2 frames each": DRAWN("A motion caption's phases (lib/studioClips/captionMotion.ts fitPhases)"),
    },
    "even-speech-level": {
      "After cleanup, no clip's measured peak is above -1 dB": peaksUnder,
    },
    "inspect-the-render": {
      "The finished file has no render fault: its length and size match the cut, no black or frozen shot, sound present without dropouts": RENDERED,
      "Its sound does not clip and averages between -30 and -8 dB": RENDERED,
    },
    "text-clear-of-the-face": {
      "No text line, graphic or caption covers the person's head where one is found": t.PICTURE,
    },
    "grade-only-to-fix": {
      "Every correction on the cut stays inside SOCIA's limits (exposure -0.6 to 0.8, contrast 0.9 to 1.2, saturation 0.9 to 1)": gradeInLimits,
    },
    "native-text-voice": {
      "Each line is a few plain words with no hashtag, no dash, at most one emoji at the end and no marketing word": t.NOT_A_CUT,
    },
    "filming-direction-names-spot-and-camera": {
      "Each filmed shot names the spot, the camera position and move, and what is in frame first": t.NOT_A_CUT,
    },
    "no-setup-opening": {
      "The first two seconds show the conflict, the surprise or the result, or say the line that makes the point": t.PICTURE,
      "No opening line announces what is coming": t.MEANING,
    },
    "slow-push-or-hold": {
      "Shots of a place or product carry a slow push or glide rather than sitting still": t.PICTURE,
    },
    "one-hue-one-accent": {
      "At most one accent colour, and it appears in the footage": t.PICTURE,
    },
  };
}

