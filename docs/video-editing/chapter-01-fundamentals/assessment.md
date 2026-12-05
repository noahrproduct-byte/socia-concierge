# Chapter 01 knowledge assessment

Kind: assessment (brief section 16). Each answer uses SOCIA's own code or cases. References are
checked in `audit.md`; marks there apply here.

**1. What is a video editor?**
A system that turns raw media into one composition by deciding, for every moment, what is seen and
heard, where, how it looks, and how it changes. In SOCIA that is not one screen: it is the EDL (the
decisions), `ClipComposition` (what those decisions look like at a frame), the editor screen (how a
person changes them), "Tell SOCIA what to change" (how words change them) and the browser export
(how they become a file). If the restaurant owner's three clips go in and a 15-second Reel comes out
that they could change line by line, it is an editor; if only a whole new cut can come out, it is a
generator.

**2. What is non-destructive editing?**
Editing by instruction, never by changing the file. When the owner trims the preparation clip to
seconds 5 to 12, SOCIA stores `{clipId, in: 5, out: 12}` and the 30-second file in `studio-sources`
stays as it was. Trimming back to second 2 later is just a new number. The one place SOCIA is not
strictly this: an iPhone HEVC clip is re-encoded before upload, so the "original" SOCIA keeps is
already a copy.

**3. What is the difference between source media and a timeline clip?**
Source media is the uploaded file (`studio_clips` row). A timeline clip is one use of it
(`EdlSegment`). The finished-pizza clip can appear twice, once as a 1-second teaser at the start and
once as the 7-second payoff, as two segments with different `in`/`out`. SOCIA allows that, but
both uses share caption style keys if they cover the same words, which a real instance model would
keep apart.

**4. What is the difference between source time and timeline time?**
Source time is a moment inside the file; timeline time is a moment in the finished video. Seconds
10 to 15 of the oven clip, placed first, play at timeline 0 to 5. SOCIA stores the source side
(`in: 10, out: 15`) and derives the timeline side from shot order and join overlaps. Speed links
them: at half speed those 5 source seconds fill 10 timeline seconds. The trouble is that text lines
are stored in timeline time: move the oven shot to the end and its "Into the oven" label stays at
0 to 5 over the wrong shot.

**5. What happens when multiple visual layers overlap?**
The one drawn later covers the one drawn earlier. In SOCIA the order is fixed in code: picture,
B-roll, logo and lower third, text lines, graphic scenes, captions, ending card. A headline at the
bottom slot would sit under the captions at the same moment, so SOCIA hides the caption page
instead (`clearOfText`). A person cannot bring the logo in front of the headline; there is no layer
order to change.

**6. What is the purpose of a playhead?**
It is the "now" every part of the editor agrees on. Scrub to second 9 and the preview shows the
finished pizza, the timeline highlights the third shot, and "Start here" trims that shot at the
source second under the playhead. Without one shared "now", "cut here" has no meaning. SOCIA's
playhead is shared but not fully accurate: `at()` (`ClipBuilder.tsx:506-513`) maps playhead time
back to `seg.in + offset` and ignores the shot's speed, although the preview plays the shot through
`clipSecAt` (`lib/studioClips/motion.ts:118`). So on a shot played at 2x, "Start here", "End here"
and "Split" (`:514-522`) cut at half the source distance the picture shows, and on a 0.5x shot at
twice it. On shots at normal speed they are right. Verified in code, not run.

**7. What is the difference between captions and on-screen text?**
Captions are what was said; on-screen text is what was not. If the owner says "this is our wood
oven", that is a caption and should follow the oven shot wherever it moves. "POV: You order from
Salvos Pizza" was never said, so it is a text line with its own timing. SOCIA keeps them apart
correctly: captions are derived from the transcript, text lines are stored.

**8. Why should text content and typography styling be separate?**
So a style change cannot cost the words. In SOCIA, changing a caption theme never touches the
transcript, which is right. But font and text box are video-wide, so removing the dark box from the
headline also removes it from the call to action. And a save can shorten a line to fit its preset,
so a preset change can in effect change the words.

**9. How should manual editing and AI editing interact?**
Both should be operations on the same project data. SOCIA's "Tell SOCIA what to change" does this:
"mute cut 3" becomes `{op: "volume", index: 3, level: 0}`, applied to the working EDL, one undo step,
saved when the person saves, exactly like dragging the volume slider. "Make it again" does not: it
asks the model for a new cut from the saved row and drops hand-made text, B-roll and per-shot
settings. "Move the headline to the top and make it smaller" today can only do the first half,
because there is no size op.

**10. Why is authoritative project state important?**
Because every part must agree on what the video is. SOCIA has one editable state (the EDL in the
editor) but several copies: undo stack, local draft, server row, server history. When the server
re-snaps a trim on save, the person sees one cut before saving and another after reload, and bug 7
in `docs/editor/BUGS.md` was exactly an export rendering a different cut than the saved one.

**11. Why must preview and export remain consistent?**
The owner approves what they see; what is posted is the file. SOCIA uses one composition and one set
of props for both, and tests the plan frame by frame. But the preview drops WebGL colour correction,
so a cut whose colour was matched automatically can look different in the posted file than in the
Player, and the Before/After switch shows no picture change in the Player.

**12. What makes a video editor intuitive for beginners?**
One obvious place per task, plain words, and no surprises. Selecting a text line in SOCIA opens the
Words panel, which is right. Choosing "Text background: none" in Style and finding every line
changed is a surprise; so is a trim moving after save, and a music or voiceover level change that
Undo does not take back on its own (`ClipBuilder.tsx:1494-1495,1511-1513`). Dragging a clip's volume
slider is done right: one drag, one undo step (`beginLive`, `:526`, `:1227`).

**13. What are the consequences of rebuilding the entire composition for every small edit?**
Lost work, waiting, cost, and a different result each time. "Make it again" in SOCIA replaces the
whole EDL: the owner's edited headline, any B-roll and every per-shot volume come from the new model
answer, it costs a model call and counts toward a cap of 8, and the hook may change. For the pizza
table in `creative.md`, rebuilding would break every "should not change" column at once.

**14. How should a video editor preserve unrelated edits when one property changes?**
Change one field and leave the rest, and anchor each item to what it belongs to. SOCIA does the
first well: `applyOps` copies the EDL and edits only what the op names. It does the second only for
captions and scenes (anchored to words). Text, B-roll and voiceover lines are anchored to output
time. Remove the 4-second preparation shot from the 15-second pizza Reel and the cut is 11 s long;
the call to action stored at 12 to 15 s is, on save, clamped to start at 10.5 s and end at 11 s
(`lib/studioClips/edl.ts:285-286`): half a second of call to action, by arithmetic, not by choice.

**15. What fundamental weaknesses currently exist in SOCIA's editor?**
Each is detailed with references in `audit.md`:

- Text, B-roll and voiceover do not follow their shot.
- No layer model: fixed order, no free position, size or rotation.
- Font and text background are video-wide, not per line.
- Undo misses voiceover and music level, duck and start changes (`ClipBuilder.tsx:1494-1495,1511-1513`)
  and is lost on reload; server history cannot be restored.
- Save silently re-snaps manual trims.
- A middle shot the AI trims to 0.5 to 0.8 s survives `settleCut` and shows in the preview, then
  save drops it (`instruct.ts:334-337`, `cutCheck.ts:417-428`, `edl.ts:84,251`).
- "Start here", "End here" and "Split" ignore a shot's speed (`ClipBuilder.tsx:513-522`).
- Preview and export draw colour differently.
- "Make it again" reads the saved row, not unsaved edits, and replaces hand-made parts.
- The cut model can't put one clip's picture over another's voice, which split a sentence in build
  bfc4966a.
- Briefs get the account's style appended without being asked (commit `70a81005`).
- Caption words can't be corrected.
