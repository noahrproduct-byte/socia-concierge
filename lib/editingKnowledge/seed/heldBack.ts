// A rule SOCIA's editor applies, written as a Library 2 technique and NOT in the seed. Pure.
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
// This one stays (HELD_BACK_REASON): the cut maker does not apply it. Beat alignment (lib/studioClips/beats.ts
// alignToBeats) runs in the editor once music of a known tempo is on the cut (quickEdit.ts, themes/autoEdit.ts,
// components/studio/ClipBuilder.tsx), not when the cut is made, and no classification of the cut (its genre, its
// editing style, its speech) says whether it applies. Recorded as applying to a cut it would be a claim the record
// cannot back. It is valid, sourced and checkable on a cut (../techniqueChecks.ts) like any seed entry, is not in
// supabase/editing-knowledge-seed.sql and is not retrieved.

import type { SeedTechnique } from "./techniques";
import { P, PACE, REVIEWED_RULES } from "./techniques";
import type { TechniqueInput } from "../types";

const rule = (seedVersion: number, technique: TechniqueInput): SeedTechnique => ({ seedVersion, technique: { reviewedAt: REVIEWED_RULES, ...technique } });

/** Why HELD_BACK is not in the seed, in one line for the coverage table. */
export const HELD_BACK_REASON = "Applied in the editor once music of a known tempo is on the cut, not when the cut is made, and no classification of the cut (genre, editing style, speech) says whether it applies, so it cannot be recorded as an editor rule that applied.";

export const HELD_BACK: SeedTechnique[] = [
  rule(1, {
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
  }),
];
