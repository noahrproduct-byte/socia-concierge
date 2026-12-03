# Editor capability backlog

One list of what SOCIA's editor cannot execute yet, kept so that nothing is lost while testing is deferred. Noah,
2026-12-01: "These limitations must be addressed in the appropriate implementation phases before final acceptance
of the complete editor. Do not lose track of them simply because testing is deferred."

How it works with the knowledge libraries. A preference, technique or pattern that needs one of these is stored
and marked unsupported; it is never applied by pretending (`lib/editingKnowledge/capabilities.ts` is the map the
code reads; this file is the plan). When an item here is built, its entry in the map changes in the same pull
request and the row below moves to "Built".

"Phase" is the phase it is to be addressed in. Where Noah has not assigned one, it says so; it is not guessed.

## Noah's ten (2026-12-01)

| # | Capability | What the editor does today | What is missing | Capability map entry | Phase |
| --- | --- | --- | --- | --- | --- |
| 1 | Independent audio and video tracks | A shot carries its own sound; an L-cut lets a shot's voice run over the start of the next; a voiceover and music are separate layers | A spoken line from one clip cannot be laid under another clip's picture for as long as wanted. Parked fix: voice under cutaways | `l_cut` full, `broll_over_voice` partial | Not assigned |
| 2 | Uploaded voiceover placement | A voiceover SOCIA generates plays over the cut (`Edl.voiceover`) | A voiceover file the person uploads, placed at a chosen time and length | none | Not assigned |
| 3 | Model-directed B-roll placement | B-roll is placed by the talking-head themes and moved by the person; always muted | The editing model has no B-roll field, so it cannot place a cutaway on a spoken word | `broll_over_voice` partial | Not assigned |
| 4 | Full-screen and split-screen compositions | Graphic scenes can sit over the picture, behind the person or as a split screen; a grid of clips exists (`Edl.grid`) | Choosing, per moment, between full screen and a split of two real clips as a stored style | `layer_order` none | Not assigned |
| 5 | Free text positioning | A line sits in the top, middle or bottom slot of the safe zone | Editable x and y for a line | `text_free_position` none | Not assigned |
| 6 | Per-element typography | One font and one text background for the whole video; captions may carry their own face and edge; a locked preset per line | A different font, size or background on one line, so a headline, a label and a call to action can each look their own way | `font_per_line` none, `text_background_per_line` none, `text_scale_rotation` none, `text_look_per_purpose` none | Phase 3 stores a look for each kind of text (part 4) and marks it unsupported; execution not assigned |
| 7 | Semantic screen recording placement | A screen recording is a clip like any other; the model places it as a shot | Knowing a clip is a screen recording and what it shows, and placing it where the words speak of it | none (asset roles are not recorded) | Phase 3 records asset roles (`CREATIVE_DECISIONS.md` section 8); placement not assigned |
| 8 | Natural-language animation control | Animated graphics come only from the Animated graphics control or a picked style | A typed request about animation reaching structured decisions; instruction scope | none | Phase 6 (sections 13 and 14 of `CREATIVE_DECISIONS.md`) |
| 9 | Contextual pacing | One pace for the cut, plus fixed pacing rules (`lib/studioClips/pacing.ts`) | A pace that differs by part of the video (opening, explanation, ending) as a stored preference the editor follows | `cut_trim_reorder` full; no per-part pace | Phase 3 stores it (part 4: `pacing.opening`, `.middle`, `.ending`); no rule sets a cut from it; execution not assigned |
| 10 | Advanced motion graphics | Graphic scenes from the picked style; punch-ins; eleven joins | Motion graphics designed for the content, beyond the fixed scenes | none | Not assigned |

## Also unsupported or partial, from the capability map

| Capability | State | What is missing |
| --- | --- | --- |
| Text that follows its shot | none | A line anchored to a shot or a word, so it moves when the shot moves |
| Caption case | partial | Capitals on or off only; no lower or sentence case |
| Words per caption page | partial | Set by the caption style (3 to 7), not a number that can be chosen |
| Key-word emphasis | partial | One word a line; how it stands out is set by the caption style |
| Editing a caption's words | none | Correcting what the transcript heard |
| A shot under 0.8 seconds | none | Bursts of 0.2 to 0.5 second cuts |
| Whole-shot speed change | partial | Trim tools misread the playhead on a sped shot (read in code, not run) |
| Speed ramp | verify | Read in code, not run |
| Beat sync | verify | How many joins land on the beat in a real cut is not measured |
| Layer order | none | Which layer sits in front, beyond where graphic scenes go |
| Colour grade in the preview | partial | The export draws the grade; the preview shows an approximation |
| End card | partial | Takes the video's font, case and edge; cannot have a font of its own |
| A look set field by field for one kind of text | none | No field exists for a font, size, colour, case, background or animation that a brand names for its headlines, labels, calls to action or end card. A line's look can only be picked whole from the locked presets, and the end card's from its two looks |
| No-shadow everywhere | not in the map | No single setting removes the shadow in every case (`CREATIVE_DECISIONS.md` section 15) |

## Built

Nothing has moved here yet.
