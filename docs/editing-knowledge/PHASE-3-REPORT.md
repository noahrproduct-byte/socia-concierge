# Phase 3, Personal Editing DNA: consolidated implementation and acceptance report

State in the night of 2026-12-03 to 12-04 (US Central), after every pull request of this work was merged on
Noah's word. This is the report the brief asks for in section 32, written before Phase 3 is finished, so that
what exists, what does not and what has not been checked are in one place. It is updated as parts land. Nothing in it is a pass: Noah, 2026-12-01, "Do not confuse implementation completion
with final product acceptance."

**What is deferred, by Noah's decision of 2026-12-01, and not done:** every live model evaluation, production
activation, run on real footage and rendered comparison waits for Phase 8 (`ACCEPTANCE-TRACKER.md`;
`docs/editor/CREATIVE_DECISIONS.md` section 16). "Not run" below means deferred there, never passed. If a later
step truly needs a live check sooner, his rule is to report it and ask for "the smallest necessary test".

**In one paragraph.** SOCIA can list a brand's published videos, pick a representative sample, read each video's
file with ffmpeg (length, cuts, silence, and since part 12a how the picture looks and how loud the sound is; no
model), and say what the brand's own videos have in common in length
and pace, with counts. The owner can see that on a screen, say yes or no to each finding, mark videos, and
confirm the profile; a cut then reads what they set, through Phase 2's one resolver. Before the profile is
confirmed a cut is made as before: what is changed or removed on the screen is staged until then (section 13). **Built and not switched on, never run on a real video:** a model's look at the text on screen in a video's frames (typography and captions) and at its composition, editing techniques and colour, the counting of what each has in common across a brand's videos, and findings made from those counts that the customer can confirm or reject on My editing style, kept in the look's own words and used by no cut, except that three parts of a confirmed answer about the captions set the editor's own caption choices, on the conditions given there (sections 9, 10, 12 and 15 below; `PERSONAL-DNA.md`, "Looking at a video's frames" and "Findings from what a look saw"). **Not built:** anything else a
model sees or describes (music as a model would describe it, hooks, structure), a cut that names a kind
of video (answers for a kind are built behind a setting that is off: `PERSONAL-DNA.md`, "Patterns by kind of video"), adding a reference or an upload, and forms to add or change a preference other than a range of
numbers. (Previews, what was heard and a start from a ready-made style were built later: "Phase 3 closed", at the end.) **Verified by
nothing but automated tests and independent reviews:** all of it, and less than that for three things no test
draws: the My editing style screen (seen once in a browser from a made-up fixture, signed out), the editor's
style panel in the state a confirmed profile puts it in, and the video editor's list of hand changes (not opened
in a browser at all). The code is on main, which production is built from, and is switched on for no account:
nothing of it has run for a real account, on a real Instagram file, or produced a rendered video. Every customer
is on the behaviour they had before Phase 3, with three pieces of the new code running for everyone and written
to do nothing while the switch is off (see "Known limitations").

## Where the work is

Nineteen pull requests, all merged on Noah's word: sixteen up to this report, then #474, #475 and #476 (this
text arrives with #476). From #461 on, each was merged after two failed reviews with every finding fixed and
**the last fix checked only by its author**. #475 and #476 changed some of the same lines; they were put together
by their author when #476 was merged, and that step is unreviewed too. Before each of those merges the result was run locally against that
day's main (the full test suite and the type check).

| PR | Part | What | Reviews | State |
| --- | --- | --- | --- | --- |
| #454 | 1 | Tables | 3 failed, fixed | Merged on Noah's word. Its last fix was not reviewed under #454; the author's notes say it was given to #457's reviewer, which #457's description does not record |
| #457 | 2 | Sampling | 2 failed, fixed | Blocked, then merged on Noah's word. Its last fix was reviewed afterwards, in #458's review |
| #458 | 3a | The file reader | 2 failed, fixed | Blocked, then merged on Noah's word. Its last fix was reviewed afterwards, in the first round of #459's review |
| #459 | 3b | The run | 1 failed, fixed; the second was still running | Merged on Noah's word. That review then failed it; fixed in #460 |
| #460 | 3b fixes | Fixes for #459's second review | Its review was still running | Merged on Noah's word. That review then failed it on three points (among them an exclusion that was not honoured); fixed in #461 |
| #461 | 3c | The route that starts a run and shows progress; the scheduled pick-up | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (8b5faadb). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,030 tests pass |
| #462 | 4 | What a profile can hold; one mark per style path saying what the editor does with it | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (8baa7ef8). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,049 tests pass |
| #463 | 5 | Patterns in length and pace | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (f5861097). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,092 tests pass |
| #464 | 6 | The same patterns by kind of video | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (599087c3). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,103 tests pass |
| #466 | 7a | The profile as a person is shown it; one gate for every route | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (f8f61ea0). Its last fix is unreviewed on main, and it changes two of Phase 2's rule files. The merge result was run against that day's main first: 4,135 tests pass |
| #467 | 7b | The customer's marks on a video | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (800dafd3). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,152 tests pass |
| #468 | 7c | The customer's decisions | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (a894fdcc). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,204 tests pass |
| #469 | 9 | One style system for a cut | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (c755f948). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,238 tests pass. It runs for every customer (see "Known limitations") |
| #470 | 8a | The My editing style screen, first slice | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (27c03b03). Its last fix is unreviewed on main. The merge result was run against that day's main first: 4,260 tests pass |
| #471 | 10a | What a person changes by hand, kept as evidence | 2 failed, fixed | Merged on Noah's word, 2026-12-03 (f0cf1931), after he was asked about it by name. Its last fix is unreviewed on main, and the video editor's side of it has no test. The merge result was run against that day's main first: 4,299 tests pass |
| #472 | 11 | This report | 2 failed, fixed | Merged on Noah's word with the rest; its last fixes, and every update made as the others were merged, are unreviewed |
| #474 | 12a | The file reader also measures how the picture looks and how loud the sound is | 2 failed, fixed | Merged on Noah's word, 2026-12-04 (0c4c0cf9). Its last fix is unreviewed on main. Main had not moved since the branch was cut, so what was merged is what passed: 4,322 tests |
| #475 | 12b | Patterns in how the picture measures and how loud the sound is | 2 failed, fixed | Merged on Noah's word, 2026-12-05 (06ade2c8). Its last fix is unreviewed on main. Main had not moved since the branch was cut, so what was merged is what passed: 4,347 tests |
| #476 | 8b | My editing style: add a range by hand, change the numbers of a range made on the page | 2 failed, fixed | Merged on Noah's word, 2026-12-05. Its last fix, and the step that put it together with #475, are unreviewed on main. The result of that step was run first: the full suite and the type check |

Every reviewer found that nothing these changes do can reach a customer while the switch is off, with one
exception that is not behaviour but a field: #471 adds a list to the save request every customer's video editor
sends (see "Known limitations").

What the reviews found, in kind, because it says where this work is weakest: sentences that claimed more than
the code did (docs, comments, and words shown to a person); rules written by their author as plain equality where
Phase 2's resolver uses a wider test; and cases only a second writer, a second brand or a second format reaches.
No review found a way for one brand to read another's data or a way past the switch.

The two newest failed on the same weakness, harder:

- **#470, the screen.** Twice it told the customer more about what the editor does with a preference than the
  rules do ("sets this on each new cut", then "where it has a setting that matches the value exactly"). The
  sentence now claims only what holds for every value and every cut, which is little: the editor has a setting
  for this and sets it from the preference as far as its own choices allow. Saying what happens to one stored
  value on one cut needs the rules to be run for it, which is not built.
- **#471, hand edits kept as evidence.** As first written it would have recorded SOCIA's own automatic saves as
  a person's hand edits, could store a false change when two saves were recorded at once, and put one person's
  change in another's name: made-up observations, had it been switched on. The table now merges each save's
  step itself, in any order; no person is stored; and a step is written only for a thing the video editor names
  as changed with the person's own control. That last part is the editor's own bookkeeping, has no test that
  draws the editor, and was wrong in two reviews running; what it cannot rule out is listed in
  `PERSONAL-DNA.md`.
- **#472, this report.** Both reviews failed it for saying more than is so: first that a confirmed profile
  changes a cut "only through guidance", and for classes higher than the tracker's; then that a cut is "made as
  before" until the profile is confirmed, when two things on the screen change one sooner, and again for classes.

## How each capability is classified

The brief's five classes, given to capabilities as the brief and `ACCEPTANCE-TRACKER.md` name them, and matching
the tracker row where there is one (its "built in part" is "Partly built" here). A file of code is not classed:
section 2 lists the code and names the class of the capability it serves. What Phase 3 reuses is not classed
either: Phase 2's parts keep whatever Phase 2's own deferred acceptance decides, and older parts are marked
"existing, unchanged".

- **Verified**: fully implemented and verified. Nothing in Phase 3 is in this class. Verification means a real
  account, a real file or a rendered video, and none has been run.
- **Built, partly verified**: implemented but partially verified. The verification is automated tests and
  independent review, with no live run; where it is less than that (nothing draws it in a test), the row says so.
- **Partly built**: partially implemented. The row says what is missing.
- **Not built**: not implemented.
- **Editor cannot**: unsupported by the current editing engine.

## 1. Existing architecture reused

| What | From | State |
| --- | --- | --- |
| The preference store, its history, "a weaker observation never replaces a confirmed preference" | Phase 2 (`lib/editingKnowledge/store.ts`) | Phase 2's; its live acceptance is deferred |
| The one resolver and the rules that set a cut | Phase 2 (`conflicts.ts`, `personalize.ts`, `cut.ts`) | Phase 2's; its live acceptance is deferred. Changed once by Phase 3 (below) |
| The shared style schema and the capability map | Phase 2 (`style.ts`, `capabilities.ts`) | Phase 2's, widened by #462 |
| The account-by-account switch | Phase 2 (`flag.ts`) | Phase 2's. This work switched no account on; the setting on production cannot be read from the repository |
| The connected account's media | The existing Instagram sync (`lib/instagramSync.ts`) | Existing, unchanged |
| ffmpeg shipped with the server | The existing clip pipeline | Existing, unchanged |
| The design system | `app/styles/*`, `components/system/*` | Existing, unchanged |

Phase 3 added no second place for preferences and no second decision system. One Phase 2 fault was found and
fixed on the way (#466): a path decided by a rejection was read as a confirmed value by the rules, so a rejected
text outline could be switched on. That fix changes Phase 2's own rules (`personalize.ts`, `conflicts.ts`), has
been checked by no one but its author, and is on main since #466 was merged.

## 2. New architecture implemented

This table lists code. Each piece exists and has automated tests unless the last column says otherwise; none has
run on production. The class is that of the capability the code serves, with its tracker row.

| What | Where | The capability it serves, and its class |
| --- | --- | --- |
| A profile row per brand (the run, its progress, its sample, its cost, the confirmation) and a row per studied video | `supabase/editing-dna.sql` | Storage for everything below. **Not run on production** |
| Sampling | `lib/editingDna/sampling.ts`, `samplePlan.ts` | Representative sampling (tracker 4): Built, partly verified |
| Reading one video's file | `readFile.ts`, `probe.ts`, `measure.ts`, `fingerprint.ts` | Audiovisual analysis (2, 7, 9): Partly built |
| The run: start, pick-ups, who holds it, progress counted from rows, cost once | `run.ts`, `runJob.ts`, `runDeps.ts` | Cost measurement and failure recovery (25, 26): Partly built |
| Patterns, computed when asked and never stored | `patterns.ts`, `pace.ts`, `kindPatterns.ts` | Pattern aggregation, evidence and confidence (12, 13): Partly built |
| What the editor does with each style path | `support.ts` | Unsupported capability reporting (27): Partly built |
| The profile as a person is shown it | `profileView.ts`, `words.ts` | The My editing style screen (section 10): Partly built |
| The customer's answers and decisions | `answers.ts`, `decisions.ts` | Confirming, rejecting and editing preferences (14, 15, 16): Partly built |
| Which system governs a cut | `authority.ts`, `cutAuthority.ts` | Editor integration (20): Partly built |
| Feedback from hand edits | `feedback.ts`, `feedbackStore.ts`, `supabase/editing-dna-feedback.sql`, a list sent by the video editor's save (`components/studio/ClipBuilder.tsx`) | The feedback foundation (brief section 25; no tracker row): Partly built. Recording only: nothing reads it and "remember this" is not built. The editor's side has no test and was not opened in a browser |
| Routes | `app/api/editing-dna/*`, `app/api/jobs/editing-dna` | Team-member authorization (19): Partly built. Never called on a deployed server |
| The screen | `app/(app)/settings/editing-style`, `components/editingStyle/` | The My editing style screen (section 10): Partly built. Who gets the page and every sentence on it are tested; the screen itself is drawn by no test and was seen in a browser only from a made-up fixture, signed out |

## 3. Social media content access

| Platform | What SOCIA can read today | Class |
| --- | --- | --- |
| Instagram | The connected account's latest sync: one page of up to 50 posts, each with a file link | Partly built (tracker 1). **The file layout Instagram really serves has not been checked**: the reader takes unfragmented MP4 and MOV only |
| Facebook, YouTube, TikTok | Published details only (no file is fetched) | Partly built: listed as rows, never read |
| Uploads and customer-picked references | A row can hold one | Not built: nothing creates such a row |

## 4. Actual audiovisual analysis

Measured from the file with ffmpeg, no model: length, frame size and rate, where the picture cuts, shot lengths,
the first shot, whether there is sound, and the share that is silence. Added in part 12a (PR #474, merged on
Noah's word on 2026-12-04 as 0c4c0cf9, its last fix unreviewed): the picture's brightness, contrast, saturation
and warmth, and the sound's loudness and true peak. Those are stored on the video's row, and part 12b (PR #475,
merged 2026-12-05 as 06ade2c8, its last fix unreviewed) finds patterns in them across a brand's videos. A file that is damaged, cut
off or fragmented is refused, with the reason kept. **Class: Partly built** (the tracker's word for it too). What is
built is tested on synthetic files only.

Nothing described or interpreted reaches a customer. A study as it runs today looks at no frame with a model: the look (the text on screen, and since 2026-12-05 composition, editing techniques and colour, asked in one call) exists only behind `EDITING_DNA_LOOK`, which no server sets, and has never been run. The one paid look Noah authorized was tried once and refused for want of credit on the account; nothing was billed. Each kind of analysis is tracked by itself for each video (`capabilities.ts`), and a video that was read without a look can be looked at later without its study starting again (`lookAgain.ts`); `PERSONAL-DNA.md`, "Each kind of analysis by itself, and a look at videos already read". On Noah's own 13-second reel the reader measured no cut, though the edit has at least five shots joined by soft transitions. The reader now also finds dissolves (`blends.ts`; `PERSONAL-DNA.md`, "Dissolves"): the same reel measures three changes of shot, and still misses the ones between moving shots. No speech is transcribed for this, and music and voice are not told apart from other sound.

## 5 and 6. What can be identified, and what remains uncertain

| Property (brief sections 9 to 17) | Class | Note |
| --- | --- | --- |
| Length; cuts a minute; average shot; first shot; pace of each third; how even the cutting is | Built, partly verified | Eight measures. A change of shot is a cut (the picture changes all at once) or, since 2026-12-05, a dissolve (one picture mixed into the next, found from small grey frames with no model): on the one real edit tried, 0 cuts became 3 changes of shot, with more still missed. A wipe, a slide or a whip is not found; a fast pan or a flash can read as a cut. Not checked against a customer's Reels |
| Silence share | Built, partly verified | Stored per video. No pattern is made from it yet |
| Typography (section 9) | Built in part, never run | Part 14: what is asked and kept is written and tested with made-up answers; no model has been called. A study can take the look, only on a server where `EDITING_DNA_LOOK` is 1, which none is. What was seen is counted across a brand's videos and shown on My editing style as one finding for each kind of text, which the customer can confirm or reject; a confirmed one is saved and reaches no cut, but for the captions: where what was seen names one of the editor's own choices exactly (the box on or off, top, middle or bottom, key words highlighted or not, in the answer's highlight colour where it holds one), that part is set on a cut, only where every condition of `PERSONAL-DNA.md`, "The captions as seen, carried into the editor's settings" holds (among them: no other preference of the brand, project setting or newer answer about that setting; no caption setting or style sheet note saved for the brand's videos; a cut that the caption rules run on); where one fails, nothing is set from that part (`PERSONAL-DNA.md`, "Looking at a video's frames", "Findings from what a look saw", "The captions as seen, carried into the editor's settings"). The frames looked at include one after each likely change of on-screen text inside a shot, found from the file with no model (`PERSONAL-DNA.md`, "Text that changes inside a shot") |
| Captions (10) | Built in part, never run | Part 14, with typography: position, size, words on screen together, highlighting, background, outline and shadow are asked for each caption treatment. Caption timing and animation are not recognised: no burst of frames is taken, and nothing a model says about movement is kept. Counted and shown as the captions' finding, as typography is |
| Composition, framing (12) | Built in part, never run | The same look can keep, frame by frame, the framing, what the frame is mainly of, the camera's angle, where the subject sits and how many people are seen; counted across a brand's videos and shown as a finding the customer can confirm or reject, saved and used by no cut. Movement is not kept: stills do not show it |
| Transitions and effects (13) | Partly built | Dissolves are found from the file with no model and counted as changes of shot (reader version 3); wipes, slides, whips and a dissolve between two moving shots are not found, and a cut's kind is otherwise not told apart. The look can keep the layout, graphics, background treatment and picture effect seen in stills (never run), counted and shown as the editing techniques' finding |
| Music, voice, sound effects (14) | Partly built (parts 12a and 12b, both merged) | How loud the sound is, measured per video, with a pattern across the brand's videos. Whether there is music or a voice is not measured: two detectors' judgements of whether each is likely are kept beside the measurements (reader version 4), as likelihoods with no known accuracy here, and counted across a brand's videos by a module nothing reads yet |
| Colour (15) | Partly built (parts 12a and 12b, both merged) | The picture's brightness, contrast, strength of colour and colour balance, measured per video, each with a pattern across the brand's videos: how the picture measures, not which grade or filter was used. The look can also keep the colour in words (temperature, strength, contrast, brightness, grade, main colour; never run), counted and shown as the colour's finding |
| Hooks (16), structure (17) | Not built | |

## 7. Profile structure

A profile is not one stored document. It is the profile row, the video rows, the patterns worked out from them
when asked, and the brand's Phase 2 preferences. **Class: Partly built** (it can hold far more than anything
fills in: see sections 5 and 6). The schema's style paths, and what the editor does with each today, are counted in `PERSONAL-DNA.md`, "What a
profile can hold, and what the editor does with it" (79 before part 12b, 84 before the nine places for what a look
saw, 93 before the four for what was heard).

## 8. Evidence and confidence

Every pattern carries how many videos had the measure, how many agree, which ones, how many of the newest third
agree, and a word (high, medium, low) from those counts by a stated rule. A usual value is stated only when three
in five agree and at least three videos were measured. A reference or an excluded video never counts. **Class:
Partly built.** Not built: confidence that takes the customer's feedback, the kind of video or how well a video
did into account.

## 9. Customer onboarding

**Partly built.** A brand whose last study found no videos of its own can start from one of the Video editor's
ready-made styles, saved as its own preferences, and sees its references listed (`PERSONAL-DNA.md`, "A start
without videos of the brand's own"). There is no first-run flow and no way to add a reference or upload a video. A
brand never studied sees one sentence and one button.

## 10. The My editing style screen (section 21)

No test draws this screen. "Seen from a fixture" means looked at once in a browser, signed out, with made-up rows
put through the real view; no action has been seen to succeed there, because every request is refused when
signed out. The routes behind the actions are tested.

| The customer can see | Class |
| --- | --- |
| Pacing findings, the videos studied, the evidence for each finding, how consistent it is, the last study's date | Built, partly verified (seen from a fixture only) |
| Kinds of video with their own findings | Partly built: measured and seen findings by kind shown (the seen ones not yet in a browser); answered for one kind only behind `EDITING_DNA_KINDS`, which is off, and used by no cut (`PERSONAL-DNA.md`, "Patterns by kind of video") |
| Typography, captions, framing, editing techniques, colour in words | Built, not switched on (no look runs), seen from a fixture only: where a video has been looked at, the screen has one finding for each, with its parts and counts, that can be confirmed or rejected; a confirmed one is saved and used by no cut, except that three parts of a confirmed answer about the captions (the box, the slot, key words with their colour) set the editor's own caption choices, only where every condition of `PERSONAL-DNA.md`, "The captions as seen, carried into the editor's settings" holds (among them: no other preference of the brand, project setting or newer answer about that setting; no caption setting or style sheet note saved for the brand's videos; a cut that the caption rules run on); where one fails, nothing is set from that part |
| Music, transitions, hooks | Not built (nothing a customer can see; the screen says what has no pattern) |
| Visual previews | Not built |

| The customer can | Class |
| --- | --- |
| Confirm or reject a finding; exclude a video; name its kind; mark a favourite; ask for another study; remove a preference; see why a finding was made; confirm the profile or stop using it | Built, partly verified (routes tested; no action seen to succeed in a browser) |
| See which of their preferences are not used yet (made on the page before the profile is confirmed) | Built, partly verified (seen from a fixture only) |
| Change a preference; add one by hand | Partly built: a form adds a range of numbers for one of the things SOCIA measures, and the numbers of a range made on the page can be changed (routes and rule tested; seen from a fixture only). Any other kind of preference has routes and no form |

## 11. Preference management

**Partly built.** An answer to a finding is told apart from a preference the customer wrote by hand; an
answer never replaces one. A decision that would contradict or repeat the customer's own preference is refused
and names it, by the resolver's own test. Every change is in Phase 2's history with who made it. Known limits:
two decisions for one brand are not made at the same moment: each holds the brand's one lock, and the second is
refused with a sentence (part 13a, after its second review). The lock orders this page's decisions only, not a
preference written in the editor.
A range of numbers can be added by hand, and the numbers of any preference that holds one range can be
changed. Nothing done on the screen changes a cut before the profile is confirmed: a preference a cut already
reads is set aside or replaced by a copy, and the cut reads the difference only once the profile governs (part
13a). Where a measured finding conflicts with a preference of the customer's own, both are shown and the customer
chooses: keep mine, use discovered style, or customize (part 13b, Noah's decision 2; a finding from what a look
saw has no such choice: the answer their preference stands in the way of is simply not offered); replacing theirs is asked
first by name, follows the staging rule, and keeps its history. Not built: a form for any other kind of
preference, "reset everything", and a three-way choice for one kind of video (answers for a kind are behind a setting: `PERSONAL-DNA.md`, "Patterns by kind of video").

## 12. Content-format-specific profiles (section 18)

**Partly built.** Patterns are worked out per kind of video, and say on whose word each video is in a kind.
Answers per kind, and a cut from a brief that names a kind the person chose, are built behind a setting that is
off, so none reaches a cut today (`PERSONAL-DNA.md`, "Patterns by kind of video"). **Not built:** any tie between a
brand's own kinds and the style schema's ten formats.

## 13. Editor integration (section 23)

**Partly built.** Decided once per cut: until the customer confirms the profile, a cut does not read what was
made in My editing style; once confirmed, those preferences go through Phase 2's resolver and rules, and a read
of the account's Reels that nobody saved is no longer handed to the cut.

**Nothing on the screen changes a cut before the profile is confirmed (Noah's decision of 2026-12-05, part
13a).** Until then two things did: removing a preference the customer already had, and giving a value to
something SOCIA noticed. Both are staged now, with every other change to a preference a cut already reads: taking
one out writes a mark, changing one makes a copy that takes its place, and a cut reads the difference only once
the confirmed profile governs it. Taking the confirmation back returns every cut to what it was. The one way to
change current behaviour from the screen is to ask for it: "Remove now" or "Save and use now" on the customer's
own preference, each asked first with "This changes how SOCIA edits this brand's videos from the next cut on,
before you have confirmed your editing style." See `PERSONAL-DNA.md`, "Staged until the profile is confirmed".

 Asking which of
the two governs has the same 1.5 second limit as the cut's own knowledge. The editor's style panel is written to
say which is in force; the sentence it picks is tested, but the panel has not been drawn by a test or seen in a
browser in that state. Not built: the ten steps of section 23 as one flow, identifying the kind of video,
verifying the preview and the render. "Make it again" reads no stored preferences at all, as before Phase 3.

## 14 and 15. Supported and unsupported editing operations

Eight style paths have a Phase 2 rule behind them (`personalize.ts`; `support.ts` now marks ten as set by rule, with the video's length and the captions as seen): the font, the text
background, the text outline, the text shadow, the caption style, the caption position, the caption background
and the key-word highlight. That is not eight things always set:

- the font is set only when the stored value is an exact match for one of the editor's fonts;
- the text background only when the stored value is none, or a box in black or in white (any other colour is
  not set);
- the text outline sets nothing by itself: it is read only together with the text background;
- the caption style only when it is one of the editor's caption styles;
- the caption box is switched on or off whatever colour was stored, and a caption position's slot is set without
  its exact place;
- the key-word highlight is set in part: chosen key words, and their colour when one is stored; "no key words"
  only on a cut the person typed nothing for; "every word" sets nothing;
- the shadow depends on the cut's own text background.

Everything Phase 3 can measure from a file so far (length and pace, and with part 12b how the picture measures and how loud
the sound is) is **not** among the eight (three parts of what a model's look saw of the captions are carried into three of the eight since item D2; no look has run): a confirmed pace, or a confirmed measured range of the picture or the
sound, reaches the editing model as guidance and no editor setting is made from it. The same holds for a range
the customer types by hand for any of the thirteen things, with one exception since workstream D's item D1: a
confirmed range for the video's length also holds the length of a post SOCIA suggests from the footage: a longer
cut is trimmed toward its top, keeping the opening shot whole, and a shorter one is not made longer. A cut made
from a brief, a reference or a voiceover is never held to it, whoever wrote the brief; not for a range that ends
under three seconds; it never adds a model call; `PERSONAL-DNA.md`, "A confirmed length holds a cut's length"). For pace there is one
thing more, and the screen says it in the open: after the model proposes a cut the editor reshapes it by rules of
its own, whatever a preference says (it shortens shots that drag, joins pieces of one continuous take, fills out
a short cut, and trims a long one made without the person's own brief to its kind's usual length), so a cut can
come out outside the range; a confirmed length can also end outside its range, and the cut says what it
runs. No number is promised. Two earlier versions of that sentence did name the editor's limits and
both were found false in review: the first read the wrong table, the second was true of the pacing pass and not
of the finished cut. A test now shows the editor doing each thing the sentence names by running its own
functions (`lib/editingDna/editorLimits.test.ts`); it does not run a whole build, which needs the model.

The structured mark for each path (`lib/editingDna/support.ts`) was corrected in two places after the
consolidated review. The caption background and the caption position are marked as set **in part**, with what
the rule leaves out (the box's colour, opacity and shape; an exact position), where they were marked whole. And
the seven measures of pace, which are filed under the editor's cutting, no longer say "the editor can do this":
they say the editor has the operation and nothing in it aims at a number.

**What confirming a profile changes on a cut today:**

1. The answers the customer gave on the screen to what SOCIA measured, and any range they typed by hand (about length and pace and,
   with part 12b, about how the picture measures and how loud the sound is) start reaching the editing model as
   guidance. (An answer about what a look saw reaches the model in no form of a look's words.) No editor setting is made
   from them, except that a range for the video's length also holds the length of a post SOCIA suggests (since item D1), and that a confirmed answer about the captions as seen sets the caption box, slot and key words where its words name one of the editor's choices, only where every condition of `PERSONAL-DNA.md`, "The captions as seen, carried into the editor's settings" holds (among them: no other preference of the brand, project setting or newer answer about that setting; no caption setting or style sheet note saved for the brand's videos; a cut that the caption rules run on); where one fails, nothing is set from that part (since item D2; no look has run, so no such answer exists yet). A measured range of the picture is not compared with a colour preference said another way; the
   line the model is given says so.
2. A look SOCIA read from the account's Reels that nobody saved is no longer handed to the cut. That read is the
   cut's starting look, so confirming can change how a cut looks by taking it away.
3. A preference added, or one whose value is changed, with a value of any shape (requests that have no form;
   the forms on the screen only make ranges, which no rule sets but the video's length) can name any style path but the nine for what a look saw (an answer to the captions' finding is the one way to a value there, and three of its parts can then be set on a cut). If it names one of the eight above, then once the profile is confirmed Phase 2's
   rules can set it on a cut, on the conditions listed above and only where nothing that ranks higher (an
   instruction typed for that video, for one) decides the same thing.

So through the screen as built, the things the customer confirms that change a cut by rule are the video's
length (since item D1) and three parts of the captions as seen (since item D2, once a look has run); otherwise 2 and 3 are the only ways confirming moves a setting, and neither is the customer's own measured style being applied. One
measure held on a cut, with the rest of pace still guidance only, is not yet personalization in the brief's sense
(section 23). **Class of "confirmed preferences become editor settings or
timeline operations" (tracker 20): Partly built.**

**Class: Editor cannot**, for the paths counted in `PERSONAL-DNA.md` ("What a profile can hold"): placing text freely (the editor has three slots),
setting the look of one kind of on-screen text field by field (headline, supporting text, label, call to
action, end card, animated text), and acting on a description of how the brand's own videos look in the words a
look at their frames uses (eight places, added with the findings from what a look saw; the ninth, the captions as seen, is acted on in three of its parts and is counted with the paths a rule sets), and what was heard in them and how they are told (four places: "Heard in a brand's videos: counted and shown"). A preference for any of
them is stored and reported as unsupported, never applied. The wider list of what the editor lacks, including Noah's ten, is in
`EDITOR-CAPABILITY-BACKLOG.md`.

## 16 to 21. Live results

| Item | State |
| --- | --- |
| Keybits test results | **Not run** (deferred to Phase 8). Keybits has not been identified or inspected |
| Salvo's Pizza test results | **Not run** (deferred to Phase 8) |
| Cross-account isolation | Built, partly verified (tracker 18, for the new tables): every store call is scoped to the owner and brand the server resolved, tested on the real migrations with two owners and sibling brands. Not run with the two real accounts |
| Rendered video comparisons | **None** (deferred to Phase 8) |
| Video quality benchmark | **None** (deferred to Phase 8) |
| Processing time | Not measured on real videos. Limits in code: 195 seconds to read one file (150 before part 12a); four files a pick-up; one call of the scheduled job may run 300 seconds, takes up to three runs, and begins no file or run after its first 75 seconds (120 before part 12a); a run nobody has heard from for 280 seconds may be taken over by the next pick-up |

## 22 and 23. Costs and credits

No model is called by anything that runs in Phase 3's code, so the analysis has no AI cost. (Part 14 adds the
code for one model call, to read the text on screen in a video's stills. One thing can call it: a study's look,
and only on a server where `EDITING_DNA_LOOK` is 1, which none is; it has never been run. Its cost is worked
out before any call. For the text on screen alone: at most about $0.06 for one video at 12 frames on the faster
model and about $0.07 at the ceiling of 16 frames. For all four kinds in one call: about $0.087 at 12 frames and
$0.097 at 16, so at most about $5.80 for a study of 60 videos at 16 frames each. One video may never cost more
than 10 cents by its estimate; a server can lower that with `EDITING_DNA_LOOK_MAX_USD` and cannot raise it. On
the larger model at 16 frames nothing fits under the ceiling, so nothing is asked. These are ceilings from token
counts, not measured costs. No customer allowance or credit is counted for it.) Reading a file costs server time
and the bytes fetched, which each video and each run record; no real figure exists because no real run has been
made. A start and every pick-up also load the connected Instagram account through the existing sync, which
re-reads the account from Instagram and rewrites what SOCIA holds when that is stale: calls to Instagram's API
that are not counted in the run's cost. No customer credit is charged for any of it, and none was introduced
(Noah: "Do not introduce a new customer credit charge yet"). **Class of cost measurement (tracker 25): Partly
built.**

## 24. Security verification

**Class: brand and account isolation, Built, partly verified (tracker 18, for the new tables); team-member
authorization, Partly built (tracker 19: the routes built so far).**

- The feature is off for every account unless the server's setting is on and the owner is listed. Off, a
  signed-in person is answered 404 on every route and the page, and no Personal Editing DNA table is read. Tested
  on the real gate, switch and stores.
- The tables are server only: row level security on, no policy, nothing granted to a browser session.
- Nothing in a request chooses the owner or the brand. Owner and Admins manage; a Member is refused.
- A file is fetched only from Instagram's and Facebook's media hosts, at most 40 MB, with no redirect followed.
- No secret was printed, no production credential touched, no production data read or written.

Not done: a security review by a person; any check on production.

## 25. Known limitations

- With part 12a (merged) a video's row holds how its picture measures (brightness, contrast, colour) and how
  loud its sound is, and with part 12b (merged) a profile says what a brand's
  videos have in common in them. From the file, that is all it says about look and sound. Typography, captions, composition and the colours in
  words come only from a model's look, which is built, switched off and has never run on a real video; music beyond
  "likely or not" is not there at all. No rule sets an editor field from any
  of it, with one exception since item D2: three parts of a confirmed answer about the captions as seen (the box,
  the slot, key words), only where every condition of `PERSONAL-DNA.md`, "The captions as seen, carried into the editor's settings" holds (among them: no other preference of the brand, project setting or newer answer about that setting; no caption setting or style sheet note saved for the brand's videos; a cut that the caption rules run on); where one fails, nothing is set from that part.
- Two things the customer confirms on the screen become editor settings: a range for the video's length (item
  D1) and three parts of an answer about the captions as seen (item D2, once a look has run). Nothing else does
  (see 14 and 15 for the two other ways confirming can still move one).
- With the server's switch on, every save from the video editor that carries a list of hand changes waits on a
  read of the account list (up to 1.5 seconds) and can make up to 14 writes, and nothing limits how often. Not
  measured under load.
- **One thing every customer sees today changed with #469 and was not stated then:** in the video editor's brief
  panel, saving or removing a saved style sheet reads the style again, and after a sheet was removed the
  direction controls were reset to the account's own look, where before they stayed as the person had left them.
  The consolidated review found it. The fix keeps the refreshed sentence about which style is in force and no
  longer moves the controls (`lib/studioClips/styleInForce.ts` `afterSaveRead`). Whether the reset was wanted is
  Noah's call; the old behaviour is one line to put back. One difference from before #469 remains and is
  intended: the account's own look is read fresh after a save, so after removing a sheet, choosing "My style"
  by hand moves the direction controls to the account's own look, as it does when the panel first opens. Before
  #469 a save left that look unread, and "My style" then moved nothing. A second difference, found by the second
  review of this fix: the panel's sentence after a sheet is removed. Before #469 it then said "SOCIA reads your
  Reels and your competitors' to learn your style. Until then it uses its own.", because the account's own look
  was left unread; now the look is read again and the panel says the account's own style is on, read from its
  Reels, which is what a cut then uses. The sentence is true now and was not then, but it is a change a customer
  can see. The panel is not drawn by any test and was not opened in a browser for this.
- Nothing on the screen changes a cut before the profile is confirmed, unless the customer asks for their own
  preference to be removed or changed now and agrees to a sentence that says what that does (section 13).
- #461 is on main, which is what production is built from (the build that followed the merge was still running
  when this was written): the study's routes answer 404 while the switch is off, and nothing calls the pick-up
  job, because `editing-dna-cron.sql` has not been run. It must not be run before the tables
  exist and an account is switched on.
- The real Instagram file layout is unchecked. If Reels are served fragmented, no video is read.
- A study sees only the latest sync's 50 posts.
- Everything from #461 on is on main with its last fix unreviewed.
- **Three pieces of the merged work run for every customer today, switch or no switch.** Each is written to do
  nothing while the server's setting is off, and that is tested; none has been watched on production.
  - Each time a cut is built, and each time the editor's style panel loads, the server asks which style system
    governs (#469). With the setting off it answers "the existing behaviour" at once and reads nothing.
  - Each time Settings loads, the server asks whether to show the link to My editing style (#470). With the
    setting off it answers no at once and reads nothing; with it on it waits 1.5 seconds at most.
  - The video editor's save request can carry a list naming what the person changed with their own controls
    (#471). The server reads the list only to decide what to record and records nothing while the setting is
    off; the cut that is saved is the same. The editor's side of this has no test and was not opened in a
    browser before it was merged.
- Four SQL files have not been run on production: `editing-dna.sql`, `editing-dna-feedback.sql`,
  `editing-dna-staging.sql` and `video-observations.sql`. A fifth, `editing-dna-cron.sql`, schedules the pick-up and must wait until the
  tables exist and an account is switched on. None is needed while no account is switched on and `EDITING_DNA_LOOK` is not set. The order when the time comes:
  - `editing-dna.sql`, `editing-dna-feedback.sql` and `editing-dna-staging.sql` **before any account is put on the list**. With an account listed and the staging file not run, the My editing style screen says it could not load, the profile route answers 502, and a confirmed profile is not used by any cut (the cut is made as before);
  - `video-observations.sql` **after `editing-dna.sql`** (it adds a clean-up trigger on that file's video table, and skips it without saying so if the table is not there yet, so it would have to be run again) and **before `EDITING_DNA_LOOK` is set** on any server. With the setting on and the file not run, no look happens.
- The privacy policy (`/privacy`) describes only "Your video style" (up to eight Reels). It does not mention
  what Phase 3 keeps, and has to before any account is switched on:
  - a row for each of a brand's videos a study chose (`editing-dna.sql`): the post's link, its publish date, the
    platform's numbers for it and how it did against the brand's others, why the sample took it, what was
    measured in its file, and a fingerprint of the file. One study takes up to 60; rows are never deleted while
    the brand exists, so further studies add to them (the code reads up to 10,000 for a brand). They go when the
    brand is deleted;
  - for hand edits (`editing-dna-feedback.sql`): which setting changed on a cut, its value before and after,
    and when, for as long as the cut exists, with no person named;
  - for what is staged and chosen on the My editing style screen (`editing-dna-staging.sql`): which of the brand's preferences is set aside until the profile is confirmed and which choice was made where a finding and a preference conflict, each with the person who did it;
  - before `EDITING_DNA_LOOK` is set anywhere, for a look at a video's frames (`video-observations.sql`): that stills of the customer's own videos are sent to the model provider, and that what the model said about how the text on screen is styled (none of its words), and about the framing, the editing techniques and the colour, is kept for that customer, shared by their brands, for as long as the video is in one of their editing profiles; and that where the customer answers a finding made from it, the answer (the parts kept, with a sentence of their counts and its history) is kept with the brand's preferences like any other answer, after the video has gone.
- Known and left for the next slice (consolidated review, 2026-12-05): the decision lock's 30 seconds equals the decision routes' own time limit, with no margin, and compares the server's clock with the database's; a "kept" choice's row is not cleared when its preference is replaced by another (it no longer matches anything); the reader's version number was not raised when it began to refuse two more kinds of file (no stored reading exists yet); the settings page and the editing-style routes load the model client's module though they never call it.
- Phase 2's own live acceptance is still deferred, and Phase 3 stands on it.

## 26. Recommendations

For Phase 4 itself there is no recommendation yet beyond the choice in item 4: Phase 3 is not finished.

Before Phase 4, in this order:

1. Everything is merged, with the last fix of each part from #461 on unreviewed. One review of what is now on
   main would cover them together. The part that most deserves it is the video editor's list of hand changes
   (`components/studio/ClipBuilder.tsx`, from #471): it has no test, was wrong in two reviews running, and is
   loaded by every customer's editor. Opening the editor once in a browser, signed in, and saving a cut would
   show that the save still works as before.
2. Consider one check ahead of Phase 8, as "the smallest necessary test": one real Instagram Reel put through
   the file reader (no model, no cost, no account switched on). Everything Phase 3 measures depends on the
   reader accepting the files Instagram serves, and that is unknown. This brings one Phase 8 check forward and
   needs Noah's word.
3. A study on a real account (Salvo's Pizza, switched on for that account only) is Phase 8 work. If Noah wants
   it sooner, it needs, in this order: `supabase/editing-dna.sql` run on production (the code is merged), and a
   look at whether production's `instagram_connections` table has the two columns the
   study's account check asks for (the brand and its paused mark; without either, every start answers "could
   not load". Not looked at so far: `PERSONAL-DNA.md`, known limits of the run's routes);
   `supabase/editing-dna-cron.sql` run with the cron secret filled in; `supabase/editing-dna-feedback.sql` run too, since switching an account on also switches on the
   recording of hand edits for it; `supabase/editing-dna-staging.sql` run too, before the account is listed (the My editing style screen does not load without it); the privacy policy brought up to date; and item 2 done first.
4. Decide whether the next work is the editor setting pace from a confirmed preference (when this was written,
   the smallest step that would make what a customer confirms change a cut; a confirmed length, item D1, and
   three parts of the captions as seen, item D2, now do), or recognising typography and captions with a model (the larger
   part of the brief, with a real cost per video).

## Questions for Noah

- Uploads that are not MP4 or MOV: refuse, or convert?
- Excluding a reference: should it also exclude the brand's own post of the same file?
- A deleted cut takes its feedback rows with it. Keep them instead?
- Answered by Noah on 2026-12-05: a finding that conflicts with the
  customer's own preference is to offer "Keep my preference", "Use discovered style" and "Customize", with no
  manual delete first. Built in part 13b.
- The privacy policy: who writes the two additions (above, under "Known limitations")? They are needed before
  any account is switched on.
- Answered 2026-12-05: changes made while preparing an unconfirmed profile stay staged until it is confirmed.
  Done in part 13a.
- #471's field on every customer's editor save request is on main now, by Noah's decision when asked. Should
  it still be put behind the switch in a later change?

## Phase 3 closed (2026-12-07)

Phase 3's last items are on branch `p3-close`: the start without videos, and the two tests below. This section
lists; the rules are in `PERSONAL-DNA.md` and each test's state in `ACCEPTANCE-TRACKER.md`, which is up to date
with main as of c18d3616 plus this branch.

**What Phase 3 built** (each a section of `PERSONAL-DNA.md`):
- The study: choosing what to study, reading a video's file (length, cuts, dissolves, how the picture and the
  sound measure, whether speech and music are likely, where on-screen text changes inside a shot), the run and
  the job that picks it up.
- Patterns in a brand's own videos (thirteen measures) and by kind of video.
- A look at a video's stills (text on screen, framing, techniques, colour) and the nine findings from it, with a
  choice of which parts are the customer's; three parts of the captions as seen carried into the editor.
- What was heard: transcripts, readings of how a video is told, and four findings counted and shown.
- My editing style: answers, conflicts with the customer's own preferences, ranges by hand, staging until
  confirmed, the four levels, visual previews, and the start without videos.
- The editor: one style system per cut, a confirmed length held on a suggested post, the captions as seen; a
  personalised cut stays editable (`lib/editingKnowledge/personalizedCutEditable.test.ts`) and its preview and
  export get the same settings (`lib/studioClips/previewExportSettings.test.ts`).
- Hand edits recorded as feedback; nothing reads them.

**Behind which setting** (all off everywhere): the account switch, Phase 2's `EDITING_KNOWLEDGE` with the account
listed (everything of Phase 3 for that account); `EDITING_DNA_LOOK` (a look at stills); `EDITING_DNA_TRANSCRIPT`
(`reuse` or `1`) and `EDITING_DNA_STORY` (what was heard); `EDITING_DNA_KINDS` (answers for a kind and a cut that
names one). Each `_MAX_USD` setting can only lower a ceiling.

**SQL the owner still has to run**, none yet on production: `editing-dna.sql`, `editing-dna-feedback.sql`,
`editing-dna-staging.sql` before any account is listed; `video-observations.sql` after `editing-dna.sql` and
before any of the look or heard settings is set; `editing-dna-kinds.sql` before `EDITING_DNA_KINDS`;
`editing-dna-cron.sql` last, with the cron secret. The order and why: "Known limitations" above and
`PERSONAL-DNA.md`, "Order to run the SQL". The privacy policy must change first (same place).

**Deferred to the consolidated testing stage (Phase 8):** every live model call (a look, a transcript, a
reading), a study on a real account and a real Instagram file, any rendered video and its comparison with the
preview, the My editing style screen used signed in, the two-brand comparison on Keybits and Salvo's Pizza, and
the brief's separate real-world tests. Not built and not deferred: adding a reference or an upload, a reading of
a reference, and anything that reads the hand-edit feedback.
