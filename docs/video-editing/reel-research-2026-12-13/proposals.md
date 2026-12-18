# Technique proposals from the 2026-12-13 Reel study

Proposals only. Nothing here is in the seed (`lib/editingKnowledge/seed/`) or the visuals model; another session owns
those files. Each proposal follows the Phase 4 entry shape so it can be moved into a research file and staged later.

How to read the evidence:

- **Observed** means seen in sampled frames of the named Reels (`reels.jsonl`, `deep-dives.md`). Counts are how many
  of the 94 Reels showed it.
- **Performance** figures are the likes shown on the post when viewed. They are a `statistical_association` at
  best: a small, search-ranked sample, with no reach, watch time or follower data. A guess is labelled a guess.
- **Audio was never heard or measured** (Web Audio read zero on the playing element). Every audio line below says
  "not observed"; track names shown on posts are visual evidence of the choice of song, nothing more.
- **Status against the seed**: NEW (no seed entry covers it), EXTENDS (a seed entry covers part of it), CONFIRMS
  (the seed entry already says this and the study adds observed examples), SCOPES (the study suggests narrowing a
  seed rule).
- **SOCIA today** uses the categories asked for: executes, knows but executes poorly, needs better creative decisions,
  needs renderer work, needs new audio or animation capability.

---

## 1. A text band kept free by framing

- **Status**: EXTENDS "Plan the text zone before the crop", "Captions never block faces or featured text",
  "Subject and text share the frame".
- **Purpose**: words never land on a face, because the layout reserves a band the subject never enters.
- **Use cases**: talking heads, explainers, podcast clips, seated experts.
- **Timing**: the band is fixed for the whole video; it is decided before the first caption.
- **Visual execution**: one of four layouts: (a) headroom band above the head for a held title (1, 7, 8, 90); (b) a
  seam between a graphic panel and the face (6, 36); (c) a page outside a framed video window (10, 41); (d) the lower
  body or lap of a seated wide as the text and picture area (89, 69, 73).
- **Audio execution**: not observed.
- **Required footage**: room around the subject: a seated wide, a locked-off frame, or footage that can be scaled into
  a window.
- **Implementation needs**: SOCIA's `placement.ts` picks a fixed band and checks heads from at most 14 samples. A
  layout step (scale the shot into a window, or choose the band from the framing) would make the band certain rather
  than detected.
- **Common mistakes**: words on the chin in the opening seconds (10 does it for 3.5 s, then moves to the page); tiny
  captions over a busy bright frame (72).
- **Reference Reels**: 1, 6, 7, 8, 10, 36, 38, 41, 89.
- **Confidence**: high that it is common practice among the explainers and seated experts (the nine reference Reels);
  performance link unknown.
- **SOCIA today**: knows but executes poorly (bands are fixed and detection-based; no layout that creates the band).

## 2. A persistent progress structure

- **Status**: NEW.
- **Purpose**: tells the viewer where they are in a multi-part video so they stay for the next part.
- **Use cases**: explainers with 4 to 8 beats, step-by-step tips, lists, long breakdowns.
- **Timing**: on screen for the whole video; advances exactly when a new part starts.
- **Visual execution**: numbered chapter pill (1); step chips that fill (2); a bottom timeline whose highlighted
  segment moves forward with each beat (74); a running pictogram storyline (10); section tabs under a film (34).
- **Audio execution**: not observed.
- **Required footage**: a script with named parts.
- **Implementation needs**: a layer that persists across scenes. SOCIA's `progress` card is one of at most 3 cards,
  each shown for a few seconds, so it cannot persist.
- **Common mistakes**: a bar on a video under 15 s; parts that are not really parallel.
- **Reference Reels**: 1, 2, 10, 16, 34, 74.
- **Confidence**: observed in 6 of 94, all explainers; performance link unknown.
- **SOCIA today**: needs renderer work.

## 3. Frame-in-frame for footage that does not fit 9:16

- **Status**: SCOPES "Vertical 9:16, sharp, no borders"; EXTENDS "Reframe landscape to vertical by the subject".
- **Purpose**: shows landscape or busy footage whole, inside a designed vertical scene, instead of cropping it or
  posting it with bars.
- **Use cases**: filmmakers, photographers, podcast clips, screen demos, any brand with 16:9 footage.
- **Timing**: either the whole video (10, 74) or from a set moment (81 from 4.5 s; 41 shrinks the talking head into a
  card on a page).
- **Visual execution**: a white page with the video in a window and the caption on the page (10); a cinema screen in a
  dark room with seats below (81); a player mock-up with a chapter bar (74); a card that shrinks onto a blank page (41).
- **Audio execution**: not observed.
- **Required footage**: any; the frame is a designed background, not footage of the brand's own place unless it has one.
- **Implementation needs**: a whole-video layout mode in the renderer. SOCIA's `frame` and `phone` effects last 2 to
  3.5 s.
- **Common mistakes**: a plain landscape post with black bars. In this sample bare landscape posts got 135 to 430
  likes (9, 30, 31, 32), while framed ones include 81 at 4.5M.
- **Reference Reels**: 10, 41, 74, 81; counter-examples 9, 30, 31, 32.
- **Confidence**: medium. The contrast between bare and framed landscape is a small-sample association.
- **SOCIA today**: needs renderer work. The seed rule should keep "no blurred bars", and allow designed frames.

## 4. Split and stacked layouts for talking heads

- **Status**: NEW (the seed's "Top, bottom and side insets" is about safe zones, not layouts).
- **Purpose**: shows the subject and the thing they talk about at the same time.
- **Use cases**: talking head plus graphic, two camera angles, before and after, reaction plus content.
- **Timing**: held for sections of 5 to 20 s, breaking back to the full face for key lines and the ending (6, 10).
- **Visual execution**: a graphic panel above with the presenter below (6); two angles stacked (36); content above the
  person (37); a 3x3 mosaic that builds tile by tile (22).
- **Audio execution**: not observed.
- **Required footage**: a framing with the head in the lower half, or two angles of the same moment.
- **Implementation needs**: renderer layouts for top/bottom and grid; head position from `lookAtCut.ts` to choose
  the crop.
- **Common mistakes**: a split for the whole video with no return to the full face.
- **Reference Reels**: 6, 22, 36, 37.
- **Confidence**: observed in 4; performance link unknown.
- **SOCIA today**: needs renderer work.

## 5. Picture-in-picture proof

- **Status**: NEW.
- **Purpose**: puts a proof image (a before photo, a screenshot) on screen while the speaker keeps talking.
- **Use cases**: skincare, fitness, cleaning, claims about numbers.
- **Timing**: on the claim, for 1.5 to 3 s.
- **Visual execution**: a small photo in a top corner over the talking shot (71); a news screenshot on the claim (38).
- **Audio execution**: not observed.
- **Required footage**: a real before photo or screenshot supplied by the customer. Never generated.
- **Implementation needs**: an inset layout; SOCIA's pictures replace or sit beside the frame, not in a corner.
- **Common mistakes**: an inset over the face; an inset with no real source.
- **Reference Reels**: 13, 38, 71.
- **Confidence**: observed in 3; performance link unknown.
- **SOCIA today**: needs renderer work, plus an honest-source rule.

## 6. Caption rate matched to the talk

- **Status**: EXTENDS "Short caption pages at chest height", "Caption pages up long enough and with their audio".
- **Purpose**: fast talk gets single words; teaching gets short phrases held long enough to read.
- **Use cases**: every captioned talking video.
- **Timing (measured)**: fast conversation, one word at a time, about 4 words a second, and no caption during pauses
  (57, deep dive). Teaching clip, pages of 2 or 3 words held 0.75 to 1.5 s with one keyword in colour (10, deep dive).
- **Visual execution**: 57 uses white heavy caps with a dark outline at chest height; 10 uses black bold sans on a white
  page with the keyword in red.
- **Audio execution**: not observed. Speech timing was inferred from the caption changes.
- **Required footage**: a transcript with word times.
- **Implementation needs**: a caption rate choice by format; clear captions in pauses rather than holding the last
  page.
- **Common mistakes**: a whole sentence on screen; the last word held through a long pause.
- **Reference Reels**: 10, 42, 47, 55, 57, 94.
- **Confidence**: measured on two Reels at 0.25 s steps; seen on about 15 more.
- **SOCIA today**: executes captions in pages; whether pages clear in pauses was not checked in this study (no
  pause handling found in `captionMotion.ts` by a quick search).

## 7. Speaker colours and per-keyword type

- **Status**: EXTENDS "Label meaningful sounds and speakers", "Emphasis on the word that matters".
- **Purpose**: lets the viewer follow who is talking without labels, and makes key words look different from the
  rest.
- **Use cases**: conversations, interviews, podcasts, two-person skits.
- **Timing**: the colour is set for each speaker and kept for the whole video.
- **Visual execution**: one colour per speaker (57, 1.4M likes); a different typeface and colour for each keyword (42,
  104K); stacked sans with an italic serif keyword (43, 6, 7). The last matches Noah's 2026-11-12 caption taste.
- **Audio execution**: not observed.
- **Required footage**: two or more voices.
- **Implementation needs**: speaker separation in the transcript (no speaker handling was found in
  `lib/studioClips`), then a colour per speaker in the caption style.
- **Common mistakes**: colours too close to each other; more than three type styles in one line.
- **Reference Reels**: 6, 7, 42, 43, 57.
- **Confidence**: observed in 5; two are among the highest-liked podcast and barber Reels in the sample.
- **SOCIA today**: needs new audio capability (speaker separation) plus caption styling.

## 8. No text when the action explains itself

- **Status**: CONFIRMS "At most two text moments in a food or process video" (zero is allowed there) and EXTENDS it to
  ASMR, routines and mood pieces.
- **Purpose**: leaves a self-explaining ritual uncluttered.
- **Use cases**: coffee and bakery routines, unboxing, packing orders, hotel evenings, form checks.
- **Timing**: whole video.
- **Visual execution**: locked or calm camera, one action per shot, nothing on screen (44, 46, 67, 68, 83, 84, 91). 52
  uses only wrong and right marks, no words.
- **Audio execution**: not observed. Several posts say "ASMR" in their caption, which suggests the sound matters; it
  was not heard.
- **Required footage**: actions that read on their own.
- **Implementation needs**: a "no hook line" decision. SOCIA always writes a hook line today.
- **Common mistakes**: text on a ritual that needs none; no text on content that needs a claim.
- **Reference Reels**: 44 (153K), 46 (118K), 52, 67 (146K), 68 (611K), 83 (371K), 84 (71.4K), 91, 93 (175K).
- **Confidence**: 16 of 94 carried no text at all (52 only marks). Of the 13 with a visible count, 8 are above 70K
  likes (44, 46, 61, 63, 67, 68, 83, 84); the low ones are restaurant and real estate posts (23, 27, 32). Association
  only.
- **SOCIA today**: needs better creative decisions.

## 9. Keep the take for process and ASMR

- **Status**: EXTENDS "One satisfying action shown whole", "Talking head as one take".
- **Purpose**: viewers of process content watch for the continuous act; cuts break it.
- **Use cases**: unboxing, packing, crafts, cleaning, one-take skits.
- **Timing**: one take of 10 to 60 s or more (68 holds about 60 s; 83 has 3 cuts in 150 s; 78 is one 11 s take).
- **Visual execution**: fixed overhead or a steady handheld follow; the set is dressed once (83 keeps the shop's sign
  and flowers in the top third for 150 s).
- **Audio execution**: not observed.
- **Required footage**: a clean continuous take.
- **Implementation needs**: a mode that skips pause trimming and the 2.5 to 4 s scene rhythm.
- **Common mistakes**: trimming every pause of a process take; jump cuts that skip the satisfying part.
- **Reference Reels**: 44, 68, 78, 83.
- **Confidence**: observed in 4, three above 100K likes.
- **SOCIA today**: needs better creative decisions (and an editor mode).

## 10. A pacing curve instead of even pacing

- **Status**: CONFIRMS "Burst then hold", "Build pace toward the payoff, then release", "Fast, then hold".
- **Purpose**: energy changes where the story changes.
- **Use cases**: montages, day in the life, travel, events.
- **Timing (measured by cut scan)**: 69 cuts every 1.3 to 2.6 s, then 0.33 s apart in the last 2.5 s; 68 has cuts only
  in the last 12 s; 80 bursts 5 or 6 shots in 2.5 s, then holds; 88 cuts on a fixed 1.32 s grid for its punchline
  images.
- **Visual execution**: hard cuts.
- **Audio execution**: not observed. A fixed grid (28, 88) is consistent with cutting to a beat; not confirmed.
- **Required footage**: enough shots for the fast part.
- **Implementation needs**: scene lengths that vary through the video. SOCIA scenes are 2.5 to 4 s each.
- **Common mistakes**: the same shot length all the way through.
- **Reference Reels**: 27, 28, 68, 69, 80, 88.
- **Confidence**: high that it is common practice; the seed already has the rule.
- **SOCIA today**: knows but executes poorly.

## 11. The clock as the story spine

- **Status**: EXTENDS "A day in the life, with the brand at its centre" (the seed entry has no source for its
  structure; these are observed examples).
- **Purpose**: orders a montage by time so it reads as a story without a voice.
- **Use cases**: day in the life, behind the scenes, a hotel evening, an opening routine.
- **Timing**: one time stamp per shot, changing exactly on the cut.
- **Visual execution**: large clock time with a small activity line below, centred mid-frame (69: 7.00am to 8.30pm);
  or no text, with shots ordered by the evening (93: bath, lounge, dinner, library, bed).
- **Audio execution**: not observed.
- **Required footage**: shots across a real day, with their real times.
- **Implementation needs**: clip times from file metadata; a two-line caption template.
- **Common mistakes**: invented times.
- **Reference Reels**: 44, 69, 70, 93.
- **Confidence**: observed in 4.
- **SOCIA today**: needs better creative decisions (ordering by time) and a small caption template.

## 12. The runtime promise hook

- **Status**: NEW.
- **Purpose**: tells the viewer the video compresses a long job, so the payoff is guaranteed and close.
- **Use cases**: cleaning, detailing, renovation, cooking, any long job.
- **Timing**: in the first 1 to 2 s.
- **Visual execution**: a line naming the real duration and the video length ('6 hour deep clean in 1:51', 60); a
  money or time result line (58).
- **Audio execution**: not observed.
- **Required footage**: the real duration of the job, from the customer.
- **Implementation needs**: a hook type in the writer that only appears when the duration is supplied.
- **Common mistakes**: a duration that is not true.
- **Reference Reels**: 58, 60.
- **Confidence**: observed in 2; performance not visible for 60.
- **SOCIA today**: needs better creative decisions (with a real-data guard).

## 13. A number in the hook

- **Status**: EXTENDS "The result first, with a question it answers", "Promise early, deliver at the end".
- **Purpose**: a concrete figure stops the scroll faster than a description.
- **Use cases**: food (nutrition), services (price, time), growth (views, stars).
- **Timing**: on the first frame or by 1 s.
- **Visual execution**: a stat block beside the dish (66, 930K likes); a counter bound to clicks (12); '53.4M' views
  (13); a money result (58).
- **Audio execution**: not observed.
- **Required footage**: the figure, from the customer or their data.
- **Implementation needs**: SOCIA's `counter` and `table` cards exist but only for figures said aloud; a typed figure
  from the brief needs a source rule.
- **Common mistakes**: a rounded or invented figure.
- **Reference Reels**: 12, 13, 58, 66.
- **Confidence**: observed in 4.
- **SOCIA today**: executes cards; needs better creative decisions to put one in the hook.

## 14. Labels on the action, scoped by content type

- **Status**: SCOPES "At most two text moments in a food or process video".
- **Purpose**: names the step, ingredient, feature or fault at the moment it happens.
- **Use cases**: teaching and demo content: fitness form, app features, dental tips, product features.
- **Timing**: the label appears with the action and leaves with it.
- **Visual execution**: wrong and right marks on the rep (52); feature names as each is clicked (75); product name and
  benefit as each is applied (73); a picture of the noun as it is said (89).
- **Audio execution**: not observed.
- **Required footage**: clear, separate steps.
- **Implementation needs**: none new for text; the seed rule should say it covers mood and food-process videos, while
  teaching and demo videos label each step.
- **Common mistakes**: labels on food mood pieces (the high-liked food Reels 64 and 66 do not label every shot; 65,
  which does, showed no count).
- **Reference Reels**: 52, 65, 73, 75, 89.
- **Confidence**: medium; the food side supports the seed rule as it stands.
- **SOCIA today**: needs better creative decisions.

## 15. Pictures act out the noun, in a reserved zone

- **Status**: EXTENDS SOCIA's picture scenes (not a seed entry).
- **Purpose**: each idea gets an image at the moment it is said.
- **Use cases**: teaching, explainers, seated experts.
- **Timing**: animated explainers change the main graphic every 2.5 to 5 s and add a small element every 0.4 to 0.8 s
  in the first 3 s (1, 7, 8); the dentist's tips (89) show 12 or more pictures in 60 s; the pictogram in 10 builds one
  part every 0.25 to 0.5 s (deep dive).
- **Visual execution**: in negative space (the lap of a seated wide in 89, a page under a window in 10); never over the
  face.
- **Audio execution**: not observed.
- **Required footage**: room in the frame for pictures.
- **Implementation needs**: SOCIA allows at most 4 picture scenes, 3 s apart, none in the first second. A higher cap
  could apply only when a reserved zone exists. The seed's "Quiet motion by default, expressive motion rationed"
  should stay: the fully animated, faceless pieces in this sample (1, 2, 8: 0.8K to 2.5K likes) did worse than
  face-led ones with graphics beside the face (3, 6, 10: 16K to 37K).
- **Common mistakes**: pictures over the speaker; pictures for words that are not picturable.
- **Reference Reels**: 1, 7, 8, 10, 49, 89.
- **Confidence**: high that density is far above SOCIA's caps; performance evidence mixed.
- **SOCIA today**: knows but executes poorly (capped), needs renderer work for zones.

## 16. Stamp entrance timing

- **Status**: EXTENDS the seed's "overshoot" parameter and "Quiet motion by default, expressive motion rationed".
- **Purpose**: an impact entrance that feels fast without being long.
- **Use cases**: one claim word, a number, a rule.
- **Timing (measured, Reel 7 at 0.1 s)**: enters at about 130% scale, tilted; lands at 100% in 0.1 to 0.2 s; a short
  shake and a burst of small particles for 0.3 to 0.4 s; then a hold of at least 0.5 s before the next element. The
  previous element entered 0.7 s earlier.
- **Visual execution**: the badge overlaps the held title rather than replacing it.
- **Audio execution**: not observed. SOCIA's own stamp plays a hit sound (`sceneSound("stamp")`), which this study
  cannot compare.
- **Required footage**: none.
- **Implementation needs**: compare these figures with SOCIA's `stamp` effect (it shakes; its timing was not measured
  here). Particles are not in SOCIA's effect list.
- **Common mistakes**: a long, floaty entrance; stamping more than one word in a line.
- **Reference Reels**: 7, 8.
- **Confidence**: measured on one Reel.
- **SOCIA today**: executes the stamp; a particle burst needs new animation capability.

## 17. The premise caption in comedy

- **Status**: CONFIRMS "A POV line that sets the premise", "One-take skit"; EXTENDS with the hold rule.
- **Purpose**: one line frames every following joke; the punchline is acted, never written.
- **Use cases**: skits, relatable humour, professional in-jokes.
- **Timing**: the line holds for the whole video (78, 90) or for the setup (79, 88).
- **Visual execution**: a white label box with black text (79); white bold text in the top band (90); a speaker-label
  dialogue ('Patient: ...' then 'Us: Say less', 88).
- **Audio execution**: not observed.
- **Required footage**: a skit.
- **Implementation needs**: a caption mode "hold this line for the whole video", plus a white label box look.
- **Common mistakes**: writing the punchline; a premise that needs two lines.
- **Reference Reels**: 78 (135K), 79 (836K), 88, 90 (3.1M), 92 (1.2M).
- **Confidence**: observed in 5 skits (78, 79, 88, 90, 92); the four with a visible count are all above 100K.
- **SOCIA today**: executes POV lines; needs the hold mode and box look.

## 18. Behind the scenes, then the result

- **Status**: EXTENDS "Result, the making in order, result again" (the reverse order).
- **Purpose**: shows a service's skill by the contrast between the raw process and the finished product.
- **Use cases**: filmmakers, photographers, studios, agencies, salons.
- **Timing**: the BTS takes about a third (81: 4.5 s of 13 s), then the result.
- **Visual execution**: raw phone footage of the crew among the guests, then the graded film on a cinema screen (81);
  the founder's reaction, then the product on a monitor (75).
- **Audio execution**: not observed.
- **Required footage**: both the BTS and the result.
- **Implementation needs**: a story shape for the story-first editor.
- **Common mistakes**: BTS without a payoff.
- **Reference Reels**: 75, 81.
- **Confidence**: observed in 2; 81 has 4.5M likes.
- **SOCIA today**: needs better creative decisions.

## 19. Word swap inside a fixed highlight

- **Status**: NEW.
- **Purpose**: lists several items in one slot without new lines.
- **Use cases**: problems, features, benefits.
- **Timing**: one swap per 1 to 1.5 s.
- **Visual execution**: 'Too many tasks' becomes 'Too many reminders'; only the highlighted word changes, inside a
  blue pill (74).
- **Audio execution**: not observed.
- **Required footage**: none.
- **Implementation needs**: a caption animation that replaces one word in place.
- **Common mistakes**: words of very different length that make the pill jump.
- **Reference Reels**: 74 (and the held title in 42).
- **Confidence**: observed in 1 clearly.
- **SOCIA today**: needs new animation capability.

## 20. Hook variants from the same footage

- **Status**: NEW (as an output; the seed covers hook rules).
- **Purpose**: several openings for the same video, to test which stops the scroll.
- **Use cases**: product ads, Trial Reels.
- **Timing**: the first 3 s only.
- **Visual execution**: five types for one product (71): confession close-up, texture squeeze, claim to camera,
  product squeeze with a label, before and after inset, pain-point question.
- **Audio execution**: not observed.
- **Required footage**: a few extra opening takes.
- **Implementation needs**: a product decision; fits SOCIA's Trial Reels.
- **Common mistakes**: variants that change more than the opening.
- **Reference Reels**: 71.
- **Confidence**: one example, and the creator's own description; no performance evidence.
- **SOCIA today**: needs better creative decisions (product scope).

## 21. Walk-in and walk-away openings

- **Status**: NEW.
- **Purpose**: gives the title a clean read, then motion; or reveals the place as the subject moves out of the lens.
- **Use cases**: workspaces, travel, real estate, day in the life.
- **Timing**: 0 to 3 s.
- **Visual execution**: an empty frame with the title, then the person walks in under it (70); the subject blocks the
  lens, then walks into the scene (63, 230K).
- **Audio execution**: not observed.
- **Required footage**: a shot that starts empty or blocked.
- **Implementation needs**: clip choice that recognises an entry or exit in the first seconds.
- **Common mistakes**: a slow walk-in that delays the subject past 3 s.
- **Reference Reels**: 63, 70.
- **Confidence**: observed in 2.
- **SOCIA today**: needs better creative decisions.

## 22. Hold an insert long enough to read

- **Status**: EXTENDS "A cutaway earns its place by adding something", "Demo steps held long enough to see".
- **Purpose**: a prop shot that carries the joke or the fact must be readable.
- **Timing**: about 2 s for a handwritten note (92).
- **Visual execution**: a close insert of a written order between shot and reverse shot (92); a ring that becomes a
  window onto the couple's story (82).
- **Audio execution**: not observed.
- **Required footage**: the insert.
- **Implementation needs**: none beyond timing rules.
- **Reference Reels**: 82, 92.
- **Confidence**: observed in 2.
- **SOCIA today**: executes cuts; needs a hold-time rule for inserts with text.

## 23. Brand set dressing for fixed overheads

- **Status**: NEW (filming direction, not an edit).
- **Purpose**: branding without text, by keeping the shop's sign, palette and props in frame.
- **Use cases**: packing orders, crafts, food prep.
- **Visual execution**: the sign and flowers in the top third of a locked overhead for 150 s (83); colour-sorted stock
  as the opening (84).
- **Audio execution**: not observed.
- **Required footage**: a dressed set.
- **Implementation needs**: a line for SOCIA's place-aware filming directions.
- **Reference Reels**: 83 (371K), 84 (71.4K); contrast 85 (10.4K, cluttered POV).
- **Confidence**: observed in 2, association only.
- **SOCIA today**: needs better creative decisions (filming direction).

## 24. Caption size floor

- **Status**: CONFIRMS "Size and weight tested on a phone".
- **Observed**: the lowest-liked skincare and UGC posts use captions about 1.2% of frame height on bright, busy frames
  (45: 72 likes; 72: 283 likes). Many other factors differ; this is a guess.
- **SOCIA today**: executes (its caption sizes are larger).

## 25. Text scramble title

- **Status**: NEW.
- **Purpose**: the title resolves from random letters, so it reads as being decoded.
- **Use cases**: titles for stories about secrets, money, data or technology; travel titles.
- **Timing (measured, Reel 42)**: random letters resolve into the word over 0.4 s; a second keyword in a larger italic
  serif arrives 0.3 s after it completes; the title then holds while pictures change underneath every 0.2 s.
- **Visual execution**: white bold sans for the scrambled word, italic serif for the keyword (42); a scrambled place
  name over a letterboxed travel shot (62).
- **Audio execution**: not observed.
- **Implementation needs**: a text animation SOCIA does not have.
- **Common mistakes**: scrambling a long line; scrambling every caption.
- **Reference Reels**: 42, 62.
- **Confidence**: observed in 2, measured on 1.
- **SOCIA today**: needs new animation capability.

## 26. Stutter switch into the result

- **Status**: NEW.
- **Purpose**: previews the payoff for a moment, returns to the making, then commits to the payoff.
- **Use cases**: behind the scenes then result (proposal 18); before and after.
- **Timing (measured, Reel 81)**: 0.2 s of the result, 0.4 s back to the making, then the result for good.
- **Visual execution**: hard cuts only.
- **Audio execution**: not observed; it may sit on the music, which this study cannot say.
- **Implementation needs**: none beyond cut timing; a story-shape rule.
- **Common mistakes**: repeating the stutter so it becomes a glitch effect.
- **Reference Reels**: 81.
- **Confidence**: measured on 1.
- **SOCIA today**: needs better creative decisions.

## Timing figures for the renderer (from `deep-dives.md`)

| Move | Measured | Reel |
| --- | --- | --- |
| Card shrink of the whole shot onto a page | about 0.4 s, ease-out (largest step first), to 55 to 60% scale with rounded corners | 41 |
| Push from one scene to the next | about 0.2 s | 41 |
| Word exit | short blur over 0.2 s, not a fade | 41 |
| Stamp landing | from about 130% to 100% in 0.1 to 0.2 s, then 0.3 to 0.4 s of shake and particles | 7 |
| Hold before the next element | at least 0.5 s; the next element 0.6 to 0.7 s after the last | 7 |
| Scramble title | 0.4 s to resolve; keyword 0.3 s later | 42 |
| Pictures under a held title | 0.2 s each | 42 |
| Word swap in a pill | about 0.1 s empty, resize, new word; holds shrinking from 0.9 s to 0.4 s | 74 |
| Pictogram build | one part every 0.25 to 0.5 s | 10 |
| Fast-talk captions | one word, about 4 words a second, gone in pauses | 57 |
| Teaching captions | 2 or 3 words held 0.75 to 1.5 s | 10 |
| Cut after a word | about 0.1 s after the word appears | 94 |

---

## Capability comparison

| SOCIA today | Techniques |
| --- | --- |
| Executes | 13 (cards exist), 16 (stamp exists), 22 (cuts), 24 (caption size) |
| Knows but executes poorly | 1 (bands by detection only), 6 (caption rate and pauses), 10 (even scene lengths), 15 (picture caps) |
| Needs better creative decisions | 8 (no-text choice), 9 (keep the take), 11 (clock order), 12 (runtime promise), 14 (labels by content type), 17 (hold the premise), 18 (BTS then result), 20 (hook variants), 21 (walk-in), 23 (set dressing), 26 (stutter switch) |
| Needs renderer work | 2 (persistent progress), 3 (frame-in-frame), 4 (split layouts), 5 (picture-in-picture), 15 (reserved picture zone) |
| Needs new audio or animation capability | 7 (speaker separation for colours), 16 (particle burst), 19 (word swap in place), 25 (text scramble) |

Nothing in this study can say anything about sound design or music choice beyond the visible track labels: every
audio side of every technique is not observed.
