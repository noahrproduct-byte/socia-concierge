// Combinations across the research workstreams, built at the Phase 4 integration step (2026-12-07). Pure.
//
// Each is a group of entries that are each sourced on their own (A, B, B2, C, D1, D2 and the seed); the grouping is
// SOCIA's synthesis, said so in its evidence, and it carries no reach of its own (staged while a member is). Every
// member is one retrieval can make eligible: no editor rule and no held-back entry is a member. Where the owner's
// example or a builder's note wants one of those, the combination names it in `adapt` instead.
//   - emphasis-on-a-key-line: the owner's example "dialogue emphasis + punch-in + keyword highlighting + audio ducking";
//     research-C's "emphasis beat". Ducking is the editor's own music-ducks-under-speech (held back), so it is named in
//     adapt and the mix's lead sound stands for it as a member.
//   - build-to-the-reveal: the owner's "music buildup + accelerated pacing + a visual reveal".
//   - product-detail-moment: the owner's "product close-up + subtle sound design + intentional typography".
//   - space-around-the-payoff: research-B's "space around a payoff" and research-B2's C8 ("reveal with space").
// The owner's other three are the research's own, extended in ./index.ts: a-feeling-held (emotional storytelling,
// longer shots, restrained transitions), open-loop-to-the-reveal (curiosity hook, delayed reveal, payoff) and
// screen-demo-that-explains (screen recording, explanatory captions, synchronized emphasis).

import type { Evidence } from "../../evidence";
import type { TechniqueInput } from "../../types";
import type { SeedTechnique } from "../techniques";

const NOTES = "docs/video-editing/professional/research/INTEGRATION-NOTES.md";
const READ = "2026-12-07T00:00:00.000Z";
const synthesis = (where: string, note: string): Evidence => ({ kind: "hypothesis", source: "SOCIA's synthesis of its sourced members (Phase 4 integration)", ref: where, note, observedAt: READ });
const combo = (technique: Omit<TechniqueInput, "reach" | "reviewedAt">): SeedTechnique => ({ seedVersion: 1, technique: { reviewedAt: null, ...technique } });

export const RESEARCH_COMBINATIONS: SeedTechnique[] = [
  combo({
    id: "emphasis-on-a-key-line",
    name: "Emphasis on a key spoken line",
    category: "attention",
    description: "When one spoken line carries the point, the picture steps in closer on it, its key word is highlighted in the captions, and the voice leads the mix so nothing competes with the line. Each part is sourced on its own entry; doing them together on one line is SOCIA's synthesis.",
    purpose: "Make the line that matters land, with picture, text and sound all pointing at it.",
    useCases: ["A talking-head or voice-led video with one line that carries the point"],
    avoidCases: ["Every line treated this way, so none stands out", "A line whose key word is already on screen as text"],
    mistakes: ["A punch-in and a highlight on different lines", "Music as loud as the voice under the key line"],
    conflicts: [],
    evaluation: ["The punch-in, the highlighted word and the lead of the voice fall on the same line"],
    evaluationBasis: ["audiovisual"],
    combination: {
      members: [
        { id: "punch-in-purpose", role: "the picture steps in on the key line", order: 1 },
        { id: "selective-word-emphasis", role: "the key word highlighted in the captions", order: 1 },
        { id: "mix-priority-one-lead-sound", role: "the voice leads the mix", order: 1 },
      ],
      effectiveWhen: ["One line carries the point", "Captions are on and the speaker's face fills enough of the frame to step in"],
      memberConflicts: [],
      adapt: ["Under music, the editor's own ducking (music-ducks-under-speech, held back) lowers the music under the line", "Where text rather than captions carries the word, kinetic-type-follows-the-speech times it to the voice"],
    },
    evidence: [synthesis(`${NOTES} (research C: "Combinations not built: emphasis beat")`, "Grouped at integration from members sourced on their own entries (Adobe and Frame.io on punch-ins; the seed's emphasis study; Murch on one lead sound); the group itself is not sourced.")],
    evidenceClass: "hypothesis",
    confidence: "low",
  }),
  combo({
    id: "build-to-the-reveal",
    name: "Music builds and the pace quickens into the reveal",
    category: "storytelling",
    description: "The music's build and lift are placed on the reveal, the shots shorten toward it, and the reveal itself is held. Each part is sourced on its own entry; putting them on one moment is SOCIA's synthesis.",
    purpose: "Make the reveal feel planned, with sound and pace arriving at it together.",
    useCases: ["A product reveal, a transformation or a result that closes the video, over music"],
    avoidCases: ["Calm or premium brands (calm-premium-long-shots)", "A drop-out before the payoff is the plan instead (space-around-the-payoff)", "Speech carries the reveal"],
    mistakes: ["The lift peaks before the picture", "Shots shorten but the reveal is cut short too"],
    conflicts: [],
    evaluation: ["The shots shorten toward the reveal, the music lifts on it, and the reveal is held"],
    evaluationBasis: ["audiovisual"],
    combination: {
      members: [
        { id: "music-energy-follows-song-parts", role: "the build and the lift, on the reveal", order: 1 },
        { id: "speed-up-toward-the-climax", role: "shots shorten toward the reveal", order: 1 },
        { id: "product-reveal", role: "the reveal, held", order: 2 },
      ],
      effectiveWhen: ["A single reveal closes the video", "The track has a build and a lift"],
      memberConflicts: [],
      adapt: ["The editor's shortest shot is 0.8 s, so the run-up cannot go faster than that", "Where the music's entry point matters, the editor's own music-starts-on-lift (held back) chooses it"],
    },
    evidence: [synthesis(`${NOTES} (the owner's example: music buildup, accelerated pacing, a visual reveal)`, "Grouped at integration from members sourced on their own entries (Apple and a film scorer on song parts; Cutting 2016 on shorter shots into a climax; the seed's Product Reveal); the group itself is not sourced.")],
    evidenceClass: "hypothesis",
    confidence: "low",
  }),
  combo({
    id: "product-detail-moment",
    name: "A product close-up with a small sound and deliberate type",
    category: "shot_selection",
    description: "A close-up shows the product's detail, a small matching sound sharpens it only where the picture gives the sound a reason, and the text names it in a clear two-level hierarchy. Each part is sourced on its own entry; the grouping is SOCIA's synthesis.",
    purpose: "Give a product detail the weight of a designed moment without decoration.",
    useCases: ["A product or food detail that sells", "A shop or brand with its own type"],
    avoidCases: ["The real sound of the action is already strong (sound-of-the-action)", "A text-free food or process video (two-text-moments-at-most)"],
    mistakes: ["A sound effect on every cut", "Two text lines of the same weight"],
    conflicts: [],
    evaluation: ["The close-up, its sound and its text name one detail together"],
    evaluationBasis: ["human"],
    combination: {
      members: [
        { id: "shot-size-matches-purpose", role: "a close-up for the detail", order: 1 },
        { id: "sound-effects-help-or-cheapen", role: "a small sound, only where the picture gives it a reason", order: 1 },
        { id: "two-level-text-hierarchy", role: "the product line set over its detail", order: 2 },
      ],
      effectiveWhen: ["The detail is what sells", "A line of text names the product"],
      memberConflicts: [],
      adapt: ["The editor has no sound effect track (sound_effect_placement), so the sound is guidance until it does", "Where the action's own sound is good, it replaces the added effect (sound-of-the-action)"],
    },
    evidence: [synthesis(`${NOTES} (the owner's example: product close-up, subtle sound design, intentional typography)`, "Grouped at integration from members sourced on their own entries (StudioBinder on shot sizes and on sound effects; Adobe on text hierarchy); the group itself is not sourced.")],
    evidenceClass: "hypothesis",
    confidence: "low",
  }),
  combo({
    id: "space-around-the-payoff",
    name: "Space around the payoff",
    category: "sound_design",
    description: "The payoff is placed late, the music drops out or very low just before it with the room sound kept, and the payoff shot is held past its peak. Each part is sourced on its own entry; the grouping is SOCIA's synthesis.",
    purpose: "Give the payoff weight by quieting what comes before it and letting it land.",
    useCases: ["A reveal, a result or a key line closes the video", "A calm or premium brand"],
    avoidCases: ["An energetic brand, where the lift on the payoff is the plan (build-to-the-reveal): one or the other on one moment, never both", "A video with no sound under the music, where a drop-out reads as a fault"],
    mistakes: ["Dead digital silence", "Holding a payoff past the point where nothing moves"],
    conflicts: [],
    evaluation: ["Before the payoff the music drops while the room sound stays, and the payoff is held after it lands"],
    evaluationBasis: ["audiovisual"],
    combination: {
      members: [
        { id: "payoff-placement", role: "the payoff, late and not buried", order: 1 },
        { id: "silence-at-the-feeling", role: "the music out just before it", order: 2 },
        { id: "hold-the-feeling-moment", role: "the payoff held past its peak", order: 3 },
      ],
      effectiveWhen: ["The video has one payoff", "There is music to take out and a room or action sound to keep"],
      memberConflicts: [],
      adapt: ["The editor's own end-on-the-payoff (an editor rule) ends the video on it", "The editor cannot set the music's level at a moment (music_level_at_time), so the drop-out is guidance until it can"],
    },
    evidence: [synthesis(`${NOTES} (research B: "space around a payoff"); docs/video-editing/professional/research/research-B2.md section 4, C8`, "Grouped at integration from members sourced on their own entries (Frame.io, The Conversation and LA Film School on silence; Cutting 2016 and Brewer and Lichtenstein on payoff placement; StudioBinder on holding the moment); the group itself is not sourced.")],
    evidenceClass: "hypothesis",
    confidence: "low",
  }),
];
