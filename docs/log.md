# Change log

Newest first. One entry per change: what was wrong, the cause, what changed, how it was checked, and what is still open.

## 2026-12-21: Highlight and Punch captions keep the space between words; outlines without spikes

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

**Punch Captions, the same day.** Punch (a motion caption) scaled its key word 1.12 once it had jumped, the same
way. Its spaces were already outside the word boxes, but a long key word still covered them, and the thick outline
made it worse: an export of main showed "SINGLECUSTOMER.", "EVERYPENNY.", "ABSOLUTELYINCREDIBLE". CaptionMotion.tsx
Punch now lays a line with a key word out at the settled size and draws the other words at 1/1.12 around the same
origin as the key word. Sizes, outline and line pitch are as before. The jump's overshoot still reaches past the box
for the few frames it lasts; that is the pop. Tests in CaptionPage.markup.test.ts fail on the old code. The same cut
exported on /dev/bench-lab shows every gap. keyWordIdentity.test.ts checks CaptionMotion.tsx is main's byte for byte
once exactly this change is undone (lib/studioClips/__mainSnapshot__/captionSpacing.json).

**Outline spikes, the same day.** Outlined captions in the browser export drew thin black spikes off sharp letter
corners (under the Y of "EVERY", over the W of "WORTH"); main drew them too, and the preview never did. Cause: the
export (@remotion/web-renderer 4.0.533) strokes text on a canvas and never sets a line join, so canvas defaults apply:
miter joins cut off only past a miter limit of 10. Chrome draws CSS -webkit-text-stroke at a limit of 4, which is what
the preview shows; side by side in the browser, canvas at 4 matches the DOM and canvas at 10 has the spikes.
lib/studioClips/textStroke.ts `withBrowserTextStroke` makes every strokeText call at 4 while a render runs, puts each
context's own limit back after the call, and puts canvas back when the last render ends, also when one fails.
components/studio/webRenderer.ts `loadWebRenderer` is now the only place that loads the renderer, and wraps
renderMediaOnWeb and renderStillOnWeb with it. All seven callers use it: Make's export (renderBuild), the review's
frames (sampleComposition), ClipBuilder's export, the Clipper (renderClip), animated videos (renderAnimated), and the
Text and Cutout labs. Tests: textStroke.test.ts and webRenderer.test.ts (which also checks no other file loads the
renderer); both fail without the change. On /dev/bench-lab the Punch cut exported with no spikes, the review's frames
too, and canvas was the browser's own again after the render. Limit: the library itself is not patched, so a new
version that sets its own join would need this looked at again.
