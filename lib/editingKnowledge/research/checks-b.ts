// The checks for research B's techniques (../seed/research/b.ts, 2026-12-07), in ../techniqueChecks.ts's vocabulary
// and built with its own tools, passed in the way ../techniqueChecksPhase4.ts takes them, so the integration step can
// spread this map into TECHNIQUE_CHECKS. Every evaluation line of every entry in RESEARCH_B is keyed here: the three a
// cut's data can decide are measured; every other line is fixed as not checkable, with why, and its criteria are in
// the entry for Phase 8. The rule of the file it joins holds: never "met" without the thing the line is about,
// measured. Each measured rule also guards its own data, so it says the same with a measure that checks nothing. Pure.

import { cutSpeaks } from "@/lib/music/taste";
import { sentenceEnd } from "@/lib/studioClips/cutCheck";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { CheckSpec, Cut, Result, Rule } from "../techniqueChecks";

export type ToolsB = {
  measure: (spec: CheckSpec, rule: Rule) => Rule;
  nc: (why: string) => Rule;
  nope: (why: string) => Result;
  judge: (yes: boolean, why: string, measured: string, expected: string) => Result;
  PICTURE: Rule; SOUND: Rule; MEANING: Rule;
};

/** A word that ends a sentence, as the cut check reads one (lib/studioClips/cutCheck.ts SENTENCE_END). */
const SENTENCE_END = /[.!?…]["')\]]?$/;
/** How far inside a word a cut must fall to split it: transcript times are not exact to the millisecond. */
const INSIDE_SEC = 0.02;
const byIdOf = (clips: ClipForEdl[]) => new Map(clips.map((c) => [c.id, c]));
const wordsOf = (clips: ClipForEdl[]) => Object.fromEntries(clips.map((c) => [c.id, c.words]));

export function researchChecksB(t: ToolsB): Record<string, Record<string, Rule>> {
  const { measure, nc, nope, judge } = t;
  const SPEECH_AT_JOINS: CheckSpec = { about: "speech", needs: ["clips", "joins"] };
  const SPEECH: CheckSpec = { about: "speech", needs: ["clips"] };

  /** Every voice tail ends at the end of the sentence it carries, or at a pause (the cut check's sentenceEnd). */
  const tailsEndOnSentences = measure(SPEECH_AT_JOINS, (c: Cut) => {
    if (!c.clips?.length) return nope("No clips were given, so the speech a tail carries is unknown.");
    const byId = byIdOf(c.clips);
    const tails = c.edl.segments.map((s, i) => ({ s, i })).filter(({ s, i }) => i < c.edl.segments.length - 1 && (s.voiceTail ?? 0) > 0 && s.volume !== 0);
    if (!tails.length) return nope("No shot carries its voice over the next one, so there is no tail for this line to be about.");
    let judged = 0;
    for (const { s, i } of tails) {
      const clip = byId.get(s.clipId);
      const words = clip?.words ?? [];
      if (!words.some((w) => SENTENCE_END.test(w.text.trim()))) return nope(`Shot ${i + 1}'s clip has no punctuated transcript, so where its sentences end is unknown.`);
      const end = s.out + (s.voiceTail ?? 0);
      if (!words.some((w) => w.startMs / 1000 < end && w.endMs / 1000 > s.in)) continue;
      judged++;
      const runsOn = sentenceEnd(clip, { in: s.in, out: end });
      if (runsOn != null) return judge(false, `Shot ${i + 1}'s voice tail stops at ${end.toFixed(2)} s of its clip, inside a sentence that ends at ${runsOn} s.`, `ends at ${end.toFixed(2)} s`, `the sentence's end (${runsOn} s) or a pause`);
    }
    if (!judged) return nope("No voice tail carries a transcribed word, so there is no sentence for this line to be about.");
    return judge(true, `${judged} voice tail${judged === 1 ? "" : "s"}, each ending where its sentence ends or at a pause.`, `${judged} on a sentence's end or a pause`, "every tail on a sentence's end or a pause");
  });

  /** No join cuts through a spoken word: the sound leaving a shot (with its tail) and the sound entering the next. */
  const noCutInsideAWord = measure(SPEECH_AT_JOINS, (c: Cut) => {
    if (!c.clips?.length) return nope("No clips were given, so where the words are is unknown.");
    const byId = byIdOf(c.clips);
    const segs = c.edl.segments;
    const inside = (clipId: string, at: number) => (byId.get(clipId)?.words ?? []).find((w) => w.startMs / 1000 < at - INSIDE_SEC && w.endMs / 1000 > at + INSIDE_SEC);
    let read = 0;
    for (let i = 1; i < segs.length; i++) {
      const prev = segs[i - 1], s = segs[i];
      const sides: { clipId: string; at: number; heard: boolean; where: string }[] = [
        { clipId: prev.clipId, at: prev.out + (prev.voiceTail ?? 0), heard: prev.volume !== 0, where: `the end of shot ${i}` },
        { clipId: s.clipId, at: s.in, heard: s.volume !== 0, where: `the start of shot ${i + 1}` },
      ];
      for (const side of sides) {
        if (!side.heard || !(byId.get(side.clipId)?.words?.length)) continue;
        read++;
        const w = inside(side.clipId, side.at);
        if (w) return judge(false, `The cut at ${side.where} falls inside the word "${w.text.trim()}".`, `inside "${w.text.trim()}"`, "between words");
      }
    }
    if (!read) return nope("No clip at a join has transcribed, heard words, so no cut can be said to miss them.");
    return judge(true, `${read} side${read === 1 ? "" : "s"} of a join with words read; none falls inside a word.`, "no cut inside a word", "between words");
  });

  /** With speech over music, the music is set below the clips' own sound or ducks under it. */
  const musicUnderVoice = measure(SPEECH, (c: Cut) => {
    const st = c.edl.soundtrack;
    if (!st) return nope("The cut has no music, so there is nothing to sit under the voice.");
    if (!c.clips?.length) return nope("No clips were given, so whether anyone is heard is unknown.");
    if (!cutSpeaks(c.edl.segments, wordsOf(c.clips), 1)) return nope("No word is heard in the cut, so there is no voice for the music to sit under.");
    const under = st.duck === true || st.musicVolume === 0 || st.musicVolume < st.originalVolume;
    const why = st.duck ? "The music ducks under the speech." : st.musicVolume === 0 ? "The music is silent." : st.musicVolume < st.originalVolume ? `The music is set at ${st.musicVolume}, below the clips at ${st.originalVolume}.` : `Someone is heard and the music is set at ${st.musicVolume}, not below the clips at ${st.originalVolume}, with no ducking.`;
    return judge(under, why, st.duck ? "ducking on" : `music ${st.musicVolume}, clips ${st.originalVolume}`, "music below the clips, or ducking on");
  });

  const HEARD = nc("This is about how the sound plays once mixed (its loudness, its joins, its layers), which the cut's data does not hold; it is judged by listening to the cut.");
  const TASTE = nc("This is a matter of taste a person judges by watching and listening; no software check reads it.");
  const TRACK = nc("This needs to know what is in the music track (whether it has sung words), which the cut's data does not hold.");
  const RIGHTS = nc("This needs where the track came from and the account's type, which the cut's data does not hold.");
  const LOUDNESS = nc("This needs the finished file's loudness in LUFS and its true peak, which SOCIA does not measure; the render check reads average level in dB in the browser (lib/studioClips/renderCheck.ts).");
  const NO_FIELD = (what: string) => nc(`The editor has no field for ${what}, so the cut's data cannot show it.`);

  return {
    "music-no-lyrics-under-speech": {
      "Where speech is heard, the music under it has no sung words": TRACK,
      "The speech can be followed on a phone speaker": TASTE,
    },
    "music-rights-by-platform": {
      "The track comes from a library the account type may use on the platform it is posted to": RIGHTS,
    },
    "music-or-no-music": {
      "Without music, the speech and the action's sound are clearly heard": t.SOUND,
      "The choice of music or none sounds intended": TASTE,
    },
    "dialogue-edit-points-crossfaded": {
      "No join in the speech can be heard as a click or a jump in the background": HEARD,
    },
    "dialogue-room-tone-under-joins": {
      "No gap inside a spoken passage drops to silence or changes background": HEARD,
    },
    "breaths-reduced-not-removed": {
      "No breath between the words of one sentence is cut to silence": HEARD,
      "The speech sounds like a person talking": TASTE,
    },
    "l-cut-voice-carries-over": {
      "Every voice tail ends where the sentence it carries ends, or at a pause": tailsEndOnSentences,
      "The join between the two pictures is not heard as a jump in the sound": HEARD,
    },
    "j-cut-audio-leads-picture": {
      "The next shot's sound starts before its picture and the picture explains it soon after": NO_FIELD("a shot's sound starting before its picture"),
    },
    "loudness-for-phones-and-platforms": {
      "The finished sound's integrated loudness and true peak are measured and stated, with the platform figure they were compared to and its status": LOUDNESS,
      "The voice is clear on a phone speaker": TASTE,
    },
    "mix-priority-one-lead-sound": {
      "Where someone is heard over music, the music is set below the clips' own level or ducks under the speech": musicUnderVoice,
      "No moment has more distinct sounds at once than the listener can follow": HEARD,
    },
    "sound-effects-help-or-cheapen": {
      "Each added effect matches a visible event": NO_FIELD("added sound effects"),
      "Effects do not repeat on every cut": NO_FIELD("added sound effects"),
    },
    "ambience-keeps-the-place": {
      "One continuous background runs under each place, changing only where the place changes": HEARD,
    },
    "cut-to-beat-vs-action-vs-sentence": {
      "Where someone speaks, no cut falls inside a spoken word": noCutInsideAWord,
      "Each cut follows what leads its moment: the sentence where someone speaks, the beat in a montage without speech, the peak of an action": TASTE,
    },
    "audio-led-opening": {
      "Sound starts on the first frame and the voice or the action's sound is above the music": HEARD,
      "The picture explains the opening sound soon after": t.PICTURE,
    },
    // ---- Combinations ----
    "clean-speech-bed": {
      "No join in the speech can be heard and no gap drops to silence": HEARD,
      "The speech is clear on a phone speaker over the music": TASTE,
    },
    "split-edit-flow": {
      "Every sentence is heard whole across the picture changes": HEARD,
      "Every voice tail ends where the sentence it carries ends, or at a pause": tailsEndOnSentences,
    },
    "sound-led-hook": {
      "The opening sound starts on the first frame and the hero shot explains it": t.PICTURE,
      "The opening still reads with the sound off": TASTE,
    },
  };
}
