# Chapter 01 creative: a video is a composition

Kind: creative editing knowledge. What an editor decides, independent of code. For SOCIA's taste
rules (caption style, joins, pacing) see `docs/editor/THEMES.md` and `docs/editor/CAPTION_MOTION.md`.

## The five questions

Every editing choice answers one of these, at every moment of the video:

1. What appears on screen?
2. When does it appear?
3. Where does it appear?
4. What does it look and sound like?
5. How does it change over time?

A cut that can't answer them for a given second (why is this shot here, why this text, why now) is
not finished.

## Composition, not a clip

At any second several things play at once: the picture, a headline, captions, music, a voice, a
logo. Each has its own start, end, position, size, look and level. Good editing changes one of them
without disturbing the others: moving a headline should not change which shot is showing; turning
the music down should not change the order of shots.

## Layers

Visual layers stack. The usual order, back to front:

1. Background picture (the main shot).
2. Cutaway or B-roll picture covering the main shot.
3. Brand marks (logo, lower third).
4. Headline and on-screen text.
5. Captions.
6. Ending card.

Captions sit near the top of the stack because they must stay readable; a headline should not sit
under them at the same moment (SOCIA hides a caption page that overlaps a text line,
`lib/studioClips/timeline.ts:236`). Audio is mixed, not stacked: voice first, then the real sound of
the action, then music under both.

## Captions are not on-screen text

- Captions carry what is **said**. They follow speech, so they move with the shot they belong to.
- On-screen text carries what is **not said**: a hook, a title, a price, a label, a call to action.
  "POV: You order from Salvos Pizza" is on-screen text even if nobody says it.
- Both need their own words, timing, position and look. The words are content; font, colour and
  box are style. Changing a font must never change the words. A background box is an optional
  property of one line, not part of text itself.

## Worked example: the pizza Reel

Brief section 13. Three clips: A preparation (12 s), B oven (8 s), C finished pizza (10 s). Target:
a 15-second Reel.

| Output time | Layer | Element | Source |
| --- | --- | --- | --- |
| 0 to 4 s | Picture | Preparation | A, 4 s chosen from 12 |
| 4 to 8 s | Picture | Into the oven | B, 4 s chosen from 8 |
| 8 to 15 s | Picture | Finished pizza | C, 7 s chosen from 10 |
| 0 to 3 s | Text, top | "POV: You order from Salvos Pizza" | Written, not spoken |
| 0 to 15 s | Audio | Music, under any real sound | Playlist track |
| 12 to 15 s | Text or ending card | Call to action | Written |

Creative reasoning:

- The hook text runs 0 to 3 s while the preparation is on screen; it finishes before the oven shot
  so the eye has one thing to read at a time.
- The payoff (finished pizza) gets the longest hold, 7 s, because it is what the viewer came for.
- The call to action sits over the payoff, not over a black card, so the last frame is still
  appetising.
- No captions: nobody speaks. If someone did, captions would sit at the bottom and the hook at the
  top so they never collide.

How it maps to SOCIA's EDL (see `engineering.md`): three segments `{clipId: A, in, out}` and so on,
one `EdlText` with `role: "opening"`, `at: 0`, `end: 3`, `slot: "top"`, a `soundtrack`, and either
a `cta` text line at 12 to 15 s or an `endCard`.

The ten independent edits the brief lists, and what each should touch:

| Edit | Should change | Should not change |
| --- | --- | --- |
| Replace the oven footage | Segment 2's clip and range | Hook, music, other shots |
| Move the pizza shot first | Segment order | Each shot's source range |
| Trim the preparation | Segment 1's range | Which shots are used |
| Change the headline font | That line's style | Its words, its timing |
| Remove the headline background | That line's box | Other lines' boxes |
| Reposition the call to action | Its position | Its words, its timing |
| Adjust music volume | Music level | Shot order, voice level |
| Add another clip | One new segment | Existing segments |
| Undo | The last change only | Earlier changes |
| Export | Nothing in the project | Anything the person sees |

Where SOCIA meets this table today, read in code at `ce233cce` (details in `audit.md`):

- Replace the oven footage: met for the shot. "Swap for" changes only that segment's clip and range
  and keeps its volume, frame and speed (`ClipBuilder.tsx:483-488`). If the new range is a different
  length, every later shot moves while text and B-roll stay at their old times (`audit.md` section 3).
- Move the pizza shot first: met for source ranges (order only, `ClipBuilder.tsx:481`); text, B-roll
  and voiceover lines do not move with the shot.
- Trim the preparation: met in the editor; save may re-snap the trim to a word or pause edge
  (`audit.md` section 10). "Start here" and "Split" read the wrong source second on a speed-changed
  shot (`audit.md` section 3).
- Change the headline font: not met. Font is video-wide (`audit.md` section 5), so every text line
  changes with it.
- Remove the headline background: not met. The text box is video-wide.
- Reposition the call to action: partly. It moves between top, middle and bottom slots only; no
  free position (`audit.md` section 5).
- Adjust music volume: met for what changes, but the change is not its own undo step
  (`ClipBuilder.tsx:1511`; `audit.md` section 8).
- Add another clip: no manual control found by search (`audit.md` section 4; Assumed).
- Undo: met for committed changes and drags; music and voiceover level changes ride along with the
  step before them (`audit.md` section 8).
- Export: not checked in this chapter.
