# Chapter 01 audit: SOCIA's editor today

Kind: audit (brief section 15). Read at origin/main `ce233cce`. Every line reference below was
opened and checked at that commit. **V** = Verified (read in the code, or a named test asserts it).
**A** = Assumed (inferred, searched without a hit, or not traced end to end). Nothing was run: no
editor session, no test run, no database query. Paths are from the repo root.

## 1. How source media is stored

- The browser fingerprints and probes the file, registers it (`POST /api/studio/clips`), measures
  frames and audio on the device, then uploads to the private bucket `studio-sources`
  (`components/studio/ClipsStudio.tsx:215-270`; bucket and owner policies `supabase/studio.sql:14-33`). V
- Path `<uploader>/<project>/<clip>/source.<ext>`, plus `frames/N.jpg` and `audio.wav`
  (`lib/studioClips/storage.ts:12-15`). Metadata in `studio_clips` (`supabase/studio.sql:66-100`). V
- The stored source is not always the original: a file over 480 MB or any HEVC clip is re-encoded
  to H.264 in the browser before upload, and only that copy is stored
  (`lib/studioClips/shrink.ts:18,31`; `ClipsStudio.tsx:217,248-255`); the row's bytes and mime are
  replaced with the copy's (`lib/studioClips/server.ts:236-237`). V
- Derived copies sit beside the source, never over it: stabilized `stable-<strength>.mp4`
  (`lib/studioClips/stabilize.ts:33`); noise-reduced audio made in the browser and not uploaded
  (`lib/studioClips/cleanSound.ts:1-10`). V
- Playback uses signed links valid one hour (`storage.ts:20`), re-signed after 50 minutes
  (`lib/studioClips/localDraft.ts:11`). V
- Retention: new rows get `expires_at: null` (`server.ts:211`), but the purge job and columns remain
  (`supabase/studio.sql:63,98-99`); a cut using a purged clip is flagged (`server.ts:305`). V.
  Whether any live path still sets `expires_at`: A.

## 2. How clips are represented

- A clip on the timeline is an `EdlSegment` (`lib/studioClips/types.ts:201-230`): `clipId`, `in`,
  `out` in source seconds, with its own volume, reframe, transition, motion, stabilize. V
- No separate library-item vs clip-instance type; the used set is derived (`usedClips`,
  `components/studio/ClipBuilder.tsx:443`). V
- The same source may be used twice (no uniqueness; split copies a segment, `ClipBuilder.tsx:517-523`).
  But caption override keys are `clipId@wordMs` (`lib/studioClips/captionMotion.ts:208`) and scene
  anchors keep the first occurrence (`lib/studioClips/scenes.ts:246`), so a repeated range shares
  them. V (code); visible effect A.
- Segment ids are not durable: `validateEdl` renumbers them `s1, s2...` on every save
  (`lib/studioClips/edl.ts:259`). Nothing refers to a segment id, so nothing breaks today, but
  nothing can be anchored to a shot either. V
- Speed is `motion.speed` (`types.ts:238-244`; `lib/studioClips/motion.ts:84-115`). V

## 3. How timeline timing works

- Timeline start is derived from array order minus transition overlaps (`timeline`,
  `lib/studioClips/timeline.ts:45-65`; `overlapFrames` `:22-27`). Retyping one join moves every later
  shot. V
- Duration from source range and speed (`motion.ts:115`); output frame to source time `motion.ts:118`. V
- Moving a shot changes its index only (`lib/studioClips/tracks.ts:84`; `ClipBuilder.tsx:882`). V
- Text, B-roll and voiceover are in output seconds and are not moved by move, remove, trim or split
  (`ClipBuilder.tsx:481-482,517-523,882` commit only `segments`; the AI `move_cut` and `remove_cut`
  likewise, `lib/studioClips/instruct.ts:152-182`). Save only clamps them
  (`edl.ts:285` text, `edl.ts:369-371` B-roll). V. Voiceover lines: no mover found by search, A.
- Scenes follow their words (`scenes.ts:243-251`); captions are re-derived (question 6). V
- The playhead's source second ignores speed. `at()` (`ClipBuilder.tsx:506-513`) returns
  `seg.in + (playhead - startSec)`, not `clipSecAt` (`motion.ts:118`), which the composition uses
  (`ClipComposition.tsx:494,538`). "Start here", "End here" and "Split" (`ClipBuilder.tsx:514-522`)
  use that value, so on a shot at 2x the trim or split lands at half the source distance from `in`
  that the picture shows, and at 0.5x twice as far (clamped by `MIN_SEG`). V (code); not run.

## 4. How tracks and layers are represented

- No stored tracks. `tracksFor` (`tracks.ts:20`, type `:14`) derives rows for the UI. V
- No position, scale, rotation, opacity or z fields on elements (`types.ts:300` for text; none on
  `BrollItem`, `types.ts:252`). V
- Fixed draw order in `components/studio/remotion/ClipComposition.tsx`: shots `:866`, B-roll `:916`,
  grid `:931`, lower third `:950`, logo `:956`, text `:980`, effects and scenes `:992-1036`, captions
  `:1042`, ending `:1047`. The person cannot reorder layers. V (read; not rendered)
- B-roll is always muted (`ClipComposition.tsx:918`, `muted volume={0}`), so another clip's picture
  over a voice exists only as B-roll; an L-cut carries a shot's own voice (`voiceTail`,
  `types.ts:219`). V
- A manual "add B-roll" or "add a clip" control: none found in `ClipBuilder.tsx` by search (only
  replace `:483`, split `:517`). A

## 5. How text overlays are stored

- `EdlText` (`types.ts:303-316`): `at`, `end` (output seconds), `text`, `role`, `presetId`, `slot`,
  `shortened`. At most 5 lines (`lib/textPresets.ts:266`). V
- Position is a slot (`top|middle|bottom`, `textPresets.ts:34`); no free move, resize or rotate. V
- Font and text background are video-wide (`edl.style`, `types.ts:363`), applied to every line by
  `presetInStyle` (`textPresets.ts:217-231`), chosen in the Style panel's "Text background"
  (`ClipBuilder.tsx:1546`). One line's box cannot be removed alone. V
- Words and style are separate fields, but save re-runs `fitLine`, which can shorten words to fit a
  preset (`edl.ts:288`). V. Whether a preset change in the UI re-fits immediately: A.

## 6. How captions are stored

- Not stored as text: `edl.captions` is `{ source: "transcript" } | null` (`types.ts:346`), plus
  `captionsOff` (`:348`). Words come from `studio_clips.transcript`. V
- Derived at render: `captionsForEdl` (`timeline.ts:72`), `captionPages` (`:193`), `clearOfText`
  hides pages under a text line (`:236`). V
- Per-caption style in `captionOverrides` (`types.ts:391`), keyed to survive trims. V
- The transcript's only database writer is the transcription job (`lib/studioClips/job.ts:133`;
  copied on reuse `server.ts:212`). Style and theme paths never touch it. V (search)
- Caption words cannot be edited; deleting a caption only clears its override
  (`ClipBuilder.tsx:894-895`). V

## 7. How the preview is rendered

- `@remotion/player` `<Player>` (`ClipBuilder.tsx:1005`) with `previewProps` (`:963`), which is
  `exportProps` plus `finishOn`, `safeZoneGuide`, `preview: true`
  (`lib/studioClips/renderProps.ts:10-14`). V
- With `preview`, shots use the browser video element; the export uses `@remotion/media`
  (`ClipComposition.tsx:585-587`). WebGL effects (measured colour correction, theme grade, zoom
  blur, blur, noise) are dropped in preview (`:501-504`); a CSS filter approximates the grade
  (`:509`; `lib/studioClips/look.ts:38-46`). V
- So measured colour correction (`ClipComposition.tsx:804-807`) shows only in the export, and the
  Before/After switch changes no picture in the Player. V (code); how visible: A.

## 8. How editing state is managed

- One editable authority: `edl` React state (`ClipBuilder.tsx:164`) mirrored in `edlRef`
  (`:350-352`). V
- `commit` pushes the old EDL on a 40-step stack and marks dirty (`:460-467`); undo and redo
  `:468-479`; Cmd/Ctrl+Z `:923`. Client memory only. V
- Live drags are one undo step each: `beginLive` (`:526`) pushes the current EDL onto the stack when
  the drag starts, and `setVolume` (`:608`), `liveAccent` and `liveHighlight` (`:538-539`) then
  change the EDL without pushing more. The clip volume slider calls it on pointer down and key down
  (`:1227`), the highlight colour on pointer down and focus (`:1421`), the brand colour likewise
  (`:1543`). V
- Bypassing history: voiceover level and switch (`:1494-1495`) and music levels, duck and start
  (`:1511-1513`) call `setEdl` and `setDirty` with no `commit` and no `beginLive`. They ride into
  the next snapshot rather than being their own undo step: Undo after a music level change restores
  the EDL from before the last committed change (`undo`, `:468-473`), so it takes back that earlier
  change and the level together. V (code); not run. Voiceover take and
  soundtrack choice (`:1492`, `:1510`) are saved by the server and also skip the stack, by design.
- Opening a cut saved before themes applies the default theme and marks it dirty (`:233-240`). V

## 9. How AI editing operations are applied

- "Tell SOCIA what to change": a fast model (`lib/studioClips/instructModel.ts:42`) turns words into
  ops validated by zod (`instruct.ts:24-58`, `parseOps` `:342`); `applyOps` (`:134`) edits a copy of
  the working EDL with no model, then `settleCut` checks it (`:336`). The route writes nothing
  (`app/api/studio/builds/[id]/instruct/route.ts:19`); the client applies it with `commit`
  (`ClipBuilder.tsx:1176`). V
- No op for B-roll, scenes, size, free position, logo or caption words. "Make the headline smaller"
  can only move its slot. V
- AI trim and save use different floors. `trim_cut` accepts down to 0.3 s (`instruct.ts:168`), but
  `applyOps` then runs `settleCut` whenever a cut changed (`instruct.ts:334-337`), and `settleCut`
  drops a middle shot under 0.5 s and lengthens a first or last shot to 1 s when its clip has room
  (`cutCheck.ts:41,225,417-428`). Save drops any shot under 0.8 s after snapping
  (`edl.ts:84,251`); manual trims stop at 0.8 s (`tracks.ts:71`). So the real gap: a middle shot
  the AI trims to 0.5 to 0.8 s survives apply, shows in the preview, and is dropped on save. V
  (code); not run.
- "Make it again" and the `regenerate` op call `regenerateBuild` (`server.ts:525-577`), which asks the
  model for a whole new cut. It reads the stored row, not unsaved edits (`ClipBuilder.tsx:634-646`
  sends only `{directive, style}`). It carries over a named list (style, sound, soundtrack, voiceover,
  finish, theme and overrides, captionsOff, brief); text lines, B-roll, scenes, caption overrides,
  logo and per-shot settings come from the new cut. V. It is one client undo step (`commit(b.edl)`,
  `:643`) until reload. V

## 10. How projects are saved

- Explicit Save only: `PATCH /api/studio/builds/:id` (`ClipBuilder.tsx:613-632`) →
  `saveBuildEdl` (`server.ts:498-522`). No autosave. V
- `revalidateEdl` (`edl.ts:330`) re-snaps cuts to word and pause edges (`snapTime` `:99`), refits
  text, bounds B-roll and scenes; only listed segment fields survive (`:337`). V
- Server-owned parts kept from the stored row: brief, playlist track, voiceover lines and audio
  (`server.ts:504-515`). V
- Previous EDL appended to `edl_history`, cap 20 (`server.ts:71,517`); nothing reads it back except
  its length (`server.ts:307`). V (search)
- The client takes the server's re-snapped copy only if nothing changed meanwhile
  (`ClipBuilder.tsx:625-627`). Unsaved work is kept in `localStorage` (`:654`) with a close warning
  (`:660`). V

## 11. How final videos are exported

- In the browser: `exportVideo` (`ClipBuilder.tsx:718`) checks WebCodecs (`:726`), saves first if
  dirty and renders the saved copy (`:734-738`), refreshes links (`:741`), reserves a path
  (`:743`; route `app/api/studio/builds/[id]/export/route.ts:7,17`), renders with
  `renderMediaOnWeb` and `exportProps` (`:753-757`), and checks the file (`inspectRender`, `:772`). V
- The server never sees the video. `markRendered` stores the path, status, post id and duration,
  not the EDL that was rendered (`lib/studioClips/server.ts:932-937`). V

## 12. Is editing non-destructive?

Yes in the model: segments are ranges, nothing writes into a clip. Exceptions that create media but
keep it separate: the pre-upload re-encode (question 1), stabilized copies, noise-reduced audio. V.
Limits: purged footage is gone; a regenerated cut can only be recovered by Undo before reload,
because `edl_history` has no restore. V

## 13. Do preview and export use consistent composition data?

Same data, different drawing. Both props come from one builder (`renderProps.ts:10-14`) and one
composition. Known divergences, all V from code: colour correction and theme grade (WebGL in export,
CSS approximation in preview), grain and colour split export only, decoder differs, preview may use
local in-memory copies of clips. `parity.test.ts` checks the plans, not pixels (see `validation.md`).

## Principles: implemented, partial, missing

| Principle | Status | Why |
| --- | --- | --- |
| Non-destructive | Implemented, with caveat | Ranges only; stored source is a re-encode for HEVC and over 480 MB |
| Predictable | Partial | Save re-snaps trims; text, B-roll, voiceover stay put when shots move; a join type shifts every later shot |
| Independent | Partial | Transcript safe from style; font and text box are video-wide; repeated ranges share caption keys |
| Reversible | Partial | 40-step client undo; voiceover and music level changes bypass it; lost on reload; server history unreadable |
| Persistent | Partial | Manual save; local draft and close warning mitigate |
| Responsive | Assumed | Local state edits; not measured |
| Accurate | Partial | One composition and parity test; picture differs by design between preview and export |
| Flexible | Missing for layout | No free position, size, rotation, layer order, per-line box, caption word edits, manual add-clip found |
| Accessible | Assumed | Selection opens the matching panel (`ClipBuilder.tsx:831`); no end-to-end beginner check |
| Extensible | Partial | Optional-field JSON; every new field must be listed in `revalidateEdl` or is lost on save (`docs/editor/BUGS.md` rows 1 and 2) |

## Real case: build bfc4966a

Source for the case: the comment at the top of `lib/studioClips/cutaways.ts` on the parked branch
`voice-under-cutaways` (commit `5984839e`). No database was read, so the build's own EDL is A.

What the code on main explains:

1. The model can only return an ordered list of segments, each playing its own clip's picture and
   sound (`EDL_SCHEMA`, `lib/studioClips/analysis.ts:282-296`; segment fields `:286`). V
2. To show a silent laptop shot during a sentence, it must end the talking segment, insert the
   laptop segment, and resume. The voice stops for that shot. V (mechanism)
3. The prompt asks to "cut between sentences, never inside one" (`analysis.ts:337`), but nothing
   checks it after the model answers. V. That a word ("grow") was lost in the gap: A (the branch
   comment says so).
4. A second spoken line under other shots cannot be expressed: no field gives clip B's picture clip
   A's voice, and the model has no B-roll field. V
5. "Use EVERY clip" (`analysis.ts:317`) plus `fillCut` adding left-out clips before the ending
   (`lib/studioClips/reference.ts:293`, called `server.ts:781`) and silent shots being muted
   (`server.ts:881`) explains silent shots stacked near the end. V (mechanism); that this produced
   bfc4966a's ending: A.

## Style append, commit 70a81005

Commit `70a81005` ("every cut is made in the account's own style, read automatically") is an
ancestor of `ce233cce`. V. In `app/api/studio/projects/[id]/brief/route.ts:94-102`, every brief that
is not finishing-only (`:70`) and has no reference gets the account's style lines appended to the
person's prompt (`withStyle`, `lib/studioClips/styleTemplates.ts:93`), and, when the account has a
saved video style and no brand preset, a preset built from `DEFAULT_STYLE` plus the account's font
and accent (`styleTemplates.ts:74-78`). `DEFAULT_STYLE` has `textBox: "dark"` and boxed captions
(`lib/studioClips/style.ts:128`), and `buildFromBrief` keeps that style over the theme's
(`server.ts:789,800`; `withDefaultTheme` `:904-913`). So a brief that asked for no styling can get a
dark text box and boxed captions. V (code). What it looks like on a real cut: A; the commit body
says a real cut was not seen.

## Parked branch voice-under-cutaways

Cited as parked only, not reviewed for merge. One wip commit `5984839e` on `ce233cce`, five files:
`lib/studioClips/analysis.ts`, `cutaways.ts`, `cutaways.test.ts`, `edl.ts`, `server.ts` (git
`--stat`). V. It proposes a cutaway field so a picture can cover another clip's voice. Not on main;
nothing in this chapter depends on it.

## Stale lines noted, not fixed

- `docs/editor/ARCHITECTURE.md:26,37`: "shrink over 45 MB", "storage takes 50 MB". Code: 480 MB and
  500 MB (`shrink.ts:16,18`). V
- `docs/editor/ARCHITECTURE.md:75` (section 5): preview uses `<Video>` from `@remotion/media` with
  WebGL effects. Code: preview uses the browser video element and no WebGL (`ClipComposition.tsx:501,585-587`). V
- Code comment, not a doc: `ClipComposition.tsx:3-11` says the render is "identical in the Player and
  in the browser render" and uses "no CSS filters". The preview path now uses CSS filters and
  differs. V
- `lib/studioClips/shrink.ts:30` comment says "over 45 MB". V
- Aside, outside this chapter: `regenerateBuild`'s update is not workspace-scoped
  (`server.ts:573-574`) while `saveBuildEdl`'s is (`:519`). V (read); impact A.
