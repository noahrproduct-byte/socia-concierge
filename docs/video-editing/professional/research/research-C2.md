# Phase 4 research C2: typography, captions, composition, animation easing and duration (second pass)

Scout, 2026-12-07. Format: RESEARCH-FORMAT.md. Adds to `research-C.md`; nothing from it is repeated except where an entry is explicitly extended. Short-form vertical video for small businesses and creators.

## 0. How to read this file

- "Opened" = I fetched the page this session and it said what is recorded. "Search-only" = seen in a search summary, never used as sole support. Paraphrased; no quote over 15 words.
- Source keys are in section 7. Pages that did NOT load or were unreadable, so are NOT cited: BBC Subtitle Guidelines (bbc.github.io returns 404 at both addresses I tried; the bbc.co.uk pages are blocked from my fetcher; the BBC figures floating around are secondary summaries only), Meta Business Help safe-zone page (title only came back), Google's "universal safe zones for video on YouTube" PDF (opened, but the figures are image data I could not read), Google Fonts Knowledge (title only), Butterick font-combinations page (404), StudioBinder headroom page (404), Ofcom (403), FCC consumer guide (403), Material Design 3 site (JavaScript, empty body), Adobe Premiere help (403).
- Substitutes I did open: the FCC's rule text through Cornell Law (47 CFR 79.1), the Material Components Android docs (Google's own, with the Material 3 curve and duration tokens), Material 1 (m1.material.io, the older 2014 to 2018 system), IBM Carbon, Atlassian, Apple's HIG as markdown, Netflix's two guides.
- All motion duration and easing sources are about interfaces, not video. Applying them to text and graphics in a Reel is by analogy and is marked so. None of them states a value for short-form video. I did not derive any.
- Existing entry ids and capability names are from the first pass (`seed/techniques.ts`, `capabilities.ts` on ws-rules). The brief's candidates (`caption-motion-in-emphasis-out`, `punch-in-for-variety`, `text-clear-of-the-face`, `safe-zone-for-text`, `text-starts-and-ends-with-its-shot`, `one-take-per-line`, `native-text-voice`, etc.) are named only as complements.

## 1. Resolved questions (answers first)

1. **Reading rate for on-screen captions.** Two official delivery standards, measuring differently. Netflix: up to 20 characters per second for adults, 17 for children (I.14, II.17, guide last updated 2025-12-19). DCMP: a ceiling of 130 words per minute for lower-level, 140 middle, 160 upper-level educational media; every word counts, including speaker labels and sound cues; quoted speech and lyrics are exempt. The product's existing `text-time-to-read` is 45 ms per character, which is 22.2 characters per second (my arithmetic), about 11% above Netflix's adult ceiling. Neither standard speaks to 1 to 3 word caption pages; for those the minimum-duration rule (below) governs, not the rate. I did not convert characters per second to words per minute (that needs an assumed word length).
2. **Capitals or mixed case.** Sources agree on a split, not a winner. DCMP prefers mixed case and keeps capitals for shouting. Netflix sets dialogue in sentence case but sets forced narratives (its term for on-screen text) in capitals, switching to sentence case for long passages (II.10). Butterick: capitals are fine for short headings under one line, labels and small sizes, bad for paragraphs, and need added letterspacing. Reading of the three together: capitals for one-line labels and hits (with letterspacing), mixed case for anything sentence-length. The editor's `caption_case` is only upper or as spoken, so it can do this only for the whole caption track.
3. **Verbatim or edited.** Positions now opened. FCC (US broadcast rule): captions must match speech without paraphrase, except where time constraints require it. Netflix SDH: include as much original content as possible, truncate only when reading speed or sync requires, prefer deleting or condensing over rewording. DCMP: supports editing (simple: drop filler and redundancy; complex: shorten or reorder while keeping meaning), notes that deaf and hard-of-hearing advocacy groups favour verbatim, and offers borrowing 15 frames of time as an alternative to editing. Common ground: default to verbatim, cut by deletion, never change meaning. Still contested between advocates and educators.
4. **Minimum legible text size on a phone at arm's length.** No source gives one for video. Closest opened: Apple's HIG gives a default and a minimum for interface text on iOS (17 pt and 11 pt) and says to go larger for thin weights and to test legibility in context; that is app UI, not video. Netflix sets caption size by capacity: font large enough that 42 characters fit across the screen (I.7). FCC says only "legible". WCAG 1.4.4 sets no minimum size. So: no number for the product. Recorded as a gap, not derived.
5. **Type pairing and how many typefaces.** Only Adobe pages opened: Adobe Express type-tips says a maximum of three fonts is a good rule of thumb and wants contrast between heading and body; Adobe Express pairing guide says two or three, each given a role. The stricter "two maximum" claim was seen only in search results for a book I did not open. No video-specific source. Moderate at best.
6. **Line length and breaks.** Captions: 42 characters a line, two lines, bottom-heavy, break after punctuation and before conjunctions and prepositions (Netflix; first pass has this). Body text: Butterick 45 to 90 characters; WCAG 1.4.8 (Level AAA, web) no more than 80, not justified, line spacing at least 1.5 in paragraphs. Headlines: no source found for on-screen headline line length. Adobe Express type-tips gives line height 1.125 to 1.2 times the font size.
7. **Contrast and backing over moving footage.** First pass has WCAG 1.4.3 numbers. New: Adobe Express type-tips names text over a photo with no overlay as a common failure; FCC requires captions to be legible. No source gives a measurement method for video. Colour pairs: Adobe says avoid vibrating pairs (red on green, blue on orange) and lower saturation of coloured text.
8. **Caption placement against faces and interface.** FCC (47 CFR 79.1(j)(2)): must not block important visual content such as faces, featured text, graphics or credits; lines must not overlap; must not run off the screen edge. WCAG 1.2.2: must not obscure relevant information. Meta (Reels ads page, opened): keep the bottom 35% of a 9:16 creative free of text and key elements, nothing stated for the top. Practitioner pages (photographyicon.com, opened) say keep faces clear of caption and app-interface areas. No official top, side or organic-Reel numbers opened; third-party sites disagree (270 vs 220 px top, 250 vs 670 px bottom, search-only).
9. **Headroom and lead room.** Defined consistently (vertical space above the head; horizontal space in the direction of a look or move). Amounts are qualitative in every opened source; none gives a number or a 9:16 figure. Practitioner rule: eyes on the upper third line, headroom shrinks as the shot tightens, more lead room for faster or more turned subjects.
10. **Where the subject sits when text must share the frame.** Sources disagree mildly: TechSmith (2024) says centre yourself so you are not cut off when text is added; photographyicon and CSU Social (2023) put the eyes near the upper-third intersection. No opened source states the subject-text split numerically. Treated as a planning decision (name the text zone first), not a rule.

## 2. The decisions (coverage measure for this pass)

### typography (deepening)
1. Is the size and weight tested on the actual device and picture, not assumed?
2. Capitals or mixed, and what then happens to spacing?
3. How many typefaces, and what role does each have?
4. How do multi-line blocks align and space (leading, justification)?
5. Which colour pairs hold up, and how saturated?

### captions (deepening)
1. How long does each page stay up at minimum, and how closely does it follow the audio?
2. Do pages respect cuts?
3. Verbatim or edited: if edited, how?
4. Do captions ever block faces, featured text, edges?
5. Are auto-generated words checked for meaning flips?
6. How are numbers written?
7. (extended) Which non-speech sounds and speakers get a label?

### composition (deepening)
1. Where do the eyes sit and how much headroom (by shot size)?
2. How much lead room for a look or move?
3. When cropping loses the shot, pad or reframe?
4. How is the text zone planned before the subject is framed?
5. How do layers (foreground, midground, background, text) direct the eye?

### animation: easing and duration (the gap)
1. Which curve for an entrance, an exit, a move across the frame?
2. How long, by distance and size?
3. Exit shorter than entrance?
4. Which style tier (quiet or expressive) and how often?
5. What motion is risky enough to limit?

## 3. Techniques

### 3.1 animation: easing and duration

#### entrance-decelerates-exit-accelerates (animation)
- kind: established_principle (design-system consensus, interface origin); applying to text and graphics in video is by analogy.
- purpose: Pick the easing by what the element is doing: arriving, leaving, or moving across the frame.
- rationale: An arriving element should settle gently; a leaving one should get out of the way; one that stays visible should ease both ends. The same pattern appears in four independent systems.
- use when: Any text, sticker, graphic, lower third or zoom that enters, leaves or moves.
- avoid when: A deliberate hard stamp on a beat; a glitch or mechanical style (linear is listed by Material for "simple, non-stylized" motion).
- required: A moving element with start and end values.
- execution: 1. Entering: ease-out (decelerate). 2. Leaving for good: ease-in (accelerate). 3. Moving or scaling while staying visible: ease-in-out. 4. If it will come back soon, use the symmetric in-out curve for its exit instead (Carbon and Material 1 both say so).
- timing: curves, as published. Material Components Android docs (Material 3 tokens): standard cubic-bezier(0.2, 0, 0, 1); standard decelerate (0, 0, 0, 1) for entering; standard accelerate (0.3, 0, 1, 1) for exiting; emphasized decelerate (0.05, 0.7, 0.1, 1) and emphasized accelerate (0.3, 0, 0.8, 0.15). Material 1: standard (0.4, 0, 0.2, 1), deceleration (0, 0, 0.2, 1), acceleration (0.4, 0, 1, 1), sharp (0.4, 0, 0.6, 1). Carbon productive entrance (0, 0, 0.38, 0.9), exit (0.2, 0, 1, 0.9); expressive entrance (0, 0, 0.3, 1), exit (0.4, 0.14, 1, 1). Atlassian: ease-out for entering, ease-in for exiting, in-out for repositioning. These are interface values, not video values.
- parameters: curve name or four numbers, per move.
- varies: Calm and premium brands: softer, longer decelerate. Hype styles: sharp curves or a deliberate overshoot. Platform-independent.
- complements: ease-never-linear (pass 1), caption-motion-in-emphasis-out (candidate), exits-shorter-than-entrances, slow-push-or-hold (candidate). conflicts: none.
- mistakes: Ease-in on an arrival (it drifts in then stops dead); one curve for everything; copying UI values for a 15-frame text pop without looking.
- evaluation: software: each move records a curve and its role (entering, exiting, within) and they match (decidable only if the editor stores a curve: unknown). audiovisual: arrivals settle, exits do not linger. human: feel.
- support: guidance_only. Needed: an `easing` field on text motion, punch-in and push-in; the map has no curve field.
- sources: (a) Google, Material Components for Android, Motion docs, https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md (opened; table of interpolators and use). (b) Google, Material 1 "Duration and easing", https://m1.material.io/motion/duration-easing.html (opened; use by role). (c) IBM, Carbon "Motion overview", https://carbondesignsystem.com/elements/motion/overview/ (opened; entrance, exit, standard). (d) Atlassian, "Applying motion", https://atlassian.design/foundations/motion/applying-motion (opened; easing by direction). None shows a date. Evidence: strong for the pattern (four systems agree); weak for transfer to video (none speaks of video).
- note: replaces the "no numbers found" line in pass-1 `ease-never-linear`; add these four sources there.

#### duration-scales-with-distance-and-size (animation)
- kind: established_principle (interface); numbers are interface numbers.
- purpose: Make a move take as long as its size warrants, so big moves are not rushed and small ones do not drag.
- rationale: A small element crossing a short distance reads as slow if given a long duration; a large full-frame move reads as abrupt if short. Material, Carbon and Atlassian all scale by distance or area.
- use when: Setting the length of a text entrance, a push-in, a slide, a full-frame graphic.
- avoid when: A beat-locked stamp whose length is set by the music.
- required: The element's travel or area change.
- execution: 1. Classify the move: small (fade, small shift), medium (a line sliding in), large (full-frame). 2. Give small moves the short end, large moves the long end. 3. Keep related elements on matching durations (Carbon: related movements unified). 4. Check on the beat or sentence it serves.
- timing (interface sources, not video): Material 1: transitions typically about 300 ms on mobile, large full-screen ones up to about 375 ms, entering about 225 ms, leaving about 195 ms, over 400 ms may feel slow; larger screens longer. Material 3 (Android docs): token steps from 50 ms to 1000 ms; one rule, duration rises with area or traversal; the page's own tables are inconsistent (container transform listed at 300 ms in the component table, 450 ms in the token table; fade out 75 ms vs 50 ms), so use as a scale, not as a spec. Carbon: 70 ms (buttons), 110 (fades), 150 (small moves), 240 (expansions, toasts), 400 (large expansions), 700 (background dim). Atlassian: 100, 150, 200, 250, 400, 600 ms for tiers from quick exits to full-screen overlays. In animation generally, lighter things react faster and slower action needs more frames (Adobe 12 Principles, Timing).
- parameters: duration per move, size class.
- varies: Calm brands: toward the long end. Energetic and meme styles: short, often just a few frames. Interface sources assume an interactive viewer; a video viewer cannot wait, so the long end is rarely right.
- complements: entrance-decelerates-exit-accelerates, exits-shorter-than-entrances, text-time-to-read (existing: hold after arrival). conflicts: hook-inside-three-seconds if a long entrance delays the first line.
- mistakes: A slow fade on a one-word hit; one duration for every element; counting the entrance as part of the reading time.
- evaluation: software: duration stored per motion and within a scale (decidable if stored). audiovisual: motion reads as neither rushed nor slow. human.
- support: guidance_only. The map has no stored duration for text motion apart from caption motion timings, which are "chosen for SOCIA, not measured" (docs/editor/CAPTION_MOTION.md, per the brief). Needed: a `motionDuration` per text or graphic move.
- sources: Material 1 (opened), Material Android docs (opened), Carbon (opened), Atlassian (opened), Adobe 12 Principles "Timing" (opened). Evidence: moderate (consistent scaling rule, no video evidence, tables vary by source).
- contested: no two systems give the same millisecond values; treat the shape of the rule (bigger takes longer, exits are shorter) as established and the numbers as unfixed.

#### exits-shorter-than-entrances (animation)
- kind: established_principle (interface); creative_preference in video.
- purpose: Let a line or graphic leave faster than it arrived so the entrance gets the attention and the exit clears space.
- rationale: Entrances orient the viewer to new content; exits only confirm and clear. Atlassian gives the sharpest statement; Material 1 gives example numbers.
- use when: Text and graphics that animate in and out, particularly when another line follows.
- avoid when: The next line arrives at the same instant (a swap), where a matched crossfade is cleaner; an exit that is itself the joke.
- execution: 1. Set the entrance duration. 2. Set the exit shorter. 3. Use accelerate easing on the exit.
- timing: Atlassian: exits about 50 ms to 100 ms shorter than the matching entrance. Material 1: entering about 225 ms, leaving about 195 ms. Material 3 Android docs: fade in 150 ms, fade out 75 ms (the same page lists 50 ms elsewhere). Differences are 30 to 100 ms in UI; in video, with its frame grid, no source gives a figure.
- parameters: exit duration or ratio.
- varies: Quiet brands may invert it (a lingering fade is the look).
- complements: entrance-decelerates-exit-accelerates. conflicts: leave-a-beat-after-the-key-line (pass 1) if the exit removes the held beat.
- mistakes: A slow exit that overlaps the next entrance.
- evaluation: software: exit duration less than entrance duration for each text motion (decidable if stored).
- support: guidance_only (needs per-motion durations: see above).
- sources: Atlassian (opened); Material 1 (opened); Material Android docs (opened; page flagged inconsistent). Atlassian's component table has swapped column headers (noted by my extraction); I used only its stated principles. Evidence: moderate.

#### quiet-or-expressive-motion-tier (animation)
- kind: creative_preference.
- purpose: Choose, per video and per moment, whether motion is quiet (functional) or expressive (a show), and keep expressive motion rare.
- rationale: Carbon names the two tiers and says to reserve the expressive tier for occasional, important moments. Apple's HIG says motion should support the experience without overshadowing it. In a short video the equivalent is one memorable move, not a steady stream.
- use when: Deciding how every text, sticker and zoom behaves from the start; reviewing a cut that feels busy.
- avoid when: A brand whose identity is constant motion.
- execution: 1. Set the default tier (quiet: short, soft, near-invisible). 2. Pick the one or two moments for the expressive tier (hook, reveal, end card). 3. Everything else stays quiet.
- timing: Carbon states productive motion is "significantly faster" than expressive without a ratio. None found for video.
- parameters: tier per element.
- varies: Trust-led brands (health, legal, finance): quiet throughout. Creators and retail: more expressive moments.
- complements: motion-has-a-job, one-thing-moves-at-a-time (pass 1), two-text-moments-at-most (existing). conflicts: kinetic-type-follows-the-speech when every word is expressive.
- mistakes: Expressive on every line; the same bounce for hook and footnote.
- evaluation: software: count of expressive-tier motions per video (decidable if tier stored). human.
- support: guidance_only (a `motionTier` or equivalent does not exist; caption motion presets exist as `caption_style` but are not graded by tier).
- sources: Carbon (opened, Styles and Principles). Apple, HIG "Motion", https://developer.apple.com/design/human-interface-guidelines/motion (opened as markdown; change log last entry 2025-09-09): add motion purposefully; avoid gratuitous or excessive motion. Evidence: moderate (two official design-system sources, both for interfaces).

#### limit-large-and-sustained-motion (animation)
- kind: technical_requirement for accessibility (web standards), applied to video by the same hazard; creative_preference for the rest.
- purpose: Avoid motion that makes some viewers ill or that pulls attention away for too long.
- rationale: People with vestibular disorders can get dizziness, nausea and headaches from some motion. WCAG 2.3.3 names parallax, elements that move or scale into place, and (after errata) blur effects as risky; WCAG 2.2.2 treats moving content lasting over five seconds that cannot be stopped as a distraction. Apple warns against gratuitous motion, and for visionOS against sustained oscillation near 0.2 Hz. A viewer cannot turn video motion off, so the limit is the editor's.
- use when: Looping or continuous zooms, parallax, shake, constantly sliding backgrounds, spinning text.
- avoid when: Not a ban; a short, single, deliberate move is fine.
- execution: 1. Flag any motion running over 5 s continuously. 2. Prefer a single push, then hold. 3. Keep large, whole-frame motion short. 4. Pair with the flash limit (pass 1 `flash-rate-limit`).
- timing: five seconds (WCAG 2.2.2, web, reason: long enough to catch attention, short enough to wait out). The 0.2 Hz figure is visionOS-specific and is not evidence for flat video.
- parameters: motion run length, amplitude.
- varies: Audience with a health, wellbeing or accessibility focus: strict.
- complements: flash-rate-limit, slow-push-or-hold (candidate), motion-has-a-job. conflicts: sustained slow zooms over 5 s are a common premium style: a real tension; the standard is about interactive web content and has an "essential" exception.
- mistakes: Reading the web standard as a rule that bans a slow push; ignoring an endless background zoom.
- evaluation: software: motion segments (zoom or push) longer than 5 s (decidable if motion segments carry times). audiovisual: whole-frame motion amount.
- support: partially_executable (`punch_in`, `transitions` have times; no check; no continuous-motion list).
- sources: W3C, "Understanding SC 2.2.2 Pause, Stop, Hide", https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html (opened); W3C, "Understanding SC 2.3.3 Animation from Interactions", https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html (opened; Level AAA); Apple HIG "Motion" (opened). Evidence: strong that the hazards exist; weak that these thresholds apply to video.

### 3.2 typography

#### size-and-weight-tested-on-the-device (typography)
- kind: established_principle (the testing step); no numeric size is sourced.
- purpose: Text is big and heavy enough to read on a phone, confirmed in context rather than assumed.
- rationale: Apple's HIG says to follow platform minimums, to go larger for thin weights, and to test legibility in different contexts, fixing failures with bigger size, higher contrast or a legible face. Netflix fixes caption size by capacity (42 characters fit across the frame). The FCC rule requires only that the size support legibility.
- use when: Every text line, caption and end card.
- avoid when: none (the means vary).
- required: A rendered frame or the actual device.
- execution: 1. Render a frame at the delivery resolution. 2. View it at phone size at arm's length. 3. If any line is hard to read, raise size, weight or contrast before changing colours. 4. Choose a heavier weight for thin faces, or a larger size.
- timing: none. No minimum size for phone video found in any opened source. Apple's 11 pt iOS interface minimum is a UI figure and is not evidence for video text.
- parameters: size, weight, contrast device.
- varies: Older audiences and poor viewing conditions: larger. Decorative or script faces: larger and heavier.
- complements: text-contrast-over-footage (pass 1), two-level-text-hierarchy, caption_placement sizes. conflicts: none.
- mistakes: Judging legibility on a desktop monitor; a hairline script at caption size.
- evaluation: audiovisual (needs the frame); human. software: a size and weight are set within the editor's preset ranges (decidable, but the ranges themselves are not sourced).
- support: partially_executable (`text_preset` full, `caption_placement` sizes: three; `text_scale_rotation` none).
- sources: Apple, HIG "Typography", https://developer.apple.com/design/human-interface-guidelines/typography (opened as markdown; "Ensuring legibility"). Netflix English Timed Text Style Guide I.7 (opened). FCC rule via Cornell, 47 CFR 79.1(j)(2) (opened). Evidence: moderate for the practice; no measured size for video exists in my sources.

#### caps-for-short-text-with-letterspacing (typography, captions)
- kind: creative_preference grounded in an established principle.
- purpose: Use capitals for a short label or hit, mixed case for sentences, and space capitals out.
- rationale: Capitals give every word the same rectangular outline, which slows reading over a line or two; lowercase word shapes help recognition. Butterick says to space capitals and avoid them in paragraphs; Netflix keeps on-screen text in capitals but moves long passages to sentence case.
- use when: One-line labels, step numbers, price tags, brand tags, a one- or two-word hook.
- avoid when: Anything over about a line (the sources say "paragraph" or "long passage" without a number).
- execution: 1. Mark the text role (label vs sentence). 2. Capitals only for labels. 3. Add tracking to capital text. 4. Keep captions that carry full sentences in mixed case.
- timing: none.
- parameters: case, letterspacing.
- varies: Fitness and streetwear brands: capitals as brand voice; clinics and consultants: mixed. Per-role case is the point, and the editor only has one caption case.
- complements: mixed-case-for-sentences (pass 1: this is its counterpart), two-level-text-hierarchy. conflicts: caption styles built on capitals (the editor's heavy styles).
- mistakes: Capitals plus bold plus no tracking on a sentence.
- evaluation: software: case setting by role, and characters per capitalised line (decidable). human.
- support: partially_executable (`caption_case` partial, whole-track upper or as spoken; `text_look_per_purpose` none, so case per role cannot be set).
- sources: Butterick, Practical Typography, "All caps", https://practicaltypography.com/all-caps.html (opened; no date shown). Netflix English Timed Text Style Guide, Case, II.10 (opened). DCMP Captioning Key excerpt (opened). Evidence: strong (three independent sources agree, from print, subtitling and captioning).

#### one-or-two-typefaces-by-role (typography)
- kind: creative_preference (practitioner rule of thumb).
- purpose: Keep the text looking like one brand by limiting faces and giving each a job.
- rationale: Adobe: too many fonts look disorganised; give each a role (header, accent, body); the boldest face for headers, a simpler one for body; pick fonts with contrast between roles.
- use when: Choosing the font for text, captions and end card.
- avoid when: A brand with a deliberate multi-face identity.
- execution: 1. One typeface for captions and body lines. 2. At most one more for a hook or end card. 3. Count a logo's face in the total. 4. Keep one weight or style change per role.
- timing: none.
- parameters: faces, weights.
- varies: Adobe's "maximum of three" and "two or three" differ from each other; a stricter two-face limit was seen only in search results (not opened).
- complements: structured-font-matching (existing), clean-default-text (existing), two-level-text-hierarchy. conflicts: none.
- mistakes: A different face for every text type.
- evaluation: software: distinct faces used across text and captions (decidable). human: pairing taste.
- support: partially_executable (`font_video_wide` full: one face; `font_per_line` none, so a second face per line cannot be set).
- sources: Adobe Express, "Typography tips", https://adobe.com/express/learn/blog/typography-tips (opened; no date). Adobe Express, font-pairing guide, https://www.adobe.com/learn/express/web/font-pairing-guide (opened; no date). Evidence: weak to moderate (one publisher; two pages; no video-specific source; Google Fonts and Butterick pairing pages did not load).

#### open-leading-and-no-justification (typography)
- kind: established_principle for the web (WCAG 1.4.8 is Level AAA); creative_preference for video.
- purpose: Multi-line text is easy to track: lines not packed, not justified.
- rationale: Tight lines are hard for some people to follow; justified text creates uneven gaps; long lines make the eye lose its place.
- use when: Any text block of two or more lines, on a card, a caption page or a headline stack.
- avoid when: A tight display lockup where lines are a single shape by design (a poster-style headline).
- execution: 1. Left or centre align, not justified. 2. Set line height around 1.1 to 1.2 for display text or more for body. 3. Keep each line short (the editor's caption pages are 1 to 3 words; other text per `short-text-lines`).
- timing: WCAG 1.4.8: line width no more than 80 characters; line spacing at least 1.5 within paragraphs; text not justified. Adobe Express: line height 1.125 to 1.2 times the font size generally improves readability. Butterick: body measure 45 to 90 characters (print). The two spacing figures differ (1.5 vs about 1.2); one is an accessibility maximum-comfort target, the other a general design figure.
- parameters: line height, alignment, line length.
- varies: Display text tighter; reading text looser.
- complements: short-text-lines (existing: add these sources), caption-line-breaks-by-phrase (pass 1). conflicts: none.
- mistakes: Stacked lines touching; accidental justification.
- evaluation: software: line count and characters per line (decidable); audiovisual: leading as drawn.
- support: guidance_only for leading (no stored line height or alignment control in the map; presets fix it).
- sources: W3C, "Understanding SC 1.4.8 Visual Presentation", https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html (opened). Butterick, "Line length", https://practicaltypography.com/line-length.html (opened). Adobe Express typography tips (opened). Evidence: moderate (web and print, not video).

#### calm-colour-pairs (typography)
- kind: creative_preference (practitioner).
- purpose: Avoid text and background colour combinations that vibrate or tire the eye.
- rationale: Adobe lists vibrating pairs (red on green, blue on orange) as ones to avoid and advises lowering the saturation of coloured text for readability.
- use when: Brand accent text, price tags, highlighted caption words.
- avoid when: A brand whose palette is the pair; use a box or outline to separate then.
- execution: 1. Test the accent against a neutral backing. 2. If it vibrates, lower saturation or add a neutral outline or box. 3. Keep one accent per video.
- timing: none.
- parameters: hue, saturation, backing.
- varies: Brand accent (`brand_accent`) forces some pairs.
- complements: text-contrast-over-footage (pass 1), selective-word-emphasis (existing). conflicts: brand accent when the brand colour is itself a vibrating pair.
- mistakes: A saturated red highlight on a green picture.
- evaluation: audiovisual; human. software: not decidable beyond contrast ratio.
- support: partially_executable (`brand_accent` full, `caption_word_highlight` colour partial; no saturation control stated).
- sources: Adobe Express typography tips (opened, Contrast). Evidence: weak (one publisher, no video context).

#### text-contrast extension (typography)
- Add to pass-1 `text-contrast-over-footage`: Adobe Express type-tips names text over a photo with no overlay as a common failure (opened); FCC 47 CFR 79.1(j)(2) requires captions to be legible (opened via Cornell). No new entry. Evidence unchanged (strong for ratios, by analogy for video).

### 3.3 captions

#### caption-minimum-time-and-audio-alignment (captions)
- kind: platform_recommendation (delivery standard for programmes).
- purpose: A caption is on screen long enough to read and starts and ends with its audio.
- rationale: A page shorter than the eye needs is unread; a page that starts late or lingers after the speech misleads. Netflix sets a floor, an audio alignment rule and a gap between pages. The FCC requires captions to begin when speech begins, end about when it ends, and stay up long enough to be read.
- use when: Any caption page or word-timed text.
- avoid when: A style where words appear one at a time as an effect (word-level karaoke: the floor applies to the page, not each lit word).
- required: Word times from the audio.
- execution: 1. Start the page on the first frame of its audio (within 1 to 2 frames). 2. Give one- and two-word pages the minimum, extend longer ones where possible. 3. Where nothing follows, let it hold at least half a second after the audio ends. 4. Leave a short gap between consecutive pages.
- timing: Netflix subtitle timing guide (last updated 2025-07-04): at least 20 frames (the page writes this as 4/5 s; at 24 fps 20 frames is 5/6 s, my arithmetic: use frames), reserved for one- or two-word pages; in-time on the first frame of audio or within 1 to 2 frames; out-time ideally at least half a second after the audio ends if no page follows; at least 2 frames between pages; gaps of 3 to 11 frames at 24 fps closed to 2; gaps should be 2 frames or at least half a second. No maximum duration is stated on that page (a figure of 7 seconds appears in search summaries only).
- parameters: minimum page time, tail after speech, gap.
- varies: Rules are written for 24 fps programme subtitles. Short-form frame rates are 24 to 60; the 2-frame gap is the one rate-independent value in the standard.
- complements: reading-rate-budget (pass 1), caption-pages-respect-the-cut, captions-present-in-sync-and-complete (pass 1). conflicts: caption-pages-mid-frame (candidate) where 1-word bursts are shorter than the floor on purpose.
- mistakes: A single word that flashes for 6 frames; a page held through the next sentence.
- evaluation: software: page duration, start offset to word start, gap (all decidable from the caption list with word times).
- support: partially_executable (`caption_words_per_page`, `text_timing`; no check for the floor or gap).
- sources: Netflix Partner Help, Subtitle Timing Guidelines, https://partnerhelp.netflixstudios.com/hc/en-us/articles/360051554394-Timed-Text-Style-Guide-Subtitle-Timing-Guidelines (opened; updated 2025-07-04). FCC via Cornell, 47 CFR 79.1(j)(2) "Synchronicity" (opened). Evidence: strong (an official delivery standard plus a regulation; both written for programmes, not social).

#### caption-pages-respect-the-cut (captions)
- kind: platform_recommendation (delivery standard); applying to short-form is by analogy.
- purpose: A caption page does not straddle a cut unless the speech does, so the eye is not pulled to re-read when the picture changes.
- rationale: A cut makes viewers re-scan the frame; a caption that starts just after a cut or ends just before one flickers. Netflix snaps near-cut times to the cut and lets pages cross a cut only if the dialogue crosses it.
- use when: Any speech-captioned edit with cuts.
- avoid when: Word-by-word caption styles that deliberately cross cuts; a continuous-speech J or L cut (the page then must cross).
- execution: 1. If speech starts within half a second after a cut, start the page on the cut frame. 2. If a page would end within half a second before a cut, extend it to the cut (keeping a 2-frame gap to the next). 3. Cross a cut only when the dialogue crosses it. 4. If no page follows, end 2 frames before the cut.
- timing: half a second; 2 frames; a last-resort out-time up to 12 frames after a cut provided no lingering effect on playback (Netflix timing guide).
- parameters: snap window, tail.
- varies: Fast edits (a cut every second or two) make the rule hard; then group by sentence, not by cut.
- complements: caption-minimum-time-and-audio-alignment, sentence-whole-picture-over-voice (existing), cut-on-action. conflicts: energetic-quick-cuts (existing) where cuts come faster than the snap window.
- mistakes: A page that blinks out one frame before a cut.
- evaluation: software: caption times vs cut times (decidable: both in the edit decision list).
- support: partially_executable (caption times and shot times both stored; no snapping rule).
- sources: Netflix Subtitle Timing Guidelines, "Shot Change Rules" (opened). Evidence: moderate (one official standard; programme, not short-form).

#### edit-captions-by-deletion-not-rewording (captions)
- kind: creative_preference with a documented dispute (supersedes the weak `captions-verbatim-or-edited` evidence in pass 1).
- purpose: When captions must be shortened, delete rather than reword and keep the meaning.
- rationale: Three official positions converge on the method even where they differ on the default: FCC says no paraphrase except where time requires it; Netflix SDH says transcribe close to the audio and condense only when reading speed or sync demands, preferring reduction and deletion; DCMP supports editing (simple: filler and redundancy; complex: shorten or reorder with meaning kept) and notes that deaf and hard-of-hearing advocates favour verbatim.
- use when: Verbatim: access-led brands (health, education, public bodies) and any speech that is quoted or well known. Light editing: fast talk that exceeds the reading ceiling, filler words, false starts.
- avoid when: Editing that changes what the speaker said, or removes a name, number or key word.
- execution: 1. Start from the heard words. 2. Remove filler and repeats first. 3. Shorten only if the rate ceiling cannot be met. 4. Keep names, numbers, quoted lines. 5. Where DCMP's alternative fits, borrow a few frames of time before or after the audio instead of cutting words.
- timing: DCMP: 15 frames borrowed before or after the audio, "rarely noticed" per the page. Rate ceilings as in section 1.
- parameters: edit level (verbatim, filler only, condensed).
- varies: Compliance-sensitive brands: verbatim. Entertainment and hooks: lighter. Language learners and children: slower and edited.
- complements: reading-rate-budget, caption-minimum-time-and-audio-alignment. conflicts: native-text-voice (candidate) if the caption is rewritten as a text line.
- mistakes: Paraphrasing to sound punchier; dropping a number.
- evaluation: software: caption words equal heard words, or differ only by deletions of listed filler (decidable with word times). human: meaning preserved.
- support: partially_executable (`caption_word_edit` none: a caption cannot be edited, so only whole-style choices exist; needed: `caption_word_edit`).
- sources: FCC via Cornell, 47 CFR 79.1(j)(2) "Accuracy" (opened). Netflix English Timed Text Style Guide I.1 (opened). DCMP Captioning Key, "Presentation Rate", https://dcmp.org/learn/captioningkey/601 (opened; no date). Evidence: strong for the method (three official sources); the default is contested (stated above).

#### captions-never-block-faces-or-featured-text (captions, composition)
- kind: technical_requirement for US television (FCC) and web (WCAG); platform_recommendation here.
- purpose: Captions sit where they do not cover what the viewer needs to see.
- rationale: The FCC placement standard lists faces, featured text, graphics and credits as things captions must not block, and says lines must not overlap and must not run off the edge. WCAG says captions should not obscure relevant information.
- use when: Always, for each page, against the shot behind it.
- avoid when: A shot whose subject is the full frame and the captions must go somewhere: move the caption and, if no spot exists, reframe the shot.
- required: Shot frames or a face and text detector.
- execution: 1. For each page, check it clears faces, on-screen text and key graphics. 2. If it does not, move the caption slot for that page (not the whole track unless every page fails). 3. Check edges and platform interface zones (see the Meta 35% entry below).
- timing: none.
- parameters: slot, size.
- varies: Talking heads: captions go under the chin or in the upper frame; food and product reels: away from the product.
- complements: text-clear-of-the-face (candidate), text-clear-of-captions (existing), safe-zone-for-text (candidate), caption-pages-mid-frame (existing). conflicts: caption-pages-mid-frame when mid-frame is where the face is.
- mistakes: Captions across the mouth; captions over a price label.
- evaluation: audiovisual (needs frames); software: caption slot vs a face region if face boxes are stored.
- support: partially_executable (`caption_placement` top, middle, lower, bottom for the whole track; no per-page placement).
- sources: FCC rule via Cornell Law, https://www.law.cornell.edu/cfr/text/47/79.1, paragraph (j)(2), "Placement" (opened). W3C, SC 1.2.2 (opened). Meta for Developers, Reels Ads, https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads (opened; no date): keep the bottom 35% of a 9:16 creative free of text and key elements; nothing stated for the top; captions are not mentioned on that page. photographyicon.com, "Headroom" (opened; practitioner): keep the face clear of caption and app-interface areas. Evidence: strong for the rule's content; the 35% figure is for ads, not organic Reels.

#### check-auto-captions-for-meaning-flips (captions)
- kind: technical_requirement (quality) from W3C guidance.
- purpose: Machine-made words are checked, especially for errors that reverse meaning.
- rationale: W3C WAI says automatic captions are not enough unless confirmed fully accurate and that recognition errors can reverse meaning, such as dropping one word so the caption contradicts the audio. YouTube Help notes auto-sync and automatic captions are limited to the default language and not recommended for poor audio.
- use when: Any caption made from speech recognition, above all with negations, numbers, prices, names and medical, legal or safety wording.
- avoid when: none.
- execution: 1. Compare each caption with the heard words, starting with negations, numbers, units, prices, names. 2. Correct or flag. 3. Do not publish a caption the edit cannot back with its heard words.
- timing: none.
- parameters: confidence threshold, list of high-risk word classes.
- varies: Higher check for regulated or safety content.
- complements: captions-present-in-sync-and-complete (pass 1), edit-captions-by-deletion-not-rewording. conflicts: none.
- mistakes: Trusting the transcript because the rest looks right; fixing the look and missing the word.
- evaluation: software: high-risk words present in the transcript and the caption match (decidable if two transcripts exist, otherwise not); audiovisual: words vs audio.
- support: partially_executable (heard words exist; `caption_word_edit` none, so a failed check has no remedy).
- sources: W3C WAI, "Captions/Subtitles", https://www.w3.org/WAI/media/av/captions/ (opened; no date). YouTube Help, "Add subtitles and captions", https://support.google.com/youtube/answer/2734796 (opened; limited on review process). Evidence: strong (an accessibility body; the product's own recognition accuracy is unmeasured here).

#### numbers-consistent-in-captions (captions)
- kind: platform_recommendation (house style); creative_preference.
- purpose: Write numbers one way throughout so a caption does not mix styles.
- rationale: DCMP says experts do not agree on number rules, so choose a standard and be consistent. Netflix: spell out zero to ten, numerals from 11; numerals for ages and exact times; rules may bend for space, reading speed or consistency.
- use when: Prices, quantities, times, steps.
- avoid when: A price or stat is the hook: numerals even below 11 (Netflix lets the rule bend for space and consistency).
- execution: Pick the rule; apply it to captions and text lines alike; use numerals for prices and times.
- timing: none.
- parameters: spelling rule.
- varies: Retail and food: numerals for prices.
- complements: short-text-lines, edit-captions-by-deletion-not-rewording. conflicts: none.
- mistakes: "3 cups" in the caption and "three cups" in the text card.
- evaluation: software: a number style check across caption and text (decidable).
- support: guidance_only (no style rule exists).
- sources: DCMP Captioning Key, "Numbers" (excerpt opened at https://dcmp.org/learn/captioningkey); Netflix English guide I.11 (opened). Evidence: moderate.

#### non-speech-sound-and-speakers extension (captions)
- Add to pass-1 `non-speech-sound-and-speakers`: YouTube Help gives "[applause]" and "[thunder]" as examples of cues for manual captions; DCMP says sound effects are captioned when necessary for understanding or enjoyment and that identifying on-screen and off-screen speakers is vital; W3C captions page says deciding which sounds to include takes judgement; the WCAG captions page lists speaker identification and location. Evidence: strong (four sources agree).

### 3.4 composition

#### eyes-on-the-upper-third (composition)
- kind: established_principle (framing convention); numbers not in any opened source.
- purpose: Frame a person so the eyes sit near the upper third line and headroom shrinks naturally with tighter shots.
- rationale: Placing the eyes high-ish gives a natural look and leaves room below for hands and captions; too much headroom wastes space and shrinks the subject; none or a little creates tension.
- use when: Talking head, interview, product-in-hand, reaction.
- avoid when: A deliberately centred, symmetrical or confrontational frame; an extreme close-up (no headroom).
- required: A face in frame, source with spare pixels if the crop must move.
- execution: 1. Locate the eyes. 2. Move or crop so they sit on the upper third line. 3. Reduce headroom as the shot tightens: wide shot depends on the scene, medium close-up a thin band, close-up very little or none. 4. Keep the eye line at a similar height across cuts. 5. In close framing, cut into the hair or forehead decisively, not a sliver, and keep the chin.
- timing: none.
- parameters: eye line position, headroom.
- varies: Headroom is "a relative compositional choice" depending on shot size, lens, blocking and intent (howtofilmschool). Vertical frames: sources disagree. TechSmith (2024) says position yourself in the middle of the frame; CSU Social (2023) says let the eye fall near a top intersection; photographyicon says upper third, with more headroom for upward gaze. Contested; none speaks of platform interface.
- complements: thirds-then-break-on-purpose (pass 1), lead-room-follows-the-gaze, text-clear-of-the-face (candidate), plan-the-text-zone-first. conflicts: plan-the-text-zone-first when the caption zone sits where the eyes want to be.
- mistakes: A face dead centre with a large empty top; a forehead tangent touching the top edge.
- evaluation: audiovisual (needs face position); software: eye line position if a face box is stored.
- support: guidance_only (no `shot_reframe`; `punch_in` scales only).
- sources: photographyicon.com, "Headroom and Lead Room: Essential Framing Concepts", https://photographyicon.com/headroom/ (opened; no date). howtofilmschool.com, "Headroom", https://howtofilmschool.com/dictionary/headroom/ (opened). CSU Social, "Vertical Video and Using Composition Rules", Hannah Tran, 2023-02-21, https://social.colostate.edu/best-practices/vertical-video-and-using-composition-rules/ (opened). TechSmith, "How to Position Yourself in Vertical Videos Perfectly", 2024-09-27, https://www.techsmith.com/blog/position-vertical-video/ (opened). Evidence: moderate for definitions (two agree), weak for 9:16 specifics (practitioner pages that disagree).

#### lead-room-follows-the-gaze (composition)
- kind: established_principle.
- purpose: Leave room in the direction a subject looks or moves so they do not look cornered.
- rationale: Lead room (nose or looking room) is the horizontal space in front of a facing or moving subject. Too little makes a mover seem to have nowhere to go; removing it on purpose adds tension.
- use when: A subject in profile or three-quarter view; a mover crossing the frame; a reveal toward the subject's look.
- avoid when: A subject facing the camera needs none; a deliberately cramped frame.
- execution: 1. Note the gaze or movement direction. 2. Give more space ahead than behind. 3. More turn or more speed means more room. 4. When cropping to 9:16, check the room survives the narrower width.
- timing: none.
- parameters: space ahead vs behind.
- varies: A 9:16 frame has little width, so lead room competes with the subject size; no opened source quantifies it.
- complements: eyes-on-the-upper-third, continuity-and-the-line (pass 1), reframe-landscape-to-vertical-by-subject (pass 1). conflicts: none.
- mistakes: A mover touching the edge they walk toward; a speaker looking into the edge.
- evaluation: audiovisual; human.
- support: guidance_only (needs `shot_reframe` x and gaze data).
- sources: photographyicon.com (opened). howtofilmschool.com (opened: lead room and headroom solve different problems). Evidence: moderate (two independent practitioner pages agree; no official source).

#### plan-the-text-zone-first (composition, typography)
- kind: creative_preference (practitioner), with one official anchor (Meta's bottom 35%).
- purpose: Decide where text and captions will sit before choosing the crop, so the subject and the words do not fight for the same area.
- rationale: A vertical frame has a narrow width and platform interface over its lower part; top captions crowd headroom, mid-frame captions can cover faces unless negative space is planned (secondary summary, search-only). Meta says to keep the bottom 35% of 9:16 ad creative free of text and other key elements.
- use when: At the framing and reframing stage, before captions and text are placed.
- avoid when: A text-free video.
- execution: 1. Mark the zones the platform interface covers. 2. Mark the face region. 3. Put the caption where neither falls. 4. If the subject must sit in the zone, move the subject first (reposition or crop), then the caption. 5. Preview in the platform's own tools.
- timing: Meta: bottom 35% (an ad specification). Other numbers (top about 14 to 15%, sides 6%, bottom 25% or 672 px) appear in third-party summaries and conflict; I could not open any official source for them. Google's YouTube safe-zone PDF exists but its figures are image data I could not read.
- parameters: safe margins per platform, caption slot, subject anchor.
- varies: Meta ads, TikTok, YouTube Shorts and organic Reels each have their own interface; no official organic figure opened. TikTok's help text for ads says keep elements inside the safe zone but gives no numbers in what I could open (search summary).
- complements: safe-zone-for-text (candidate), text-clear-of-the-face (candidate), captions-never-block-faces-or-featured-text, eyes-on-the-upper-third. conflicts: eyes-on-the-upper-third when the face is where the caption would go.
- mistakes: Placing text then discovering the interface covers it; trusting a third-party overlay as official.
- evaluation: software: text slot vs zone (decidable if the zone is defined); audiovisual: face vs caption.
- support: partially_executable (`text_slot`, `caption_placement` slots; zone definitions in `lib/textPresets.ts` SAFE_INSETS_REF per the brief; no subject-aware placement).
- sources: Meta for Developers Reels Ads (opened; bottom 35%). TechSmith (opened: centre yourself so text can be added; keep text simple, centred). Adobe, "Vertical videos", https://www.adobe.com/creativecloud/video/discover/vertical-videos.html (opened; padding with bars leaves room for text). Evidence: moderate for the principle, strong only for the 35% figure and only for ads.
- check before use: the candidate `safe-zone-for-text` may cite the 35%; do not cite 14%, 6% or any pixel margin until opened from Meta.

#### fit-with-bars-when-the-crop-loses-the-shot (composition)
- kind: creative_preference (practitioner).
- purpose: When filling 9:16 would crop out the point of a wide shot, fit it with bars (or a fill) instead.
- rationale: Adobe's vertical-video guide says to avoid zooming too tight when shooting landscape footage that will be converted, to use Auto Reframe to follow a subject and fix by hand when it loses it, and to add black bars when cropping would cost quality; the bars leave room for text.
- use when: A room tour, a wide product spread, a screen recording, text burnt into the source.
- avoid when: A subject that fits in a centre crop; bars read as unfinished on some brands.
- execution: 1. Check what a fill crop loses. 2. If the loss is the point, fit the shot with bars or a fill and put captions in the bar area. 3. Otherwise reframe (see pass-1 reframe entry), tracking a moving subject.
- timing: none.
- parameters: fit mode, bar colour or fill.
- varies: Calm and premium brands often prefer a clean fit over a hard crop; retail often prefers fill.
- complements: reframe-landscape-to-vertical-by-subject (pass 1), plan-the-text-zone-first. conflicts: punch-in-purpose when the punch-in and the fit disagree on what is shown.
- mistakes: Bars with no purpose; text on the bar edge.
- evaluation: audiovisual; human. software: source aspect ratio and fit mode (decidable if stored).
- support: unknown whether the editor has a fit mode (not in the capability map I read); `punch_in` scales only. Needed: `shot_fit`.
- sources: Adobe vertical videos (opened; no date). Evidence: weak (one publisher, product tutorial).

#### layers-direct-the-eye (composition)
- kind: established_principle.
- purpose: Arrange foreground, midground and background so the eye lands on the subject, and treat text as one more layer.
- rationale: StudioBinder defines depth as layers and says arranging them directs where the viewer looks and makes a flat image feel three-dimensional. PremiumBeat: the sharpest layer tends to anchor attention; a heavily blurred background recedes; a two-layer shot is simpler and may feel inviting or dull; with all three layers sharp (deep focus) attention spreads.
- use when: Choosing a shot or a crop; deciding what to blur, shrink or darken behind text.
- avoid when: A flat graphic look is the brand.
- execution: 1. Name the focal layer. 2. Keep it the sharpest and most contrasted. 3. Let the background recede (blur, darker, calmer). 4. Put text where it does not fight the focal layer, and give it its own backing if the picture behind is busy.
- timing: none.
- parameters: blur, brightness of background, text backing.
- varies: Phone footage in portrait mode gives a shallow layer for free; product close-ups often have two layers.
- complements: one-focal-point-per-moment (pass 1), text-contrast-over-footage, plan-the-text-zone-first. conflicts: none.
- mistakes: A busy sharp background with text over it.
- evaluation: audiovisual (blur and contrast need frames); human.
- support: guidance_only (no layer or blur control; `layer_order` none apart from scene placement per pass 1).
- sources: StudioBinder, "Depth in film", https://www.studiobinder.com/camera-shots/composition/depth-in-film/ (opened; no date). PremiumBeat, "Mastering foreground, middleground and background in cinematography", https://www.premiumbeat.com/blog/mastering-foreground-middleground-background-in-cinematography/ (opened; published 2017-04-11). Evidence: moderate (two independent pages agree on the layering and the focus role).

#### composition extension (composition)
- Add to pass-1 `thirds-then-break-on-purpose`: CSU Social (opened) says vertical suits subjects taller than wide (people, food, towers, plants), is intimate with little side distraction, and that centring is fine for reflections, patterns, symmetry; StudioBinder thirds page (opened in pass 1) lists four reasons to break the rule. No new entry.

## 4. Combinations

1. **Sound-off caption stack** (synthesis of sourced parts). Members in order: check-auto-captions-for-meaning-flips (words true), edit-captions-by-deletion-not-rewording (if needed), caption-minimum-time-and-audio-alignment (times), caption-pages-respect-the-cut, reading-rate-budget (pass 1), captions-never-block-faces-or-featured-text. Effective on any speech video watched with sound off. Conflicts: caption-pages-mid-frame (candidate) with the page-time floor for 1-word bursts; word-level motion styles ignore the cut snap. Adapt: access-led brands go verbatim; hype reels shorten pages, keep the floor.
2. **Subject and text share the frame** (synthesis). Members: plan-the-text-zone-first (1), eyes-on-the-upper-third (2), lead-room-follows-the-gaze (3), captions-never-block-faces-or-featured-text (4), layers-direct-the-eye (5), text-contrast-over-footage (pass 1). Conflict: eyes on the upper third and a top caption zone; resolve by moving the caption, not the face. Adapt: talking head uses a lower or upper slot; product reels place text away from the product.
3. **Motion that settles** (synthesis). Members: quiet-or-expressive-motion-tier (set the tier), entrance-decelerates-exit-accelerates (curve), duration-scales-with-distance-and-size (length), exits-shorter-than-entrances, limit-large-and-sustained-motion (guard), one-thing-moves-at-a-time (pass 1). Conflict: slow sustained pushes with the 5 s guard. Adapt: calm brands use quiet tier throughout; one expressive beat at the hook.
4. **Legible type kit** (synthesis). Members: size-and-weight-tested-on-the-device, caps-for-short-text-with-letterspacing, one-or-two-typefaces-by-role, open-leading-and-no-justification, calm-colour-pairs, text-contrast-over-footage (pass 1). Conflict: capital-only caption styles with the case entry.

## 5. Curriculum chapter outline (additions)

- **Reading, not just seeing: how long text stays up.** An editor treats caption and text time as a budget: there is a floor (a page must be up long enough to register), a ceiling (reading rate), and an alignment rule (start with the audio, respect the cut). Two official standards state the ceiling differently (characters per second; words per minute) and neither covers 1 to 3 word pages. Sources: Netflix style and timing guides, DCMP Presentation Rate, FCC 47 CFR 79.1.
- **Captions: accuracy, editing and placement.** The access standards (accuracy, synchronicity, completeness, placement) come from regulation and are the baseline before design. Auto-captions need checking for meaning flips; edits delete rather than reword; captions never cover faces or featured text. Sources: FCC, W3C WAI, DCMP, Netflix.
- **Choosing type for a phone.** There is no sourced minimum size for video text; the editor's practice is to test on the device, use heavier weights for thin faces, keep capitals for short labels with spacing, and give each typeface a role. Sources: Apple HIG, Butterick, Adobe Express.
- **Framing for a text-sharing frame.** Headroom and lead room are relative choices that change with shot size and gaze; in 9:16 the platform interface and the caption zone compete with them, so plan the text zone first and only then the crop. Layers decide where the eye goes. Sources: photographyicon, howtofilmschool, StudioBinder, PremiumBeat, Meta.
- **Motion: curve, length, restraint.** Entrances decelerate, exits accelerate, bigger moves take longer, exits are shorter than entrances, and expressive motion is rationed. The numbers in the design systems are interface numbers; short-form video has none of its own in the sources opened. Safety limits come from WCAG. Sources: Material, Carbon, Atlassian, Apple HIG, Adobe 12 Principles, W3C.

## 6. Gaps

Unsourced decisions and numbers:
- Minimum legible text size on a phone for video: none in any opened source. Apple's 11 pt is UI; Netflix's 42-characters-across rule is for landscape programmes.
- Official safe-zone numbers for organic Reels, TikTok and Shorts; only Meta's bottom 35% (ads) opened. Meta's Business Help safe-zone page (title only) and Google's YouTube PDF (image) could not be read; TikTok official numbers not found.
- BBC Subtitle Guidelines (not opened); BBC 160 to 180 wpm remains secondary.
- Headroom or lead room amounts in 9:16: none. Practitioner guidance disagrees on where the face sits.
- Typeface pairing in video; Google Fonts and Butterick pairing pages did not load; Adobe Express is the only opened source on font count and it gives "two or three".
- Easing and duration for video text: all values are interface values.
- Netflix's 7-second maximum caption duration: search-only, not opened.
- Dissolve and effect durations for short-form: still none.
- Murch's last two weights (pass 1 gap) not touched here.

Contested between sources:
- Reading ceiling: Netflix 20 cps vs DCMP 130 to 160 wpm vs the product's 22.2 cps (arithmetic).
- Netflix minimum duration is written "20 frames (or 4/5 sec)"; 20 frames at 24 fps is 5/6 s. Use frames.
- Verbatim vs edited: advocacy groups vs educators (DCMP); method converges.
- Capitals: Netflix capitalises on-screen text while DCMP and Butterick prefer mixed for sentences.
- Face position in vertical: centred (TechSmith) vs upper third (CSU, photographyicon).
- Fonts count: two (not opened) vs two or three vs three (Adobe).
- Duration tables: Material 3 Android docs conflicts with itself (300 vs 450 ms; 75 vs 50 ms); Atlassian's component table headers look swapped; Material 1 is the older system.
- Sustained slow pushes vs the 5 s motion guard (web standard).

Capabilities the editor lacks (backlog, new in this pass):
- `easing` and `motionDuration` fields on text, punch-in and push-in; a `motionTier`.
- Per-page caption placement; `caption_word_edit`; a per-role case; sentence case caption option.
- A floor and gap check on caption pages; cut-snapping for caption pages.
- `font_per_line`; leading and alignment fields; `text_background_per_line` (pass 1).
- `shot_reframe` x, y and a `shot_fit` mode; a face box to test caption and text clearance.
- Layer and blur control (`layer_order`).

## 7. Source keys (all opened this session unless marked)

- Netflix English Timed Text Style Guide, https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-Timed-Text-Style-Guide (last updated 2025-12-19).
- Netflix Subtitle Timing Guidelines, https://partnerhelp.netflixstudios.com/hc/en-us/articles/360051554394-Timed-Text-Style-Guide-Subtitle-Timing-Guidelines (updated 2025-07-04).
- DCMP Captioning Key, https://dcmp.org/learn/captioningkey and /601 (Presentation Rate); no date; footer 2026. /605 opened: research summary, no appearance guidance.
- FCC caption quality rule via Cornell LII, https://www.law.cornell.edu/cfr/text/47/79.1.
- W3C WAI, "Captions/Subtitles", https://www.w3.org/WAI/media/av/captions/ ; WCAG 2.2 Understanding: captions-prerecorded, visual-presentation (1.4.8), resize-text (1.4.4), pause-stop-hide (2.2.2), animation-from-interactions (2.3.3), non-text-contrast, images-of-text (https://www.w3.org/WAI/WCAG22/Understanding/).
- YouTube Help, https://support.google.com/youtube/answer/2734796 (limited use; no dates shown).
- Apple HIG, Typography and Motion (markdown copies), https://developer.apple.com/design/human-interface-guidelines/typography.md and /motion.md (Motion change log last entry 2025-09-09).
- Material: Android docs https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md ; Material 1 https://m1.material.io/motion/duration-easing.html.
- IBM Carbon, https://carbondesignsystem.com/elements/motion/overview/ ; Atlassian, https://atlassian.design/foundations/motion/applying-motion.
- Adobe 12 Principles (re-opened), Adobe Express typography tips and font-pairing guide, Adobe vertical videos (URLs above).
- Butterick, Practical Typography: all-caps, line-length (https://practicaltypography.com/).
- photographyicon.com headroom; howtofilmschool.com headroom; CSU Social (2023-02-21); TechSmith (2024-09-27); StudioBinder depth in film; PremiumBeat foreground/middleground/background (2017-04-11); StudioBinder rule of thirds (re-opened).
- Meta for Developers, Reels Ads (re-opened).
- Books (not read): Johnston and Thomas, The Illusion of Life: Disney Animation (1981), named by Adobe's page.
- Not opened or unreadable: BBC guidelines; Meta Business Help safe zone; Google YouTube safe-zone PDF (image data); Ofcom; FCC consumer guide; Google Fonts Knowledge; Butterick font-combinations; StudioBinder headroom; Material 3 site; TikTok official safe-zone figures.
- Search-only (never sole support): Netflix 7 s maximum, BBC speeds, third-party pixel margins, Packt two-typeface rule, vertical-video depth-movement advice.

## 8. Counts

animation (easing and duration) 5 new: entrance-decelerates-exit-accelerates, duration-scales-with-distance-and-size, exits-shorter-than-entrances, quiet-or-expressive-motion-tier, limit-large-and-sustained-motion. typography 5 new: size-and-weight-tested-on-the-device, caps-for-short-text-with-letterspacing, one-or-two-typefaces-by-role, open-leading-and-no-justification, calm-colour-pairs (plus a source extension to text-contrast-over-footage). captions 6 new: caption-minimum-time-and-audio-alignment, caption-pages-respect-the-cut, edit-captions-by-deletion-not-rewording, captions-never-block-faces-or-featured-text, check-auto-captions-for-meaning-flips, numbers-consistent-in-captions (plus a source extension to non-speech-sound-and-speakers). composition 5 new: eyes-on-the-upper-third, lead-room-follows-the-gaze, plan-the-text-zone-first, fit-with-bars-when-the-crop-loses-the-shot, layers-direct-the-eye (plus an extension to thirds-then-break-on-purpose). Total 21 new, 3 source extensions.

## 9. Summary (five lines)

1. Resolved with sources: caption reading rate (Netflix 20 cps, DCMP 130 to 160 wpm; product 22.2 cps by arithmetic), case split (caps for short labels with spacing, mixed for sentences), verbatim vs edited (delete, do not reword; default contested), caption placement (FCC: never block faces or featured text).
2. Not resolvable from opened sources: minimum phone text size for video, safe-zone numbers beyond Meta's bottom 35% for ads, BBC figures, headroom amounts in 9:16, video-specific easing or duration values.
3. Motion: four design systems agree on the pattern (entrances decelerate, exits accelerate, bigger moves take longer, exits shorter, expressive rare); their numbers are interface numbers and disagree.
4. Biggest capability gaps: per-page caption placement, `caption_word_edit`, per-role case, easing and duration fields, `shot_reframe`/`shot_fit`, a face box for clearance checks.
5. Two internal conflicts to flag: the product's 45 ms per character is above Netflix's ceiling, and Netflix's "20 frames (4/5 s)" is arithmetically 5/6 s.
