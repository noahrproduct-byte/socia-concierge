// The checks for research B2's entries (../seed/research/b2.ts), in ../techniqueChecks.ts's vocabulary and built with
// its own tools (CheckTools), so the same rule holds: never "met" without the thing the line is about, measured. Two
// lines are measured (text on the beat, text up long enough to read); every other line is about what is heard, what
// the picture shows or a person's judgement, and says so. Pure.

import { PACING, minReadSec } from "@/lib/studioClips/pacing";
import type { CheckTools, Cut, Rule } from "../techniqueChecks";

const TOL = 0.05;
const s2 = (n: number) => `${n.toFixed(2)} s`;
const lines = (c: Cut) => c.edl.text.filter((t) => t.text.trim());

export function researchChecksB2(t: CheckTools): Record<string, Record<string, Rule>> {
  const { measure, nc, judge, PICTURE, SOUND } = t;
  const HUMAN = nc("This is a person's judgement of fit or taste, which no software check reads.");
  const MUSIC_INSIDE = nc("The cut holds one track and where it starts, not where its bars, sections or ending fall, so what happens inside the music is not in the cut's data.");
  const NO_BARS = nc("The cut's tempo gives the beats and one beat's time, not which beat starts a bar, so cuts on bars cannot be told from cuts between them.");
  const RIGHTS = nc("A track's library, licence and the account's type are not in the cut's data.");

  /** Each text line starts on a beat, within the editor's own tolerance for cuts (lib/studioClips/pacing.ts). */
  const textOnBeat = measure({ about: "text", needs: ["text", "beat"] }, (c: Cut) => {
    const { bpm, offsetSec } = c.beat!;
    const period = 60 / bpm;
    const tol = Math.min(PACING.beatToleranceSec, period / 4);
    const off = (at: number) => Math.abs(at - (offsetSec + Math.round((at - offsetSec) / period) * period));
    const ls = lines(c);
    const bad = ls.find((x) => off(x.at) > tol + 1e-9);
    return judge(!bad, bad ? `"${bad.text}" starts ${s2(off(bad.at))} from the nearest beat.` : `All ${ls.length} line${ls.length === 1 ? "" : "s"} start within ${s2(tol)} of a beat (${Math.round(bpm)} BPM).`, bad ? s2(off(bad.at)) : "on the beat", `within ${s2(tol)} of a beat`);
  });

  /** Every line is up at least its reading time (minReadSec, the editor's own). */
  const readable = measure({ about: "text", needs: ["text"] }, (c: Cut) => {
    const ls = lines(c);
    const short = ls.find((x) => x.end - x.at < minReadSec(x.text) - TOL);
    return judge(!short, short ? `"${short.text}" is up ${(short.end - short.at).toFixed(1)} s and needs ${minReadSec(short.text).toFixed(1)} s.` : `All ${ls.length} line${ls.length === 1 ? "" : "s"} are up long enough to read.`, short ? `${(short.end - short.at).toFixed(1)} s` : "long enough", "each line up at least minReadSec of its words");
  });

  return {
    "music-chosen-by-mood-then-tempo": {
      "The track's feel matches the feeling the video is meant to have, to a person listening": HUMAN,
      "The track's energy and tempo suit the pace of the footage, judged by ear": SOUND,
    },
    "music-complements-or-contrasts-picture": {
      "Whether the music agrees with or plays against the picture is a choice that can be stated": nc("Why a track was chosen is not recorded in the cut's data."),
      "The relation works for a person watching": HUMAN,
    },
    "music-energy-follows-song-parts": {
      "A section change or the end of a build in the music lands on the payoff": MUSIC_INSIDE,
      "The build feels earned to a person watching": HUMAN,
    },
    "music-trimmed-at-bar-boundaries": {
      "Any cut inside the music falls on a bar or song-part line": MUSIC_INSIDE,
      "No splice in the music can be heard": SOUND,
    },
    "music-ends-on-its-own-ending": {
      "The music ends on its own final hit or chord, at the last important frame": MUSIC_INSIDE,
      "No splice in the music can be heard": SOUND,
    },
    "calm-pace-cuts-on-bars": {
      "Cuts on the music land on its bars or phrases more than on the beats between them": NO_BARS,
      "The pace feels calm to a person watching": HUMAN,
    },
    "silence-before-payoff": {
      "Before a payoff, the music stops or drops to a bed and returns at it": SOUND,
    },
    "deliberate-off-beat-moment": {
      "Each cut that breaks the beat pattern falls at a moment chosen for it": nc("Which cut was meant to break the pattern is not recorded; an off-beat cut cannot be told from a mistake."),
      "The break reads as intended, not as a mistake": HUMAN,
    },
    "text-lands-on-beat-markers": {
      "Each text line starts within the editor's beat tolerance of a beat of the music": textOnBeat,
      "Every text line is up at least its reading time": readable,
      "The text changes feel designed to a person watching": HUMAN,
    },
    "platform-sound-rights-and-trending": {
      "The track comes from a library the account type may use on the platform it is posted to": RIGHTS,
    },
    "opening-must-read-without-sound": {
      "A text or picture element carries the hook in the first two seconds": PICTURE,
    },
    "audio-loop-or-bookend": {
      "The first and last sound match at the loop point": SOUND,
    },
    "music-fits-and-finishes": {
      "The track suits the feeling, fits the length without a heard splice, and ends on its own ending": SOUND,
    },
    "grid-for-the-feel": {
      "Cuts and text follow one chosen unit of the music, with exceptions only at moments chosen for them": NO_BARS,
    },
    "brand-safe-trend-sound": {
      "The sound is from a library the account may use, fits the feeling, and the opening reads muted": RIGHTS,
    },
  };
}
