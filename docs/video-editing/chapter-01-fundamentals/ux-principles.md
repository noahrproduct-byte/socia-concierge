# Chapter 01 user experience principles

Kind: user experience. The ten principles of brief section 12, read for a beginner who has never
used an editor: a restaurant owner with three phone clips. Screen design must also pass
`docs/design/anti-slop-standard.md`.

## The ten principles

| Principle | What it means for a beginner in SOCIA |
| --- | --- |
| Non-destructive | "I can't break my footage." Trimming or deleting a shot never touches the uploaded clip; the full clip is always there to use again. |
| Predictable | "What I did is what happened." Moving a shot moves that shot. Nothing else jumps, re-snaps or restyles without saying so. |
| Independent | "I changed one thing." A font change, a volume change or a moved line touches only that element. |
| Reversible | "Undo fixes it." Every change, including volume, music and AI edits, is one undo step, and undo is visible. |
| Persistent | "My work is still here." Closing the tab or losing signal never loses an edit. |
| Responsive | "It reacts as I touch it." Drag, trim and type show the result at once; nothing waits on a server for a basic edit. |
| Accurate | "The file looks like the preview." What plays in the editor is what gets posted. |
| Flexible | "I can make it mine." Move, resize and restyle the things people expect to: a headline, a logo, a box behind one line. |
| Accessible | "I know where to click." Plain names, one obvious place for each task, keyboard reachable, no jargon like EDL or segment. |
| Extensible | Invisible to the beginner, but it is what lets the above keep holding as features are added. |

## Media library vs used media

A beginner must be able to see, at a glance:

- every clip they uploaded (the library), and
- which of those are in this video now, and where.

Uploading a clip is not the same as using it. SOCIA derives the used set from the cut
(`usedClips`, `components/studio/ClipBuilder.tsx:443`); a clip that is in the library but not in the
cut should look different from one that is, and adding it should be one action.

## Inspector by selection

The controls shown should follow what is selected: a shot shows trim, volume, reframe, speed; a
text line shows words, look and position; a caption shows its style; music shows its level. SOCIA's
`select` already opens the matching panel: text and captions open Words, shots and B-roll open Cut
(`ClipBuilder.tsx:831`). Video-wide controls (font, text background) live in a separate Style
panel, which a beginner can mistake for per-line controls; that is a gap, recorded in `audit.md`.

## Telling the beginner the truth

- When saving changes the cut (snapping to word edges), say so.
- When the AI could not do part of a request, say which part (`instruct.ts` returns `skipped`).
- When a feature does not exist (free text position, per-line box), do not show a control that
  looks like it does.
