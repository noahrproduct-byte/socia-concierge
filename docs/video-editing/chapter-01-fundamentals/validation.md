# Chapter 01 validation and testing requirements

Kind: validation. What would prove each principle holds, what already exists, and what nothing
checks today. Nothing here was added or run in Chapter 01; "exists" means the test file is on
main at `ce233cce` and its assertions were read.

## Per principle

| Principle | A test that would prove it | Exists today | Not covered |
| --- | --- | --- | --- |
| Non-destructive | After any edit, save and export, the source row's `source_path`, `bytes` and the stored object are unchanged | `lib/studioClips/shrink.test.ts` covers the pre-upload re-encode decision only | No test that edits never write to `studio-sources` |
| Predictable | Save of an unchanged cut returns the same cut (idempotent); a trim the person made survives save or the change is reported | `lib/studioClips/edl.test.ts`, `lib/studioClips/editorBugs.test.ts` (BUG-02: fields kept through save) | Snapping a manual trim on save is accepted, not reported |
| Independent | For each op and each manual action, a diff of the EDL touches only the named fields | `lib/studioClips/instruct.test.ts` checks op outcomes | No "nothing else changed" diff; no test that text, B-roll and voiceover stay attached when a shot moves (they do not) |
| Reversible | Every state change is one undo step; undo restores the exact previous EDL | None for `ClipBuilder.tsx` history | Voiceover level and switch, music levels, duck and start change the EDL with no undo push (`ClipBuilder.tsx:1494-1495,1511-1513`); clip volume and colour drags push once via `beginLive` (`:526`) |
| Persistent | Reload after an unsaved edit offers the draft; a saved edit reloads identical | `lib/studioClips/localDraft.test.ts` | Round trip through the PATCH route and database |
| Responsive | A drag or trim updates the preview within one frame budget | None | No measurement exists (see `docs/editor/BUGS.md` for past lag work) |
| Accurate | Preview and export give the same shot, time, transform, text and captions per frame | `lib/studioClips/parity.test.ts:47-80` | Pixels, audio, the WebGL effect stack, `finish` grades (fixture has none), `Html5Video` vs `@remotion/media` decoding |
| Flexible | Each property the UI offers round-trips through save | `lib/studioClips/editorBugs.test.ts`, `lib/studioClips/style.test.ts` | Free position, scale, rotation and per-line box do not exist to test |
| Accessible | Keyboard can reach every editing action; labels are plain | `e2e/app.spec.ts` visits `/studio` screens | No editing journey; no keyboard-only pass |
| Extensible | A new EDL field survives `revalidateEdl` | `lib/studioClips/editorBugs.test.ts` BUG-02 | No generic check that every `Edl` field is listed in `revalidateEdl` |

## What `parity.test.ts` proves, and what it does not

It builds `previewProps` and `exportProps` for one themed fixture cut and checks, frame by frame,
that both give the same shot, clip time, transform, look plan, caption page, text lines and B-roll
(`plan()` at `lib/studioClips/parity.test.ts:32`, tests at `:48`, `:57`, `:73`). It runs pure
functions only. It does not render a frame, so it cannot see:

- the WebGL colour correction and grain the export adds and the preview drops
  (`components/studio/remotion/ClipComposition.tsx:501-509`);
- the different video decoders (`ClipComposition.tsx:585-587`);
- audio levels, ducking, noise reduction;
- fonts, text PNGs, or anything the browser draws.

`lib/studioClips/inspectRender.ts` checks an exported file for length, black frames and silence
against the EDL, not against the preview.

## Browser checks (from CLAUDE.md)

For any editor change: signed out and signed in, desktop and phone, light and dark, keyboard and
reduced motion. The no-account route is `/dev/studio-lab?screen=editor` (fixture data, sample clip;
see `docs/editor/ARCHITECTURE.md` section 7). For the fundamentals specifically:

1. Move a shot: does any text, B-roll or voiceover line stay at the old time over the wrong shot?
2. Trim a shot, save, reload: is the trim where you left it?
3. Change the font: do all lines and captions change (expected today, video-wide)?
4. Change the music level, press Undo: does the level come back?
5. Export a cut with a colour look; compare one frame of the file with the Player at the same time.
6. Ask "move the headline to the top and make it smaller": what was done, what was skipped?
7. Set a shot to 2x, put the playhead halfway through it, press Split: does the split land on the
   frame the Player shows?
