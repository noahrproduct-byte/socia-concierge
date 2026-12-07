// The checks for Phase 4 research workstream D2's techniques (../seed/research/d2.ts), in ../techniqueChecks.ts's
// vocabulary and built with its own tools, passed in as ../techniqueChecksPhase4.ts does. Not registered yet: the
// integration step spreads d2Checks(...) into TECHNIQUE_CHECKS beside phase4Checks. Every evaluation line of every D2
// entry is keyed here, word for word: a line the cut's data can decide is measured; every other line gets the reason
// it cannot be, never a guess. The rule holds: never "met" without the thing the line is about, measured. Pure.

import { cutSpeaks } from "@/lib/music/taste";
import { timeline } from "@/lib/studioClips/timeline";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { CheckSpec, Cut, Result, Rule } from "../techniqueChecks";

export type D2Tools = {
  measure: (spec: CheckSpec, rule: Rule) => Rule;
  nc: (why: string) => Rule;
  nope: (why: string) => Result;
  met: (why: string, measured?: string, expected?: string) => Result;
  notMet: (why: string, measured?: string, expected?: string) => Result;
  judge: (yes: boolean, why: string, measured: string, expected: string) => Result;
  PICTURE: Rule; SOUND: Rule; MEANING: Rule; NOT_A_CUT: Rule;
};

/** The ceiling Instagram Reels (recommendation) and YouTube Shorts both state: 3 minutes (research-D2 S2, S4, S11). */
export const D2_CEILING_SEC = 180;
/** The narrowest canvas TikTok's ads guidance accepts, 720p (research-D2 S8); 9:16 is every platform's vertical frame. */
export const D2_MIN_WIDTH = 720;
const TOL = 0.05;
const s1 = (n: number) => `${n.toFixed(1)} s`;
const wordsOf = (clips: ClipForEdl[]) => Object.fromEntries(clips.map((c) => [c.id, c.words]));
/** An ask on screen, as applyHouseStyle reads one: a line marked cta whose words have no digit (an address or a date may stay). */
const askLines = (c: Cut) => c.edl.text.filter((t) => t.text.trim() && t.role === "cta" && !/\d/.test(t.text));
const cardAsk = (c: Cut) => { const a = c.edl.endCard?.cta?.trim(); return a && !/\d/.test(a) ? a : null; };

export function d2Checks(t: D2Tools): Record<string, Record<string, Rule>> {
  const { measure, nc, nope, met, notMet, judge, PICTURE, SOUND, MEANING, NOT_A_CUT } = t;
  const SHOTS: CheckSpec = { about: "shots" };
  const SPEECH: CheckSpec = { about: "speech", needs: ["clips"] };
  const TASTE = nc("This is a judgement of taste or intent that a person makes; the cut's data cannot settle it.");
  const PLATFORM = nc("This depends on the target platform and its rules, which the cut's data does not hold.");
  const MUSIC_RIGHTS = nc("A track's licence and where it may play are not in the cut's data (the soundtrack holds a track id, a name and levels).");
  const COVER = nc("The cover is chosen in the platform at the share step; the cut's data holds no cover.");
  const PRODUCT = nc("Where the product or the brand is in the picture is not in the cut's data; no detector finds it yet.");
  const DRAWN = nc("Where a line lands in pixels is worked out when the video is drawn (lib/textRender.ts layoutTextLayer, inside the safe zone); the cut's data does not hold the result.");

  /** 3 minutes or less. */
  const withinCeiling = measure(SHOTS, (c) => {
    const d = c.durationSec();
    return judge(d <= D2_CEILING_SEC + TOL, `The cut runs ${s1(d)}.`, s1(d), `at most ${D2_CEILING_SEC} s`);
  });

  /** A 9:16 vertical canvas at least 720 px wide, read from the cut's own width and height. */
  const verticalCanvas = measure(SHOTS, ({ edl }) => {
    const { width: w, height: h } = edl;
    if (!(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0)) return nope("The cut's width or height is not a positive number, so its canvas cannot be read.");
    const nineSixteen = Math.abs(w * 16 - h * 9) <= 16;
    return judge(nineSixteen && w >= D2_MIN_WIDTH, `The canvas is ${w} by ${h}.`, `${w}x${h}`, `9:16, at least ${D2_MIN_WIDTH} px wide`);
  });

  /** Captions on, where someone is heard (8 words or more, as the music rules count speech). */
  const captionsWhenHeard = measure(SPEECH, (c) => {
    if (!cutSpeaks(c.edl.segments, wordsOf(c.clips!))) return nope("Fewer than 8 words are heard, so no one is talking for this line to be about.");
    const on = c.edl.captions != null && !c.edl.captionsOff;
    return judge(on, on ? "Someone is heard and the captions are on." : c.edl.captionsOff ? "Someone is heard and the captions were switched off." : "Someone is heard and the cut has no captions.", on ? "captions on" : "captions off", "captions on");
  });

  /** Music under speech: ducking on, or the music set below the clips' own level. */
  const musicUnderSpeech = measure(SPEECH, (c) => {
    const st = c.edl.soundtrack;
    if (!st) return nope("The cut has no music, so there is nothing to sit under the speech.");
    if (!cutSpeaks(c.edl.segments, wordsOf(c.clips!), 1)) return nope("No word is heard in the cut, so there is no speech for the music to sit under.");
    if (!Number.isFinite(st.musicVolume) || !Number.isFinite(st.originalVolume)) return nope("The music's or the clips' level is not a number, so they cannot be compared.");
    const under = st.duck === true || st.musicVolume < st.originalVolume;
    return judge(under, st.duck ? "Ducking is on." : `The music is at ${st.musicVolume} and the clips at ${st.originalVolume}.`, st.duck ? "ducking on" : `music ${st.musicVolume}, clips ${st.originalVolume}`, "ducking on, or music below the clips");
  });

  /** At most one ask on screen. With none on screen there is nothing for the line to be about (the ask may be in the post caption). */
  const oneAsk = measure({ about: "text", needs: ["textValid"] }, (c) => {
    const n = askLines(c).length + (cardAsk(c) ? 1 : 0);
    if (!n) return nope("No line is marked as the ask and the end card carries none, so there is no ask on screen to count.");
    return judge(n === 1, n === 1 ? "One ask is on screen." : `${n} asks are on screen.`, String(n), "at most 1");
  });

  /** No ask line before the payoff shot starts (the payoff as SOCIA's plan named it, EdlSegment.purpose). */
  const askAfterPayoff = measure({ about: "text", needs: ["textValid"] }, (c) => {
    const asks = askLines(c);
    if (!asks.length) return nope("No text line is marked as the ask, so there is nothing to place against the payoff.");
    const i = c.edl.segments.findIndex((s) => s.purpose === "payoff");
    if (i < 0) return nope("No shot in the cut is marked as the payoff (EdlSegment.purpose).");
    const at = timeline(c.edl).segments[i]?.startSec ?? 0;
    const early = asks.find((x) => x.at < at - TOL);
    return early
      ? notMet(`The ask "${early.text.trim()}" comes in at ${s1(early.at)}; the payoff starts at ${s1(at)}.`, s1(early.at), `from ${s1(at)}`)
      : met(`Every ask comes in from ${s1(at)}, when the payoff starts, or later.`, s1(Math.min(...asks.map((x) => x.at))), `from ${s1(at)}`);
  });

  return {
    // ---- social_editing ----
    "social-native-vs-polished": {
      "One production feel holds from the first shot to the last": TASTE,
      "The piece reads as made for the feed it is posted to, not pasted in from elsewhere": TASTE,
    },
    "native-sound-and-captions": {
      "In a cut where someone is heard, captions are on": captionsWhenHeard,
      "With music under someone talking, ducking is on or the music is set below the clips' own level": musicUnderSpeech,
      "The first 3 s can be understood with the sound off": PICTURE,
    },
    "platform-native-elements": {
      "Each platform element kept in the edit has a job (a question, a poll, a label)": TASTE,
      "Brand text is set in the edit itself, so it survives export to another platform": MEANING,
    },
    "trend-as-template-not-copy": {
      "The trend's structure is kept and the content is the brand's own": TASTE,
      "No footage, watermark or voice from the source video is reused": PICTURE,
    },
    "first-frame-and-cover": {
      "The first frame shows the subject or the promise, not black, a fade-in or a logo": PICTURE,
      "Any cover text sits in the central area, clear of the edges": COVER,
    },
    "hold-attention-after-hook": {
      "After the hook, something new arrives before the viewer has a reason to leave": nc("No source gives an interval between changes, so the cut's shot and text times cannot be judged against one."),
      "Each change serves the story rather than drawing attention to itself": TASTE,
    },
    "loop-or-clean-end": {
      "Where a loop is chosen, the last frame leads back into the first": PICTURE,
      "A loop never hides the payoff or an ask": TASTE,
    },
    "one-master-checks-per-platform": {
      "The master file carries no other platform's watermark": PICTURE,
      "For each target platform, length, music rights, text zone and caption have been checked": PLATFORM,
    },
    // ---- platform ----
    "safe-zone-by-platform-ui": {
      "Every text line is laid out inside the editor's safe zone": DRAWN,
      "Checked on a phone in each target app, no text, face or logo sits under the interface": PICTURE,
    },
    "length-targets-by-platform": {
      "The cut runs 3 minutes (180 s) or less, the ceiling Instagram Reels and YouTube Shorts both state": withinCeiling,
      "The length comes from the idea, not from a platform's ceiling": TASTE,
    },
    "aspect-and-resolution-floor": {
      "The canvas is vertical 9:16 and at least 720 px wide": verticalCanvas,
      "The picture is sharp and has no borders or blurred bars": PICTURE,
    },
    "downrank-and-exclusion-map": {
      "No watermark, visibly recycled or blurry footage, or repost of a Reel already on Instagram is in the edit": PICTURE,
    },
    "no-foreign-watermark-and-originality": {
      "No clip carries another app's watermark": PICTURE,
      "With the brand's contribution removed, what is left is not virtually the same video": TASTE,
    },
    "first-seconds-by-platform": {
      "The proposition is seen or heard within 3 s": PICTURE,
      "Where the objective is direct response, the brand and main message are in by 5 s": PRODUCT,
    },
    "platform-audio-rights": {
      "Every track's source and licence allow it on each target platform, for the length it plays": MUSIC_RIGHTS,
    },
    "measure-what-the-platform-counts": {
      "The edit's success is named against a metric the platform actually reports": PLATFORM,
    },
    // ---- formats ----
    "format-choice-by-objective": {
      "The chosen format's footage needs are met, and any missing footage is named": TASTE,
    },
    "testimonial-customer-voice": {
      "The customer's voice runs on, with cuts covered by B-roll rather than heard as jumps": SOUND,
      "The B-roll shows the customer's world or the product in use, not the company": PICTURE,
      "It sounds like a conversation, not a script": TASTE,
    },
    "product-demo-in-use": {
      "The product is seen in use, in a person's hands, not only on a shelf": PICTURE,
      "The main benefit is visible early": PICTURE,
    },
    "day-in-the-life-sequence": {
      "The beats run in the order of the day": MEANING,
      "The brand is at the centre of the day, not a cameo": TASTE,
    },
    // ---- conversion ----
    "ask-placement-by-objective": {
      "The ask comes after the value, never before it": TASTE,
      "The ask fits the objective: a follow for awareness, a next step for consideration, a concrete action for conversion": MEANING,
      "Any ask on screen sits clear of the platform's buttons": PICTURE,
    },
    "brand-presence-early-but-capped": {
      "The brand is named or shown within 5 s": PRODUCT,
      "Brand shots take no more than about a quarter of the runtime": PRODUCT,
    },
    "show-product-more-than-once": {
      "The product appears more than once: early, in use, and as the result": PRODUCT,
    },
    "proof-placement": {
      "Proof comes just before the ask": MEANING,
      "Every number or result shown is real and has a source": nc("Whether a number is real and sourced is outside the cut: SOCIA's rule against invented metrics is checked by a person."),
    },
    "offer-and-link-handoff": {
      "At most one ask is on screen: one text line marked as the ask, or the end card's ask": oneAsk,
      "The caption carries the link or next step the video promised": MEANING,
    },
    "dont-interrupt-the-payoff": {
      "No text line marked as the ask comes in before the payoff shot starts": askAfterPayoff,
    },
    // ---- reference_analysis ----
    "reference-shot-log": {
      "Every shot of the reference is logged with its times, framing, text, sound and join": NOT_A_CUT,
      "The reference file itself is not kept": NOT_A_CUT,
    },
    "reference-hook-anatomy": {
      "The first spoken word, first text, first cut and first sound event of the reference are timed": NOT_A_CUT,
      "The promise the opening makes is written down": NOT_A_CUT,
    },
    "separate-structure-from-expression": {
      "No footage, voice, music or distinctive graphic of the reference is reused": PICTURE,
      "Each element is labelled idea or expression before editing": NOT_A_CUT,
    },
    "originality-contribution-test": {
      "Most of the footage, words and sound are the brand's own": PICTURE,
    },
    "keep-adapt-replace-table": {
      "Each element has a keep, adapt or replace decision with its reason": NOT_A_CUT,
      "Each replace row names the brand footage that fills it, or says the footage is missing": NOT_A_CUT,
    },
  };
}
