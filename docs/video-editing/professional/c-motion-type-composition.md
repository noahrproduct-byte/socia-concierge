This chapter is internal documentation only. No prompt loads it, and nothing in it reaches a cut.
The library entries it names are staged (`reach: "staged"` in `lib/editingKnowledge/seed/research/c.ts`): in the library, not released to cuts.

# Motion, type and composition: what a professional editor decides

Phase 4, research workstream C. Built from `docs/plans/phase-4-research/research-C.md` (first pass) and
`research-C2.md` (second pass). Where the two passes differ, the second wins, and this chapter says so. Software checks
for the lines a cut's data can settle are in `lib/editingKnowledge/research/checks-c.ts`.

How to read the "today" lines: the editor's ability is read from the capability map (`lib/editingKnowledge/capabilities.ts`).
"Can do" means the capabilities it needs are there; "in part" means some are partial or missing; "guidance only" means no
editor control is involved and the judgement stays with the model or the person.

## 1. Animation and motion graphics

### The decisions

1. Is a move needed at all, and what is it for?
2. How does it start and stop (its curve)?
3. How long does it take, given its size?
4. Does it need a lead-in or a settle?
5. What else is moving at the same moment?
6. Is the text still readable while and after it moves?
7. When does the footage itself change speed, and how smoothly?
8. How is a detail explained (a zoom, a highlight, a callout)?
9. Could the motion harm someone (flashing, large or sustained motion)?
10. Does kinetic type help the delivery or get in its way?

### The concepts

Motion is the strongest signal for the eye, so an editor spends it carefully. Each move should have a job: pointing at
something, showing a change, or leading to what comes next. A move with no job teaches the viewer to ignore motion, and
then the moves that matter stop working. This is why restraint belongs to the craft and is not a lack of ambition.

Character animation gave editors a few principles that carry over to text and graphics. Easing is the clearest: real
things speed up and slow down, so a move at one constant speed looks mechanical. The second pass found four interface
design systems that agree on which curve fits which job: something arriving decelerates into place, something leaving
for good accelerates away, and something that moves while staying on screen eases at both ends. The same systems agree
that bigger moves take longer and that an exit can be shorter than an entrance. Their millisecond values are for
interfaces, they disagree with each other, and none of them speaks about video, so the shape of the rule is what an
editor takes, not the numbers.

Staging is the other principle that carries over. When a caption animates, a zoom lands and a sticker pops on the same
beat, the eye has nowhere to land first. One main mover at a time, with entrances staggered, keeps the hierarchy clear.
A design system names two tiers of motion, quiet and expressive, and keeps the expressive tier for rare moments. In a
short video that translates to one memorable move, at the hook or the reveal, and quiet motion everywhere else.

A short lead-in (a held frame, a slight scale-down, a dip in sound) makes an emphasised moment hit harder, and a settle
afterwards lets it land. Used on every word, it stops meaning anything. Kinetic type that arrives with the spoken word
can reinforce a punchy line or a list; on dense speech it becomes noise.

Speed ramps and punch-ins both say "look here". A ramp eases into and out of the speed change; a stepped change reads
as a glitch. Ramping a shot with speech breaks pitch and sync.

Some motion can hurt. More than three flashes in any second can trigger seizures in some people; large whole-frame
motion and parallax can cause dizziness and nausea for people with vestibular disorders; moving content longer than
five seconds that cannot be stopped is a distraction on the web. A viewer cannot switch a video's motion off, so these
limits fall to the editor. A sustained slow push is a common premium look, which is a real tension with the five-second
guidance; the brand settles it.

### Technique ids

`ease-never-linear`, `entrance-decelerates-exit-accelerates`, `duration-scales-with-distance-and-size`,
`exits-shorter-than-entrances`, `quiet-or-expressive-motion-tier`, `one-thing-moves-at-a-time`, `motion-has-a-job`,
`anticipation-before-emphasis`, `kinetic-type-follows-the-speech`, `speed-ramp-eased-not-stepped`,
`callout-or-zoom-to-explain`, `limit-large-and-sustained-motion`, `flash-rate-limit`. Combinations: `motion-that-settles`,
`screen-demo-that-explains`.

### What the editor can do today

- Can do, in part: punch-ins, speed changes from 0.25x to 2x with a ramp in and out (the ramp is read in code and not
  yet run), flash and other transitions, caption motion styles, word highlighting.
- Not in the capability map although the cut stores it: the slow zoom on a shot keeps an easing (`inOut`, `linear` or
  `out`) and a shake amount. The software check for `ease-never-linear` and `limit-large-and-sustained-motion` reads
  them, but no support is claimed until the map lists them.
- Missing: an easing curve and a duration on text and graphic motion, a motion tier, a graphic overlay for callouts, a
  hold or offset per moment, a brightness analysis for flashes in the footage itself.

### Contested or unsourced

- Durations: Material 1, Material 3 (whose own tables disagree), Carbon and Atlassian give different values. Recorded,
  not chosen.
- No source gives an easing or a duration for video, or a length for a lead-in.
- The five-second guidance is for web content and has an exception for what is essential.

## 2. Transitions

### The decisions

1. A cut, or something else?
2. If something else, what does the join mean?
3. For a match cut, is there a real match to join on?
4. For a smash cut, is the contrast strong and the setup there?
5. Does the transition stay clear of speech?
6. Does any flashing stay under the limit?
7. Do the transitions form one language across the video?

### The concepts

The straight cut is the foundation of continuity editing. Every other transition adds meaning: a dissolve suggests time
or place passing, a fade to black closes something, a whip suggests a change of place, a wipe is stylised. An editor
picks a transition for what it says, and if the join says nothing, it is a cut. Keeping a video to one or two kinds of
transition makes them read as a language rather than a menu. A fade to black in the middle can make the viewer think the
story is over.

A match cut joins two shots through a shape, a movement or a sound they really share, lined up in the frame at the cut.
A forced match draws attention to itself. A smash cut gets its force from contrast, and it lands only if the viewer has
the setup to read it.

### Technique ids

`transition-chosen-for-meaning`, `match-cut-on-a-real-match`, `smash-cut-needs-contrast-and-context`,
`flash-rate-limit` (filed under animation). Existing: `hard-cuts-by-default`, `dissolve-only-without-speech`.
Combination: `join-with-meaning`.

### What the editor can do today

- Can do: every join kind the editor offers (cut, fade, zoom blur, whip, flash, tape, slide, light leak, paper tear,
  push in, motion blur), and hard smash cuts.
- Missing: any way to find or line up a real match between two frames.

### Contested or unsourced

- No opened source with a recorded address gives dissolve lengths, short-form transition durations, or meanings for the
  editor's lighter effects (tape, light leak, paper tear, motion blur).
- "A few transitions a video, as punctuation" has no source and is not recorded.

## 3. Timeline

### The decisions

1. Where do sound and picture change (a J-cut, an L-cut, a hard split)?
2. Which items belong to a shot and which to the clock?
3. Does a trim change the length or only move a join?
4. What sits over what?
5. What stays in sync when a shot moves?
6. How is a hard cut made safe (versions)?

### The concepts

A split edit separates sound from picture. In a J-cut the next shot's sound starts first and pulls the viewer forward;
in an L-cut the last shot's sound carries over the next picture. Both soften a join without an effect.

Overlays that explain a shot belong to it. Professional editors attach titles and B-roll to their clip, so moving the
clip moves them too, with an override for a line meant to stay on the clock. Without that, every reorder risks leaving
text on the wrong picture.

Cutting hard is easier when the way back is kept: a numbered version before each tightening pass removes the fear of
losing a good moment.

### Technique ids

`j-cut-leads-the-next-shot`, `anchor-overlays-to-their-shot`, `keep-the-way-back`. Existing:
`text-starts-and-ends-with-its-shot`, `sentence-whole-picture-over-voice`.

### What the editor can do today

- Can do: the L-cut (a shot's voice carrying over the next shot).
- Missing: the J-cut, text and B-roll anchored to a shot, and (unknown) versions of a cut.

### Contested or unsourced

- Ripple and rolling edits: the opened page only names the tools, so no entry is written.
- The L-cut has the same id in research B (`l-cut-voice-carries-over`), so it is left to that workstream.

## 4. Fundamentals

### The decisions

1. What does this cut serve first?
2. Does the viewer get the next piece just before they ask for it?
3. Is continuity kept (screen direction, the line)?
4. Is every shot and second needed?
5. Where does a held beat or silence belong?
6. When is a rule broken on purpose?
7. How is a cut tested?

### The concepts

Murch ranks what a cut must serve: emotion, then story, then rhythm, then where the eye goes, then the flat plane of
the screen, then the space of the action. When a cut cannot serve all of them, the lower ones are given up first. An
opened page gives his weights for emotion (51%) and rhythm (10%) and notes he called them rough; no other weight is
recorded here. For hook-led social video, rhythm and story usually carry more than eye-trace; a tutorial whose layout
must be followed moves space up.

A good cut arrives as the viewer forms the question it answers, so it feels both surprising and obvious. Murch also
noticed actors blinking at nearly every cut he chose, and wondered whether a blink marks a new thought. That is an
anecdote, recorded as a hypothesis.

Continuity keeps the viewer oriented: with the camera on one side of the axis of action, every subject keeps its
left-right place and a moving subject keeps its direction. Crossing the line disorients, which an editor can use, and
which is otherwise bridged with a neutral shot, a cutaway or a camera move that shows the cross.

### Technique ids

`cut-for-emotion-then-story-then-rhythm`, `give-the-viewer-what-they-need-before-they-ask`, `cut-on-the-thought`,
`continuity-and-the-line`. Existing: `shot-needs-a-reason`, `cut-on-action`, `no-shot-drags`.

### What the editor can do today

All four are guidance only. Continuity would need the camera side and screen direction of each shot; the blink idea
would need blink detection.

### Contested or unsourced

- Murch's other weights are not stated on an opened page and are not recorded.
- "Leave a beat after the key line" and "tighten until slightly too fast, then restore" are not entries here: the first
  has no source with a recorded address in this workstream's files, and the research asks for the second to extend
  `shot-needs-a-reason` and `no-shot-drags` instead.

## 5. Typography

### The decisions

1. Is the text readable on a phone, checked on the device?
2. Does it hold contrast over the moving picture?
3. What is read first and second?
4. How long is a line, and how are stacked lines spaced and aligned?
5. How long is it up?
6. Capitals or mixed case?
7. How many typefaces, and what does each do?
8. Which colour pairs hold up?

### The concepts

Legibility on a phone has four parts: contrast, size, time and place. Contrast has to hold across every frame behind
the line, because footage changes constantly; a colour that passes over one shot fails over the next. The web contrast
ratios (4.5 to 1, and 3 to 1 for large text) are a useful benchmark, by analogy. Where a shot fails, an editor adds an
outline, a soft shadow, a box or an overlay, or moves the line. The editor's clean default (no box unless asked) stands,
and a brand can state a box.

No opened source gives a minimum text size for video on a phone, and this chapter does not derive one. The practice the
sources agree on is to look at a rendered frame at phone size, and to go heavier or larger with thin faces.

Hierarchy is how the viewer knows what to read first: one line clearly dominant by size or weight, the other clearly
supporting, and colour used for one accent at most.

Capitals give every word the same rectangular outline, which slows reading over a line or more. Capitals suit labels,
step numbers, prices and one- or two-word hits, spaced out; sentences read better in mixed case. The second pass found
the sources agree on this split rather than one winner.

Few typefaces, each with a role, make text look like one brand. Adobe's two pages say "three at most" and "two or
three"; that is recorded as contested. Stacked lines are left or centre aligned, never justified, with room between
them. Saturated complementary pairs (red on green, blue on orange) vibrate and are avoided.

Reading time is a budget. Two delivery standards set a ceiling: Netflix up to 20 characters a second for adults (17 for
children), DCMP 130, 140 or 160 words a minute by level. The editor's own rule stands (`text-time-to-read`: 0.8 s plus
45 ms a character, between 1 and 4 s), and these figures are recorded as findings a brand can state as a preference.
The research reads 45 ms a character as 22.2 characters a second, faster than Netflix; with the 0.8 s base included, the
editor's floor is at least as long as Netflix's ceiling for every line up to 80 characters (checked in
`lib/editingKnowledge/seed/research/c.test.ts`), and only the 4 s cap is faster above that.

### Technique ids

`text-contrast-over-footage`, `two-level-text-hierarchy`, `reading-rate-budget`, `size-and-weight-tested-on-the-device`,
`caps-for-short-text-with-letterspacing`, `one-or-two-typefaces-by-role`, `open-leading-and-no-justification`,
`calm-colour-pairs`. Existing: `clean-default-text`, `per-line-text-box`, `short-text-lines`, `text-time-to-read`,
`structured-font-matching`. Combinations: `readable-text-stack`, `legible-type-kit`.

### What the editor can do today

- Can do: text timing, a text background for the whole video, one font for the whole video, locked text presets, the
  brand accent.
- In part: capitals for captions (on or off for the whole track), word highlight colours.
- Missing: a box on one line only, resizing one line, a second font on one line, a look per kind of text, line height
  and alignment, a saturation control.

### Contested or unsourced

- Minimum text size for phone video: no source.
- Reading ceilings: Netflix 20 characters a second, DCMP 130 to 160 words a minute, the editor's own rule; not
  converted between units (that would need an assumed word length).
- Line spacing: WCAG at least 1.5 within paragraphs, Adobe Express 1.125 to 1.2.
- Number of typefaces: three at most, or two or three (Adobe Express); a stricter two was search-only.

## 6. Captions

### The decisions

1. Are captions present, accurate, in sync and complete?
2. Verbatim or shortened, and if shortened, how?
3. How many words a page, and where does a line break?
4. How fast may they go, and how long must a page stay up?
5. Do pages respect the cuts?
6. Where do they sit, and what must they never cover?
7. Which sounds and speakers get a label?
8. Are machine-made words checked?
9. How are numbers written?
10. Does the video work with the sound off?

### The concepts

The access standards come first, before any styling: captions carry the spoken words in sync, the meaningful sounds,
and who is speaking, and they do not hide what matters in the picture. Short-form caption styles are a design layer on
top of that baseline.

Automatic captions need checking, above all where one wrong word reverses the meaning: negations, numbers, prices,
names, and medical, legal or safety wording. When captions must be shortened, three official sources converge on the
method: delete (filler, repeats, false starts) rather than reword, and keep names, numbers and quoted lines. Whether to
default to verbatim is still contested. The editor already captions this way: the words shown are the heard words with
broken-off words, stutters and filler sounds left out, nothing added or reworded.

A caption page starts with its audio, stays up long enough to read, and leaves a short gap before the next. A page
should not straddle a cut unless the speech does, because a cut makes the eye re-scan the frame. Lines break where a
reader would pause, not inside a noun phrase. These rules come from programme subtitles; they matter most when a page
holds more than three words, and short-form one-word bursts sit below the page-time floor on purpose.

Captions never cover a face, on-screen text, a key graphic or credits, and never run off the edge. Sounds and speakers
get labels only where the meaning is lost without them. Numbers are written one way throughout.

The sound-off test asks whether the premise is clear on mute. The sources disagree on how many viewers watch muted: a
2017 practitioner post says many do, Meta's Reels ad page says audio drives engagement. Either way the test is cheap.

### Technique ids

`captions-present-in-sync-and-complete`, `non-speech-sound-and-speakers`, `caption-line-breaks-by-phrase`,
`edit-captions-by-deletion-not-rewording` (supersedes the first pass's `captions-verbatim-or-edited`),
`mixed-case-for-sentences`, `design-for-sound-off`, `caption-minimum-time-and-audio-alignment`,
`caption-pages-respect-the-cut`, `captions-never-block-faces-or-featured-text`, `check-auto-captions-for-meaning-flips`,
`numbers-consistent-in-captions`. Existing: `caption-pages-mid-frame`, `selective-word-emphasis`,
`captions-vs-onscreen-text`, `caption-style-independent`, `text-clear-of-captions`. Combination:
`sound-off-caption-stack`.

### What the editor can do today

- Can do: captions from the transcript, their style and their position for the whole track.
- In part: words a page (set by the caption style, 3 to 7), capitals on or off.
- Missing: editing a caption's words, sound cues and speaker labels, placement for one page, a sentence-case option,
  snapping pages to cuts, a page-time floor and gap check.

### Contested or unsourced

- Netflix writes its minimum page time as 20 frames "or 4/5 s"; 20 frames at 24 fps is 5/6 s. The frames are
  recorded as given.
- Verbatim or edited: advocates and educators disagree on the default; the method (delete, never reword) is shared.
- Safe zones: only Meta's bottom 35% for 9:16 ads was opened. The editor's own safe zone (`safe-zone-for-text`)
  stands. Other margins seen in third-party summaries are not recorded.
- No maximum caption duration was opened.

## 7. Composition

### The decisions

1. Where does the subject sit in 9:16, and how much headroom?
2. How much room ahead of a look or a move?
3. When to break the thirds on purpose?
4. How is a landscape shot reframed, and when is it fitted with bars instead?
5. Where do text and captions go, decided before the crop?
6. Is there one place to look at a time?
7. When to punch in, and at what cost?
8. How do the layers direct the eye?

### The concepts

The thirds grid is a starting point. A subject on the lines feels balanced, centred feels symmetrical, near an edge
feels tense, and each departure has an effect an editor chooses. Vertical framing suits subjects taller than wide and
is intimate. In 9:16 the platform's interface and the captions claim the top and bottom, so a subject and its words
must share the middle; that is why the text zone is planned before the crop.

For a person, the convention puts the eyes near the upper third line and shrinks headroom as the shot tightens. For
vertical video the sources disagree: one says centre yourself so added text does not cut you off, two keep the eyes near
the upper third. Lead room is the space ahead of a look or a move; too little makes a subject look cornered.

Reframing a landscape shot for vertical costs width and resolution; the subject must be placed, and followed if it
moves. When the crop would lose the point of a wide shot, fitting it with bars keeps it whole and leaves room for text.

A punch-in should have a nameable reason: emphasis, variety in a long take, a reaction, repairing the frame, or covering
a cut. Used as a reflex, it distracts. Layers direct the eye: the focal layer is the sharpest and most contrasted, the
background recedes, and text is one more layer that needs its own backing over a busy picture.

### Technique ids

`thirds-then-break-on-purpose`, `eyes-on-the-upper-third`, `lead-room-follows-the-gaze`, `plan-the-text-zone-first`,
`reframe-landscape-to-vertical-by-subject`, `fit-with-bars-when-the-crop-loses-the-shot`, `punch-in-purpose`,
`one-focal-point-per-moment`, `layers-direct-the-eye`. Existing: `safe-zone-for-text`, `punch-in-for-variety`,
`text-clear-of-captions`, `slow-push-or-hold`. Combination: `subject-and-text-share-the-frame`.

### What the editor can do today

- Can do: punch-ins, text slots, caption positions.
- Not in the capability map although the cut stores it: a frame on each shot (zoom, x, y, and a path over time). Until
  the map lists it, reframing is not claimed.
- Missing: a fit mode with bars, face positions to test clearance, layer order beyond scene placement, background blur.

### Contested or unsourced

- Face position in vertical: centred (TechSmith, 2024) or near the upper third (CSU Social, 2023; photographyicon).
- No headroom or lead room amounts, and no 9:16 figures.
- The reframe scale figures (about 178 to 180%, about 200% for a moving subject) are for 1080p sources, from one 2017
  practitioner post.

## Sources

Each was opened during the research unless marked. Dates are as the page shows them; "no date" where none was shown.

- Adobe, "12 Principles of Animation", https://www.adobe.com/creativecloud/animation/discover/principles-of-animation.html (no date)
- Adobe, "What is motion graphics", https://www.adobe.com/in/creativecloud/roc/blog/design/what-is-motion-graphics.html (no date)
- Adobe, "Create action speed ramps with Premiere", https://www.adobe.com/creativecloud/video/hub/guides/premiere-pro-speed-ramp.html (no date)
- Adobe, "Cuts in film", https://www.adobe.com/creativecloud/video/post-production/cuts-in-film.html (no date)
- Adobe, "J cuts vs L cuts", https://www.adobe.com/uk/creativecloud/video/discover/j-cut-and-l-cut.html (no date)
- Adobe, "Vertical videos", https://www.adobe.com/creativecloud/video/discover/vertical-videos.html (no date)
- Adobe Express, "Typography tips", https://adobe.com/express/learn/blog/typography-tips (no date)
- Adobe Express, font-pairing guide, https://www.adobe.com/learn/express/web/font-pairing-guide (no date)
- Google, Material Components for Android, "Motion", https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md (no date)
- Google, Material Design 1, "Duration and easing", https://m1.material.io/motion/duration-easing.html (no date)
- IBM, Carbon, "Motion overview", https://carbondesignsystem.com/elements/motion/overview/ (no date)
- Atlassian, "Applying motion", https://atlassian.design/foundations/motion/applying-motion (no date)
- Apple, Human Interface Guidelines, "Motion", https://developer.apple.com/design/human-interface-guidelines/motion (change log last entry 2025-09-09)
- Apple, Human Interface Guidelines, "Typography", https://developer.apple.com/design/human-interface-guidelines/typography (no date)
- Apple, "Connect clips in Final Cut Pro for Mac", https://support.apple.com/guide/final-cut-pro/connect-clips-ver7a77ef9e/mac (no date)
- W3C, WCAG 2.2 Understanding pages (no date): 1.2.2 https://www.w3.org/WAI/WCAG22/Understanding/captions-prerecorded.html ; 1.4.3 https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html ; 1.4.8 https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html ; 2.2.2 https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html ; 2.3.1 https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html ; 2.3.3 https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html
- W3C WAI, "Captions/Subtitles", https://www.w3.org/WAI/media/av/captions/ (no date)
- Netflix Partner Help Center, "English Timed Text Style Guide", https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-Timed-Text-Style-Guide (last updated 2025-12-19)
- Netflix Partner Help Center, "Subtitle Timing Guidelines", https://partnerhelp.netflixstudios.com/hc/en-us/articles/360051554394-Timed-Text-Style-Guide-Subtitle-Timing-Guidelines (updated 2025-07-04)
- DCMP, "Captioning Key", https://dcmp.org/learn/captioningkey (excerpt only, no date) and "Presentation Rate", https://dcmp.org/learn/captioningkey/601 (no date)
- The FCC's caption rule, 47 CFR 79.1, via Cornell LII, https://www.law.cornell.edu/cfr/text/47/79.1 (no date)
- YouTube Help, "Add subtitles and captions", https://support.google.com/youtube/answer/2734796 (no date)
- BPS Research Digest, summary of Brysbaert (2019), https://www.bps.org.uk/research-digest/most-comprehensive-review-date-finds-average-persons-reading-speed-slower (2019-06-13)
- Meta for Developers, "Reels Ads", https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads (no date)
- Butterick's Practical Typography, "All caps", https://practicaltypography.com/all-caps.html, and "Line length", https://practicaltypography.com/line-length.html (no date)
- Frame.io Insider, "5 Essential Strategies to Cut the Fat and Tighten Your Edit", https://blog.frame.io/2017/07/24/tighten-your-edit/ (2017-07-24, updated 2018-06-29)
- Frame.io Insider, "Prepping Horizontal, Square and Vertical Video for Social Media", https://blog.frame.io/2017/10/09/prepping-social-media-video/ (2017-10-09, updated 2023-12-19)
- PremiumBeat, "When and Where to Make the Cut", https://www.premiumbeat.com/blog/when-and-where-to-make-the-cut-inspired-by-walter-murchs-in-the-blink-of-an-eye/ (2011-10-13, updated 2012-04-23)
- PremiumBeat, "Mastering foreground, middleground and background in cinematography", https://www.premiumbeat.com/blog/mastering-foreground-middleground-background-in-cinematography/ (2017-04-11)
- StudioBinder, "What is the Rule of Thirds", https://www.studiobinder.com/blog/what-is-the-rule-of-thirds/ (2024-06-04)
- StudioBinder, "Depth in film", https://www.studiobinder.com/camera-shots/composition/depth-in-film/ (no date)
- photographyicon.com, "Headroom and Lead Room: Essential Framing Concepts", https://photographyicon.com/headroom/ (no date)
- howtofilmschool.com, "Headroom", https://howtofilmschool.com/dictionary/headroom/ (no date)
- CSU Social, "Vertical Video and Using Composition Rules", https://social.colostate.edu/best-practices/vertical-video-and-using-composition-rules/ (2023-02-21)
- TechSmith, "How to Position Yourself in Vertical Videos Perfectly", https://www.techsmith.com/blog/position-vertical-video/ (2024-09-27)
- Book, cited for its well-known stated principle and not read during the research: Walter Murch, In the Blink of an Eye, 2nd edition, Silman-James Press, 2001.

Not cited, because the research saw them only in search summaries, they failed to load, or no address was recorded:
StudioBinder's transitions, Murch and 180-degree pages (no address in this workstream's files), Frame.io's silence
article (no address), the BBC subtitle guidelines, Material Design 3's site, Meta's Business Help safe-zone page,
Google's YouTube safe-zone PDF, Adobe Premiere help pages, and third-party safe-zone margins.
