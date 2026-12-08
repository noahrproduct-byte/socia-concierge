# Phase 4 research C: animation, typography, captions, composition, transitions, timeline, fundamentals

Scout, 2026-12-07. Format: RESEARCH-FORMAT.md. Short-form vertical video for small businesses and creators.

## 0. How to read this file

- Source keys are listed in section 7. "Opened" means I fetched the page and it said what is recorded. Anything I saw only in a search summary is marked `search-only` and is not used as the sole support for any entry.
- Pages that would not load, so are NOT cited: Material Design motion (m3 and m2: JavaScript pages returned no body), Apple Human Interface Guidelines motion and typography (same), BBC Subtitle Guidelines (404, and bbc.co.uk is blocked for my fetcher), FCC closed-caption quality page (403), eCFR 47 CFR 79.1 (redirect), EBU R95 PDF (binary, unreadable), Adobe Premiere help pages (403), StudioBinder match-cut, J/L-cut, headroom pages (404), DCMP presentation-rate page (404).
- The editor's capability names are from `lib/editingKnowledge/capabilities.ts` on ws-rules. Existing entry ids are from `seed/techniques.ts`. Candidates already being added in the brief (`caption-motion-in-emphasis-out`, `punch-in-for-variety`, `slow-push-or-hold`, `speed-ramp-into-hold`, `text-starts-and-ends-with-its-shot`, `text-clear-of-the-face`, `safe-zone-for-text`, `one-take-per-line`, `cuts-land-on-musical-moments`, `native-text-voice`) are not repeated; I name them as complements only.
- Everything marked `human` in evaluation is taste. Nothing here is a universal rule; each entry says when it does not apply.
- Murch percentages: the book's six weights are emotion 51, story 23, rhythm 10, eye-trace 7, two-dimensional plane 5, three-dimensional space 4. I opened sources that give the first four (PremiumBeat, StudioBinder gives only "over 50%"). The last two I know from the book and did not see in an opened source. The book itself I have not read in this session; it is cited by title, and the facts come from the opened secondary pages.

## 1. The decisions (coverage measure)

### animation (and motion graphics)
1. Is a move needed at all, and what is it for (emphasis, explanation, rhythm, decoration)?
2. How does it start and stop (easing; never a linear slide)?
3. How long does it take (timing scales with distance and weight; short for small things)?
4. Does it need a lead-in (anticipation) or a settle (follow-through)?
5. What else is moving at the moment (staging: one thing moves)?
6. Does motion leave the text readable (time held still after it arrives)?
7. When does the speed of the footage itself change, and how smoothly (ramps)?
8. How is an explanation shown (callouts, zooms, highlights on a screen recording)?
9. Does anything risk harm (flashing, large sudden motion)?
10. When does kinetic type follow the words and when does it just get in the way?

### typography
1. Is the text readable on a phone at arm's length (size, weight)?
2. Does it hold contrast against the moving picture behind it?
3. What is the hierarchy (what is read first, second)?
4. How long is a line, where does it break?
5. How long is it up (reading time)?
6. Case: capitals or mixed.
7. Which font and how many (pairing).
8. Where may it sit (safe area, away from the face and the platform's buttons)?

### captions
1. Are captions present, accurate, synchronised and complete (access)?
2. Verbatim or edited?
3. How many words and lines at once, and where does the line break?
4. How fast may they go (reading rate)?
5. Where do they sit, and what do they cover?
6. Which word is emphasised and how, if any?
7. Are meaningful non-speech sounds and speakers identified?
8. Sound-off design: do the captions carry the video?
9. Caption look vs on-screen text look (one voice or two).

### composition
1. Where does the subject sit in a 9:16 frame (thirds, centre, headroom)?
2. When do you break the thirds on purpose?
3. How is a landscape shot reframed to vertical?
4. Where do text, captions and platform buttons sit relative to the subject?
5. Is there one focal point per moment (staging)?
6. When to punch in (emphasise, vary, react, repair framing, hide a cut), and what does it cost in resolution?
7. How do layers (subject, text, graphics) stack?

### transitions
1. Cut or something else? (the cut is the default building block)
2. If not a cut: what does this transition mean (time passing, ending, place change, style)?
3. Match cut: is there a real match of shape, motion or sound to join on?
4. Contrast/smash cut: is the contrast strong and the context enough?
5. Jump cut: compress time on purpose, or avoid?
6. Is the transition clear of speech (existing entry)?
7. Does any transition flash at a rate that could harm viewers?
8. Are transitions consistent in a video (one language)?

### timeline
1. Where do sound and picture change (J cut, L cut, hard split)?
2. Which items are anchored to a shot and which to the clock (text, B-roll, music)?
3. Ripple (length changes) or rolling (length kept)?
4. Layer order: what sits over what, and which layer is locked while another moves?
5. What is protected when a shot is moved or removed (sync)?
6. Versions: how to cut hard and keep the way back.

### fundamentals
1. What does this cut serve first (emotion, story, rhythm; Murch's order)?
2. Does the viewer get what they need just before they ask for it?
3. Continuity: screen direction, the 180-degree line, matching on action.
4. Is every shot and every second necessary (cut until slightly too fast, then restore)?
5. Where does silence or a held beat belong?
6. When is a rule broken on purpose?
7. How is a cut tested (blink, eyes, re-watch sound off)?

## 2. Techniques

Field key per entry: kind; purpose; rationale; use when; avoid when; footage/context; execution; timing; parameters; varies by brand/audience/objective/platform; complements; conflicts; mistakes; evaluation (software/audiovisual/human); support; sources and evidence.

### 2.1 animation

#### ease-never-linear (animation)
- kind: established_principle.
- purpose: Motion starts and stops gradually so it reads as natural, not mechanical.
- rationale: Real things accelerate and slow; a constant-speed slide looks like a machine. Easing is the one animation principle that carries over to graphics without change.
- use when: Any text, graphic, zoom or push-in that moves or scales.
- avoid when: A deliberate hard snap (a "stamp" hit on a beat) where abruptness is the effect; a jitter or glitch style.
- required: A moving element with start and end values.
- execution: 1. Give each move an ease-out (decelerating) when something arrives and an ease-in when it leaves. 2. Use an ease-in-out for a move across the frame. 3. Never leave a zoom or push as a straight line unless the look is mechanical on purpose.
- timing: no numbers found in an opened source (Material Design and Apple pages would not load). SOCIA's own caption motion timings are "chosen for SOCIA, not measured" (docs/editor/CAPTION_MOTION.md, per the brief).
- parameters: curve (ease-in, ease-out, in-out), duration.
- varies: Calm, premium brands: long soft ease. Energetic or meme styles: short, hard ease or none.
- complements: caption-motion-in-emphasis-out, slow-push-or-hold, speed-ramp-eased-not-stepped. conflicts: none.
- mistakes: Linear zoom; ease-in on an arrival (text drifts in then stops dead); every element on the same curve.
- evaluation: software: a curve name is recorded on each move (only if the editor stores one: unknown). audiovisual: the move does not look mechanical. human: feel.
- support: guidance_only. No capability lists an easing curve. Needed: an `easing` parameter on text motion, punch-in and push-in (the map has `punch_in`, `caption_style` but no curve field).
- sources: (a) Adobe, "12 Principles of Animation", https://www.adobe.com/creativecloud/animation/discover/principles-of-animation.html, "Ease In, Ease Out": motion accelerates at the start and slows before it stops; credits Johnston and Thomas, The Illusion of Life (1981). (b) Adobe, "What is motion graphics", https://www.adobe.com/in/creativecloud/roc/blog/design/what-is-motion-graphics.html, "Timing": use easing, acceleration and deceleration to avoid abrupt starts and stops. Evidence: strong (two Adobe pages agree, book-derived principle).

#### one-thing-moves-at-a-time (animation)
- kind: established_principle (staging); applying it to captions is creative_preference.
- purpose: Motion directs the eye to the one thing that matters, so nothing else competes.
- rationale: Staging in animation means removing clutter and using framing to direct attention. When text, a zoom and a graphic all move together the eye has no first stop.
- use when: Any moment with text or graphic animation over footage that is itself moving.
- avoid when: A deliberately dense collage style the brand owns.
- required: A list of animated elements with times.
- execution: 1. List what moves at each moment. 2. Keep one primary mover; make others static or slower. 3. Stagger entrances rather than starting several at once.
- timing: none found.
- parameters: number of simultaneous movers.
- varies: Explainer or tutorial: strict. Hype or montage: looser.
- complements: motion-has-a-job (below), text-clear-of-captions, caption-motion-in-emphasis-out. conflicts: kinetic-type-follows-the-speech when every word moves.
- mistakes: Caption animation and a zoom and a text pop on one beat.
- evaluation: software: count overlapping animated text/zoom intervals (decidable if text entrances and punch-ins carry times). audiovisual: the eye lands first on the intended element. human.
- support: partially_executable (`text_timing`, `punch_in`, `caption_style`; no stored per-element animation list for text).
- sources: Adobe, 12 Principles page, "Staging": camera placement, framing, lighting and removing clutter direct attention (opened). Adobe, motion graphics page, "Hierarchy": movement, scale and timing steer viewers to the most important information first (opened). Evidence: moderate-strong (animation principle is established; the application to captions is my synthesis).

#### motion-has-a-job (animation)
- kind: creative_preference.
- purpose: Every animation answers a question (what to look at, what changed, what comes next); decoration is cut.
- rationale: Motion is the strongest attention signal; spending it without cause teaches the viewer to ignore it. Apple and Material state this for interfaces but their pages did not load, so I cannot cite them.
- use when: Deciding whether a text pop, zoom, shake or sticker stays.
- avoid when: The brand's look is the motion (a playful brand that always bounces).
- execution: For each motion write one line: "this moves to ___". If it cannot be written, drop it.
- timing: none found.
- parameters: none.
- varies: A trust-sensitive brand (law, health): little motion. A creator: more.
- complements: one-thing-moves-at-a-time, shot-needs-a-reason (existing). conflicts: none.
- mistakes: Bounce on every line; a shake on non-impact words.
- evaluation: software: not checkable (reason is intent). human.
- support: guidance_only (a motion record with a stated purpose does not exist).
- sources: Adobe motion graphics page: use movement, scale and timing to guide attention and animate text "to emphasise key messages" (opened; paraphrased). Frame.io Insider, "5 Essential Strategies to Cut the Fat and Tighten Your Edit", Ron Dawson, 2017-07-24 (updated 2018-06-29), https://blog.frame.io/2017/07/24/tighten-your-edit/: ask whether each moment contributes; remove the distracting (opened; about cuts, applied by analogy). Evidence: weak to moderate (practitioner pages; the interface-motion sources would be stronger but did not load).

#### anticipation-before-emphasis (animation)
- kind: creative_preference (the principle itself is established).
- purpose: A small preparatory move or a beat of stillness makes the emphasised moment hit harder.
- rationale: In animation a wind-up signals the action about to come; in edits a one- to few-frame hold or a dip in sound before a key word or reveal does the same.
- use when: A reveal, a price, a punchline, a drop-in of key text.
- avoid when: Pace is already very fast and a wind-up would drag; the first 1 s of a hook where nothing may delay the content.
- execution: 1. Pick the one moment worth emphasising. 2. Add a short lead-in (slight scale-down, a pause in sound, a held frame) before the emphasis. 3. Let the emphasis settle (follow-through) then stop.
- timing: no source gives a number; start at a few frames and judge. `weak`.
- parameters: lead-in length, overshoot.
- varies: Comedy/story: lead-ins are the joke. Tutorials: rarely.
- complements: ease-never-linear, caption-motion-in-emphasis-out, leave-a-beat-after-the-key-line. conflicts: burst-then-hold if the burst loses its first frame.
- mistakes: A wind-up on every word.
- evaluation: audiovisual (a pause or dip before the emphasis); human.
- support: guidance_only (no per-event hold or motion offset parameter; `speed_ramp` is unverified).
- sources: Adobe 12 Principles, "Anticipation" (golfer's backswing) and "Follow Through" (opened). The application to short-form is my synthesis. Evidence: moderate for the principle, weak for edit practice.

#### kinetic-type-follows-the-speech (animation, typography)
- kind: creative_preference.
- purpose: Words animate in time with the voice so the type is part of the delivery.
- rationale: Motion, scale and timing steer attention; type that arrives with the spoken word reinforces it. Overused, it becomes noise.
- use when: A short punchy line, a list, a single key word; voice-led explainers.
- avoid when: Dense speech; text the viewer must read in full; sensitive or formal subjects; when captions already carry the speech.
- execution: 1. Break the speech into phrases of a few words. 2. Animate in on the word's start; hold still to be read. 3. Reserve strong motion for one word per line.
- timing: no number in an opened source. A community answer suggests phrases no longer than a few seconds (search-only, weak).
- parameters: words per page, motion style.
- varies: Creator brands tolerate more; local services less.
- complements: selective-word-emphasis, caption-pages-mid-frame, caption-motion-in-emphasis-out. conflicts: ease/legibility if motion leaves text unreadable (text-time-to-read).
- mistakes: Every word bouncing; motion that ends after the word is spoken.
- evaluation: software: text start within a tolerance of the word start time (word times exist for captions); audiovisual: readable while moving; human: taste.
- support: partially_executable (`caption_style`, `caption_word_highlight`; no kinetic text for free text).
- sources: Adobe motion graphics page: kinetic typography for titles, captions and explainers; hierarchy by motion and timing (opened). Evidence: weak (one marketing-style page; rigorous kinetic-type sources not found).

#### speed-ramp-eased-not-stepped (animation)
- kind: creative_preference.
- purpose: Change a clip's speed gradually into and out of the moment that matters.
- rationale: A ramp emphasises a pivotal moment (slow on the hit, fast on the approach). Without smoothing the speed jumps instantly and reads as a glitch.
- use when: One action beat in a moving shot (a pour, a jump, a tool swing); a slow-down to savour a result.
- avoid when: Speech in the shot (pitch and sync break; the audio is not changed by time remapping in Premiere); low-frame-rate source; a talking head.
- required: A shot with motion, ideally shot at high frame rate for slow motion.
- execution: 1. Mark the start and end of the ramp. 2. Set the target speed. 3. Smooth both ends (spread the keyframes). 4. Check motion for judder. 5. Mute or replace the audio of the ramped part.
- timing: wider spacing of the keyframes gives a more gradual change (Adobe); no seconds given.
- parameters: target speed, ramp length, in and out smoothing.
- varies: Sports, fitness, product-in-use: good. Calm brands: gentle ramps only.
- complements: speed-ramp-into-hold (the repository's candidate), cuts-land-on-musical-moments. conflicts: sentence-whole-picture-over-voice if the voice runs over a ramp.
- mistakes: Stepped speed; ramping footage with speech; ramp on every shot.
- evaluation: software: ramp length greater than zero and speed within 0.25 to 2x (the editor's limit); audiovisual: no judder; human.
- support: partially_executable. `speed_change` (partial, 0.25x to 2x, whole shot) and `speed_ramp` (status verify: read in code, not run; constant rate with a ramp in and out, no free curve). Record: unverified.
- sources: Adobe, "Create action speed ramps with Premiere", https://www.adobe.com/creativecloud/video/hub/guides/premiere-pro-speed-ramp.html (opened; no date, copyright 2026): ramps emphasise pivotal moments; without smoothing the change is instantaneous. Search-only: Adobe time-remapping page says audio is unaffected by remapping. Evidence: moderate (one official page; "use when" is my reading).
- note: may merge with the repository's `speed-ramp-into-hold`; if so, add this source there.

#### callout-or-zoom-to-explain (animation, motion graphics for explanation)
- kind: creative_preference.
- purpose: On a screen recording or product demo, guide the eye to the part that matters with a zoom, highlight or callout.
- rationale: Motion graphics are used to explain; a callout reduces the work of finding the detail.
- use when: Demo, tutorial, before-and-after on a screen or product detail.
- avoid when: The whole screen is needed to follow; callout covers the thing it points to.
- execution: 1. Show the whole context for a beat. 2. Zoom or highlight the one element. 3. Hold long enough to read (demo-steps-held). 4. Return to context.
- timing: none found; see existing demo-steps-held for SOCIA's own hold numbers.
- parameters: zoom amount, highlight shape, hold.
- varies: Software and education brands: core. Local trades: product close-ups instead.
- complements: screen-demo-zoom-fade, demo-steps-held, punch-in-purpose. conflicts: one-thing-moves-at-a-time if the highlight and zoom start together.
- mistakes: Callout on every step; callout blocks the cursor.
- evaluation: software: a punch-in interval exists on the step's time; audiovisual: the highlighted thing is the one named; human.
- support: partially_executable (`punch_in` full for zooms; no shape or arrow overlay capability found in the map: needed `graphic_overlay`).
- sources: Adobe motion graphics page: explainers and tutorials, simplify complex ideas into easy-to-understand animations (opened). Evidence: weak (generic; callouts are not discussed on the page).

#### flash-rate-limit (animation, transitions)
- kind: technical_requirement (accessibility).
- purpose: Avoid flashing content that can trigger seizures.
- rationale: More than three general or red flashes in any one second, over a large enough area, can trigger seizures in some people.
- use when: Always, for any flash transition, strobe look, rapid light-leak or fast alternating bright frames.
- avoid when: Not applicable; this is a limit, not a style.
- required: Transition list with times and the picture around them.
- execution: 1. Count flash-type transitions per second. 2. Cap at three in any second. 3. Prefer a small area or low-contrast flash if more are wanted.
- timing: three flashes per second; a general flash is a pair of opposing luminance changes of at least 10% of maximum relative luminance where the darker image is below 0.80; area limit 0.006 steradians within a 10-degree field (WCAG 2.3.1).
- parameters: none.
- varies: Platform-independent.
- complements: transitions-chosen-for-meaning. conflicts: any "flash" transition used repeatedly on a beat (energetic-quick-cuts, existing).
- mistakes: Flash plus beat-sync flash on a 3 or more per second tempo (120+ bpm every beat is 2 per second; every half beat is 4).
- evaluation: software: count `flash` transitions per 1 s window (decidable); audiovisual: luminance analysis of the frames for non-transition flashes.
- support: partially_executable (`transitions` full includes "flash"; no check exists).
- sources: W3C, "Understanding SC 2.3.1 Three Flashes or Below Threshold", https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html (opened; WCAG 2.2). Evidence: strong (normative standard; applies to web content, here applied to video by the same hazard).

### 2.2 typography

#### text-contrast-over-footage (typography)
- kind: established_principle (WCAG numbers are a benchmark, not a law for video).
- purpose: Text stays readable whatever is behind it.
- rationale: Moving footage changes the background every few frames; a colour that passes against one shot fails on the next.
- use when: Every text line and caption.
- avoid when: none; the means vary (shadow, outline, box, scrim, a calmer shot).
- required: The frame behind the text for the whole time the text is up.
- execution: 1. Check contrast of text colour to the background across the line's duration. 2. If a shot fails, add a legibility device (outline, soft shadow, box, darker overlay) or move the text. 3. Use a bigger or bolder face for thin text.
- timing: normal text at least 4.5 to 1, large text (18 pt, or 14 pt bold, or larger) at least 3 to 1; very thin fonts may need more (WCAG 1.4.3). A wide outline that fills the letter counts as background, a narrow one as part of the letter.
- parameters: text colour, box, outline, scrim.
- varies: Bright outdoor shots and food photos fail more; dark moody ones less.
- complements: per-line-text-box, clean-default-text, caption-pages-mid-frame. conflicts: clean-default-text (no box) when the picture is busy: decide by the frame, not the default.
- mistakes: White text on a bright sky; thin script on a busy picture.
- evaluation: audiovisual (needs frames; measure luminance contrast); software: a legibility device is set (decidable: `textBox` is outline/dark/light/accent).
- support: partially_executable (`text_background_video_wide` full, one background for the video; `text_background_per_line` none, so a single failing shot cannot get its own box).
- sources: W3C, "Understanding SC 1.4.3 Contrast (Minimum)", https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html (opened): ratios, large-text definition, background images must provide sufficient contrast (failure F83). Evidence: strong for the numbers; applying them to video text is by analogy (the page is about web content; it does not say video).

#### two-level-text-hierarchy (typography)
- kind: creative_preference.
- purpose: The viewer knows what to read first.
- rationale: Size, weight, colour, position and motion rank the text; one dominant line and one supporting is quickly parsed on a phone.
- use when: A hook line plus a detail line; price plus product name.
- avoid when: A single line video; a text-free food or process video (existing two-text-moments-at-most).
- execution: 1. Pick the one thing to read first; make it the largest or heaviest. 2. Make the second clearly smaller. 3. Use colour for one accent, not several.
- timing: lines up per text-time-to-read.
- parameters: size ratio, weight, accent colour.
- varies: brand accent colour (`brand_accent`); calm brands: smaller ratio.
- complements: short-text-lines, text-time-to-read, clean-default-text. conflicts: native-text-voice if the lines mimic a platform's flat type.
- mistakes: Three sizes and two colours in one lockup; every line the same weight.
- evaluation: software: text roles and presets differ between the two lines (decidable by `presetId`); audiovisual: what the eye reads first; human.
- support: partially_executable (`text_preset` full; `text_scale_rotation` none; `text_look_per_purpose` none).
- sources: Adobe motion graphics page, "Hierarchy": size, colour, position and motion guide viewers (opened). Evidence: weak to moderate (one page; typography-specific sources such as Apple's would not load).

#### mixed-case-for-sentences (typography, captions)
- kind: platform_recommendation (captioning guidance); creative_preference for headlines.
- purpose: Sentences read faster in mixed case; capitals are for short emphasis.
- rationale: The Described and Captioned Media Program prefers mixed case for readability and reserves capitals for shouting.
- use when: Captions and any text of more than a few words.
- avoid when: A short punchy headline or label where capitals are the brand voice; a theme whose face is only capitals.
- execution: Turn capitals off for sentences; keep capitals for one- or two-word hits.
- timing: none.
- parameters: case.
- varies: Fitness, streetwear and hype brands use capitals; clinics and consultants mixed.
- complements: caption-style-independent. conflicts: punchy caption styles whose face is capitals (the editor has `caption_case` partial: upper case on or off only; no sentence case).
- mistakes: Entire paragraphs in capitals.
- evaluation: software: caption setting `uppercase` and words per page (decidable); human.
- support: partially_executable (`caption_case` partial: on or off).
- sources: DCMP, Captioning Key, https://dcmp.org/learn/captioningkey (opened, excerpt only): mixed case preferred; capitals for shouting. Evidence: moderate (an official captioning key, but I saw only an excerpt; one source).

#### reading-rate-budget (typography, captions)
- kind: platform_recommendation.
- purpose: Set the ceiling for how fast text may be read.
- rationale: Adult silent reading averages about 238 words a minute (review of 190 studies); subtitle standards cap lower because viewers also watch the picture.
- use when: Any text or caption that must be read in full.
- avoid when: Decorative text that need not be read.
- execution: 1. Count characters of the line. 2. Hold at least characters divided by 20 seconds (adult) before it goes. 3. If it cannot be held, cut words.
- timing: up to 20 characters per second for adult programmes, 17 for children's (Netflix style guide, last updated 2025-12-19); mean silent reading 238 words per minute, English 236 (Brysbaert 2019). Arithmetic mine: the existing `text-time-to-read` uses 45 ms a character, about 22 characters per second, which is slightly faster than the 20 per second ceiling.
- parameters: characters per second ceiling, minimum hold.
- varies: Children and non-native speakers: slower. Dense jargon: slower.
- complements: text-time-to-read (extend its sources), caption-line-breaks-by-phrase. conflicts: tight pacing rules (hook-inside-three-seconds) if a long opening line forces a long hold.
- mistakes: Applying a subtitle reading rate to 1 to 3 word caption pages (they are not read as sentences).
- evaluation: software: text length over duration within the ceiling (decidable).
- support: fully_executable for check (`text_timing`); the editor already holds a rule (see arithmetic note: it may be a hair fast against Netflix).
- sources: Netflix Partner Help Center, English Timed Text Style Guide, https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-Timed-Text-Style-Guide, sections I.14 and II.17 (opened). Brysbaert, "How many words do we read per minute?", Journal of Memory and Language, 2019; summary opened at BPS Research Digest 2019-06-13, https://www.bps.org.uk/research-digest/most-comprehensive-review-date-finds-average-persons-reading-speed-slower (the digest reports 238 wpm over 190 studies; fiction vs non-fiction split is search-only). Evidence: strong for the ceiling (a delivery standard) and the average; the two answer different questions.
- contested: BBC (160 to 180 wpm) and DCMP (130 to 160 wpm) figures were seen in search summaries only; the BBC page would not load. Do not use them until opened.

(Type pairing: no entry written; no opened professional source. See gaps.)

### 2.3 captions

#### captions-present-in-sync-and-complete (captions)
- kind: technical_requirement (accessibility).
- purpose: Everyone can follow the video without sound.
- rationale: Captions for prerecorded media must carry the spoken words in sync with the media and the meaningful non-speech sound; they must not hide relevant picture content.
- use when: Any video with speech or meaningful sound.
- avoid when: A video with no speech where text on screen already carries everything (a text-led food reel; see captions-vs-onscreen-text).
- execution: 1. Generate words from the actual speech. 2. Check them against the audio. 3. Time each page to the words. 4. Keep them off key picture content.
- timing: no tolerance specified (WCAG says synchronised).
- parameters: on/off, style, position.
- varies: Public-facing small business, health, education: always. Music-led with no words: no.
- complements: captions-vs-onscreen-text, caption-pages-mid-frame, text-clear-of-captions. conflicts: none.
- mistakes: Auto words never checked; omitted important sounds.
- evaluation: software: caption pages cover the transcript's word times (decidable if words are heard); audiovisual: words match the audio.
- support: partially_executable (`caption_style`, `caption_placement`; `caption_word_edit` none: a wrong word cannot be fixed by editing the caption, so a check can fail without a remedy).
- sources: W3C, "Understanding SC 1.2.2 Captions (Prerecorded)", https://www.w3.org/WAI/WCAG22/Understanding/captions-prerecorded.html (opened). YouTube Help, "Add subtitles and captions", https://support.google.com/youtube/answer/2734796 (search-only): review automatic captions for errors. Evidence: strong for WCAG; YouTube line weak (not opened).

#### non-speech-sound-and-speakers (captions)
- kind: technical_requirement for accessibility; creative_preference for entertainment.
- purpose: Sound that carries meaning (a doorbell, an alarm) and who is speaking are not lost for a viewer without sound.
- use when: The sound changes the meaning or the joke; two or more speakers where the picture does not show who.
- avoid when: Decorative music; one visible speaker.
- execution: Add a short bracketed cue or a speaker label only where the meaning is lost without it.
- timing: none found.
- varies: Compliance-sensitive or education: more. Hype reels: none.
- complements: captions-present-in-sync-and-complete. conflicts: native-text-voice (labels read as formal).
- mistakes: Labelling every sound.
- evaluation: audiovisual; human.
- support: not_supported (needed: `sound_cue_caption` and `speaker_label` fields). Existing `caption_word_edit` is none.
- sources: W3C SC 1.2.2 page: captions identify speakers and meaningful non-speech audio (opened). Netflix guide sections I.16 and I.9 (speaker ID, sound effects, italics for off-scene voices; opened). Evidence: strong.

#### caption-line-breaks-by-phrase (captions)
- kind: platform_recommendation (delivery standard); here applied to short on-screen captions by analogy.
- purpose: A caption splits where a reader would pause so it parses at a glance.
- rationale: A break inside a noun phrase or between a verb and its subject slows reading.
- use when: A caption page of two lines; any text that wraps.
- avoid when: A one- to three-word page (nothing to split); a hard-hitting single word.
- execution: 1. Break after punctuation, before conjunctions and before prepositions. 2. Do not separate an article from its noun, a first name from a last name, a verb from its auxiliary, subject pronoun or negation. 3. Prefer a bottom-heavy shape; avoid leaving only one or two words on the top line.
- timing: none beyond reading rate.
- parameters: maximum characters per line, lines per page.
- varies: Delivery standard is 42 characters a line and two lines (Netflix); short-form pages are far shorter (the repository has 1 to 3 words and up to 7). Source disagreement: Netflix's pages are sentences, SOCIA's are bursts; the break rule matters most when a page holds more than three words.
- complements: caption-pages-mid-frame, reading-rate-budget. conflicts: caption-pages-mid-frame if pages are cut by count rather than phrase.
- mistakes: A page ending "the" or "a".
- evaluation: software: the last word of a page is not an article, conjunction or preposition, and no name is split (decidable with a word list).
- support: partially_executable (`caption_words_per_page` partial: set by style, not by phrase).
- sources: Netflix English Timed Text Style Guide, sections I.10 and II.13 (opened), last updated 2025-12-19. Evidence: moderate (one official delivery standard; BBC page would not load).

#### caption-emphasis-by-meaning (captions)
- This is a deepening of the existing `selective-word-emphasis`: add Netflix section I.9 as a source (italics only for "occasional emphasis that punctuation cannot convey", opened). Evidence: moderate. No new entry.

#### captions-verbatim-or-edited (captions)
- kind: creative_preference (contested).
- purpose: Decide whether the caption shows every spoken word or a tightened version.
- rationale: Deaf and hard-of-hearing advocates argue edits limit access; editing for speed helps reading rate. DCMP records the debate and does not settle it in the excerpt I could read.
- use when: Verbatim: any compliance or accessibility-led brand, legal, health, education. Edited: fast talk where reading rate cannot be met, if the meaning and tone are kept.
- avoid when: Edited captions that change what the speaker said.
- execution: Default verbatim; trim only fillers and false starts, never meaning.
- complements: reading-rate-budget. conflicts: sentence-whole-picture-over-voice if edit tightens speech and captions disagree.
- mistakes: Paraphrasing.
- evaluation: software: caption words equal heard words (decidable); human.
- support: partially_executable (`caption_word_edit` none).
- sources: DCMP Captioning Key excerpt (opened): verbatim versus edited is presented as a contested choice; the excerpt did not state DCMP's own position. Evidence: weak (positions not read). Marked contested.

#### design-for-sound-off (captions, platform)
- kind: platform_recommendation, with a disagreement.
- purpose: The video works for a viewer who has not turned sound on.
- rationale: Frame.io (2017) says many scroll with sound muted, so the opening needs striking visuals and fast cuts. Meta's Reels ad page says audio drives engagement and gives no captions advice. The two do not conflict but they are not the same claim.
- use when: Always, as a test: could the point be understood on mute?
- avoid when: A sound-first piece (a voice story, an ASMR food clip) where the opening sound is the hook (existing `sound-of-the-action`).
- execution: Captions or opening text carry the premise; the first picture carries the hook; sound adds.
- varies: Facebook feed more muted; Reels more sound-on (not measured in an opened source).
- complements: captions-present-in-sync-and-complete, hero-shot-first, question-hook. conflicts: sound-of-the-action only for sound-led hooks.
- mistakes: Treating the 2017 post as current platform data.
- evaluation: software: captions or opening text exist where speech exists (decidable); audiovisual: premise clear on mute (human).
- support: fully_executable for captions and opening text.
- sources: Frame.io Insider, "Prepping Horizontal, Square and Vertical Video for Social Media", Joe Hood, 2017-10-09 (updated 2023-12-19), https://blog.frame.io/2017/10/09/prepping-social-media-video/ (opened). Meta for Developers, Reels Ads, https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads, Creative Essentials (opened): audio drives engagement; no date shown. Evidence: weak (a 2017 practitioner post; current share of muted viewing not found).

### 2.4 composition

#### thirds-then-break-on-purpose (composition)
- kind: established_principle (the grid) with creative departures.
- purpose: Frame the subject for balance, and break the grid when centering or tension serves the shot.
- rationale: Subjects on the lines or intersections feel balanced; centre gives symmetry; off-edge placement creates unease; extreme close-ups fill the frame.
- use when: Choosing the crop of a shot or the position of a reframe.
- avoid when: Vertical frames where text and platform UI take the top and bottom; a centred subject is often right to keep the face clear of both.
- required: The shot's content; for vertical, the text and UI zones.
- execution: 1. Start with the grid. 2. Decide: balanced (thirds), symmetric (centre), tense (edge). 3. Check where text and captions will go.
- timing: none.
- varies: Talking head: eyes near the upper third line (common practice; not sourced here). Food: centred overhead.
- complements: text-clear-of-the-face, safe-zone-for-text. conflicts: none.
- mistakes: Centring a subject then putting captions across the face.
- evaluation: audiovisual (subject position needs frames); human.
- support: guidance_only (no reposition control in the map: needed `shot_reframe` x, y, scale; `punch_in` full covers scale only; `text_free_position` none).
- sources: StudioBinder, "What is the Rule of Thirds", Brent Dunham, 2024-06-04, https://www.studiobinder.com/blog/what-is-the-rule-of-thirds/ (opened): the rule and four listed cases for breaking it. Adobe photography guide (search-only): a small subject near centre can work. Evidence: moderate.
- gap: headroom and lead room pages 404; no opened source for numbers.

#### reframe-landscape-to-vertical-by-subject (composition)
- kind: platform_recommendation (practitioner).
- purpose: Make a horizontal clip work in 9:16 without losing the subject.
- rationale: Scaling 1080p footage to fill a vertical frame loses width; the subject must be repositioned and, if it moves, tracked.
- use when: Footage shot horizontally.
- avoid when: A wide scene whose meaning is its width (a room tour); shots with burned-in text that would be cropped.
- execution: 1. Scale the footage to fill 1080x1920 (about 178 to 180% from 1080p). 2. Reposition on x. 3. For a moving subject, keyframe position or scale (about 200%) and cut between the two halves. 4. Scale titles to the narrower frame; avoid or enlarge shots with cropped text.
- timing: none.
- varies: a UHD source has room to crop; 1080p does not.
- complements: punch-in-purpose. conflicts: none.
- mistakes: Centre crop that cuts the subject; upscaling soft footage.
- evaluation: audiovisual (subject in frame); software: scale and source resolution known (decidable: source pixels above crop need).
- support: partially_executable (`punch_in` for scale; no x position control found: `shot_reframe`).
- sources: Frame.io, Prepping Social Media Video (opened): 178 to 180% scale, reposition on x, keyframe about 200% for moving subjects. Evidence: weak (one 2017 practitioner post; the numbers apply to 1080p sources).

#### punch-in-purpose (composition, cinematography)
- kind: creative_preference.
- purpose: Decide whether a closer crop inside one take is justified, and for what.
- rationale: A punch-in has five legitimate jobs: emphasise a line, add variety to a long take, show a reaction, repair framing, or cover a cut. It has a cost (resolution) and a mistaken use (to hide that a take is boring).
- use when: One of the five can be stated. Emphasis on a key line; a long single-camera talking head that needs a rhythm; a jump cut where there is no second angle.
- avoid when: A real second angle exists (it hides a cut better); source resolution is too low; the zoom is on every sentence; the reason is distraction from weak content.
- required: A shot with enough pixels; a reason.
- execution: 1. Name the reason. 2. Zoom by a clear step (a push far enough to read as a decision, not a drift). 3. Cut at a natural break (sentence end or a breath). 4. Alternate wide and tight for variety. 5. Check face and caption zones in the tight frame.
- timing: a practitioner suggests about 0.25 s of zoom to 150% at a speaker change (search-only, forum, weak). No opened source gives numbers.
- parameters: scale, ease, timing.
- varies: Talking head, tutorial, interview: yes. Landscape B-roll: usually not.
- complements: punch-in-for-variety (repository candidate; this is the reason test), hard-cuts-by-default, ease-never-linear. conflicts: text-clear-of-the-face (zoom enlarges the face into the text zone); slow-push-or-hold on the same shot.
- mistakes: Zoom as a reflex; a punch that lands off the sentence; zoom that clips the forehead.
- evaluation: software: each punch-in has a recorded reason and falls on a sentence or beat boundary (decidable if reason is stored); audiovisual: face still clear of text and not clipped; human.
- support: fully_executable for the mechanics (`punch_in` full); the reason field does not exist.
- sources: Adobe, "Cuts in film" (opened): jump cuts condense time or create unease and should not be overused; cut on motion. Adobe Morph Cut page (403, search-only): a tool for smoothing jump cuts. Forum threads on punch-in as cover (search-only, weak). Frame.io social prep: a keyframed push on moving subjects (opened). Evidence: weak to moderate (practitioner practice; no opened source states the five jobs, which are my synthesis of the sourced parts).

#### one-focal-point-per-moment (composition)
- kind: established_principle (staging).
- purpose: The frame has one place to look at any moment; layers support it.
- rationale: Staging removes clutter and uses framing to direct attention.
- use when: Layering text, captions, a subject and graphics.
- avoid when: A deliberate collage.
- execution: Name the focal element; keep text clear of it; reduce competing layers.
- complements: text-clear-of-the-face, text-clear-of-captions, one-thing-moves-at-a-time. conflicts: none.
- evaluation: software: no overlap of text slot and caption slot (decidable); audiovisual for the face; human.
- support: partially_executable (`text_slot`, `caption_placement`, `layer_order` none apart from scene placement).
- sources: Adobe 12 Principles, "Staging" (opened). Evidence: moderate.

### 2.5 transitions

#### transition-chosen-for-meaning (transitions)
- kind: established_principle (what each signals); creative_preference (when to use).
- purpose: A non-cut transition says something; pick it for that meaning.
- rationale: A dissolve blends and suggests time or place passing; a fade to black closes an act; a wipe or iris is stylised and calls attention; a whip pan suggests a change of place; a jump cut calls attention to itself. Using one without that meaning confuses.
- use when: Marking a time jump, an ending, a change of place, a flashback, or a brand's recognisable style.
- avoid when: Over speech (dissolve-only-without-speech); between continuous actions; as filler between every shot.
- execution: 1. Say what this join means. 2. If "nothing", use a cut. 3. Keep a video to one or two transition types.
- timing: a dissolve typically 24 to 48 frames, about one to two seconds (StudioBinder), which is long for a 15 to 30 second reel; short-form uses much shorter. No opened source gives short-form figures.
- parameters: type, duration.
- varies: Luxury: slow dissolve/fade. Energetic: whip, flash (see flash-rate-limit). Meaning of the editor's lighter effects (tape, light leak, paper tear, motion blur): none found.
- complements: hard-cuts-by-default, dissolve-only-without-speech. conflicts: energetic-quick-cuts if every join is an effect.
- mistakes: A star-wipe feel on a serious brand; a fade to black midway ("audiences may think the story is over").
- evaluation: software: transition type per join, count per video (decidable); human: meaning fit.
- support: fully_executable (`transitions` full: cut, fade, zoom blur, whip, flash, tape, slide, light leak, paper tear, push in, motion blur).
- sources: StudioBinder, "Types of Editing Transitions in Film", Chris Heckmann, 2021-11-28 (opened). Adobe, "Cuts in film" (opened): each cut type has a narrative purpose. Evidence: moderate (two pages agree on meaning; neither addresses short-form or overuse; neither states the cut is the default, though Adobe calls the straight cut the foundation of continuity editing).
- also: add the two sources above to the existing `hard-cuts-by-default`; the claim "punctuation, a few per video" has no opened source and is not added.

#### match-cut-on-a-real-match (transitions)
- kind: creative_preference.
- purpose: Link two shots through a shared shape, movement or sound so the join feels intended and carries meaning.
- rationale: Match cuts connect different times, places or ideas; three types are graphic, match on action, and sound bridge.
- use when: Two real shots share shape, direction or sound (a pour then a coffee cup rim; a swing then a hit); a before and after with the same framing (matched-before-after).
- avoid when: The match is forced; footage was not shot to match.
- required: Two shots with a matching element and an editable overlap.
- execution: 1. Find the shared element. 2. Align it in the frame at the cut (position, scale). 3. Cut on the matching motion or sound.
- timing: none.
- varies: Works for product, food and fitness where actions repeat; rarely for talking heads.
- complements: cut-on-action, matched-before-after, cuts-land-on-musical-moments. conflicts: caption/text sitting where the match element is.
- mistakes: Cutting before the match lands.
- evaluation: audiovisual (frames); human.
- support: guidance_only (shot reorder exists; no frame matching: needed: `frame_similarity` analysis).
- sources: Adobe, "Cuts in film": match cut links shots through similar visuals, movement or composition (opened). StudioBinder transitions guide: three types (opened). Evidence: moderate. (StudioBinder and Adobe label the 2001 bone cut differently: search-only.)

#### smash-cut-needs-contrast-and-context (transitions)
- kind: creative_preference.
- purpose: A hard tonal jump for shock or comedy.
- use when: Strong contrast between the two shots; a setup before it.
- avoid when: The viewer lacks context; sensitive content.
- execution: Hold the first shot to its beat, cut hard, no transition effect, optional sound cut.
- complements: hard-cuts-by-default, anticipation-before-emphasis. conflicts: dissolve-only-without-speech (opposite).
- evaluation: human.
- support: fully_executable (a cut is a cut; the pairing of shots is the judgement).
- sources: Adobe, "Cuts in film": smash cuts work best when contrast is strong and context enough (opened). Evidence: moderate (one page).

### 2.6 timeline

#### j-cut-leads-the-next-shot (timeline)
- kind: established_principle.
- purpose: The next shot's sound starts before its picture, drawing the viewer forward.
- rationale: It builds intrigue and softens the join without an effect.
- use when: Opening a video with a sound that sets up the picture; moving from voice-over to a scene; urgency.
- avoid when: The sound would reveal the surprise too early.
- execution: 1. Place the next shot's audio so it overlaps the end of the previous shot. 2. Keep the overlap short. 3. Smooth the sound with a short audio fade.
- timing: none found.
- varies: Strong for talking heads over B-roll to save runtime (Frame.io).
- complements: l-cut-voice-carries-over, sound-of-the-action. conflicts: sentence-whole-picture-over-voice if the new shot's sound cuts across a sentence.
- evaluation: software: a shot's audio starts before its picture (decidable if audio offsets are stored); human.
- support: not_supported as named: the map has `l_cut` (full) and `action_sound` but no J-cut (needed: `j_cut`: a shot's sound starting before its picture).
- sources: Adobe, "J cuts vs L cuts", https://www.adobe.com/uk/creativecloud/video/discover/j-cut-and-l-cut.html (opened). Frame.io social prep: J and L cuts let dialogue continue over other visuals (opened). Evidence: strong (two agree).

#### l-cut-voice-carries-over (timeline)
- kind: established_principle.
- purpose: Previous shot's sound continues over the next picture, keeping continuity or showing a reaction.
- use when: A speaker continues over B-roll; a reaction shot; narration over a montage.
- avoid when: The voice needs its speaker's lips visible (sync).
- execution: Extend the next picture over the voice's tail; keep the voice level steady.
- complements: sentence-whole-picture-over-voice, broll-over-voice. conflicts: j-cut-leads-the-next-shot when both at one join.
- evaluation: software: a voice segment extends past the picture cut (decidable).
- support: fully_executable (`l_cut` full; `broll_over_voice` partial: B-roll is placed by themes and always muted).
- sources: Adobe J and L cut page (opened). Evidence: strong (as above).

#### anchor-overlays-to-their-shot (timeline)
- kind: established_principle (tool behaviour in professional editors).
- purpose: Text, B-roll and effects that belong to a shot move, trim and delete with it.
- rationale: Final Cut Pro's connected clips stay attached and synced when the primary clip moves, and lift key lets an editor override; Premiere has sync lock for the same job.
- use when: Any edit that moves, trims or removes a shot that has text or a layer on it.
- avoid when: A line meant to stay on the clock (a lower third that spans two shots).
- execution: Attach overlays to the shot or word that they explain; offer a "keep in place" override.
- complements: text-starts-and-ends-with-its-shot (repository candidate), change-one-element. conflicts: none.
- mistakes: Moving a shot leaves its text on the wrong picture.
- evaluation: software: every text line's start lies inside the shot it names (decidable); the anchor itself is the missing piece.
- support: not_supported (`text_follows_shot` none; needed: an `anchoredTo` field on text and B-roll).
- sources: Apple, "Connect clips in Final Cut Pro for Mac", https://support.apple.com/guide/final-cut-pro/connect-clips-ver7a77ef9e/mac (opened): connected clips stay attached and synced, use for titles and B-roll, hold the grave accent key to keep them in place. Premiere sync lock (search-only; helpx 403). Evidence: moderate (one opened official page, a second not opened).

#### trim-mode-by-intent (timeline)
- kind: established_principle (tool vocabulary).
- purpose: Choose whether a trim changes the total length (ripple) or only moves the join (rolling).
- rationale: Ripple closes gaps and shifts what follows; a rolling edit moves a cut between two clips and keeps the total.
- use when: Tightening a cut to a target length; moving a join onto a beat without changing the length.
- execution: Ripple to tighten; rolling to move a join; set the music-locked sections before rippling.
- complements: cuts-land-on-musical-moments, anchor-overlays-to-their-shot. conflicts: a music-locked cut when a ripple shifts all joins off the beat.
- evaluation: software: total duration before and after a trim (decidable).
- support: partially_executable (`cut_trim_reorder` full: trims and reorders; there is no stated ripple versus rolling distinction).
- sources: Adobe J and L cut page names the Ripple Edit and Rolling Edit tools in its steps (opened; definitions of the two are not stated on it). Definitions are search-only (Adobe Premiere help). Evidence: weak.

#### keep-the-way-back (timeline)
- kind: creative_preference (practice).
- purpose: Cut hard because earlier versions exist.
- rationale: Frame.io: keep numbered copies of each pass so cutting hard is safe.
- use when: Any AI or manual tightening pass.
- avoid when: none.
- support: unknown whether the editor keeps versions (not in the capability map).
- sources: Frame.io, "5 Essential Strategies to Cut the Fat" (opened). Evidence: weak.

### 2.7 fundamentals

#### cut-for-emotion-then-story-then-rhythm (fundamentals)
- kind: established_principle (a practitioner's priority list, not a law).
- purpose: Rank what a cut must serve when it cannot serve everything.
- rationale: Murch ranks six criteria: emotion, story, rhythm, eye-trace, the two-dimensional plane of the screen, then the three-dimensional space of the action; give up the lower before the higher. Weights in the book are explicitly rough.
- use when: Choosing between two cut points or deciding whether to break continuity.
- avoid when: A format whose point is spatial (a tutorial where the layout must be followed): story and space move up.
- execution: 1. Ask what the audience should feel at this moment. 2. Does the cut advance the story or message? 3. Does it land at a rhythmically right moment? 4. Where does the eye go next? 5. Do the lower criteria hold? If not, sacrifice the lowest first.
- timing: none.
- varies: Social, hook-led edits weight rhythm and story (the point lands fast) over eye-trace; tutorials weight space.
- complements: shot-needs-a-reason, cut-on-action. conflicts: none.
- evaluation: human. software: not checkable (emotion).
- support: guidance_only.
- sources: Walter Murch, In the Blink of an Eye (2nd edition, Silman-James Press, 2001), the section on the six criteria for a cut (the book not read in this session; chapter title not confirmed). Opened secondary: StudioBinder, "Murch's Rule of Six", Alyssa Maio, 2024-05-28 (order, emotion over 50%, not all six applied at once); PremiumBeat, "When and Where to Make the Cut", 2011-10-13 (emotion 51%, rhythm 10%; favour subjective over spatial). Evidence: strong for the list and order (book plus two secondaries), weak for the percentages (the author called them rough).

#### give-the-viewer-what-they-need-before-they-ask (fundamentals)
- kind: established_principle (Murch, via PremiumBeat).
- purpose: Cut to the next piece of information just as the viewer wants it.
- rationale: The cut then feels surprising yet self-evident.
- use when: Reaction shots, reveals, a result after a process.
- avoid when: Building suspense on purpose.
- evaluation: human. support: guidance_only.
- sources: PremiumBeat page (opened) paraphrasing Murch; book not read. Evidence: weak to moderate.

#### cut-on-the-thought (blink hypothesis) (fundamentals)
- kind: hypothesis.
- purpose: Use a speaker's blink or a change in attention as a cut cue.
- rationale: Murch observed an actor blinking at nearly every cut he made and concluded people often blink at a new thought; the PremiumBeat author reports students find "there really is something to it". Not tested for short-form.
- use when: Choosing the exact frame to leave a talking head.
- avoid when: Using it as a rule.
- evaluation: audiovisual (frames, blink detection). support: guidance_only.
- sources: PremiumBeat (opened). Evidence: weak (anecdote).

#### continuity-and-the-line (fundamentals)
- kind: established_principle (breakable).
- purpose: Keep the viewer oriented in space; break it only on purpose.
- rationale: With the camera on one side of the axis, each subject keeps the same left-right relation; a moving subject keeps its screen direction across a cut. Crossing the line disorients, which can be used.
- use when: Two or more angles of one action or conversation; a moving subject across cuts.
- avoid when: Single-angle talking heads; montages built on disorientation.
- execution: 1. Note the axis and each subject's screen direction. 2. Keep the next shot on the same side. 3. To cross the line, use a neutral shot, a cutaway, or a camera move that shows the cross.
- complements: cut-on-action, match-cut-on-a-real-match. conflicts: none.
- evaluation: audiovisual (needs camera side). support: guidance_only (needed: shot metadata `camera_side`, `screen_direction`).
- sources: StudioBinder, "The 180-Degree Rule", SC Lannom, 2025-03-05 (opened). Adobe, "Cuts in film": continuity editing techniques include match on action, eyeline matching and the 180-degree rule (opened). Evidence: strong (two agree).

#### leave-a-beat-after-the-key-line (fundamentals)
- kind: creative_preference.
- purpose: A short quiet beat after the key line gives it weight and lets a joke land.
- rationale: A TV editor says silences give meaning to what is said, a silent beat should last "until it feels wrong", and editors who cut silences first often have to restore them.
- use when: After the payoff line, a price, a reveal, a joke.
- avoid when: A 15-second hook-led reel where every frame is spoken for; high-energy montage (burst-then-hold style).
- execution: 1. After the key word, hold the picture a few frames longer. 2. Drop music slightly (music-ducks-under-speech context). 3. Cut when the beat starts to feel long.
- timing: none given.
- complements: anticipation-before-emphasis, ending-room-to-land (existing). conflicts: no-shot-drags, hook-inside-three-seconds if misapplied.
- evaluation: software: pause after a marked key line (decidable if key lines are marked); human.
- support: partially_executable (`cut_trim_reorder`; no marked-key-line field).
- sources: Frame.io, "How To Edit With Silence, From TV Editor Chris McCaleb", Yuri Baranovsky, 2017-05-08 (opened). Evidence: weak (one editor's practice; drama, not short-form).

#### tighten-until-too-fast-then-restore (fundamentals)
- kind: creative_preference.
- purpose: Find the pace by overshooting.
- rationale: Frame.io's list: cut as short as possible, trim to individual frames, remove filler, avoid repetition; keep cutting until slightly too fast, then restore the moments that help rhythm.
- complements: shot-needs-a-reason, no-shot-drags, fewer-segments-hold-longer (conflicts: calm-premium-long-shots when the brand style is slow).
- support: partially_executable.
- sources: Frame.io, "5 Essential Strategies to Cut the Fat and Tighten Your Edit" (opened). Evidence: weak to moderate. Extend existing `shot-needs-a-reason` and `no-shot-drags` with this source rather than adding.

## 3. Combinations

1. **Emphasis beat** (synthesis of sourced parts). Members: anticipation-before-emphasis (1, lead-in), ease-never-linear (2, the move), caption-motion-in-emphasis-out (3), leave-a-beat-after-the-key-line (4). Effective: one key word or reveal per video. Conflicts: with one-thing-moves-at-a-time if a zoom and a text pop also land; limit to one such beat per 5 to 10 s. Adapt: calm brands soften the lead-in and keep the beat.
2. **Talking head with variety** (synthesis). Members: punch-in-purpose (cuts between tight and wide at sentence ends), l-cut-voice-carries-over (B-roll over voice), captions-present-in-sync-and-complete, caption-line-breaks-by-phrase. Effective: single-camera speech, 20 to 60 s. Conflicts: punch-in and slow-push on one shot.
3. **Screen demo that explains** (synthesis). Members: callout-or-zoom-to-explain, demo-steps-held (existing), screen-demo-zoom-fade (existing), text-contrast-over-footage. Conflicts: callout and caption in the same region (text-clear-of-captions).
4. **Join with meaning** (synthesis). Members: match-cut-on-a-real-match or transition-chosen-for-meaning, plus j-cut-leads-the-next-shot as the sound bridge, and flash-rate-limit as a guard. Effective when footage was shot to match. Conflicts: dissolve-only-without-speech.
5. **Readable text stack**. Members: text-contrast-over-footage, reading-rate-budget, two-level-text-hierarchy, safe-zone-for-text (candidate), one-focal-point-per-moment. Cross-category (typography, composition, platform).
6. **Beat-locked cut** (cross). Members: cuts-land-on-musical-moments (candidate), trim-mode-by-intent (rolling to keep the beat), flash-rate-limit (tempo times flashes), speed-ramp-eased-not-stepped.

## 4. Curriculum chapter outline

- **Why animation principles apply to text and graphics.** Easing, anticipation, staging, timing and follow-through come from character animation (Johnston and Thomas, The Illusion of Life, 1981); only some carry to graphics (easing and staging do; squash and stretch rarely). An editor asks what a move is for, how it starts and stops, and what else is moving. Restraint is part of the craft. Sources: Adobe 12 Principles, Adobe motion graphics page.
- **Speed and scale as emphasis.** Speed ramps and punch-ins both say "look here"; both need a reason, smooth ends and enough resolution. They distract if used as habit. Sources: Adobe speed-ramp guide, Adobe cuts page, Frame.io social prep.
- **Explaining with motion.** Callouts, zooms and highlights reduce the viewer's search; hold long enough to read. Source: Adobe motion graphics page (weak).
- **Type on a phone.** Legibility has a contrast part (WCAG ratios as benchmark), a size part, a hold-time part (reading rate), and a place part (safe zones, away from faces and platform buttons). Sources: W3C 1.4.3, Netflix guide, Brysbaert, Meta developer page.
- **Captions as access and as design.** Captions for prerecorded media are required to be accurate, in sync and complete; short-form styling is a design layer on top. Line breaks follow phrase structure; verbatim versus edited is contested. Sources: W3C 1.2.2, Netflix guide, DCMP excerpt.
- **Composition in 9:16.** The grid is a starting point; vertical means text and platform UI claim the top and bottom, so the subject and the text have to share the middle. Reframing horizontal footage costs resolution. Sources: StudioBinder thirds page, Frame.io social prep, Meta developer page.
- **Transitions and meaning.** The straight cut is the foundation of continuity editing; every other transition adds meaning (time, ending, place, style) and should be chosen for it. Accessibility limits flashing. Sources: Adobe cuts page, StudioBinder transitions, W3C 2.3.1.
- **The timeline: sound, anchoring and trims.** Split edits (J and L) separate sound from picture to guide and connect; overlays should belong to a shot; ripple and rolling edits change length differently. Sources: Adobe J and L page, Apple connected clips, Frame.io.
- **Fundamentals: what a cut is for.** Murch's order (emotion, story, rhythm, eye-trace, plane, space), the idea of giving the viewer what they need just before they ask, continuity and the line, and the habit of cutting hard then restoring. Rules are broken on purpose. Sources: Murch book (title only), StudioBinder, PremiumBeat, Frame.io.

## 5. Gaps

Decisions I could not source from an opened professional source:
- Easing curve names, duration scales by distance and size (Material Design and Apple HIG pages would not load; try the Material GitHub docs or a Chrome-rendered fetch).
- Type pairing for video; legible minimum sizes for phone video; text line length for short on-screen text (not captions). Nothing opened.
- Headroom and lead room numbers (StudioBinder pages 404).
- Safe-zone margins for organic Reels and TikTok. Official: Meta says keep the bottom 35% clear (opened). Top 14% and sides 6% appear only on a search summary of Meta's Instagram Reels image ad specs (not opened). TikTok publishes templates not numbers (search-only). EBU R95 numbers (90% and 93%) are secondary and unopened (the PDF was unreadable; Wikipedia gives no numbers). The repository's own candidate `safe-zone-for-text` should cite Meta's 35% only after rechecking.
- BBC, FCC and DCMP numbers (reading rate, line length, placement): pages would not load or were excerpts.
- Match-cut and J/L-cut StudioBinder pages: 404; Adobe used instead.
- Transitions "punctuation, a few per video": no source; not added. Overuse of transitions: no opened source.
- Meaning of the editor's lighter transitions (tape, light leak, paper tear): none found.
- Murch's last two weights (5 and 4) and the book's chapter title: not opened.
- Sound-off share on current platforms: only a 2017 practitioner claim.
- Emotion (category) is not mine, but Murch's emotion criterion gives a source if the owner wants a first entry later.

Capabilities the editor lacks (backlog): `easing` parameter on motion; `j_cut`; `text_follows_shot` (anchor); `text_free_position` and `text_scale_rotation`; `text_background_per_line` (a single failing shot cannot get its own box); `caption_word_edit`; sentence-case captions (only upper or as spoken); sound-cue and speaker labels in captions; a graphic-overlay primitive for callouts; `shot_reframe` (x, y) for vertical reframing; ripple versus rolling distinction; per-move reason field; speed_ramp is unverified (read, not run); versions of a cut (unknown).

Contested or in tension:
- Netflix 42 characters across two lines for sentences versus SOCIA's 1 to 3 word caption pages (different media; the break rule only bites on longer pages).
- The existing 45 ms per character reading time (about 22 characters per second, my arithmetic) versus Netflix's 20 characters per second adult ceiling.
- Verbatim versus edited captions (DCMP calls it a debate).
- StudioBinder and Adobe label some match cuts differently (search-only).
- Frame.io's sound-off claim (2017) versus Meta's "audio drives engagement" on Reels.
- Capitals: DCMP prefers mixed case; many short-form styles use capitals.

## 6. Counts

animation 7 techniques (ease-never-linear, one-thing-moves-at-a-time, motion-has-a-job, anticipation-before-emphasis, kinetic-type-follows-the-speech, speed-ramp-eased-not-stepped, callout-or-zoom-to-explain) plus flash-rate-limit (shared with transitions) = 8; typography 4 (text-contrast-over-footage, two-level-text-hierarchy, mixed-case-for-sentences, reading-rate-budget); captions 5 new (captions-present-in-sync-and-complete, non-speech-sound-and-speakers, caption-line-breaks-by-phrase, captions-verbatim-or-edited, design-for-sound-off) and one source extension (selective-word-emphasis); composition 4 (thirds-then-break-on-purpose, reframe-landscape-to-vertical-by-subject, punch-in-purpose, one-focal-point-per-moment); transitions 3 (transition-chosen-for-meaning, match-cut-on-a-real-match, smash-cut-needs-contrast-and-context) plus source extension to hard-cuts-by-default; timeline 5 (j-cut-leads-the-next-shot, l-cut-voice-carries-over, anchor-overlays-to-their-shot, trim-mode-by-intent, keep-the-way-back); fundamentals 6 (cut-for-emotion-then-story-then-rhythm, give-the-viewer-what-they-need-before-they-ask, cut-on-the-thought, continuity-and-the-line, leave-a-beat-after-the-key-line, tighten-until-too-fast-then-restore; the last also extends shot-needs-a-reason and no-shot-drags). Total new entries: 35 (the flash entry counted once, under animation). Below the 6 to 12 a category target in typography, captions, transitions and composition because opened sources were thin there.

## 7. Source keys (all opened unless marked)

- Adobe 12 Principles: https://www.adobe.com/creativecloud/animation/discover/principles-of-animation.html (no date)
- Adobe motion graphics: https://www.adobe.com/in/creativecloud/roc/blog/design/what-is-motion-graphics.html (no date)
- Adobe speed ramps: https://www.adobe.com/creativecloud/video/hub/guides/premiere-pro-speed-ramp.html (no date)
- Adobe cuts: https://www.adobe.com/creativecloud/video/post-production/cuts-in-film.html (no date)
- Adobe J and L: https://www.adobe.com/uk/creativecloud/video/discover/j-cut-and-l-cut.html (no date)
- StudioBinder transitions (2021-11-28), 180 rule (2025-03-05), Murch (2024-05-28), thirds (2024-06-04)
- PremiumBeat Murch page: https://www.premiumbeat.com/blog/when-and-where-to-make-the-cut-inspired-by-walter-murchs-in-the-blink-of-an-eye/ (2011-10-13, updated 2012-04-23)
- Netflix English Timed Text Style Guide: https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-Timed-Text-Style-Guide (last change 2025-12-19)
- W3C WCAG 2.2 Understanding pages: captions-prerecorded, contrast-minimum, three-flashes-or-below-threshold (https://www.w3.org/WAI/WCAG22/Understanding/)
- DCMP Captioning Key: https://dcmp.org/learn/captioningkey (excerpt only)
- BPS Research Digest on Brysbaert 2019: https://www.bps.org.uk/research-digest/most-comprehensive-review-date-finds-average-persons-reading-speed-slower (2019-06-13)
- Meta for Developers, Reels Ads: https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads (no date)
- Apple, Connect clips in Final Cut Pro: https://support.apple.com/guide/final-cut-pro/connect-clips-ver7a77ef9e/mac (no date)
- Frame.io Insider: tighten-your-edit (2017-07-24, upd. 2018-06-29), prepping-social-media-video (2017-10-09, upd. 2023-12-19), edit-with-silence (2017-05-08, upd. 2023-12-19)
- Book, not read this session: Walter Murch, In the Blink of an Eye, 2nd ed., Silman-James Press, 2001. Johnston and Thomas, The Illusion of Life: Disney Animation, 1981 (named by Adobe's page).
- Search-only (not cited as sole support): Adobe Premiere time remapping and sync lock help pages; YouTube Help captions; Blackmagic forum punch-in thread; Adobe Morph Cut page.
