# Chapter 01 engineering: the fundamentals mapped onto SOCIA

Kind: engineering and architecture. Read at origin/main `ce233cce`. Detail lives in
`docs/editor/ARCHITECTURE.md`; this file maps the general concepts onto it. Where the two disagree,
see "Stale lines" in `audit.md`.

## The one project record: the EDL

A professional editor keeps one authoritative project state that the preview, timeline, inspector,
AI, saving and export all read. In SOCIA that state is the `Edl` type
(`lib/studioClips/types.ts:337`), stored as JSON in `studio_builds.edl`
(`lib/studioClips/server.ts:69`). Manual edits, "Tell SOCIA what to change" and the export all work
on this one object. The working copy in the browser is React state in
`components/studio/ClipBuilder.tsx:164`.

## Source media vs edited media

- Source media: rows in `studio_clips` (`supabase/studio.sql:66`) pointing at a file in the private
  `studio-sources` bucket (`lib/studioClips/storage.ts:12-15`).
- Edited media does not exist as a file until export. The EDL holds instructions only.
- This is non-destructive editing. One caveat: the stored "source" is a re-encoded copy for HEVC
  clips and clips over 480 MB (`lib/studioClips/shrink.ts:18,31`;
  `components/studio/ClipsStudio.tsx:217,248-255`).

## Clips: segments

A timeline clip is an `EdlSegment` (`types.ts:201-230`): `clipId` plus `in`/`out` in **source
seconds**, and its own volume, reframe, transition, motion (including speed) and stabilize choice.
There is no separate "library item" vs "clip instance" type; the segment is the instance, and the
same source can appear in many segments.

## Source time vs timeline time

- Timeline start is **derived**, never stored: `timeline(edl)` (`lib/studioClips/timeline.ts:45-65`)
  walks the segments in array order and subtracts each transition's overlap
  (`overlapFrames`, `timeline.ts:22-27`).
- Duration comes from the source range and speed (`segmentFrames`, `lib/studioClips/motion.ts:115`);
  `clipSecAt` maps an output frame back to source time (`motion.ts:118`).
- Moving a shot changes only its index (`reorder`, `lib/studioClips/tracks.ts:84`). Its source range
  is unchanged, which is correct.

## Output-time items

Text lines (`EdlText.at/end`, `types.ts:303-306`), B-roll (`BrollItem.at`, `types.ts:252`) and
voiceover lines (`VoiceLine.at`, `types.ts:429-432`) are stored in **output seconds**. Nothing
moves them when a shot is moved, trimmed or removed; save only clamps them into the new length
(`lib/studioClips/edl.ts:285,369`). Scenes are anchored to a spoken word instead and follow it
(`lib/studioClips/scenes.ts:243-251`). Three anchors therefore coexist: source time, output time,
word key. This is the editor's main structural weakness for the "independent" principle.

## Captions are derived

`edl.captions` is only `{ source: "transcript" } | null` (`types.ts:346`). The words come from
`studio_clips.transcript` and are mapped onto output time at render (`captionsForEdl`,
`timeline.ts:72`; pages by `captionPages`, `timeline.ts:193`). Per-caption style lives in
`captionOverrides`, keyed by `clipId@wordStartMs` (`lib/studioClips/captionMotion.ts:208`). Style
changes never touch the transcript. Caption words cannot be edited in the editor.

## Tracks and layers

There is no stored track or layer model. `tracksFor` (`tracks.ts:20`) derives rows for the timeline
UI. Visual order is fixed by JSX order in one composition
(`components/studio/remotion/ClipComposition.tsx:866-1056`): main shots, B-roll, grid, lower third,
logo, text lines, scenes, captions, ending card. No element has x/y, rotation, opacity or z fields
(`types.ts:300` says so for text). Audio is one mix in the same composition.

## Text: content and style

Words are `EdlText.text`; the look is `presetId` plus a slot (`top|middle|bottom`,
`lib/textPresets.ts:34`). Font and text background are video-wide (`edl.style.font`,
`edl.style.textBox`) and applied to every line by `presetInStyle` (`textPresets.ts:217`). See
`docs/editor/THEMES.md` for how themes set these.

## One composition for preview and export

`ClipComposition` renders both. `previewProps` is `exportProps` plus three preview-only flags
(`lib/studioClips/renderProps.ts:10-14`). The drawing differs: the preview uses the browser's video
element and CSS filters, the export uses `@remotion/media` and WebGL effects
(`ClipComposition.tsx:501,585-587`). Export runs in the browser with `@remotion/web-renderer`
(`ClipBuilder.tsx:718-772`). Details: `docs/editor/ARCHITECTURE.md` sections 5 and 6, and the
preview caveat in `audit.md`.

## State, history, saving

- `commit(next)` pushes the old EDL onto a 40-step client stack (`ClipBuilder.tsx:460-467`).
  Live drags (clip volume, highlight and brand colour) push once when they start (`beginLive`,
  `:526`, wired at `:1227`, `:1421`, `:1543`), so each drag is one undo step. Voiceover level and
  switch (`:1494-1495`) and music levels, duck and start (`:1511-1513`) call `setEdl` with no push,
  so they are not their own undo step.
- Save is explicit: `PATCH /api/studio/builds/:id` → `saveBuildEdl` (`server.ts:498-522`), which
  re-validates (`revalidateEdl`, `edl.ts:330`), snaps cuts to word and pause edges
  (`snapTime`, `edl.ts:99`) and appends the old EDL to `edl_history` (cap 20, `server.ts:71,517`).
- No autosave; unsaved work is mirrored to `localStorage` (`lib/studioClips/localDraft.ts`).

## AI as an operator

"Tell SOCIA what to change" is the right shape: a model turns words into a bounded, zod-checked set
of operations (`lib/studioClips/instruct.ts:24-58`), and `applyOps` (`instruct.ts:134`) edits the
same EDL with no model. "Make it again" (`regenerateBuild`, `server.ts:525-577`) is the opposite: it
replaces the whole EDL with a new model cut, carrying over a named list of fields.

## Where to go deeper

- `docs/editor/ARCHITECTURE.md`: pipeline, EDL, timeline, preview, export.
- `docs/editor/BUGS.md`: known and fixed defects.
- `docs/editor/THEMES.md`: themes and what they set.
- `docs/editor/CAPTION_MOTION.md`: caption presets and overrides.
