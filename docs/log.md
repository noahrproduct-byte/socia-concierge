# Change log

Newest first. One entry per change: what was wrong, the cause, what changed, how it was checked, and what is still open.

## 2026-12-21: Highlight captions keep the space between words

**What was wrong.** Bold captions in finished Make videos ran words together: "OWNERWHO'S TRYING", "SOCIALMEDIA,BUT",
"TOCREATECONTENT", "SOCIABELOW". Seen in the founder ad of 2026-12-20
(evals/out/editing-matrix/cases/founder-socia-ad/craft-2026-12-20/assessment.md, next fix 1) and in both OpenAI
benchmark stage 2 videos.

**Cause.** The Highlight caption style (mark "colour") draws the spoken word 12% bigger with `transform: scale(1.12)`
on that word's own box. A transform does not move the words beside it, so the word grew 6% of its own width out on
each side. The box also held the space before the word (the timeline gives every word after the first a leading
space). For a word of four or more capitals, 6% of its width is more than a whole space, so the spoken word covered
the gap on both sides. The edl text and the export renderer were fine; the same overlap shows in the preview.

**Change.** components/studio/remotion/ClipComposition.tsx, CaptionPage: a Highlight page is laid out at the spoken
size (lib/studioClips/style.ts `SPOKEN_GROW`, 1.12) and the words not being spoken are drawn at 1/1.12 inside their
boxes. The spoken word fills its own box exactly, so it can never reach a space, whatever its width. The space
before each word now sits outside the word's box. The line height and outline are set so the line pitch, the
visible size of every word and the outline width are what they were.

**Checked.** components/studio/remotion/CaptionPage.markup.test.ts draws the real CaptionPage with the founder ad's
settings (Highlight, upper case, size l, Clean theme at sizeScale 1.2) and fails on the old code: the space was inside
the scaled box. On /dev/bench-lab, a 6 second test cut with those settings was exported with renderBuild (the code
Make exports with). Before the fix it showed "SOCIABELOW"; after, every gap is visible at each word.
lib/studioClips/keyWordIdentity.test.ts pins the changed renderer line; its key-word colour expression is main's.

**Trade-off.** Every word now has room to grow, so gaps between words are wider than one space (about one and a half
to two). A page that was close to the line width wraps to two lines ("TO CREATE / CONTENT"). Two lines stay inside
the caption band placement already allows for (placement.ts captionBand).

**Still open.** Punch (a motion caption) scales its key word 1.12 the same way; its spaces are already outside the
word boxes, but a long key word can still reach the gaps. Not reported, not changed here.
