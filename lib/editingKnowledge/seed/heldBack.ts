// Library 2 techniques written from a source and NOT in the seed, each with why. Pure.
//
// Roadmap item 4a asks the library to hold what the editor already does. On 2026-12-07 (branch ws-professional) 19
// such rules had no format to scope them by and were held back here: retrieval then had no way to hold a technique
// without sending it. Two attempts showed why (measured on that branch):
//   - Unscoped (formats []), a technique is listed "for reference only" in every cut's knowledge block, ordered by
//     the words it shares with the request. Added unscoped, two of these (dissolve-only-without-speech,
//     one-hero-hold) took the places of text-clear-of-captions and caption-style-independent in the block of the
//     production-shaped case (lib/studioClips/evals/knowledgeInfluence.cases.ts production-today-seed-no-format).
//   - Scoped to every format, a technique is selected in every request that names a format and lends its style
//     values: the calm style's slow rhythm then entered pacing.rhythm decisions and nine retrieval tests that pin
//     format-named retrieval failed (lib/editingKnowledge/retrieve.test.ts Test C and Test F, retrieveBudget.test.ts).
//
// Since branch ws-rules a technique can be marked `reach: "editor_rule"` (../types.ts TECHNIQUE_REACHES): retrieval
// holds it apart in the package's `editorRules` and never sends it or lends its values, and the decision step records
// which applied to a cut, by the cut's genre, editing style and speech, with the finished cut's check against each
// (lib/creativeDecision/editorRules.ts). 18 of the 19 are now in the seed with that marker (./techniques.ts, "Editor
// rules"); lib/editingKnowledge/seed/editorRulesReach.test.ts shows the knowledge block and the model's request are
// byte for byte what they were without them.
//
// What stays here, and why (HELD_BACK_REASONS, one line each for the coverage table):
//   MUSIC      the editor applies it once music is on the cut (a track, its tempo, a reference's music), not when the
//              cut is made, and no classification of the cut says whether it applies: recorded as applying to a cut
//              it would be a claim the record cannot back. cuts-on-the-beat (2026-12-07) and the music rules of
//              Phase 4.
//   AFTER      the editor applies it after the cut is made: a tool the person uses (Look & sound, the caption picker),
//              the browser's look at the finished cut, or the export. Same reason: the cut's record cannot say it
//              applied.
//   NOT_A_CUT  a rule SOCIA keeps for text it writes outside a cut (video ideas, plans, fixes), not about a cut.
//   PINS       a judgement, not a rule the editor applies. As an ordinary entry it would be listed for reference in
//              the knowledge block, changing what the pinned evaluation cases' model reads; held for the owner's
//              decision rather than regenerating a pin.
// Each entry is valid, sourced and checkable on a cut (../techniqueChecks.ts) like any seed entry, is not in
// supabase/editing-knowledge-seed.sql and is not retrieved.

import type { SeedTechnique } from "./techniques";
import { P, PACE, REVIEWED_RULES } from "./techniques";
import type { TechniqueInput } from "../types";

const rule = (seedVersion: number, technique: TechniqueInput): SeedTechnique => ({ seedVersion, technique: { reviewedAt: REVIEWED_RULES, ...technique } });

const MUSIC = "Applied in the editor once music is on the cut (a track, its tempo or a reference's music), not when the cut is made, and no classification of the cut (genre, editing style, speech) says whether it applies, so it cannot be recorded as an editor rule that applied.";
const AFTER = "Applied by the editor after the cut is made (a tool the person uses, the browser's look at the finished cut, or the export), so the cut's decision record cannot say it applied.";
const NOT_A_CUT = "A rule SOCIA keeps for text it writes outside a cut (video ideas, plans, fixes); it is not about a cut.";
const PINS = "A judgement, not a rule the editor applies: as an ordinary entry it would be listed in the knowledge block and change what the pinned evaluation cases' model reads, so it waits for the owner's decision.";

/** Why cuts-on-the-beat, and every music rule, is held back (kept under this name for the readers of 2026-12-07). */
export const HELD_BACK_REASON = MUSIC;
/** The reasons, in the order the coverage table lists them. */
export const HELD_BACK_GROUPS = [
  { id: "music", reason: MUSIC },
  { id: "after", reason: AFTER },
  { id: "not_a_cut", reason: NOT_A_CUT },
  { id: "pins", reason: PINS },
] as const;
type Group = (typeof HELD_BACK_GROUPS)[number]["id"];

const STUDY = "Edit study, 27 Instagram Reels, 2026-11-11";
const REFS = "docs/studio/edit-references.md";
const VIRAL = "Viral Reels edit study, 50 Reels (docs/editor-style/VIRAL_REELS_STUDY.md)";
const VR = "docs/editor-style/VIRAL_REELS_STUDY.md";
const DUCKS = "SOCIA music ducking (lib/studioClips/musicDuck.ts)";
const TASTE = "SOCIA music levels (lib/music/taste.ts)";

/** Each held-back entry with its group. */
const ENTRIES: { group: Group; seed: SeedTechnique }[] = [
  // ---- MUSIC ----
  { group: "music", seed: rule(1, {
    id: "cuts-on-the-beat",
    name: "Cuts on the music's beat",
    category: "beat_sync",
    description: "With music of a known tempo, cuts land on its beat: within a quarter of a beat and never more than 0.1 s off. To reach one, a join moves at most half a beat and never more than 0.3 s.",
    purpose: "The picture and the music move together.",
    useCases: ["A cut with music whose tempo is known"],
    avoidCases: ["No music, or a tempo SOCIA has not measured", "A join that would land on a word or leave a shot too short (alignToBeats leaves it)"],
    objectives: ["flow", "energy"],
    mistakes: ["Cuts a fraction off the beat all through"],
    capabilities: ["beat_sync"],
    related: ["sports-montage-build"],
    conflicts: [],
    evaluation: ["Every cut lands within 0.1 s, or a quarter of a beat, of the music's beat"],
    style: { audio: { beatSync: true } },
    evidence: [
      { kind: "technical_fact", source: PACE, ref: `${P}:50-52 (PACING, beatToleranceSec, beatMoveSec)`, note: "On the beat within 0.1 s; a cut moves at most 0.3 s to reach one." },
      { kind: "technical_fact", source: "SOCIA beat alignment (lib/studioClips/beats.ts)", ref: "lib/studioClips/beats.ts:19-22 (beatMove, beatTolerance)", note: "Up to half a beat and a quarter of a beat, capped by the two PACING numbers." },
      { kind: "technical_fact", source: PACE, ref: `${P}:199-205 (pacingReport, beat)`, note: "\"On the beat\": judged only when a tempo is known." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "music", seed: rule(1, {
    id: "cuts-land-on-musical-moments",
    name: "Cuts land where the music lifts",
    category: "beat_sync",
    description: "Where a reference's music lifts (its drops, as seconds of the cut), the nearest cut moves onto each one when it is within 0.6 s of it, and counts as on it within 0.08 s. It runs after the cuts move onto the beat, so a moment wins over the plain beat for the cut nearest it.",
    purpose: "The cut changes when the music does, as it did in the reference.",
    useCases: ["A cut made like a reference whose music was measured"],
    avoidCases: ["No reference music measured", "A move that would split a word, leave a shot too short or skip inside one moving shot (the move is not made)"],
    objectives: ["energy", "flow"],
    mistakes: ["A cut a fraction before the drop"],
    capabilities: ["beat_sync"],
    related: ["cuts-on-the-beat"],
    conflicts: [],
    evaluation: ["A cut lands within 0.08 s of each place the music lifts, where one is within 0.6 s of it"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA beat alignment (lib/studioClips/beats.ts)", ref: "lib/studioClips/beats.ts:95-117 (MOMENT_MOVE_SEC, alignToMoments)", note: "The nearest cut moves onto each musical moment within 0.6 s; within 0.08 s it is on it; run after alignToBeats so a moment wins." },
      { kind: "technical_fact", source: "SOCIA quick edit (lib/studioClips/quickEdit.ts)", ref: "lib/studioClips/quickEdit.ts:103-107 (finish, alignToMoments)", note: "Applied in the editor's one-drop cut when the reference's music moments are given." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "music", seed: rule(1, {
    id: "music-ducks-under-speech",
    name: "Music sits under speech",
    category: "music",
    description: "With ducking on, the music drops to 0.4 of the level the person chose while someone speaks and comes back up where nobody does. It comes down over 0.4 s, finishing as the speech starts, holds 0.2 s after the last word and rises over 0.6 s; a gap in the speech under 1.2 s stays ducked so the music never bobs.",
    purpose: "Every word is heard and the music still fills the gaps.",
    useCases: ["A cut with someone speaking and music under it"],
    avoidCases: ["No speech in the cut (nothing to duck under)", "The person set one level throughout (ducking is off unless switched on)"],
    objectives: ["clarity"],
    mistakes: ["Music at one level burying the words", "Music pumping up and down in every short pause"],
    capabilities: ["music_volume"],
    related: ["music-levels-by-speech", "voice-first-quiet-b-roll"],
    conflicts: [],
    evaluation: ["With someone heard over music, ducking is on, so the music sits at 0.4 of its level under the speech"],
    evidence: [
      { kind: "technical_fact", source: DUCKS, ref: "lib/studioClips/musicDuck.ts:11-21 (DUCK)", note: "under 0.4 of the person's level; gaps under 1.2 s stay ducked; fall 0.4 s, hold 0.2 s, rise 0.6 s." },
      { kind: "technical_fact", source: TASTE, ref: "lib/music/taste.ts:7-8 (Soundtrack, duck)", note: "Ducking is a switch on the soundtrack; absent means one level throughout." },
      { kind: "technical_fact", source: "Editing audit (docs/studio/editing-audit.md)", ref: "docs/studio/editing-audit.md \"Module by module\"", note: "Music: ducking under speech, off by default." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "music", seed: rule(1, {
    id: "music-levels-by-speech",
    name: "Music level set by whether the cut talks",
    category: "music",
    description: "A track first added to a cut where someone talks (8 words or more heard) starts low, at 0.35, with the clips' own sound at full; added to a cut where nobody talks it leads, at 0.85, with the room at 0.2 under it. The person changes either level after.",
    purpose: "A first mix that suits the cut before anyone touches a slider.",
    useCases: ["A track added to a cut for the first time"],
    avoidCases: ["Levels the person already set"],
    objectives: ["clarity"],
    mistakes: ["Music at full level over someone talking"],
    capabilities: ["music_volume"],
    related: ["music-ducks-under-speech", "action-sound-leads"],
    conflicts: [],
    evaluation: ["A track added to a talking cut starts at 0.35 with the clips at 1; to a cut without talk at 0.85 with the clips at 0.2"],
    evidence: [
      { kind: "technical_fact", source: TASTE, ref: "lib/music/taste.ts:37 (startLevels)", note: "Low under real speech (music 0.35, original 1); otherwise the music leads and the room sits under it (0.85, 0.2)." },
      { kind: "technical_fact", source: TASTE, ref: "lib/music/taste.ts:39-46 (MIN_SPEECH_WORDS, cutSpeaks)", note: "Talking from 8 heard words; the editor adds the track with these levels (components/studio/QuickEdit.tsx, where the track is first put on)." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "music", seed: rule(1, {
    id: "music-starts-on-lift",
    name: "The music's best stretch, starting as it lifts",
    category: "music",
    description: "When a saved sound is longer than the video by more than 1 s, the stretch that plays is chosen from the sound's own levels: how loud it is (0.45), how much is going on (0.3) and whether it starts as the song lifts against the 2 s before it (0.25). Starts sit on the measured beat when there is one. It measures the signal only: it does not know the song, its words or what is popular.",
    purpose: "The video gets the strongest part of the track, not its intro.",
    useCases: ["A playlist sound longer than the video"],
    avoidCases: ["A sound about as long as the video or shorter (it plays from the start)", "A stretch the person picked"],
    objectives: ["energy"],
    mistakes: ["Every video starting on the track's quiet intro"],
    capabilities: ["music_volume"],
    related: ["cuts-on-the-beat"],
    conflicts: [],
    evaluation: ["The music starts on its strongest measured stretch, on a beat when the track has one"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA music best part (lib/music/bestPart.ts)", ref: "lib/music/bestPart.ts:1-8,15-17 (bestParts, LIFT_SEC, NO_CHOICE_SLACK_SEC)", note: "Scores every stretch the video's length by level, onsets and whether it starts as the song lifts; measures the signal only; starts on the beat when there is one; a sound within 1 s of the video's length plays from the start." },
      { kind: "technical_fact", source: "SOCIA music best part (lib/music/bestPart.ts)", ref: "lib/music/bestPart.ts:84-97 (bestParts, score)", note: "score = 0.45 loudness + 0.3 movement + 0.25 lift, each normalised across the candidates." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },

  // ---- AFTER ----
  { group: "after", seed: rule(1, {
    id: "caption-motion-in-emphasis-out",
    name: "Motion captions: in, one emphasis, out",
    category: "animation",
    description: "A motion caption has an entrance, an emphasis on one key word and an exit, about a quarter second each, and always keeps a still, readable hold of at least 10 frames between them; on a short caption the entrance and exit shrink together, never below 2 frames each. The emphasis lands on the person's chosen word, else the cut's highlighted word, else the last word that carries meaning; the Beat Cutout preset lands on the music's beats when the cut has a measured track. The timings are SOCIA's own choice, not measured from the reference boards.",
    purpose: "Motion that draws the eye to the key word without making the caption hard to read.",
    useCases: ["A caption style with motion that the person picked"],
    avoidCases: ["The clean default, which has no caption motion", "Captions too short to hold 10 frames after a 2-frame entrance and exit"],
    objectives: ["retention", "readability"],
    mistakes: ["An entrance and exit that leave no still frame to read", "Emphasising more than one word a page"],
    capabilities: ["caption_style", "caption_word_highlight"],
    related: ["selective-word-emphasis", "caption-pages-mid-frame"],
    conflicts: [],
    evaluation: ["Each motion caption keeps a still hold of at least 10 frames, its entrance and exit never under 2 frames each"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA caption motion (lib/studioClips/captionMotion.ts)", ref: "lib/studioClips/captionMotion.ts:1-10,45-46 (CAPTION_MOTIONS, T)", note: "Each preset has an entrance, an emphasis on the key word and an exit; every timing is a value chosen for SOCIA, not measured from the references; the hold at least 10 frames by default." },
      { kind: "technical_fact", source: "SOCIA caption motion (lib/studioClips/captionMotion.ts)", ref: "lib/studioClips/captionMotion.ts:85,140-145 (fitPhases, beatBefore)", note: "fitPhases scales the entrance and exit down together on a short page, never below 2 frames each; beatBefore puts Beat Cutout on the track's beat." },
      { kind: "professional_principle", source: "Caption motion presets (docs/editor/CAPTION_MOTION.md)", ref: "docs/editor/CAPTION_MOTION.md \"What the boards show, and what SOCIA chose\"", note: "The boards' observations are recorded per preset; every timing is SOCIA's own choice; a page always keeps a still hold of at least ten frames." },
    ],
    evidenceClass: "technical_fact",
    confidence: "medium",
  }) },
  { group: "after", seed: rule(1, {
    id: "even-speech-level",
    name: "Speech brought to one even level",
    category: "audio_editing",
    description: "Audio cleanup brings each clip's sound to a common level (speech around -18 dB, the median of its audible 100 ms windows), eases moments more than 5 dB louder down 3 to 1, lifts quieter words by up to 4 dB, never lets a measured peak go over -1 dB and stops boosting before the background between sounds would pass -40 dB. Noise reduction and lowering a background under speech are not done here.",
    purpose: "The viewer never reaches for the volume between clips or words.",
    useCases: ["Clips recorded at different levels", "Speech with loud bursts or quiet words"],
    avoidCases: ["Fewer than three audible windows in a clip (nothing to measure)", "A change under 0.5 dB everywhere (left alone)"],
    objectives: ["clarity", "quality"],
    mistakes: ["Boosting a quiet clip until its hiss is loud", "Peaks pushed into distortion"],
    capabilities: ["music_volume"],
    related: ["inspect-the-render", "speech-pauses-tightened"],
    conflicts: [],
    evaluation: ["After cleanup, no clip's measured peak is above -1 dB"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA audio cleanup (lib/studioClips/sound.ts)", ref: "lib/studioClips/sound.ts:1-9,16-35 (SOUND)", note: "targetDb -18, loudOverDb 5 at 3:1, quietUnderDb 8 lifted by up to 4 dB, ceilingDb -1, noiseCeilingDb -40; noise reduction and lowering background under speech are not done." },
      { kind: "technical_fact", source: "SOCIA audio cleanup (lib/studioClips/sound.ts)", ref: "lib/studioClips/sound.ts:58-62,101 (planSound)", note: "Nothing is planned with fewer than three audible windows, or when every change is under 0.5 dB; offered in the Look & sound panel (components/studio/FinishPanel.tsx)." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "after", seed: rule(1, {
    id: "inspect-the-render",
    name: "Watch the finished file before it is saved",
    category: "quality_control",
    description: "Before a video is saved, SOCIA reads the file the browser made: its length and size against the cut, black shots or black frames at a join, a shot still for 10 frames after its join (it loaded late), no sound though the cut has music or speech, sound dropping out for 0.4 s, clipping, and an average level outside -30 to -8 dB. A render fault gets one more try, then the person is asked before saving; clipping and level are told, never blocking.",
    purpose: "Check what was made, not assume the plan was carried out.",
    useCases: ["Every export"],
    avoidCases: ["A file that cannot be read in the browser (it is said, not passed)"],
    objectives: ["quality"],
    mistakes: ["Saving a render with a black join or no sound"],
    capabilities: ["cut_trim_reorder"],
    related: ["clean-cut-no-glitches", "even-speech-level"],
    conflicts: [],
    evaluation: ["The finished file has no render fault: its length and size match the cut, no black or frozen shot, sound present without dropouts", "Its sound does not clip and averages between -30 and -8 dB"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA render check (lib/studioClips/renderCheck.ts)", ref: "lib/studioClips/renderCheck.ts:1-17,22-47 (RENDER)", note: "Noah's editing playbook, 2026-11-10, phase 2: inspect the rendered output. blackLuma 0.03, settleFrames 10, dropoutSec 0.4, level -30 to -8 dB; faults get one more try, clipping and level are told." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "after", seed: rule(1, {
    id: "text-clear-of-the-face",
    name: "Text, graphics and captions off the face",
    category: "composition",
    description: "The finished cut is looked at where each graphic, line and caption shows; where a person is found, each is moved to the place that clears their head (a card at the top, a little lower or under the middle; a line to the top, middle or bottom slot; captions lower). Where no one is found nothing moves.",
    purpose: "Nothing covers the face of the person the viewer is watching.",
    useCases: ["A cut with a person on camera and text, graphics or captions"],
    avoidCases: ["No person in the frame", "A place the person chose for a line"],
    objectives: ["readability", "connection"],
    mistakes: ["A headline across someone's eyes", "Captions over the mouth"],
    capabilities: ["text_slot", "caption_placement"],
    related: ["text-clear-of-captions", "safe-zone-for-text"],
    conflicts: [],
    evaluation: ["No text line, graphic or caption covers the person's head where one is found"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA placement (lib/studioClips/placement.ts)", ref: "lib/studioClips/placement.ts:1-7,34-43 (clearest)", note: "Each graphic, line and caption is given the place that clears the head, found in the frames where it shows (lookAtCut, in the browser); where no one is found nothing is moved." },
      { kind: "statistical_association", source: STUDY, ref: `${REFS} "What the successful edits do"`, note: "Text sits in the empty space beside the subject, never over the face (Reels 1, 3, 14)." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "after", seed: rule(1, {
    id: "grade-only-to-fix",
    name: "Colour correction that fixes, never stylises",
    category: "color_grading",
    description: "The first time a cut opens, each clip is measured and corrected toward one shared healthy range (luma 0.36 to 0.62, warmth -0.02 to 0.12), so dark, cold or flat clips are fixed and the clips look like one shoot. Every correction is the smallest that brings a clip into range and is capped well short of a look (exposure -0.6 to 0.8, contrast 0.9 to 1.2, saturation 0.9 to 1). A clip already in range, or near-monochrome on purpose, is left alone; once tried it is never redone over the person's choice.",
    purpose: "Footage that looks well exposed and matched, without a style nobody chose.",
    useCases: ["Phone footage that is dark, cold, flat or mismatched between clips"],
    avoidCases: ["A look the person or a theme chose", "Near-monochrome footage (colour is left alone)"],
    objectives: ["quality"],
    mistakes: ["A creative grade applied as a fix", "Undoing a correction the person switched off"],
    capabilities: ["color_grade"],
    related: ["one-hue-one-accent"],
    conflicts: [],
    evaluation: ["Every correction on the cut stays inside SOCIA's limits (exposure -0.6 to 0.8, contrast 0.9 to 1.2, saturation 0.9 to 1)"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA colour correction (lib/studioClips/grade.ts)", ref: "lib/studioClips/grade.ts:1-7,16-28,30-42 (LIMITS, BANDS)", note: "Corrections capped well short of a look; a clip inside the bands is left alone; below 0.06 saturation it is near-monochrome on purpose." },
      { kind: "technical_fact", source: "SOCIA automatic look (lib/studioClips/autoLook.ts)", ref: "lib/studioClips/autoLook.ts:1-7,17 (wantsAutoLook)", note: "The first time a cut opens it is measured and corrected toward one target, once per cut; switching it off or undoing it is never overruled." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },

  // ---- NOT_A_CUT ----
  { group: "not_a_cut", seed: rule(1, {
    id: "native-text-voice",
    name: "On-screen words a person would type",
    category: "social_editing",
    description: "A line SOCIA writes for on-screen text reads like a person typed it in the Instagram or TikTok text tool: a few plain words, sentence case or lowercase, no hashtags, no dashes, at most one emoji at the end, no marketing words (unlock, elevate, ultimate, journey, mouthwatering, game-changer). A line that cannot be made to read that way is dropped, never shown. Distinct from short-text-lines (the house style's 2 to 4 words in the lower third): this is the register of the words, not their count or place.",
    purpose: "Text that looks native to the platform, not machine-made or like an ad.",
    useCases: ["Video ideas' on-screen text, Rate's \"Put the text on the video\", the studio's fixes"],
    avoidCases: ["A brand's own house style for text that the person chose"],
    objectives: ["trust", "native look"],
    mistakes: ["\"Unlock your next level\" on a cafe video", "Stacked emojis and hashtags in the frame"],
    capabilities: ["text_timing"],
    related: ["short-text-lines", "clean-default-text"],
    conflicts: [],
    evaluation: ["Each line is a few plain words with no hashtag, no dash, at most one emoji at the end and no marketing word"],
    evidence: [
      { kind: "technical_fact", source: "SOCIA on-screen text (lib/studioClips/overlay.ts)", ref: "lib/studioClips/overlay.ts:1-10,34 (humanText)", note: "Words read like a person typed them in the Instagram or TikTok text tool; a line that can't read that way is dropped." },
      { kind: "professional_principle", source: "SOCIA video ideas (lib/ideas/prompt.ts)", ref: "lib/ideas/prompt.ts:10,25 (IDEAS_SYSTEM)", note: "On-screen text is a few plain words: sentence case or lowercase, no hashtags, no dashes, at most one emoji, no marketing words." },
    ],
    evidenceClass: "technical_fact",
    confidence: "high",
  }) },
  { group: "not_a_cut", seed: rule(1, {
    id: "filming-direction-names-spot-and-camera",
    name: "A filming direction names the spot and the camera",
    category: "cinematography",
    description: "Every filmed shot in a plan or idea says where to stand and what the camera does: the spot (the brand's own named spots when it has them), the camera position and move, and what is in frame first. The first shot starts in motion on the hook, never a wide still of the room. Without the brand's places, a spot is written as theirs to swap and no feature is stated as fact.",
    purpose: "The person can film it without working anything out.",
    useCases: ["Video ideas, plans and scripts that ask someone to film"],
    avoidCases: ["Animation, where nothing is filmed", "Footage that already exists"],
    objectives: ["clarity"],
    mistakes: ["\"Film the cafe\" with no spot or move", "A patio or view stated as fact when the brand never mentioned one"],
    capabilities: [],
    related: ["hero-shot-first"],
    conflicts: [],
    evaluation: ["Each filmed shot names the spot, the camera position and move, and what is in frame first"],
    evidence: [
      { kind: "professional_principle", source: "SOCIA place directions (lib/place.ts)", ref: "lib/place.ts:102 (FILMING_DIRECTION_RULE)", note: "Each filmed shot names the spot, the camera position and move and what is in frame first; the first shot starts in motion on the hook; never state a feature the brand settings don't mention." },
    ],
    evidenceClass: "professional_principle",
    confidence: "high",
  }) },

  // ---- PINS (judgements) ----
  { group: "pins", seed: rule(1, {
    id: "no-setup-opening",
    name: "No setup before the point",
    category: "spoken_hooks",
    description: "The first shot is the hook: within the first two seconds it shows the conflict, the surprise or the result, or says the line that makes the point. It never opens on a setup that explains what is coming (\"every gym has one\", \"let's talk about\", \"here's why\"). In the 50-reel study the top ten all answered \"why am I watching\" inside 1 s, and the least liked reel had nothing to say in its first 3 s.",
    purpose: "The viewer gets the reason to stay before the reason to leave.",
    useCases: ["Talking, sketch, POV and demo videos"],
    avoidCases: ["A one-take skit, whose wait before the payoff is the point", "A story whose opening only works in order"],
    objectives: ["attention", "retention"],
    mistakes: ["\"Let's talk about...\" as the first words", "A wide still of the room as the first shot"],
    capabilities: ["cut_trim_reorder"],
    related: ["strongest-line-first", "hook-inside-three-seconds"],
    conflicts: [],
    evaluation: ["The first two seconds show the conflict, the surprise or the result, or say the line that makes the point", "No opening line announces what is coming"],
    evidence: [
      { kind: "professional_principle", source: "SOCIA video ideas (lib/ideas/prompt.ts)", ref: "lib/ideas/prompt.ts:10,17 (IDEAS_SYSTEM)", note: "The first shot is the hook within two seconds; never open with a setup that explains what is coming." },
      { kind: "statistical_association", source: VIRAL, ref: `${VR} "Patterns across all 50"`, note: "The top ten all answer \"why am I watching\" inside 1 s; reel 50, the least liked, had no hook and nothing to say in the first 3 s. Ranked by likes; not shown to cause the result." },
    ],
    evidenceClass: "professional_principle",
    confidence: "medium",
  }) },
  { group: "pins", seed: rule(1, {
    id: "slow-push-or-hold",
    name: "A slow push or glide instead of more cuts",
    category: "cinematography",
    description: "Where a niche sells on how a place or product looks, a slow camera move (a push-in, a gimbal glide, a slider move) inside each shot does the work more cuts would do elsewhere: the real estate reels in the study ran 1 to 2.8 s a shot or one continuous walk, and the camera work carried them. SOCIA's Editorial theme puts a slow push into every shot; the default Clean theme adds no motion.",
    purpose: "Keep a calm or premium video alive without cutting faster.",
    useCases: ["Real estate, interiors, product macro and barber atmosphere pieces", "A calm or premium style"],
    avoidCases: ["Talking heads, where a move pulls focus from the speaker", "Energetic edits that already cut on the action", "The person chose no motion"],
    industries: ["real estate", "interiors", "barber", "spa"],
    objectives: ["premium feel", "retention"],
    mistakes: ["A still shot of a still room held for seconds", "A fast whip where a slow glide was wanted"],
    capabilities: ["punch_in"],
    related: ["calm-premium-long-shots", "punch-in-for-variety"],
    conflicts: [],
    evaluation: ["Shots of a place or product carry a slow push or glide rather than sitting still"],
    evidence: [
      { kind: "statistical_association", source: VIRAL, ref: `${VR} "Real estate (7)"`, note: "The real estate winners are not fast: 1 to 2.8 s a shot or one continuous walk; the camera work (gimbal glide, drone, FPV) does the work the cuts do in other niches. Ranked by likes; not shown to cause the result." },
      { kind: "professional_principle", source: "SOCIA themes (docs/editor/THEMES.md)", ref: "docs/editor/THEMES.md \"Mograph and Editorial (2026-11-15)\"", note: "Editorial, the owner's own hand edit as a theme: a slow push into every shot." },
    ],
    evidenceClass: "statistical_association",
    confidence: "low",
  }) },
  { group: "pins", seed: rule(1, {
    id: "one-hue-one-accent",
    name: "One hue family, one accent from the scene",
    category: "color_grading",
    description: "A video keeps to one hue family, with at most one accent colour, and the accent comes from the scene (the set light, the subject's shirt, a gold in the frame) rather than from a palette. Seen in the 27-reel edit study; a judgement from that sample, not a rule.",
    purpose: "A look that feels whole, where the one accent points the eye.",
    useCases: ["Talking heads and typographic pieces where SOCIA picks a highlight or accent colour"],
    avoidCases: ["A brand with its own colours, which win", "Footage of many colours on purpose (a market, a festival)"],
    objectives: ["professional look"],
    mistakes: ["A caption highlight colour that appears nowhere in the footage", "Three accent colours in one video"],
    capabilities: ["caption_word_highlight", "color_grade"],
    related: ["grade-only-to-fix", "selective-word-emphasis"],
    conflicts: [],
    evaluation: ["At most one accent colour, and it appears in the footage"],
    evidence: [
      { kind: "statistical_association", source: STUDY, ref: `${REFS} "What the successful edits do"`, note: "One accent at most, taken from the scene (purple from the set light in 10, teal from the shirt in 17, blue against warm bulbs in 16, gold in 20 and 21); talking heads keep one hue family per video. 27 Reels from one search, ranked by likes; not shown to cause the result." },
    ],
    evidenceClass: "statistical_association",
    confidence: "low",
  }) },
];

export const HELD_BACK: SeedTechnique[] = ENTRIES.map((e) => e.seed);

/** Why each held-back entry is held back, one line each. */
export const HELD_BACK_REASONS: Record<string, string> = Object.fromEntries(ENTRIES.map((e) => [e.seed.technique.id, HELD_BACK_GROUPS.find((g) => g.id === e.group)!.reason]));
