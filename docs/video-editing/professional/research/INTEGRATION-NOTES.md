# Phase 4 integration notes (from the builders' reports; for the integration step)

> Committed 2026-12-07 at the integration step: the owner's name was replaced with "the owner"; nothing else changed.

## B (commit 56eb4531, branch p4-b): 14 techniques, 3 combinations, 3 checks
- Dropped for no opened source: music-mood-tempo-fit, music-energy-arc-follows-cut, music-edited-to-length-on-phrases, silence-as-a-beat, beat-grid-by-bar-for-calm, text-and-motion-on-the-beat, irregular-timing-on-purpose, sound-bookend, platform-trending-sound-check, opening-works-on-mute. Second research pass B2 running (research-B2.md).
- Extends even-speech-level (held back): add YouTube Help stable volume and Apple FCP MultiMeter sources.
- Links wanted: music-no-lyrics-under-speech -> music-ducks-under-speech, music-levels-by-speech; loudness-for-phones-and-platforms -> even-speech-level, inspect-the-render, music-ducks-under-speech; mix-priority-one-lead-sound -> music-ducks-under-speech; cut-to-beat-vs-action-vs-sentence -> cuts-on-the-beat, cuts-land-on-musical-moments; audio-led-opening -> a captions/mute entry (C) and hook partners sound-of-the-action, hero-shot-first, strongest-line-first (mutual links needed in the seed).
- Combinations wanted: clean-speech-bed + music-ducks-under-speech, music-levels-by-speech; music-led montage (needs music-starts-on-lift, cuts-on-the-beat, cuts-land-on-musical-moments); space around a payoff (needs silence-as-a-beat, end-on-the-payoff).
- TECHNIQUE_CHECKS needs `...researchChecksB({ measure, nc, nope, judge, PICTURE, SOUND, MEANING })`; check counts in techniqueChecks.test.ts and README change.
- evidence.date max 40 chars truncated one ITU date.
- Capabilities missing (backlog): per-join fade, room tone bed, breath handling, J cut, LUFS/true-peak measure and normalise, sound-effect track, track vocal/licence metadata and account type, mix-priority order. Renderer's fixed 2-frame edge fade (timeline.ts EDGE_FADE_FRAMES) is not in the capability map.
- Person to check: Meta's business-account music limit (unconfirmed).

## D2 (commit 33097a0e, branch p4-d2): 31 staged entries, 5 combinations, 6 checks
- Dropped: listicle-numbered-beats, transfer-check, footage-feasibility-check (no source), screen-walkthrough-voice-first (source not opened).
- Extends matched-before-after (Adobe blog S18: same focal length, distance, framing; avoid: framing differs; mistake: grading only the after). Extends talking-head-one-take (TikTok ads S8). Extends process-bookends (S7, second-hand ads research, association only).
- Overlaps: safe-zone-by-platform-ui vs editor rule safe-zone-for-text (kept separate); first-seconds-by-platform vs hook-inside-three-seconds (editor's 3 s stands).
- Register `d2Checks({...})` in TECHNIQUE_CHECKS; tests used stand-in tools: re-run with the real `measure`.
- Links wanted: reference-music technique conflicting with platform-audio-rights; a spoken-ask technique for ask-placement-by-objective; grade-only-to-fix beside social-native-vs-polished.
- Missing: canvas/export-size capability (aspect-and-resolution-floor is guidance only though the cut stores width and height); cover frame; native stickers; watermark/reuse detection; product detection; loop-point crossfade; reference structure template; per-platform safe zone; track licence data; spoken ask. No style leaf for production feel.
- FINDING FOR THE OWNER: editor safe zone bottom inset is 480 px of 1920 (25%); Meta's official ads guidance keeps the bottom 35% (672 px) clear. The editor's text zone runs 192 px into that area. Meta's figure is ads guidance; organic Reels UI not documented; no official top/side figures. The comment in lib/textPresets.ts claiming the zone is clear on Reels and TikTok has no support in the research.

## A (commit d1210974, branch p4-a): 40 staged entries, 8 combinations, 2 checks
- Register `researchChecksA(...)` in TECHNIQUE_CHECKS (or the "missing" test fails).
- Existing seed test "each entry has a source in the repository" will fail for web-sourced entries: needs a rule for web sources (URL + title) and marked books (`ref: BOOK_MARK`), and a repo-file technical_fact.
- `reviewedAt` left empty on research entries (no person has reviewed them).
- Extends: safe-zone-for-text (S29, S19), one-take-per-line (S25, S5, book), clean-cut-no-glitches, punch-in-for-variety (S5, S6, S7: 30-degree idea, cover with b-roll, no dissolve to hide a jump), held-back inspect-the-render (S28).
- Held-back links wanted: look-serves-the-brand-mood conflicts grade-only-to-fix (owner pending); full-watch-of-the-export ~ inspect-the-render; vertical-composition-for-the-feed ~ text-clear-of-the-face; music-rights-by-account-type ~ music-ducks-under-speech; cinematography ~ filming-direction-names-spot-and-camera.
- Conflicts with seed entries written only in avoidCases (need mutual conflict ids): organise-b-roll-against-the-script x one-take-skit; cutaway-adds-information x talking-head-one-take; trim-the-shaky-parts-first x energetic-quick-cuts; shot-size-variety-in-sequence, cut-to-a-different-angle-or-size x one-action-shown-whole; shot-size-matches-purpose x hero-shot-first; stabilise-only-when-it-helps x slow-push-or-hold.
- Capability map gaps: EXISTING code not in the map: `segments[].stabilize` (lib/studioClips/stabilize.ts) and `segments[].frame` path (lib/clipper/reframe.ts): add to the map (verify first). Missing: reframe position, manual colour correction, shot colour match, frame measurement, HDR detect/tone map, clip log, take compare, duplicate detect, rights record, export spec check, cursor highlight, shot tags, model-settable b-roll slot.
- Evaluation basis lacks "decidable from a record SOCIA would keep".
- A and B both have a music-rights entry (music-rights-by-account-type vs music-rights-by-platform; D2 has platform-audio-rights): merge into one at integration.

## C (commit d4963cca, branch p4-c): 52 staged entries, 7 combinations, 9 checks covering 13 lines
- Register `...researchCChecks({ measure, nc, nope, met, notMet, judge, PICTURE, SOUND, MEANING, NOT_A_CUT })`.
- Dropped: l-cut-voice-carries-over (B has it), trim-mode-by-intent, leave-a-beat-after-the-key-line, captions-verbatim-or-edited (superseded), tighten-until-too-fast-then-restore (extends). StudioBinder Murch/transitions/180 pages had no URL in C/C2 (A has URLs for Murch and 180).
- Extends: selective-word-emphasis (Netflix I.9); hard-cuts-by-default (Adobe "Cuts in film"); shot-needs-a-reason, no-shot-drags (Frame.io "Cut the Fat"); short-text-lines (WCAG 1.4.8, Butterick, Adobe Express); text-time-to-read (Netflix I.14/II.17, DCMP: findings only); safe-zone-for-text (Meta 35% is ads guidance).
- DEDUPE across workstreams: j-cut (C j-cut-leads-the-next-shot, B j-cut-audio-leads-picture, D1 j-cut-previews-the-next-shot); Murch priority (C cut-for-emotion-then-story-then-rhythm, A six-criteria-priority, D1 rule-of-six-priority); line/180 (C continuity-and-the-line, A keep-screen-direction); reframe (C reframe-landscape-to-vertical-by-subject, A reframe-horizontal-for-vertical); sound-off (C design-for-sound-off, D2 native-sound-and-captions); text zone (C plan-the-text-zone-first, D2 safe-zone-by-platform-ui).
- Combinations not built: emphasis beat; talking head with variety (needs B l-cut); beat-locked cut.
- Capability map: stored but unmapped: segments[].motion.zoom (+ease), shake, segments[].frame (zoom,x,y,path). Missing: j_cut, text easing/duration, motion tier, graphic overlay, shot_fit, caption sound cues/speaker labels, per-page caption placement, sentence case, line height/alignment.
- MET_BY_ABSENCE candidates: "at most N flashes", "at most two transition kinds".
- CORRECTION: the editor's caption hold is NOT faster than Netflix's 20 cps: with the 0.8 s base, minimum hold >= chars/20 s for every line up to 80 chars (tested against minReadSec); only the 4 s cap is faster above that.
- reviewedAt differs between builders (A empty; C 2026-12-07T12:00:00Z): pick one rule.

## D1 (commit 6593c9fd, branch p4-d1): 42 staged entries, 7 combinations, 11 checks on 22 lines
- Register `d1Checks({ measure, nc, nope, met, notMet, judge, PICTURE, SOUND, MEANING })`; D1Tools is a local copy of an unexported type (export one shared type).
- Dropped (no source): problem-hook, contrarian-hook, authority-hook, text-adds-what-picture-lacks, text-hook-replaced-at-the-payoff.
- Mutual conflicts wanted with seed entries: setup-and-payoff-shape, payoff-placement, curiosity-gap-hook x hero-shot-first; problem-solution-shape, emotional-arc-moves, speed-up-toward-the-climax x calm-premium-long-shots; transformation-shape x product-reveal; reaction-shot-carries-the-feeling, emotional-face-hook x energetic-quick-cuts; hold-the-feeling-moment x energetic-quick-cuts, short-form-average-cut.
- Mutual hook partners wanted: curiosity-gap-hook ~ question-hook, sound-of-the-action; demonstration-hook ~ sound-of-the-action; result-first-transformation-hook ~ matched-before-after.
- Held-back links: text-clear-of-the-face; cuts-on-the-beat (conflict for vary-shot-length).
- Extends: cut-on-action (+Magliano & Zacks 2011, Smith & Henderson 2008); hook-inside-three-seconds (+TikTok 3 s/6 s, Meta 5 s via secondary report); end-on-the-payoff, ending-room-to-land (+Brewer & Lichtenstein 1981, weak); hard-cuts-by-default (+Cutting 2016); one-hero-hold (+StudioBinder rhythm, Frame.io silence); burst-then-hold (+Hullfish); sentence-whole-picture-over-voice (+Vimeo, StudioBinder reaction shots).
- No evidence kind for platform/ads guidance (used professional_principle / statistical_association with a note): add a kind or keep with note.
- Payoff checks read EdlSegment.purpose === "payoff"; not checkable without it.
- Missing capabilities: J-cut lead-in, music level at a moment, shots under 0.8 s, text anchored to its shot, footage labels (payoff, problem, reaction, reveal, shot size, face size, subject position), event boundaries.

## B2 research (research-B2.md): 12 techniques, 4 combinations, 33 opened sources: not yet built into entries.
