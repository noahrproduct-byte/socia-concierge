// The Phase 4 research in the seed: the integration step (2026-12-07). Pure, and type-only imports apart from the
// research arrays, so Node can run it (scripts/editing-knowledge-seed.mjs).
//
// Six research files hold the entries each workstream wrote from the sources it opened (./a.ts, ./b.ts, ./b2.ts,
// ./c.ts, ./d1.ts, ./d2.ts), and ./combinations.ts the combinations built across them. Each file stays the record of
// what its workstream wrote. This file is where they become one library, in one place, with every integration decision
// written down:
//   - RESEARCH_REVIEWED_AT: no person has reviewed any research entry, so `reviewedAt` is null on every one (the field
//     is the time a person reviewed the entry; there is none). The builders had set three different values.
//   - RESEARCH_MERGES: entries two or more workstreams wrote for the same technique become one, carrying every opened
//     source and the union of their use and avoid cases, mistakes and evaluation lines (near-duplicate lines are said
//     once, where `set.evaluation` says so); every reference to a removed id points to the one kept.
//   - RESEARCH_CONFLICTS, SEED_CONFLICTS and HOOK_PARTNERS: links across workstreams, made mutual, and to the seed's own
//     entries. A link to an entry sent as text or an editor rule stays one-sided (../../combinations.ts oneSidedAllowed):
//     the text entries are pinned to main, and the reverse links are added when staged knowledge is released.
//   - NEEDS_CAPABILITY: the capability each entry's stated needs name, now in the capability map
//     (../../capabilities.ts); SUPPORT_AFTER_MAP: the stated support levels that change with it. A stated level never
//     claims more than deriveSupport allows (the schema refuses it).
//   - COMBINATION_EDITS: combinations widened with members other workstreams supplied.
//   - COMBINATION_RULES: the editor rules and held-back entries a combination relies on, named by id (not members).
// Links the builders wanted to held-back entries (../heldBack.ts) stay in words: the seed's validation allows links
// only to entries in the seed.

import type { CombinationSpec, HookPartner, TechniqueInput } from "../../types";
import type { SeedTechnique } from "../techniques";
import { RESEARCH_A } from "./a";
import { RESEARCH_B } from "./b";
import { RESEARCH_B2 } from "./b2";
import { RESEARCH_C } from "./c";
import { RESEARCH_D1 } from "./d1";
import { RESEARCH_D2 } from "./d2";
import { RESEARCH_COMBINATIONS } from "./combinations";

/** No person has reviewed a research entry: null on every one. */
export const RESEARCH_REVIEWED_AT = null;

/** The research files, in the order the seed lists them. */
export const RESEARCH_FILES = { a: RESEARCH_A, b: RESEARCH_B, b2: RESEARCH_B2, c: RESEARCH_C, d1: RESEARCH_D1, d2: RESEARCH_D2, combinations: RESEARCH_COMBINATIONS } as const;

type Evaluation = { evaluation: string[]; evaluationBasis: NonNullable<TechniqueInput["evaluationBasis"]> };
export type ResearchMerge = { keep: string; absorb: string[]; why: string; set?: Partial<TechniqueInput> & Partial<Evaluation> };

/** One entry for each technique two or more workstreams wrote. */
export const RESEARCH_MERGES: ResearchMerge[] = [
  {
    keep: "j-cut-leads-the-next-shot", absorb: ["j-cut-audio-leads-picture", "j-cut-previews-the-next-shot"],
    why: "The J cut, written by C (timeline), B (audio editing) and D1 (cutting).",
    set: {
      description: "The next shot's sound starts under the end of the current picture and its picture follows a moment later (a J cut): the viewer hears the sizzle, the voice or the place first, which draws them forward, softens the join without an effect, and can bring in a new speaker or place. SOCIA's editor cannot do this: it can carry a voice on over the next shot (an L cut, segments[].voiceTail) but has no way to start a shot's sound before its picture.",
      confidence: "medium",
      support: { level: "not_supported", needs: ["A J cut: a shot's sound starting before its picture (j_cut); the editor has the L cut only (segments[].voiceTail)"] },
      evaluation: ["The next shot's sound starts before its picture and the picture explains it soon after", "The lead draws the viewer forward, to a person watching"],
      evaluationBasis: ["audiovisual", "human"],
    },
  },
  {
    keep: "rule-of-six-priority", absorb: ["cut-for-emotion-then-story-then-rhythm", "six-criteria-priority", "emotion-first-cut-criterion"],
    why: "Walter Murch's priority of the reasons for a cut, written by D1 (twice: cutting and emotion), C (fundamentals) and A (shot selection).",
    set: {
      description: "When the reasons for a cut pull apart, settle them in Walter Murch's order: emotion, story, rhythm, eye trace, the two-dimensional plane of the screen, three-dimensional space. Give up the lower before the higher, and where nothing conflicts keep them all; the feeling of the moment comes first, so a rougher cut that keeps the performance beats a tidy one that loses it. Murch offers criteria, not law. The relays disagree on the names of the last two and on weights; the book was not read, and no weight is used. SOCIA's pacing rules stand (no-shot-drags caps every shot): this is a judgement for the editing model and a preference a brand can state.",
      support: { level: "guidance_only", needs: ["Reading feeling, story, rhythm and eye position in each shot"] },
      evaluation: ["Where a cut's reasons conflicted, the higher one in the order was kept", "Where cut choices conflicted, the one kept protects the feeling of the moment"],
      evaluationBasis: ["human", "human"],
    },
  },
  {
    keep: "keep-screen-direction", absorb: ["continuity-and-the-line"],
    why: "The 180-degree line and screen direction, written by A (cinematography) and C (fundamentals).",
    set: {
      description: "Movement that goes left to right keeps going left to right through a sequence unless a change is signalled: a neutral shot (head-on, straight toward or away, or to camera), a camera move across the line, or a cutaway. With the camera kept on one side of the axis of action, every subject keeps its left-right place across a cut. Crossing the line disorients, which can be used on purpose, for unease. Diagonal movement gives more depth than pure side to side. Research on feature-film excerpts found that edits keeping continuity are noticed less often than ones that break it; it was not done on short-form video.",
      evaluation: ["Consecutive moving shots agree on direction, or a neutral shot, camera move or cutaway signals the change"],
      evaluationBasis: ["audiovisual"],
    },
  },
  {
    keep: "reframe-horizontal-for-vertical", absorb: ["reframe-landscape-to-vertical-by-subject"],
    why: "Reframing a landscape shot for a vertical frame by its subject, written by A (cinematography) and C (composition).",
    set: {
      description: "16:9 footage turned into 9:16 keeps its subject by following it: the shot is reframed by an analysis or by position keys, moved sideways to keep the subject and any key element in frame, and cut between positions when the subject moves. The whole shot is checked, not samples, because automatic framing can drift off the subject, and so is the loss of resolution; shots whose burnt-in text would be cropped are avoided or enlarged. A subject spread across the width is fitted instead, with a fill behind. A crop changes the apparent shot size (shot-size-matches-purpose). One 2017 practitioner post gives scale figures for 1080p sources only.",
      support: { level: "partially_executable", needs: ["Following a subject when a cut is made: the frame (reframe_position) is set by the person or the AI clipper, not by the cut maker, and following a subject is not verified"] },
      evaluation: ["The subject stays inside the crop for the whole shot", "No burnt-in text is cut off"],
      evaluationBasis: ["audiovisual", "audiovisual"],
    },
  },
  {
    keep: "native-sound-and-captions", absorb: ["design-for-sound-off"],
    why: "Making a video work with the sound off as well as on, written by D2 (social editing) and C (captions).",
    set: {
      description: "The key message is carried twice: in the sound (speech, music or the action) and in text (captions or a text line), so the video works for people listening and for people watching muted; test it as a viewer who has not turned the sound on. Only Meta gives a viewing share (over 75% of Instagram Reels views sound on, Nov 2024, no method given); TikTok's 88% is users who call sound vital, Google's is over 20% more conversions with sound; a 2017 practitioner post says many scroll muted, and older third-party figures report much viewing muted (hook-works-without-sound records them with their dates). The entry takes neither side.",
    },
  },
  {
    keep: "hook-works-without-sound", absorb: ["opening-must-read-without-sound"],
    why: "An opening that reads with the sound off, written by D1 (visual hooks) and B2 (audio hooks).",
    set: {
      description: "The hook reads with the sound off: a caption or a text line carries the proposition and the picture carries the subject; a spoken line is shown as text from the first frame, and a sound-only hook is never the only hook. The figures disagree by platform and by year, and both sides are recorded: Meta (Nov 2024) says over 75% of Instagram Reels views are sound on, with no method given, and TikTok (2021, promotional) that 88% say sound is essential; a 2019 US survey (via trade press) reports sound-off viewing of mobile video as common, and Digiday (2016) that up to 85% of Facebook feed views were silent. Neither viewing mode is assumed.",
      confidence: "medium",
    },
  },
  {
    keep: "safe-zone-by-platform-ui", absorb: ["plan-the-text-zone-first"],
    why: "Keeping text clear of each platform's interface, planned before the crop, written by D2 (platform) and C (composition).",
    set: {
      description: "Text, faces and logos stay out of the areas each platform's interface covers, and where text and captions will sit is decided before the crop, so the subject and the words do not fight for one area. Meta's Reels ads page asks for the bottom 35% of 9:16 ad creative to be kept free (ads guidance; organic Reels are not documented); TikTok publishes no single figure and supplies templates; Google's Shorts ads page names the buttons but gives no dimensions. The editor's own zone (safe-zone-for-text) is fixed, keeps the bottom 480 of 1920 px (25%) clear, and stands; this entry records the platforms' figures beside it.",
      support: { level: "not_supported", needs: ["A safe zone for each platform (platform_safe_zone); the editor has one fixed zone for every platform", "Placement that knows where the subject is"] },
    },
  },
  {
    keep: "music-rights-by-platform", absorb: ["music-rights-by-account-type", "platform-audio-rights", "platform-sound-rights-and-trending"],
    why: "Music the account may use on each platform, written by B (music), A (media management), D2 (platform) and B2 (music, with trending sounds).",
    set: {
      name: "Music the account and the platform allow",
      description: "Before a track goes on a post, check it comes from a library this account type may use on this platform, for the length it plays; a track cleared on one platform is not assumed cleared on another, a credit is given where required, and the track's source is recorded. TikTok: a business account sees only the Commercial Music Library under Add Sound, and general-library songs used to promote a business risk infringement. YouTube Shorts: most Audio Library songs may play up to 90 s, some only 60 or 30 s, and a Short over a minute with an active copyright claim is blocked. Meta: Reels ads must not use third-party copyrighted music, and the Sound Collection is the royalty-free library for ads. Whether Meta gives business accounts fewer tracks for organic posts is NOT confirmed: the help page did not load. Music mixed into the exported file is not a platform's library, so its own licence must cover social use.",
      kind: "technical_requirement",
      confidence: "medium",
      evidenceClass: "technical_fact",
      support: { level: "not_supported", needs: ["Track provenance: which library or licence a track came from (track_metadata)", "The account type per platform (account_type)", "A feed of the sounds trending on each platform, with whether the account may use them (platform_sound_feed)"] },
      evaluation: ["Every track's source and licence allow it on each target platform, for the length it plays", "A credit is in the description when the track requires one"],
      evaluationBasis: ["human", "human"],
    },
  },
  {
    keep: "l-cut-voice-carries-over", absorb: ["l-cut-for-a-spoken-line", "l-cut-carries-feeling-over"],
    why: "The L cut, written by B (audio editing) and D1 (twice: cutting and emotion).",
    set: {
      description: "The picture cuts to the next shot (the product, a reaction, the thing being talked about) while the speaker's voice runs on under it to the end of the sentence, so a sentence stays whole while the picture changes. Used for feeling too: a line, a laugh or a sound that keeps playing over the next picture carries the moment on as the new shot appears (a reaction, a closing line over the last image). The editor can do this (segments[].voiceTail): the next shot's own sound sits low while the voice carries over, and a tail runs to where the sentence ends, or to a pause.",
    },
  },
  {
    keep: "eye-trace-continuity", absorb: ["keep-the-eye-where-it-is"],
    why: "Eye trace across a cut, written by D1 (attention) and A (shot selection).",
    set: {
      description: "Note where the main subject sits at the end of one shot and pick the next shot so its subject sits near there, or is led there by motion, so the viewer does not search for it; keep text and captions out of that area. In a vertical frame, subjects near the centre cut well. A cut meant to surprise is the exception. Murch's fourth criterion (rule-of-six-priority), relayed secondhand.",
      evaluation: ["Across each join the subject sits where the eye already was, or motion leads it there"],
      evaluationBasis: ["audiovisual"],
    },
  },
  {
    keep: "cut-to-a-different-angle-or-size", absorb: ["cover-a-jump-with-a-cutaway"],
    why: "Covering a jump cut by a change of view or a cutaway, written by A (cinematography) and D1 (cutting).",
    set: {
      description: "Where the cut goes from a subject to the same subject, the camera position changes by about 30 degrees or the size changes; with only one angle, a punch-in or a cutaway (a reaction, B-roll) over the join covers it and keeps the voice continuous. Where the jump is the style (a talking head), it is kept consistent and for a reason. A dissolve or a flash does not hide a jump. Vloggers have trained audiences to read jump cuts as normal, and SOCIA's editor already punches in on jump cuts inside one clip (punch-in-for-variety).",
      evaluation: ["Where two pieces of one clip meet, the framing changes or B-roll covers the join", "Adjacent shots of one subject from different clips differ in angle or size", "The cutaway is relevant to what is being said"],
      evaluationBasis: ["software", "audiovisual", "human"],
    },
  },
  {
    keep: "silence-at-the-feeling", absorb: ["silence-before-payoff"],
    why: "Taking the music out at the moment that matters, written by D1 (emotion) and B2 (sound design, before a payoff).",
    set: {
      description: "At the moment that matters (a held reaction, a reveal, a key line, a payoff), take the music down very low or off, keep the room tone or the action's own sound rather than digital silence, and bring the music back after; before a payoff, let the music build and stop just before it. Used sparingly (SOCIA's caution: no source gives a frequency). Film practice: no source is about videos under a minute and none gives a duration. SOCIA's editor cannot dip the music at a chosen moment: it has one music level and ducking under speech (music_volume), so this is guidance and a preference a brand can state until a timed level exists.",
      support: { level: "not_supported", needs: ["A music level keyed to a time in the cut (music_level_at_time)", "A held room-tone bed under the quiet (room_tone_bed)"] },
      evaluation: ["At the moment, the music is gone or very low and the room or action sound is still heard"],
      evaluationBasis: ["audiovisual"],
    },
  },
  {
    keep: "loop-or-clean-end", absorb: ["audio-loop-or-bookend"],
    why: "A loop or a clean end, written by D2 (social editing) and B2 (audio hooks, the sound of a loop).",
    set: {
      description: "Decide whether the last frame should lead back into the first so a replay feels seamless, or whether the video ends cleanly on its payoff. For a loop, the sound can hide the cut: a music section that resolves to its own start, or a line that circles back to the first one (one practitioner's suggestion; no source studies it). No platform page read recommends looping; the only official fact is that YouTube counts replays as views.",
      support: { level: "not_supported", needs: ["A loop point where the last sound and picture run into the first (loop_crossfade)"] },
    },
  },
  {
    keep: "screen-demo-that-explains", absorb: ["screen-demo"],
    why: "Two combinations for a screen demo, written by C and A; widened with captions to the owner's example (screen recording, explanatory captions, synchronized emphasis).",
    set: {
      name: "A screen demo that explains",
      description: "A screen recording made to explain: cleaned first, then each zoom or callout lands on the step the voice is naming at that moment, captions carry what is said, text stays readable over the screen, and the result is checked on a phone.",
      useCases: ["Software, tool and product walkthroughs"],
      evaluation: ["The demo has no dead time and each zoom points at the step being said", "The zoom or callout lands on the thing each step names", "Each step is held long enough to follow"],
      evaluationBasis: ["human", "audiovisual", "human"],
      combination: {
        members: [
          { id: "screen-recording-clean-then-guide", role: "clean the recording first", order: 1 },
          { id: "screen-demo-zoom-fade", role: "the moves and joins", order: 2 },
          { id: "callout-or-zoom-to-explain", role: "the zoom or callout, on the words that name the step", order: 3 },
          { id: "captions-present-in-sync-and-complete", role: "captions of what is said", order: 3 },
          { id: "text-contrast-over-footage", role: "readable text over the screen", order: 4 },
          { id: "text-on-a-phone-and-safe-zone", role: "checked on a phone", order: 5 },
        ],
        effectiveWhen: ["The viewer must follow and repeat a sequence of steps on a screen recording", "A software or product demo recorded from a screen"],
        memberConflicts: [],
        adapt: [
          "The research also names demo-steps-held as a member; the seed marks it as conflicting with screen-demo-zoom-fade (hard cuts for a product demo, zooms and fades for a screen), so it is left out and only its hold of each step is borrowed",
          "Keep the callout clear of the captions (text-clear-of-captions)",
          "For training, keep the full workflow; for prospects, lead with the outcome",
          "Local trades: product close-ups instead of screen callouts",
        ],
      },
    },
  },
];

/** Conflicts across workstreams between two research entries: both sides are written here. */
export const RESEARCH_CONFLICTS: [string, string][] = [
  ["music-energy-follows-song-parts", "silence-at-the-feeling"],
  ["music-ends-on-its-own-ending", "loop-or-clean-end"],
  ["music-ends-on-its-own-ending", "music-or-no-music"],
  // Written on one side only by research D2: made mutual here.
  ["platform-native-elements", "one-master-checks-per-platform"],
  ["dont-interrupt-the-payoff", "ask-placement-by-objective"],
];

/**
 * Conflicts between a research entry and a seed entry that the builders wrote only in words: written on the research
 * side only (one-sided by design, ../../combinations.ts oneSidedAllowed); the seed's side is added at release.
 */
export const SEED_CONFLICTS: [research: string, seed: string][] = [
  ["organise-b-roll-against-the-script", "one-take-skit"],
  ["cutaway-adds-information", "talking-head-one-take"],
  ["trim-the-shaky-parts-first", "energetic-quick-cuts"],
  ["shot-size-variety-in-sequence", "one-action-shown-whole"],
  ["cut-to-a-different-angle-or-size", "one-action-shown-whole"],
  ["shot-size-matches-purpose", "hero-shot-first"],
  ["stabilise-only-when-it-helps", "slow-push-or-hold"],
  ["setup-and-payoff-shape", "hero-shot-first"],
  ["payoff-placement", "hero-shot-first"],
  ["curiosity-gap-hook", "hero-shot-first"],
  ["problem-solution-shape", "calm-premium-long-shots"],
  ["emotional-arc-moves", "calm-premium-long-shots"],
  ["speed-up-toward-the-climax", "calm-premium-long-shots"],
  ["transformation-shape", "product-reveal"],
  ["reaction-shot-carries-the-feeling", "energetic-quick-cuts"],
  ["emotional-face-hook", "energetic-quick-cuts"],
  ["hold-the-feeling-moment", "energetic-quick-cuts"],
  ["hold-the-feeling-moment", "short-form-average-cut"],
];

/** Hook partners across workstreams and with the seed: the research side only (the seed's side is added at release). */
export const HOOK_PARTNERS: { id: string; partner: HookPartner }[] = [
  { id: "curiosity-gap-hook", partner: { id: "question-hook", role: "text" } },
  { id: "curiosity-gap-hook", partner: { id: "sound-of-the-action", role: "sound" } },
  { id: "demonstration-hook", partner: { id: "sound-of-the-action", role: "sound", order: 1 } },
  { id: "result-first-transformation-hook", partner: { id: "matched-before-after", role: "footage" } },
  { id: "audio-led-opening", partner: { id: "sound-of-the-action", role: "sound", order: 1 } },
  { id: "audio-led-opening", partner: { id: "hero-shot-first", role: "footage", order: 2 } },
  { id: "audio-led-opening", partner: { id: "strongest-line-first", role: "spoken", order: 1 } },
];

/** Related entries across workstreams that the builders asked for (research B: audio-led-opening and the mute entries). */
export const RELATED: [string, string][] = [
  ["audio-led-opening", "hook-works-without-sound"],
  ["audio-led-opening", "native-sound-and-captions"],
];

/** The capabilities each entry's stated needs name, now in the capability map (../../capabilities.ts). */
export const NEEDS_CAPABILITY: Record<string, string[]> = {
  "stabilise-only-when-it-helps": ["stabilize"],
  "reframe-horizontal-for-vertical": ["reframe_position"],
  "thirds-then-break-on-purpose": ["reframe_position"],
  "lead-room-follows-the-gaze": ["reframe_position", "shot_tags"],
  "eyes-on-the-upper-third": ["reframe_position", "frame_measure"],
  "ease-never-linear": ["motion_zoom", "text_motion_timing"],
  "limit-large-and-sustained-motion": ["motion_zoom", "motion_shake"],
  "aspect-and-resolution-floor": ["canvas_size"],
  "dialogue-edit-points-crossfaded": ["edge_fade", "per_join_fade"],
  "log-before-cutting": ["clip_log"],
  "unique-clip-identity": ["clip_log"],
  "organise-b-roll-against-the-script": ["clip_log", "model_broll_slot"],
  "pick-the-take-by-delivery": ["take_compare"],
  "duplicate-moments-play-once": ["duplicate_detect"],
  "footage-rights-check": ["rights_record"],
  "stock-footage-blends-and-is-cleared": ["rights_record", "shot_color_match"],
  "music-rights-by-platform": ["track_metadata", "account_type", "platform_sound_feed"],
  "music-no-lyrics-under-speech": ["track_metadata"],
  "shot-size-matches-purpose": ["shot_tags"],
  "shot-size-variety-in-sequence": ["shot_tags"],
  "camera-angle-carries-meaning": ["shot_tags"],
  "keep-screen-direction": ["shot_tags"],
  "match-eyelines-and-looks": ["shot_tags"],
  "hold-wide-shots-longer": ["shot_tags"],
  "trim-the-shaky-parts-first": ["frame_measure"],
  "vertical-composition-for-the-feed": ["frame_measure"],
  "set-exposure-and-levels-by-scope": ["frame_measure"],
  "neutral-white-balance-first": ["frame_measure", "manual_color_correction"],
  "skin-on-the-skin-line": ["frame_measure", "manual_color_correction"],
  "eye-trace-continuity": ["frame_measure"],
  "av-sync-on-the-file": ["frame_measure"],
  "steer-attention-with-direction": ["frame_measure"],
  "visible-or-invisible-cut": ["frame_measure"],
  "flash-rate-limit": ["frame_measure"],
  "uncluttered-frame-for-the-point": ["frame_measure"],
  "cut-on-the-thought": ["frame_measure"],
  "screen-recording-clean-then-guide": ["cursor_highlight"],
  "match-shots-to-a-home-base": ["shot_color_match"],
  "technical-transform-before-creative-look": ["hdr_tone_map"],
  "hdr-iphone-footage-deliberate-conversion": ["hdr_tone_map"],
  "keep-delivery-in-range": ["export_spec_check"],
  "check-export-spec-against-platform": ["export_spec_check"],
  "dialogue-room-tone-under-joins": ["room_tone_bed"],
  "ambience-keeps-the-place": ["room_tone_bed"],
  "breaths-reduced-not-removed": ["breath_handling"],
  "j-cut-leads-the-next-shot": ["j_cut"],
  "audio-led-opening": ["j_cut"],
  "loudness-for-phones-and-platforms": ["loudness_normalise"],
  "sound-effects-help-or-cheapen": ["sound_effect_placement"],
  "mix-priority-one-lead-sound": ["mix_priority"],
  "entrance-decelerates-exit-accelerates": ["text_motion_timing"],
  "duration-scales-with-distance-and-size": ["text_motion_timing"],
  "exits-shorter-than-entrances": ["text_motion_timing"],
  "quiet-or-expressive-motion-tier": ["motion_tier"],
  "callout-or-zoom-to-explain": ["graphic_overlay"],
  "fit-with-bars-when-the-crop-loses-the-shot": ["shot_fit"],
  "non-speech-sound-and-speakers": ["caption_sound_labels"],
  "captions-never-block-faces-or-featured-text": ["caption_page_placement"],
  "open-leading-and-no-justification": ["text_line_spacing"],
  "problem-solution-shape": ["footage_labels"],
  "transformation-shape": ["footage_labels"],
  "one-turn-anecdote": ["footage_labels"],
  "story-hook": ["footage_labels"],
  "result-first-transformation-hook": ["footage_labels"],
  "reaction-shot-carries-the-feeling": ["footage_labels"],
  "shot-before-a-face-sets-the-reading": ["footage_labels"],
  "emotional-face-hook": ["footage_labels"],
  "show-cause-before-effect": ["event_boundaries"],
  "break-at-event-boundaries": ["event_boundaries"],
  "first-frame-and-cover": ["cover_frame"],
  "platform-native-elements": ["native_stickers"],
  "downrank-and-exclusion-map": ["watermark_detect"],
  "no-foreign-watermark-and-originality": ["watermark_detect"],
  "product-demo-in-use": ["product_detect"],
  "brand-presence-early-but-capped": ["product_detect"],
  "show-product-more-than-once": ["product_detect"],
  "trend-as-template-not-copy": ["reference_template"],
  "keep-adapt-replace-table": ["reference_template"],
  "one-master-checks-per-platform": ["platform_safe_zone"],
  "safe-zone-by-platform-ui": ["platform_safe_zone"],
  "ask-placement-by-objective": ["spoken_ask"],
  "edit-rate-raises-arousal": ["short_shot"],
};

/**
 * The stated support levels that change with the capabilities above: a stated level may not claim more than the map
 * now allows, and an entry whose builder stated a lower level only because the map lacked a capability the editor has
 * now states what it has. Every other stated level stands as the builder wrote it.
 */
export const SUPPORT_AFTER_MAP: Record<string, NonNullable<TechniqueInput["support"]>["level"]> = {
  "stabilise-only-when-it-helps": "partially_executable",
  "thirds-then-break-on-purpose": "partially_executable",
  "limit-large-and-sustained-motion": "partially_executable",
  "aspect-and-resolution-floor": "partially_executable",
  // The builder stated partially_executable and named a need the map now holds as not supported, so the stated level
  // follows the map (a part of each can still be done by hand, as its needs say).
  "unique-clip-identity": "not_supported",
  "pick-the-take-by-delivery": "not_supported",
  "duplicate-moments-play-once": "not_supported",
  "organise-b-roll-against-the-script": "not_supported",
  "shot-size-variety-in-sequence": "not_supported",
  "trim-the-shaky-parts-first": "not_supported",
  "vertical-composition-for-the-feed": "not_supported",
  "screen-recording-clean-then-guide": "not_supported",
  "set-exposure-and-levels-by-scope": "not_supported",
  "neutral-white-balance-first": "not_supported",
  "match-shots-to-a-home-base": "not_supported",
  "mix-priority-one-lead-sound": "not_supported",
  "audio-led-opening": "not_supported",
  "callout-or-zoom-to-explain": "not_supported",
  "flash-rate-limit": "not_supported",
  "captions-never-block-faces-or-featured-text": "not_supported",
  "problem-solution-shape": "not_supported",
  "transformation-shape": "not_supported",
  "reaction-shot-carries-the-feeling": "not_supported",
  "shot-before-a-face-sets-the-reading": "not_supported",
  "edit-rate-raises-arousal": "not_supported",
  "uncluttered-frame-for-the-point": "not_supported",
  "hold-wide-shots-longer": "not_supported",
  "result-first-transformation-hook": "not_supported",
  "emotional-face-hook": "not_supported",
  "platform-native-elements": "not_supported",
  "first-frame-and-cover": "not_supported",
  "one-master-checks-per-platform": "not_supported",
  "no-foreign-watermark-and-originality": "not_supported",
  "product-demo-in-use": "not_supported",
  "ask-placement-by-objective": "not_supported",
  "brand-presence-early-but-capped": "not_supported",
};

/**
 * Sources taken off an entry because the research record gives no publisher for them, so they cannot be cited as a
 * published source (the seed's test). The entry keeps its other sources; nothing it states rests on the one removed.
 */
export const DROPPED_SOURCES: { id: string; url: string; why: string }[] = [
  { id: "steer-attention-with-direction", url: "https://www.motionpictures.org/2013/01/this-is-your-brain-on-movies-neuroscientists-weigh-in-on-the-brain-science-of-cinema/", why: "A secondary article research-D1.md records with no publisher or title; the entry keeps the study's own abstract (Hasson et al., 2008)." },
];

/** Combinations widened with members another workstream supplied. */
export const COMBINATION_EDITS: Record<string, { addMembers?: CombinationSpec["members"]; addAdapt?: string[] }> = {
  // Research C's "talking head with variety": the punch-in with a reason joins D1's talking-head combination.
  "talking-head-covered": { addMembers: [{ id: "punch-in-purpose", role: "a punch-in with a reason, where there is no cutaway", order: 2 }] },
  // Research B's wish: the editor's music rules join the clean bed. They are held back, so they are named here.
  "clean-speech-bed": { addAdapt: ["Under music, the editor's own music rules (music-ducks-under-speech, music-levels-by-speech, held back) keep the bed under the voice"] },
};

/**
 * The editor rules and held-back entries each combination relies on, by id (types.ts combinationSpec `rules`; added
 * 2026-12-07 with the technique plan). Each is one the combination's own `adapt` already names in words; it is not a
 * member, does not count toward eligibility and is never sent. The decision record lists them, with the editor rule's
 * check, when the combination is planned (lib/creativeDecision/plan.ts). Applying it raises the combination's seed
 * version by one (the seed SQL then overwrites the stored row; ../techniques.ts).
 */
export const COMBINATION_RULES: Record<string, string[]> = {
  "clean-speech-bed": ["speech-pauses-tightened", "music-ducks-under-speech", "music-levels-by-speech"],
  "split-edit-flow": ["voice-first-quiet-b-roll"],
  "music-fits-and-finishes": ["music-starts-on-lift"],
  "grid-for-the-feel": ["cuts-on-the-beat", "cuts-land-on-musical-moments", "text-time-to-read"],
  "readable-text-stack": ["safe-zone-for-text"],
  "open-loop-to-the-reveal": ["one-hero-hold", "end-on-the-payoff"],
  "transformation-told-result-first": ["end-on-the-payoff"],
  "fast-then-hold": ["one-hero-hold"],
  "talking-head-covered": ["punch-in-for-variety"],
  "native-talking-head-pack": ["safe-zone-for-text"],
  "proof-to-ask-pack": ["ask-in-post-caption"],
  "product-in-use-pack": ["end-on-the-payoff"],
  "cross-posting-pack": ["safe-zone-for-text"],
  "emphasis-on-a-key-line": ["music-ducks-under-speech"],
  "build-to-the-reveal": ["music-starts-on-lift"],
  "space-around-the-payoff": ["end-on-the-payoff"],
};

// ---------------------------------------------------------------------------
// Applying them
// ---------------------------------------------------------------------------

const uniq = <T>(xs: readonly T[], key: (x: T) => string = (x) => JSON.stringify(x)): T[] => {
  const seen = new Set<string>();
  return xs.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; });
};
const union = (xs: (readonly string[] | undefined)[]): string[] => uniq(xs.flatMap((x) => x ?? []));
const pid = (p: HookPartner) => (typeof p === "string" ? p : p.id);

/** One technique from several: the kept entry's own fields, with the others' sources, cases, mistakes and lines added. */
function mergeOne(kept: TechniqueInput, others: TechniqueInput[], set: ResearchMerge["set"] = {}): TechniqueInput {
  const all = [kept, ...others];
  let evaluation: string[]; let evaluationBasis: NonNullable<TechniqueInput["evaluationBasis"]>;
  if (set.evaluation) { evaluation = set.evaluation; evaluationBasis = set.evaluationBasis ?? []; } else {
    const pairs = all.flatMap((t) => (t.evaluation ?? []).map((line, i) => ({ line, basis: t.evaluationBasis?.[i] })));
    const kept1 = uniq(pairs, (p) => p.line);
    evaluation = kept1.map((p) => p.line);
    evaluationBasis = kept1.map((p) => { if (!p.basis) throw new Error(`${kept.id}: a merged line has no basis (${p.line})`); return p.basis; });
  }
  const scoped = (k: "formats" | "platforms") => (all.some((t) => !(t[k] ?? []).length) ? [] : uniq(all.flatMap((t) => t[k] ?? [])));
  const parameters = uniq(all.flatMap((t) => t.parameters ?? []), (p) => p.name);
  const adapts = Object.assign({}, ...[...others].reverse().map((t) => t.adapts ?? {}), kept.adapts ?? {});
  const hooks = all.filter((t) => t.hook);
  const hook = hooks.length ? { ...hooks[0].hook!, combinesWith: uniq(hooks.flatMap((t) => t.hook!.combinesWith ?? []), pid) } : (kept.hook ?? null);
  const support = set.support ?? kept.support ?? others.find((t) => t.support)?.support;
  const merged: TechniqueInput = {
    ...kept,
    useCases: union(all.map((t) => t.useCases)),
    avoidCases: union(all.map((t) => t.avoidCases)),
    mistakes: union(all.map((t) => t.mistakes)),
    objectives: union(all.map((t) => t.objectives)),
    industries: union(all.map((t) => t.industries)),
    formats: scoped("formats") as TechniqueInput["formats"],
    platforms: scoped("platforms") as TechniqueInput["platforms"],
    examples: uniq(all.flatMap((t) => t.examples ?? [])),
    capabilities: union(all.map((t) => t.capabilities)),
    related: union(all.map((t) => t.related)),
    conflicts: union(all.map((t) => t.conflicts)),
    evidence: uniq(all.flatMap((t) => t.evidence), (e) => `${e.url ?? e.ref ?? e.source}|${e.note}`),
    requires: union(all.map((t) => t.requires)),
    timingNotes: union(all.map((t) => t.timingNotes)),
    ...(parameters.length ? { parameters } : {}),
    ...(Object.keys(adapts).length ? { adapts } : {}),
    rationale: kept.rationale ?? others.find((t) => t.rationale)?.rationale,
    steps: kept.steps ?? others.find((t) => t.steps)?.steps,
    hook,
    ...(support ? { support } : {}),
    ...set,
    evaluation, evaluationBasis,
  };
  for (const k of ["requires", "timingNotes", "rationale", "steps"] as const) if (merged[k] === undefined || (Array.isArray(merged[k]) && !(merged[k] as unknown[]).length)) delete merged[k];
  return merged;
}

/** Points every reference to a removed id at the one kept, and drops self-references and repeats. */
function renamed(t: TechniqueInput, to: Map<string, string>): TechniqueInput {
  const r = (id: string) => to.get(id) ?? id;
  const ids = (xs?: string[]) => (xs ? uniq(xs.map(r)).filter((x) => x !== t.id) : xs);
  const out: TechniqueInput = { ...t, related: ids(t.related), conflicts: ids(t.conflicts) };
  if (t.hook?.combinesWith) out.hook = { ...t.hook, combinesWith: uniq(t.hook.combinesWith.map((p) => (typeof p === "string" ? r(p) : { ...p, id: r(p.id) })), pid).filter((p) => pid(p) !== t.id) };
  if (t.combination) {
    out.combination = {
      ...t.combination,
      members: uniq(t.combination.members.map((m) => ({ ...m, id: r(m.id) })), (m) => m.id),
      memberConflicts: (t.combination.memberConflicts ?? []).map((p) => ({ ...p, a: r(p.a), b: r(p.b) })),
    };
  }
  return out;
}

function build(): { seeds: SeedTechnique[]; renames: Map<string, string> } {
  const raw = [...RESEARCH_A, ...RESEARCH_B, ...RESEARCH_B2, ...RESEARCH_C, ...RESEARCH_D1, ...RESEARCH_D2, ...RESEARCH_COMBINATIONS];
  const byId = new Map(raw.map((s) => [s.technique.id, s]));
  if (byId.size !== raw.length) throw new Error("Two research entries share an id.");
  const renames = new Map<string, string>();
  const removed = new Set<string>();
  const replaced = new Map<string, SeedTechnique>();
  for (const m of RESEARCH_MERGES) {
    const kept = byId.get(m.keep), others = m.absorb.map((id) => byId.get(id));
    if (!kept || others.some((o) => !o)) throw new Error(`Merge ${m.keep}: an entry is missing.`);
    replaced.set(m.keep, { seedVersion: kept.seedVersion, technique: mergeOne(kept.technique, others.map((o) => o!.technique), m.set) });
    for (const id of m.absorb) { renames.set(id, m.keep); removed.add(id); }
  }
  let seeds = raw.filter((s) => !removed.has(s.technique.id)).map((s) => replaced.get(s.technique.id) ?? s)
    .map((s) => ({ ...s, technique: renamed(s.technique, renames) }));
  const at = (id: string) => { const s = seeds.find((x) => x.technique.id === id); if (!s) throw new Error(`No research entry ${id}.`); return s.technique; };
  const add = (xs: string[] | undefined, id: string) => (xs?.includes(id) ? xs : [...(xs ?? []), id]);
  for (const [a, b] of RESEARCH_CONFLICTS) { at(a).conflicts = add(at(a).conflicts, b); at(b).conflicts = add(at(b).conflicts, a); }
  for (const [r, s] of SEED_CONFLICTS) at(r).conflicts = add(at(r).conflicts, s);
  for (const [a, b] of RELATED) at(a).related = add(at(a).related, b);
  for (const { id, partner } of HOOK_PARTNERS) {
    const t = at(id);
    if (!t.hook) throw new Error(`${id} has no hook.`);
    if (!(t.hook.combinesWith ?? []).some((p) => pid(p) === pid(partner))) t.hook = { ...t.hook, combinesWith: [...(t.hook.combinesWith ?? []), partner] };
  }
  for (const d of DROPPED_SOURCES) { const t = at(d.id); t.evidence = t.evidence.filter((e) => e.url !== d.url); }
  for (const [id, caps] of Object.entries(NEEDS_CAPABILITY)) at(id).capabilities = union([at(id).capabilities, caps]);
  for (const [id, level] of Object.entries(SUPPORT_AFTER_MAP)) { const t = at(id); t.support = { ...(t.support ?? {}), level }; }
  for (const [id, e] of Object.entries(COMBINATION_EDITS)) {
    const t = at(id);
    if (!t.combination) throw new Error(`${id} is not a combination.`);
    t.combination = { ...t.combination, members: [...t.combination.members, ...(e.addMembers ?? [])], adapt: [...(t.combination.adapt ?? []), ...(e.addAdapt ?? [])] };
  }
  for (const [id, rules] of Object.entries(COMBINATION_RULES)) {
    const t = at(id);
    if (!t.combination) throw new Error(`${id} is not a combination.`);
    t.combination = { ...t.combination, rules: [...rules] };
  }
  seeds = seeds.map((s) => ({ ...s, ...(COMBINATION_RULES[s.technique.id] ? { seedVersion: s.seedVersion + 1 } : {}), technique: { ...s.technique, reviewedAt: RESEARCH_REVIEWED_AT } }));
  return { seeds, renames };
}

const BUILT = build();
/** Every research entry in the seed, merged and linked; ../techniques.ts adds them to SEED_TECHNIQUES. */
export const RESEARCH_TECHNIQUES: SeedTechnique[] = BUILT.seeds;
/** Each removed id and the id it was merged into (for the checks, ../../techniqueChecks.ts). */
export const RESEARCH_RENAMES: ReadonlyMap<string, string> = BUILT.renames;
