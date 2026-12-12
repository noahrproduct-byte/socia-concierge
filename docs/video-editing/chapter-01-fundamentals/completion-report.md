# Chapter 01 completion report

Kind: completion report (brief section 17). Written 2026-11-29 against origin/main `ce233cce`.

**Documenting this has not changed the production editor.** No code, prompt, model instruction or
test was changed. The rules in `rules.md` are not loaded anywhere. Every weakness below is still
present.

## Knowledge acquired

- A video editor is a composition system: many elements at once, each with its own time, place,
  look and level, answered by five questions (what, when, where, how it looks and sounds, how it
  changes).
- The workflow (import, organize, arrange, edit, enhance, review, export) loops; any stage must be
  revisitable without losing others.
- Source media vs timeline clips; source time vs timeline time; derived vs stored timing.
- Layers are visual stacking; audio is mixing; they need different rules.
- Captions (said) vs on-screen text (not said); content vs style; a box is an optional property.
- AI should operate the editor through validated operations, not replace it.
- One authoritative state, read by preview, timeline, inspector, AI, saving and export.

## Knowledge files created

`docs/video-editing/README.md` and, in `docs/video-editing/chapter-01-fundamentals/`:
`engineering.md`, `creative.md`, `ux-principles.md`, `rules.md`, `validation.md`, `audit.md`,
`assessment.md`, `completion-report.md`.

## SOCIA's editing architecture, in short

One JSON project record (the EDL, `studio_builds.edl`) holds shots as source ranges, text lines and
B-roll in output time, captions as a pointer to the transcript, and video-wide style and theme. The
editor screen keeps it in React state with a client undo stack and saves on request, when the server
re-validates and snaps it. One Remotion composition draws it for both the Player and the in-browser
export, with a cheaper drawing path in the Player. AI changes come in two forms: validated
operations on the working copy, or a whole new model cut. Detail: `engineering.md`, `audit.md`,
`docs/editor/ARCHITECTURE.md`.

## Verified

Each item is read in code at `ce233cce`; references in `audit.md`.

Strengths:

- Non-destructive model: segments are `clipId` plus source `in`/`out`; nothing writes into a stored
  source after upload.
- Timeline timing is derived from order, never stored, so reordering cannot corrupt source ranges.
- Captions are derived from the transcript; no style or theme path writes the transcript.
- Captions and graphic scenes are anchored to spoken words and follow trims and moves.
- One composition and one props builder for preview and export, with a frame-by-frame plan test.
- "Tell SOCIA what to change" maps words to a closed set of zod-checked operations applied with no
  model, as one undo step on the working copy.
- Save re-validates server-side, keeps server-owned parts, and a local draft plus close warning
  protect unsaved work.

Weaknesses:

- Text, B-roll and voiceover lines are stored in output time and do not follow their shot.
- No track or layer model; fixed draw order; no x/y, scale, rotation, opacity or z.
- Font and text background are video-wide; one line's box cannot be changed alone.
- Undo is client-only, 40 steps, lost on reload; voiceover level and switch and music levels, duck
  and start are not their own undo step (`ClipBuilder.tsx:1494-1495,1511-1513`); `edl_history` is
  written but never read back. Clip volume and colour drags are one undo step each (`beginLive`,
  `:526`).
- Save re-snaps manual trims to word and pause edges without saying so.
- A middle shot the AI trims to 0.5 to 0.8 s survives `settleCut` and is dropped on save
  (`instruct.ts:334-337`, `cutCheck.ts:417-428`, `edl.ts:84,251`).
- "Start here", "End here" and "Split" ignore a shot's speed when reading the playhead, so they cut
  at the wrong source second on a sped-up or slowed shot (`ClipBuilder.tsx:513-522`).
- Preview drops WebGL colour correction, grain and colour split; decoders differ.
- "Make it again" reads the saved row (not unsaved edits) and replaces hand-made text, B-roll,
  scenes and per-shot settings.
- The model's cut schema cannot put one clip's picture over another clip's voice.
- Briefs get the account's style appended, including a dark text box and boxed captions, without
  being asked (commit `70a81005`).
- Segment ids are renumbered on every save, so nothing can anchor to a shot.

Missing capabilities:

- Free position, resize, rotate, align for text and logo.
- Layer order control.
- Per-line text background.
- Editing caption words.
- A manual "add a clip" and "add B-roll" action (not found by search; see Assumed).
- Size op for AI text edits; ops for B-roll, scenes, logo, caption words.
- Restoring a saved version.
- Autosave.

Potential architectural risks:

- Three timing anchors (source, output, word) with no rules for converting between them; every new
  element type has to pick one.
- `revalidateEdl` copies fields by explicit list, so any new field is silently dropped on save unless
  listed (`docs/editor/BUGS.md` rows 1 and 2).
- `ClipBuilder.tsx` (1,648 lines) holds all editing state and actions in one component.
- Preview and export are allowed to differ, and the only parity test cannot see pixels.
- Whole-cut regeneration is one click from manual work and discards it.
- `docs/editor/ARCHITECTURE.md` and the `ClipComposition.tsx` header comment are partly stale
  (listed in `audit.md`).

## Assumed

- That the preview-only differences are visible on real clips (not rendered or compared).
- Responsiveness of edits (not measured).
- That no manual "add a clip" or "add B-roll" control exists (search found none in
  `ClipBuilder.tsx`; other screens not searched exhaustively).
- That a middle shot the AI trims to 0.5 to 0.8 s is dropped on the next save (follows from
  reading, not run).
- The size of the playhead error on a speed-changed shot in the browser (read in code, not run).
- Whether a preset change in the UI re-fits words immediately.
- Whether any live path still sets `studio_clips.expires_at`.
- Build bfc4966a's actual EDL: explained from the mechanism and the parked branch's comment; no
  database read.
- What a style-appended brief cut looks like on screen.
- Impact of `regenerateBuild`'s unscoped update.
- Beginner usability as a whole (no browser session in this chapter).

## Code references

All in `audit.md`, by question, each with Verified or Assumed. The most load-bearing:
`lib/studioClips/types.ts:201,252,300-316,337-405`, `lib/studioClips/timeline.ts:45-65`,
`lib/studioClips/edl.ts:259,285-286,330-371`, `components/studio/ClipBuilder.tsx:460-479,608,613-646`,
`components/studio/remotion/ClipComposition.tsx:501-509,585-587`, `lib/studioClips/instruct.ts:24-58,134,168`,
`lib/studioClips/server.ts:498-577`, `lib/studioClips/analysis.ts:282-296`,
`app/api/studio/projects/[id]/brief/route.ts:94-102`.

## Recommended priorities for future chapters

1. Timeline architecture: decide one anchoring model (attach text, B-roll and voiceover to a shot or
   a word), give segments durable ids, and stop silent re-snapping.
2. Editing operations: every change through one operation layer that both the UI and AI use, each
   op tested to touch only its fields, one undo step each, history that survives reload.
3. Composition and typography: a layer model with position, size, order and per-line style.
4. Rendering: close or label every preview/export difference, and test with real frames.
5. AI intelligence: let the cut schema express a picture over another clip's voice, and make style
   application opt-in.
6. Media management and audio after these, as they depend on the anchoring decision.

## Answers to the knowledge assessment

See `assessment.md`: all 15 questions answered with SOCIA's own code and cases.

**Do not proceed to Chapter 2 until instructed.**
