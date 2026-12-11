---
chapter: 1
kind: operational-rules
id_prefix: R1
format: "### <id> <rule>  then lines 'When: <tags>' and 'Enforce in code (later chapter): yes|no'"
tags: [cutting, timing, text, captions, layers, audio, ai-edit, save, export, preview]
wired: false
---

# Chapter 01 operational rules

Kind: operational rules. Short, imperative, one per heading, so a loader can parse them later.

**Not wired.** No prompt, model call or code path reads this file in Chapter 01. Writing these rules
has not changed what the production editor does.

Format of each rule:

- Heading: `### R1.nn` then the rule in one sentence.
- `When:` comma-separated tags from the front matter, saying when the rule applies.
- `Enforce in code (later chapter):` `yes` when a deterministic check should exist so the rule does
  not depend on a model remembering it; `no` when it is a judgement.

## Rules

### R1.01 Never modify an uploaded source file; express every edit as data in the EDL.
When: cutting, save, export
Enforce in code (later chapter): yes

### R1.02 Keep a shot's source range unchanged when moving it on the timeline.
When: cutting, ai-edit
Enforce in code (later chapter): yes

### R1.03 When a shot moves, is trimmed or is removed, move or remove every item tied to it, and leave every other item where it was.
When: cutting, timing, text, ai-edit
Enforce in code (later chapter): yes

### R1.04 Store an item's timing against what it belongs to: captions and graphics to the words, a shot's text to the shot, a video-wide title to output time.
When: timing, text, captions
Enforce in code (later chapter): yes

### R1.05 Change only the property the person asked for; leave every other property of every element as it was.
When: ai-edit, text, captions, audio
Enforce in code (later chapter): yes

### R1.06 Never change caption words when changing caption style or theme.
When: captions, ai-edit
Enforce in code (later chapter): yes

### R1.07 Never change a text line's words when changing its font, preset, box or position; if words must be shortened to fit, say so and keep the original.
When: text, ai-edit
Enforce in code (later chapter): yes

### R1.08 Treat captions as what was said and on-screen text as what was not said; do not write a spoken line as a text overlay or a headline as a caption.
When: text, captions, ai-edit
Enforce in code (later chapter): no

### R1.09 Treat a background box as an optional property of one text line, not of all text.
When: text
Enforce in code (later chapter): yes

### R1.10 Do not place on-screen text over a caption at the same moment and position.
When: text, captions, layers
Enforce in code (later chapter): yes

### R1.11 For a small change, apply a validated operation to the current cut; regenerate the whole cut only when the person asks for a different cut.
When: ai-edit
Enforce in code (later chapter): yes

### R1.12 Use the editor's working copy, including unsaved edits, as the input to any AI change.
When: ai-edit, save
Enforce in code (later chapter): yes

### R1.13 Make every change one undo step, including volume, music, voiceover and AI edits.
When: cutting, audio, ai-edit
Enforce in code (later chapter): yes

### R1.14 Do not apply style the person did not ask for; if an account style is applied, say which parts.
When: ai-edit, text, captions
Enforce in code (later chapter): yes

### R1.15 Keep a speaker's sentence whole; show another picture over the voice instead of cutting the sentence open.
When: cutting, audio, ai-edit
Enforce in code (later chapter): yes

### R1.16 Never put a clip in the cut only to "use every clip"; a shot needs a reason to be where it is.
When: cutting, ai-edit
Enforce in code (later chapter): no

### R1.17 Preview and export must draw the same composition from the same EDL; anything that can only appear in one must be named as a known difference.
When: preview, export
Enforce in code (later chapter): yes

### R1.18 Export the cut as saved and tell the person if saving changed it.
When: save, export
Enforce in code (later chapter): yes

### R1.19 Show unavailable data as unavailable, never as zero or a guess.
When: preview, export, ai-edit
Enforce in code (later chapter): no

## Rules that belong in code, for a later chapter

Recorded only. None of this is implemented in Chapter 01.

| Rule | Check | Where it would live |
| --- | --- | --- |
| R1.01 | No code path writes to a `studio-sources` path after upload except derived copies with their own names | `lib/studioClips/storage.ts`, a test beside it |
| R1.02 | Reorder keeps every segment's `clipId`, `in`, `out` | `lib/studioClips/tracks.ts` (`reorder`), `lib/studioClips/instruct.ts` (`move_cut`) |
| R1.03, R1.04 | Text, B-roll and voiceover lines carry an anchor (segment or word) and are re-timed when the cut changes | `lib/studioClips/types.ts`, `lib/studioClips/edl.ts` (`revalidateEdl`), `lib/studioClips/timeline.ts` |
| R1.05 | An op touches only the fields it names; a diff test per op | `lib/studioClips/instruct.ts` (`applyOps`) |
| R1.06 | No style or theme path writes `studio_clips.transcript` | `lib/studioClips/themes/apply.ts`, `lib/studioClips/job.ts` (the one writer) |
| R1.07 | Changing a preset keeps `text`; shortened copies keep the original | `lib/textPresets.ts` (`fitLine`), `lib/studioClips/edl.ts` |
| R1.09 | A per-line box field, resolved per line | `lib/studioClips/types.ts` (`EdlText`), `lib/textPresets.ts` (`presetInStyle`) |
| R1.10 | Overlap check between text lines and caption pages | `lib/studioClips/timeline.ts` (`clearOfText`), `lib/studioClips/cutCheck.ts` |
| R1.11 | Regenerate only from an explicit request; the route refuses otherwise | `app/api/studio/builds/[id]/regenerate/route.ts`, `lib/studioClips/instructModel.ts` |
| R1.12 | Regenerate takes the working copy, not the stored row | `components/studio/ClipBuilder.tsx` (`regenerate`), `lib/studioClips/server.ts` (`regenerateBuild`) |
| R1.13 | Every state change goes through `commit` | `components/studio/ClipBuilder.tsx` |
| R1.14 | Account style applied only when asked, and listed in the cut's notes | `app/api/studio/projects/[id]/brief/route.ts`, `lib/studioClips/styleTemplates.ts` |
| R1.15 | Reject a cut that splits one sentence around silent shots | `lib/studioClips/cutCheck.ts` (`settleCut`), `lib/studioClips/analysis.ts` (schema) |
| R1.17 | Parity test extended to the effect stack and decoders | `lib/studioClips/parity.test.ts`, `components/studio/remotion/ClipComposition.tsx` |
| R1.18 | Save result compared with what was sent; a difference is shown | `components/studio/ClipBuilder.tsx` (`save`, `exportVideo`) |
