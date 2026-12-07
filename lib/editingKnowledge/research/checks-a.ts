// The checks for Phase 4 research workstream A (../seed/research/a.ts), in ../techniqueChecks.ts's vocabulary and
// built with its own tools (passed in, as ./../techniqueChecksPhase4.ts is), so the integration step can spread them
// into TECHNIQUE_CHECKS. Every evaluation line of every entry is keyed here by its exact words: two are measured on
// the cut's data, the rest carry the reason no cut can settle them (a picture, a sound, a person's judgement, a record
// SOCIA does not keep, the exported file). The rule is the same as there: never "met" without the thing the line is
// about, measured. Pure.

import { cutTimes } from "@/lib/studioClips/cutCheck";
import type { EdlSegment } from "@/lib/studioClips/types";
import type { CheckSpec, Cut, Result, Rule } from "../techniqueChecks";

/** The tools these checks use: the same names and shapes as ../techniqueChecksPhase4.ts receives. */
export type ToolsA = {
  measure: (spec: CheckSpec, rule: Rule) => Rule;
  nc: (why: string) => Rule;
  nope: (why: string) => Result;
  judge: (yes: boolean, why: string, measured: string, expected: string) => Result;
  PICTURE: Rule; SOUND: Rule;
};

/** One frame at the editor's 30 fps: the tolerance for source stretches that touch rather than overlap. */
const FRAME = 1 / 30;
/** A framing as a key; no frame is the clip's own framing (as ../techniqueChecksPhase4.ts reads it). */
const framing = (s: EdlSegment) => (s.frame ? `${s.frame.zoom},${s.frame.x},${s.frame.y}` : "1,0.5,0.5");

export function researchChecksA(t: ToolsA): Record<string, Record<string, Rule>> {
  const { measure, nc, nope, judge, PICTURE, SOUND } = t;

  const HUMAN = nc("This is a person's judgement of fit or taste, which no software check reads.");
  const RECORD = nc("This needs a record SOCIA does not keep (a clip's log, source, licence, colour space or export settings); the cut's data does not hold it.");
  const FILE = nc("This is about the exported file (its frames, sound and tags), which the cut's data does not hold.");
  const PROCESS = nc("This is about how the work was done (its order, or who watched what), which the cut's data does not record.");

  /** No stretch of one clip's footage plays twice, as a shot or as B-roll. */
  const playsOnce = measure({ about: "shots" }, (c: Cut) => {
    const stretches = [
      ...c.edl.segments.map((s, i) => ({ clipId: s.clipId, in: s.in, out: s.out, what: `shot ${i + 1}` })),
      ...(c.edl.broll ?? []).map((b, i) => ({ clipId: b.clipId, in: b.in, out: b.out, what: `B-roll ${i + 1}` })),
    ];
    if (stretches.length < 2) return nope("The cut plays one stretch of footage, so nothing in it can play twice.");
    for (let i = 0; i < stretches.length; i++) for (let j = i + 1; j < stretches.length; j++) {
      const a = stretches[i], b = stretches[j];
      if (a.clipId !== b.clipId) continue;
      const overlap = Math.min(a.out, b.out) - Math.max(a.in, b.in);
      if (overlap > FRAME) return judge(false, `${a.what} and ${b.what} play the same ${overlap.toFixed(2)} s of clip ${a.clipId}.`, `${overlap.toFixed(2)} s played twice`, "none played twice");
    }
    return judge(true, `${stretches.length} stretches of footage, none sharing more than a frame with another.`, "none played twice", "none played twice");
  });

  /** Where two pieces of one clip meet, the framing changes or B-roll covers the join. */
  const joinChangesView = measure({ about: "joins", needs: ["joins"] }, (c: Cut) => {
    const segs = c.edl.segments;
    const at = cutTimes(c.edl);
    const broll = c.edl.broll ?? [];
    const joins = segs.map((_, i) => i).filter((i) => i > 0 && segs[i].clipId === segs[i - 1].clipId);
    if (!joins.length) return nope("No two pieces of one clip meet in this cut, so there is no join for this line to be about.");
    const covered = (i: number) => broll.some((b) => b.at <= at[i - 1] + FRAME && b.at + (b.out - b.in) >= at[i - 1] - FRAME);
    const bad = joins.find((i) => framing(segs[i]) === framing(segs[i - 1]) && !covered(i));
    const ok = joins.length - (bad === undefined ? 0 : 1);
    return judge(
      bad === undefined,
      bad === undefined ? `All ${joins.length} join${joins.length === 1 ? "" : "s"} between pieces of one clip change the framing or are under B-roll.` : `Shot ${bad + 1} follows shot ${bad} from the same clip at the same framing, with no B-roll over the join.`,
      `${ok} of ${joins.length} change the view`, "every such join changes the view or is covered",
    );
  });

  return {
    // ---- media_management ----
    "log-before-cutting": {
      "Every clip has a stated purpose or a reason it was rejected": RECORD,
      "Each reason is true to what the clip shows": PICTURE,
    },
    "unique-clip-identity": { "No two clips in the project share an identity": RECORD },
    "pick-the-take-by-delivery": {
      "The take in the cut has the better delivery of the takes of its line": HUMAN,
      "The take starts and ends without a stumble, a breath or a look away": PICTURE,
    },
    "duplicate-moments-play-once": {
      "No stretch of one clip's footage plays twice in the cut, as a shot or as B-roll": playsOnce,
      "Clips set aside as duplicates really show the same moment": PICTURE,
    },
    "proxies-only-when-playback-needs": { "The finished file is made from the original media, not proxies": RECORD },
    "normalise-mixed-sources": {
      "Every clip plays at the cut's frame rate with no judder": FILE,
      "No clip is stretched out of its aspect": PICTURE,
    },
    "organise-b-roll-against-the-script": {
      "Each B-roll clip shows what the line under it says": PICTURE,
      "Each B-roll clip sits over the line it was chosen for": RECORD,
    },
    "footage-rights-check": {
      "Every clip the brand did not film has a recorded source and licence": RECORD,
      "Each use fits the clip's licence": HUMAN,
    },
    "music-rights-by-account-type": {
      "The track comes from a library the account's platform and type may use": RECORD,
      "A credit is in the description when the track requires one": RECORD,
    },
    // ---- cinematography ----
    "shot-size-matches-purpose": {
      "Each moment's shot size can be named and fits what the moment must show": HUMAN,
      "The opening can be placed by the viewer, unless the mystery is the hook": HUMAN,
    },
    "shot-size-variety-in-sequence": { "Consecutive shots of one subject differ in size or angle": PICTURE },
    "camera-angle-carries-meaning": { "The angle chosen fits the reading the moment wants": HUMAN },
    "trim-the-shaky-parts-first": { "No shot starts or ends on a visible wobble": PICTURE },
    "stabilise-only-when-it-helps": {
      "No black edges show after stabilisation": PICTURE,
      "The stabilised shot still reads as the same scene, without warping": PICTURE,
    },
    "reframe-horizontal-for-vertical": { "The subject stays inside the crop for the whole shot": PICTURE },
    "vertical-composition-for-the-feed": { "The subject is not covered by the app's interface": PICTURE },
    "keep-screen-direction": { "Consecutive moving shots agree on direction, or a neutral shot, camera move or cutaway signals the change": PICTURE },
    "cut-to-a-different-angle-or-size": {
      "Where two pieces of one clip meet, the framing changes or B-roll covers the join": joinChangesView,
      "Adjacent shots of one subject from different clips differ in angle or size": PICTURE,
    },
    "match-eyelines-and-looks": { "The look and what is seen agree on side": PICTURE },
    "screen-recording-clean-then-guide": {
      "No restart, slip or long silence is left in the recording": PICTURE,
      "Each zoom or callout points at the step being said": HUMAN,
      "The viewer can find the point at once": HUMAN,
    },
    "stock-footage-blends-and-is-cleared": {
      "The stock clip's source and licence are recorded": RECORD,
      "The stock clip matches the brand's footage in light and colour": PICTURE,
      "No stock shot stands in for the brand's own place, product or proof": HUMAN,
    },
    "shutter-and-motion-look-awareness": { "Slowed shots still read as smooth motion": PICTURE },
    // ---- color_grading ----
    "correct-before-grade": { "Any look sits on shots that were corrected first": PROCESS },
    "set-exposure-and-levels-by-scope": {
      "Each shot's measured brightness sits inside the target range": FILE,
      "Highlights keep their detail": PICTURE,
    },
    "neutral-white-balance-first": { "Areas meant to be neutral show no colour cast": PICTURE },
    "skin-on-the-skin-line": {
      "Skin hue sits near the skin line": PICTURE,
      "Each person's skin looks the same across their shots": PICTURE,
    },
    "match-shots-to-a-home-base": { "Adjacent shots look alike in exposure and white balance": PICTURE },
    "look-serves-the-brand-mood": {
      "A look is present only where the brand stated one": nc("This depends on what the brand stated, which the cut's data does not hold."),
      "The mood fits the brand": HUMAN,
      "Skin and product colour stay believable under the look": PICTURE,
    },
    "technical-transform-before-creative-look": { "Every log or wide-gamut clip is converted before any look": RECORD },
    "keep-delivery-in-range": {
      "The export is tagged BT.709 SDR unless HDR was chosen": FILE,
      "No super-white or super-black values remain": FILE,
    },
    "hdr-iphone-footage-deliberate-conversion": {
      "Every clip's HDR or SDR status is known and the delivery is stated": RECORD,
      "The SDR render looks like the preview": FILE,
      "White text beside HDR picture does not look grey": FILE,
    },
    // ---- shot_selection ----
    "six-criteria-priority": { "The reason for each contested choice can be stated in these criteria": HUMAN },
    "emotion-before-continuity": { "No kept slip changes a fact the video shows": HUMAN },
    "cutaway-adds-information": {
      "Each cutaway shows something the viewer would not otherwise see": HUMAN,
      "No cutaway runs longer than the line it illustrates": nc("Which line a cutaway illustrates is not recorded on the cut, so its length cannot be measured against it."),
    },
    "keep-the-eye-where-it-is": { "The subject sits in about the same region on both sides of each cut": PICTURE },
    // ---- quality_control ----
    "full-watch-of-the-export": {
      "The finished file was watched start to end before publishing": PROCESS,
      "No digital hit, ghosting, dropped or duplicate frame shows": FILE,
      "No crackle, pop or distortion is heard": SOUND,
    },
    "av-sync-on-the-file": { "Speech and action stay in sync at the start, middle and end of the file": FILE },
    "check-export-spec-against-platform": { "The export's container, codec, frame rate and colour tags match the platform's page": FILE },
    "text-on-a-phone-and-safe-zone": {
      "No text is covered by the app's interface on a phone": FILE,
      "Text stays legible beside every clip, HDR included": FILE,
      "The text has no typo": HUMAN,
    },
    "check-the-export-not-the-preview": { "The person saw the rendered colour before approving a graded cut": PROCESS },
    // ---- combinations ----
    "clean-ingest": { "Every clip is logged, uniquely named, conformed and cleared before the first cut": RECORD },
    "choosing-between-takes": { "Each line appears once, in the take with the better delivery": HUMAN },
    "the-vertical-frame": { "The subject stays in frame and clear of the interface through every shot": PICTURE },
    "moving-without-drift": { "Moving shots are steady at their ends, agree on direction and change view on each cut to the same subject": PICTURE },
    "correct-match-look-deliver": { "Every clip is converted and corrected before any look, and the delivery is in range": PROCESS },
    "b-roll-that-works": { "Each B-roll clip shows its line and covers a cut where one is needed": PICTURE },
    "screen-demo": { "The demo has no dead time and each zoom points at the step being said": HUMAN },
    "release-check": { "Every step was done on the final file before it was published": PROCESS },
  };
}
