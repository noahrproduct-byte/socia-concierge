# Editor: make the plan's video, with designed text (2026-12-23)

Branch `editor-plan-fidelity` (from origin/main 610c1bbc), worktree `.claude/worktrees/brand-workspace-pin`.
Noah's word, 2026-12-23: "yes build all the fixes and make the designed text to match the video. It should match
the theme of the video... always try to make it premium, very good looking, just like how yours was... Your
animations were really good. It should make the same thing as well. Apply all these changes."
Not authorised: merging, deploying, paid AI calls (a real remake costs credits). Open a PR and ask.

## What happened (evidence)

Noah gave SOCIA's editor 8 food clips and a five-beat script ("Salvo's holiday gift and catering", 38 s, each
beat with Film / On screen / Say / Transition, then "Your lines:"). Build `12106c38-21ff-456b-9824-127c3fd32be2`
(Salvo's Pizza workspace) came out 28.3 s, 9 cuts. Read from `GET /api/studio/builds/<id>`:

- `edl.brief.prompt` null; `edl.brief.expanded` is the script cut at exactly 1,500 characters, ending mid-sentence
  in beat 4 ("...slide left across the food. Use"). The editor never saw "Need catering? There's still time." or
  the three closing lines. The script format is written by `lib/assistant/brief.ts` (`full_script`). Caps seen:
  `lib/studioClips/creativePlan.ts:74` and `lib/videoWorkspace.ts:344` (`script` 1,500), `PLAN_GUIDE_MAX` 1,500,
  `PROMPT_MAX` 2,000 (`lib/studioClips/reference.ts`), `QuickEdit.tsx:237` slices a handed prompt. Which one cut
  this build: `app/(app)/studio/page.tsx:70`, `prompt: brief.trim().slice(0, 1500)` on the `?brief=` hand-off
  (`from: "post"`). The text then goes in as SOCIA's (`sociaText` handed, `expanded`). Also
  `lib/assistant/editorBrief.ts` `editorPrompt` cuts the end of a long script with an ellipsis, and the server
  bounds every part at `PROMPT_MAX` 2,000 (`cleanPrompt`); the whole Salvo's script is about 2,400 characters.
- `edl.brief.guide` starts with `PICTURE_BRIEF` (`lib/studioClips/quickEdit.ts:185`) including "15 to 30 seconds";
  `QuickEdit.tsx:457` only removes that when `choice.plan`, a set duration or a reference exists.
- All five text lines use `presetId: "caption_bar"`; `textLook` "clean"; the look was read from the account's past
  videos ("regular to semibold sans... small to medium"). The italic serif exists (`lib/studioClips/style.ts`,
  `fontMatch.ts`, `components/fonts/instrumentSerif.ts`).
- Text times: "Every guest gets a special holiday surprise" 7.6 to 8.75 s (1.2 s); "Pizza. Pasta. Stromboli."
  9.6 to 19.9 s. Notes say SOCIA re-paced the cut after placing lines.
- `edl.endCard` = `{cta: "Comment your favorite", location, site}` while a note says "End-card ask left empty".
- The request check is sent an empty ask when the box text is SOCIA's (`QuickEdit.tsx:700`,
  `asked: choice.helper ? "" : ask`), so nothing checked the script's lines.
- The summary line says "the real sound of the work, one designed line of text"; every clip is muted and there
  are five lines.

The video Noah liked (made by hand): `demo-video/src/salvo-holiday/Reel.tsx`. Its text: a bold sans line
(Montserrat 800) plus the key words big in Instrument Serif italic, white, soft shadow, no box, upper third, a
soft top shade behind it; each line settles in over 6 frames (blur 10 px to 0, scale 1.08 to 1), fades in 5;
every shot pushes in 3.5%; hard cuts; each line stays inside its own beat.

Root cause of the lost beats, confirmed 2026-12-23: Ask SOCIA's "Open in the editor" link
(`components/AskSocia.tsx:141`) puts `a.draft.body.slice(0, 1500)` in `?brief=`, and the Studio page cuts it at
1,500 again. `editorPrompt` (same file family, used for the "add clips" path at `AskSocia.tsx:281`) is the
better hand-off but still cuts the end.

Design for step 1: one pure function in `lib/assistant/editorBrief.ts` that fits a script to a length by
priority, used by the link, the page and `editorPrompt`: keep the title, every beat's time and every
"On screen:" line always; drop the "Your lines:", Caption, Sound and Filming notes blocks first; then drop
"Transition:" lines; then keep only the first sentence of each "Film:" line; then drop a "Say:" line that
repeats its "On screen:" line; never cut in the middle. Tests with the Salvo's script as the fixture
(`demo-video/src/salvo-holiday/Reel.tsx` has the ten lines; the full script is in docs/log.md's session).

## Steps

- [x] 1. (done: `fitScript` in `lib/assistant/editorBrief.ts`, used by the Ask SOCIA link, the Studio page and
      `editorPrompt`; fixture `lib/assistant/fixtures/salvo-holiday-script.txt` is Noah's pasted script; 9 tests pass)
      Trace how the script reached the editor and remove the cut: a handed script or plan is carried whole.
      Where length must be bounded, shorten Film and Transition lines first; never drop an On screen line.
- [x] 2. The script's On screen lines are required: all of them, in order, word for word, each inside its beat.
      Check after the cut and repair or say why (the existing "carried out or answered with why" rule). The script
      stays labelled as SOCIA-written text (Noah's rule: SOCIA's guidance is never read as the customer's
      request); what makes the lines required is that the person chose to make this script. My reading: tell Noah.
- [x] 3. Length follows the script's times when it gives them; the "15 to 30 seconds" guide line is dropped then.
- [x] 4. Reading time: every line stays long enough to read and does not run past its beat; re-pacing keeps both.
- [x] 5. No default end card ask when the script gives its own closing lines; the note and the card agree.
- [x] 6. Designed text by default: bold sans line plus italic serif key words, settle entrance, soft shade, accent
      taken from the video; replaces the copied account look as the starting look (a look the person chose
      still wins). Push-in on shots if not already on.
- [x] 7. The summary line states what was made (sound on or off, number of lines).
- [ ] 8. Tests, type check, lint, antiSlop and designBudget, full suite; lab browser check; qa; sentinel.
- [ ] 9. PR; ask Noah to merge; real remake of the Salvo's script needs his go (credits).

## Progress (2026-12-23, after the disk was freed)

- Steps 2, 3 and 5 committed (b2c5f18c, 15b2089e): `scriptBeats`, `scriptSeconds`, `scriptGuide`,
  `scriptCheckLines` in `lib/assistant/editorBrief.ts`; `QuickEdit.tsx` puts the script guide before
  `PICTURE_BRIEF` and drops "15 to 30 seconds"; the check route passes `scriptLines`; `fixInstruction` keeps whole
  fixes up to `FIX_CHARS` 1,200. The ending rule is a guide line and a check line (model-level, so a person's own
  typed ask for an ending still wins). The end card's "Comment your favorite" probably came from an earlier
  correction for the brand (lessons), not a default: not confirmed.
- Known limit: the check runs with `noRemake: "first"`, so a wrong length cannot be fixed after the cut; the
  guide has to get it right the first time. Only a real remake (credits, Noah's go) shows whether it does.
- Left: 4 (reading time), 6 (designed text default, settle entrance, push-in), 7 (summary line), 8, 9.

## Map of the text system (read 2026-12-23, for steps 4, 6, 7)

- Presets: `TEXT_PRESETS` in `lib/textPresets.ts:118-206`. `hook_pair` (:122-131) is already the wanted look:
  Montserrat 800 lead plus Instrument Serif italic 400 key, shadow, top, pop. The split is a `\n` in the text:
  first line sans, the rest serif; a single line draws all serif. `asHookPair(text)` (:266) makes the split but
  only a test calls it (null under 3 words or key over 14 characters). `hook_pair.maxChars` is 34; `fitLine`
  (:337) sends longer lines to `caption_bar`.
- The model gives only at/end/text/role (`lib/studioClips/analysis.ts:389`); presets are assigned in code.
  Fresh cuts: `presetForLine` (`lib/textPresets.ts:256`, called at `lib/studioClips/edl.ts:486`). Other
  `caption_bar` defaults: `presetForRole` :290 (stored cuts, leave), `fitLine` :340, `newCut.ts:49`,
  `overlay.ts:66`, `numberedPick.ts:109`, `lib/studioFixes.ts:53`.
- The current default is a recorded decision ("never the default", `textPresets.ts:251`,
  `lib/editingKnowledge/seed/techniques.ts:125`), pinned by `lib/studioClips/defaultLook.test.ts:183-184, :208`.
  Noah's word on 2026-12-23 replaces it: update the comment, the seed and those tests, and say so.
- Theme: `DEFAULT_THEME_ID = "clean"` (`themes/index.ts:27`), `clean.json:30-31` `titlePreset: "hook_title"`,
  `titleAnimation: "settle"`; `applyTheme` sets titlePreset on opening lines only (`themes/apply.ts:153-162`).
  The account's read look sets font and accent only (`styleTemplates.ts:82`), not presets.
- Drawing: preview and export share `components/studio/remotion/ClipComposition.tsx`; `TextLayer` (:154) draws a
  canvas PNG via `lib/textRender.ts:285`. Settle exists (:200-207): 5 frames, blur 8 px, scale 1.08, skipped when
  textBox is "outline"; fade out 3 frames (:180). Serif italic is in `public/fonts/editor/manifest.json`.
- Push-in exists: `segment.motion.zoom` (`motion.ts:53`), defaulted from theme `motion.zoom`
  (`themes/apply.ts:100`); `clean.json:50` is `kind: "none"`; editorial.json is in, 1 to 1.05. Setting clean to
  in, 1 to 1.035 covers every unlocked shot (also stored "clean" cuts when re-themed).
- Timing: `minReadSec` (`pacing.ts:70`) 0.8 s + 0.045 s per character, 1 to 4 s, enforced in `applyPacing`
  (:153-160). `fitTextToShots` (`cutCheck.ts:157`) only trims a spill under 0.6 s: no hard rule that a line ends
  with its shot, and nothing caps how long a line stays (the 10 s "Pizza. Pasta. Stromboli.").
- Summary: `EDIT_STYLES.process.summary` (`profiles.ts:40`), fixed copy, used by `styleNote` (:266) and
  `ClipBuilder.tsx:1360`; snapshots contain it.
- Traps: `keepBriefWords` (`briefIntent.ts:72-94`) turns an added `\n` into a space on lines the person quoted,
  and `asNewCut` runs it late, so a quoted pair would draw all serif; `cleanLook` (`keepWords.ts:341`) turns
  short `caption_bar` lines into `hook_title`.
- The Mac's disk filled a second time right after this was read; commands stopped again.

## Step 6 as built (uncommitted until tests pass)

- `designedLine(text)` in `lib/textPresets.ts` (lead up to 26 characters, key up to 30); `lib/studioClips/edl.ts`
  uses it for fresh lines without a preset, as `hook_pair`; too long means the old plain look.
- `themes/apply.ts` keeps an opening `hook_pair` under the Clean theme's `hook_title`.
- `lib/textRender.ts` `renderTextLayer`: a line with a lead that is too long draws as a plain Caption, never nothing.
- `briefIntent.ts` `keepBriefWords` keeps the pair's line break on a quoted line.
- `themes/clean.json` zoom: in, 1 to 1.035 (push-in on every unlocked shot).
- `lib/editingKnowledge/seed/techniques.ts` `clean-default-text` reworded for Noah's 2026-12-23 word.
- The settle entrance already existed (5 frames, blur 8 px, scale 1.08) for text without an outline: not changed.
- Next: run the whole suite, fix pinned tests and snapshots (`defaultLook.test.ts:183`, any fresh-cut fixture),
  add tests for `designedLine` with the nine Salvo's lines, then steps 4 and 7.

## Step 6 test fallout (2026-12-23): 28 failing tests in `npx vitest run lib`, by group

Committed as WIP so nothing is lost. Each group must be read, not blindly regenerated:

1. Parity suites that pin main's exact model params and saved rows: `cutInputs.parity.test.ts` (4),
   `cutKnowledge.wiring.test.ts` (3), `cutKnowledgeOn.parity.test.ts` (2), `brandLook.parity.test.ts` (1),
   `existingStyleReader.test.ts` (1, "equals the package acdc58a0's code"), the pinned seed ("update PINNED only
   on purpose", "regenerate with `node scripts/editing-knowledge-seed.mjs`"), `creativeDecision/plan.test.ts`
   (guide size and price). Cause: the reworded `clean-default-text` seed entry, the saved lines' `presetId` and
   text break, and the Clean theme's zoom. Question to settle first: whether the seed rewording should instead
   be a new seed version (the tests speak of seed versions), and whether "switch off" paths (EDITING_KNOWLEDGE
   off) must stay byte-for-byte main's, in which case the designed default needs to sit where those paths
   do not pass, or the pins are updated on purpose with Noah's word cited.
2. `defaultLook.test.ts` (9): the 2026-11-29 decision tests ("drawn plain: no box, no italic"), quoted-line
   tests. Update to the 2026-12-23 rule; check the quoted-line ones are only about the look, not lost words.
3. Theme zoom: "keeps its camera move and its speed through the theme", "a move on the middle part stays there".
   Check whether the Clean push-in overrides or adds to a director's move; it must not.
4. "A → B reads A to B; edge arrows go; the person's own lines are kept", "the person's line a step dropped
   comes back on the saying it was on": check for a real behaviour change (the line break inside kept lines).

## Built, 2026-12-23 (all committed; whole suite green apart from one timing test that passes alone)

- Step 6: `designedLine` (lead up to 26, key up to 30 characters; break at the last sentence end, comma, "+" or
  "&", else before the last word or two). The words are stored as written with `designed: true` and
  `presetId: "hook_pair"`; the break is made when the line is drawn (`ClipComposition.tsx` TextLayer). A stored
  Hook Pair line without the flag draws as before. Too long for a pair: the old plain look. `renderTextLayer`
  draws a too-long pair as a plain Caption rather than nothing. Clean theme: push-in 1 to 1.035 with
  `quietOnly` (schema field added) so talking takes cut into parts do not jump. Settle entrance already existed.
- Measured in the browser with the editor's real fonts at 1080 wide (827 px available): the eight Salvo's lines
  fit (widest bold lead 778 px at 56 px). Seen drawn in `/dev/studio-lab?screen=editor` (lab fixture line t1 is
  now designed): bold "Wait for the cheese", italic serif "pull" (before the last-word tweak).
- Recorded cuts in `lib/studioClips/__snapshots__` changed only in `presetId`, `designed`, `motion.zoom` and the
  style note wording; `cutFunctions.flag-off.before-record.json` aligned by script after checking the rows
  matched apart from those fields.
- NOT changed: the pinned editing-knowledge entry `clean-default-text` still says "no italic or script face".
  Changing it needs its paid evaluation and the seed SQL in production: Noah's decision.
- Step 4: `fitTextToShots` leaves a line alone unless three quarters of its reading time remains; `applyPacing`
  caps a line SOCIA placed at `PACING.holdMaxSec` 6 s (or 1.5 times its reading time). The exact step that cut
  "Every guest gets..." to 1.2 s on build 12106c38 was not traced.
- Step 7: the style note and the editor line say "That style goes for:".
- Not done: the first script line (78 characters) is too long for designed text and stays plain; a long hook
  could be shown as two designed moments, which needs the model or the script writer to split it. No real
  remake has been run (credits). Sentinel and qa reviews, PR.

## Review round 1, 2026-12-23: sentinel FAIL, qa FAIL (first fail for each)

Sentinel's blocker and how it was fixed:

- A cut held at most five text lines (`MAX_TEXT_LAYERS`), so the script's nine could never all be on it, and a
  repair that added the missing ones lost them at the next save. The most is now 12. How many lines a cut should
  have is still the editor's decision (the editing prompt says 0, 1 or 2 without a script); 12 is only what a
  video can hold. Test: the nine Salvo's lines through `validateEdl` (fresh) and `revalidateEdl`.

Should-fix, all fixed:

- A length the person chose stands: `scriptGuide(body, { length: false })` gives the beats and the lines without
  the seconds, and the check has no length line.
- The check holds the cut only to what the editor was told (`scriptChecksFor`): nothing when the stored guidance
  does not start with the script guide (a reference or a production plan set the video).
- The check finds the script in `prompt`, or in `expanded` when the person's own words are in `prompt`.
- Editing a designed line in the text panel no longer cuts it at 34 characters (`DESIGNED_MAX` 57), and the hint
  under it says what a designed line does.
- Tell SOCIA's `text_add` makes designed text when the words allow and no theme sets another look; `text_edit`
  keeps a designed line designed when its new words still fit; `newCut.ts` restores a quoted line as designed.

qa's findings, fixed: one numbered line with times is not a script (two beats needed, in every helper);
`designedLine` no longer leaves a scrap on either side ("I" over "tried it", "Dec." over "25").

Left, with the reason:

- `designedLine` joins a third typed line onto the second: the Hook Pair has two parts; the words are kept.
- `quietOnly` reads the transcript, the only sign of speech at that step; a muted shot with background talk only
  misses a 3.5% push-in.
- The editing prompt (`analysis.ts:516`) still tells the model lines are set with "no italic, no script face".
  It is the main cut prompt, recorded in nine files, and rewording it wants a real run to judge: put to Noah
  together with the pinned knowledge entry.
- Full-suite failures in both reviewers' runs were 5 s time limits on a machine at load 100+, in files this branch
  does not touch; each passed alone.

## Review round 2, 2026-12-23: sentinel FAIL (second fail: the task is Blocked for Noah, board row EP1)

Sentinel confirmed fixed: the five-line cap (all nine lines survive a new cut, pacing, shot fitting, the finished
repair and a save), the check's scope, the script found in `expanded`, typing in a designed line, Tell SOCIA's
added and edited lines, the panel hint. It found, in the round 1 fixes:

- Blocker A: the "person chose a length" test used `creative.durationSec`, which also holds SOCIA's own
  recommendation, and the recommendation read a script's "1. 0 to 5s" as "about 15 seconds". A script whose first
  beat ends at 5 s or later lost its own length and the guide spoke of a length "the person chose".
- Should-fix B: changing a designed line's look cut its words to the new look's limit.
- Should-fix C: `numberedPick.ts` still assumed five lines.
- Nit D: with nine lines, the reading-time extension can leave two close lines up at once for half a second.

Fixes written and tested after the fail, NOT reviewed (head of the branch, "WIP round 2 fixes"):

- A: `recommend` (creative.ts) reads no length from a timed script; QuickEdit passes `length: false` only when
  the person set a length themselves (`mine`) or through a style they chose (`chose`).
- B: changing the look keeps the words whole; typing never cuts existing words, it only stops the line growing
  past the look's limit; picking Hook Pair on a line that can be set as designed text marks it designed.
- C: `numberedPick.ts` uses `MAX_TEXT_LAYERS`.
- D: not done.

qa's second round also FAILED at 69e2a19e, on one item: `designedLine("See you at 6 🕕")` left a key of one figure
("6 🕕"). Its other five checks passed (type check, lint, 1,877 targeted tests, the script helpers, nine lines
through a cut and a save, Tell SOCIA's lines). Fixed and tested after the fail, not reviewed: the key takes the
word before it. qa also listed breaks that read a little off and are left: "Ask Dr. / Lee about it", "We do / it
all", "Is it just me or is / it hot"; and an 81-character edit is still shortened at a whole word by the older
`fitLine` rule.

A third review round needs Noah's word.

## Review round 3, 2026-12-23 (Noah: "yes, do a third round"): sentinel PASS, qa PASS at 048a449b

- sentinel: PASS, no blockers. A, B, C and the "See you at 6" break confirmed fixed; round 1 finding 2 fixed for a
  chosen setting. One should-fix: a length typed in words above a script ("Make it 20 seconds.") is no longer
  read, so the guide states the script's length against the typed one (the person's words still reach the editor
  in `prompt`). Four nits in the text panel: a false "Too long" note on some designed lines (there before this
  branch), picking Hook Pair again on a line with a typed break drops its designed mark, a line too long for a
  new look can be blank in the preview until saved, typing in the middle of an over-long line removes its last
  character.
- qa: PASS on all seven checks. Type check clean, lint clean on the 34 changed files, 1,859 targeted tests, the
  ratchet unchanged, full suite 828 files / 8,837 tests passed with no failures. Breaks that still read a little
  off are recorded above.
- Known limits, left on purpose: D (two close lines can overlap for about half a second after the reading-time
  extension); the 78-character opening hook stays plain; a third typed line joins the second.
- The should-fix and the nits go with the next branch (`script-voiceover`, stacked on this one), reviewed there.
- Not done by any review: a real remake in the browser.

## Voiceover from the script (branch `script-voiceover`, stacked on this one; board row EP2)

Noah, 2026-12-23: "I also want to implement the voiceovers as well. Voiceover should be a thing as well."
SOCIA already had a voiceover (Add a voiceover in the editor: a voice, a script the person approves, audio made
with the video). What was missing for a script from Ask SOCIA: its own "Say:" lines never reached that option.

- [x] `scriptSpoken` (lib/assistant/editorBrief.ts): each beat's Say line, in order, from SOCIA's fixed script
  format only. Add a voiceover now starts on those words as the person's own script, to read, edit and approve.
  Nothing is written, counted or voiced until they approve (Noah's 2026-11-12 rule stands: a voiceover is an
  option, never automatic).
- [x] An approved script is read word for word (`approvedLines`, lib/studioClips/voiceover.ts): the model only
  splits and times it; a changed, dropped or added word falls back to the script's own paragraphs. Before, a line
  longer than its shot was cut back to a comma (the Salvo's third line would have lost "all made fresh here in
  Hermitage").
- [x] A cut that follows a script does not turn voice captions on by itself: the script's on-screen lines are the
  text. The result note says so and where to turn them on.
- [x] The voiceover step's length reads the script's seconds, not a beat's.
- [x] Round 3 should-fix: a length typed above the beats is read again (`scriptIntro`); none is read from a script
  SOCIA wrote. Text panel nits 2, 3 and 5 fixed; nit 4 (blank preview until saved) left: the note under the line
  says so and the save moves it to Caption.
- [ ] Review: sentinel and qa.
  - Round 1 at 5880e66e: sentinel FAIL, qa FAIL (first fail each). Blockers: (1) remounting Add a voiceover put the
    script's lines back under an approval given to other words; (2) the fallback sentence split lost words before
    a full stop with no space after it ("$4.99", "salvos.com", "a.m."). Should-fix: a model answer that drops a
    "$" or "%" was accepted; captions the person chose were switched off on a script cut; the editor's own Add a
    voiceover still turned captions on for a script cut; a long script can lose a Say line before the voiceover
    sees it; Say lines over 800 characters were cut mid-word; a line over 400 characters was shortened on a later
    save; scriptSpoken edge cases (words under the heading, quoted lines, a trailing paragraph, directions in
    brackets); the model prompt still allowed leaving sentences out.
  - Fixes written (uncommitted until type check and tests pass): an approval is bound to the exact words
    (QuickEdit `voiceApprovedWords`) and Add a voiceover reopens on the words the video already holds; `sentences`
    splits only at a sentence end followed by a space and the split is checked to lose nothing; `tight` compares
    everything but spaces, quote marks and apostrophes; `boundLines` splits lines over LINE_MAX (400) and joins
    the shortest neighbours past MAX_LINES; `wholeParagraphs` keeps whole paragraphs under 800 with a notice;
    the note says when fewer beats have words than the script has beats; captions go on when the person chose
    them (`captions: true` to the voiceover route); ClipBuilder checks `followsScript`; prompt sentence updated.
  - Left with a reason: sentinel finding 4 (a script's own title that names seconds, once the person edits the
    text, is read as their length): a script whose title says 30 seconds and whose beats run to 38 contradicts
    itself, and the words above the beats are the only place a person can type a length.
  - Round 2 at 5eb6e235: sentinel PASS, qa PASS (all eight checks; full suite 8,856 passed, two 5 s time limits
    under load in files the diff does not touch, both passing alone). Both round 1 blockers confirmed fixed.
  - After round 2, two of sentinel's should-fixes were corrected (targeted re-check asked for): a Say line that
    starts with a quoted phrase is left as written instead of keeping only the quoted part (A, a regression from
    the round 1 fix); a model answer that drops an apostrophe inside a word ("We're" to "Were") is not used (C).
  - Still open, none blocking (sentinel round 2): B the voiceover box keeps its words when the script's Say line
    is edited afterwards; D captions asked for in typed words above a script are not turned on with the voice;
    E a very long script can join a trailing paragraph (hashtags) onto the last Say line when it is fitted;
    F a script title that names seconds counts as the person's length once they edit the text; G an en dash in an
    approved line is read as a comma; H a second paragraph under one Say heading is left out, and "No dialogue"
    is offered as words; I going back to "The style's own" captions still counts as choosing captions; J the
    left-out notice and the "have none here" note can both show. qa: a single sentence over 800 characters shows
    an empty box with no notice.
  - No browser check of the voiceover option by anyone, and no real audio: the real remake is still owed.
- [ ] A real remake of the Salvo's script with the voiceover on (needs Noah signed in on the local server).

## Risks

- Mac disk under 0.3 GB free on 2026-12-23: test runs can fail for that reason alone.
- Weekly usage 29% against Noah's 35% stop (resets 2026-12-27 07:00 UTC).
- No keyword detectors for creative instructions: parsing SOCIA's own script format (its fixed headings) is
  structure, not interpretation; anything a person typed freely stays with the model.

## Real remake, 2026-12-23 (local copy of script-voiceover at 25d2a18c, Noah signed in, Salvo's Pizza)

Run from the Ask SOCIA handoff link with the Salvo's script, six of the seven clips reused from stored footage
(copy_38C44813 is not in the stored list), no voiceover. Two makes, 3 credits each: the first was cut off when
Chrome dropped the background tab after the model's first pass (build 8d5d8915, 29 s, lines overlapping, never
checked or rendered); the second ran to the end (build b2eae52a, project 9e73ad30).

What the finished video shows (read from the saved cut and from frames of the rendered file):
- Length 37.1 s for a 38 s script, 9 shots from all 6 clips, 1080 x 1920. PASS.
- Order of beats follows the script; every shot has the slow push-in. PASS.
- Designed text (bold sans line + italic serif word) on six lines; the 78-character opening line stays plain
  (known limit). PASS with that limit.
- No added end card; the last shot is the Salvo's box. PASS.
- On-screen lines: 7 of 9. FAIL. "Call today to place your holiday order" was put in the cut's `cta` field and
  is not drawn; "Merry Christmas from our family to yours" is not in the cut at all. No text after 26.3 s, so
  the last 11 seconds are bare. SOCIA's own notes still say all nine lines are used.
- The result screen says "SOCIA wrote the words on screen from what it saw in the clips" for lines that are the
  person's own script. Wrong label.
- Voiceover: the option opens on "Write my own script" with the five Say lines and "About 33 seconds to say for
  a 38-second video" (seen on screen). No audio could be made: the local copy has no voice service key
  ("Voiceovers aren't set up on SOCIA yet"), so the voice itself is still untested.
- Nothing was published, scheduled or saved as a draft.

### What the remake's own check said (result screen, "What SOCIA did")

"Changed before showing you: no ending card." "2 steps SOCIA proposed did not fit the editor and were left out."
"Checked against your video plan: 11 parts, 8 already in the cut."

Reading (mine, not yet proven in code): the script's lines did reach the request check (they are in
`brief.expanded`, because SOCIA wrote the prompt; `scriptChecksFor` falls back to it). The check found three
parts missing. Its two "add this line" steps were not in a shape the editor accepts and were dropped, and the
"no ending card" change removed a closing text that was the script's own last line (the model's first pass in
build 8d5d8915 had "Merry Christmas from our family to yours" as a text layer and "Call today..." in `cta`,
which is a note and is never drawn, edl.ts:684). The screen never says which lines are missing.

### The script's last lines (board row EP3, branch `script-last-lines` on top of `script-voiceover`)

- [x] A script line the finished cut lacks is put on inside its own beat, with no model call:
      `lib/studioClips/scriptLinesFill.ts` `fillScriptLines`, run at the end of the check route
      (`app/api/studio/builds/[id]/check/route.ts`) on a cut that follows a script. The beat's lines share the
      beat's part of the video in the script's order; a beat with all its lines is untouched; a line the person
      timed is never moved. Test uses the cut the real remake produced (7 lines in, 9 out, none up together).
- [x] The result names what it did ("Put on 2 lines of your script that the cut was missing: ...") and names any
      line there was no room for (the cut holds 12 text layers).
- [x] The result screen says "The words on screen are your script's own lines" on a cut that follows a script,
      not "SOCIA wrote the words on screen from what it saw in the clips" (QuickEdit `result.scripted`).
- [ ] Not done, and not needed for the outcome: why the check's own add-line steps were rejected (the raw steps
      are not kept anywhere I can read without a paid call), and whether its "no ending card" change removed a
      script line. `cta` is still a note that is never drawn; with the fill step a script line placed there is
      put on as text.
- [x] Review round 1 (sentinel, qa), 2026-12-23 at 881b2123: FAILED. It worked on the Salvo's cut, but: added lines
      could sit on top of other text (a line the person timed, a reworded or merged line, any other layer); a line
      over 80 characters was added twice; a line used in two beats was matched once; lines could show under a second;
      the person's typed words were not read.
- [ ] One more real remake (3 credits, needs Noah's word), and the voiceover's audio on a copy with the voice key.

### The script's last lines, rewrite (2026-12-24, Noah: "resume the missing-lines fix")

Why now: the first live make with the merged build (2026-12-24, sociaos.com, Salvo's) had 8 of 9 lines; "Call today
to place your holiday order" was missing, with 1.8 s free between the last beat's two lines.

Branch `script-last-lines` with main merged in (text presets, one line at a time). `lib/studioClips/scriptLinesFill.ts`
is rewritten; the step runs in the make screen's check before the lines are parted and the cut repaired.

- [x] Never on top of anything: a missing line goes only in time no other text (any place on the frame) and no
      graphic is on, inside its beat and between the beat's lines before and after it. Times in whole hundredths.
- [x] Room is made the gentle way first: free time for the line's reading time; else the beat's own lines of SOCIA's
      share the beat with it (each at least three quarters of its reading time); else the widest free second or more;
      else the line is named. A line the person timed is never moved or reworded.
- [x] A line stored shortened (too long for the screen) is the same line next time: not added twice. The result says
      it was shortened.
- [x] A line the script uses in two beats is looked for once per use; the one layer goes to the beat it is in.
- [x] No line for under a second (`LINE_MIN_SEC`), none past the ending card, at most 12 text layers.
- [x] The person's typed words: the request check reads them, and a line it judged done is left alone
      (`linesCheckDone`), except a line that sits only in the closing-ask note, which is never drawn. With the check
      off, every missing line is put on, as the script's own guidance asks. The notes and the result screen say
      "your script" only when the script is the person's own text.
- [x] A line SOCIA reworded (most of its words shared, during the beat) gets the script's words back in its own
      time, instead of a second line beside it. Two lines merged into one layer count as on.
- [x] What is said is read from the final cut (after parting and repair): put on, reworded, shortened, not on screen.
- [x] Tests: `scriptLinesFill.test.ts`, 24 tests: the real remake's cut (7 to 9), the live make's cut (8 to 9), each
      finding above, the route's step (`scriptLinesPut`) and its place in the route, and 3,000 generated cuts (no added
      line shares a moment with text or a graphic, none under a second, nothing of the person's moves, a second run
      adds nothing).
- [x] Review round 2, 2026-12-24 at 5122892c: sentinel FAILED. Blocked for Noah (failed twice).
      Blockers: (1) rewording a SOCIA line back to the script's words does not check what else is on screen, so it
      can land on a line the person timed; (2) a missing line the request check called done is neither put on nor
      named; (3) the check's verdict is read only when an item quotes the whole line, so typed words such as
      "say Call now instead of Call today" or "leave out the Merry Christmas line" are undone.
      Should-fix: "found no free moment" is said when the reason is the 12-layer limit or a later repair; a short
      line counts as on when its letters sit inside another word; a different line can be overwritten as reworded;
      a reworded line can stay under a second; the result label lists text that is not the script's.
      Held: added and moved lines never overlap text, run under a second or pass the end (6,000 cuts of sentinel's own).
- [ ] Named limits, left as they are: a line the request check wrongly judged done stays missing and is not named;
      a reworded line that shares under 60% of its words gets the script's line beside it, not in its place; the beat
      times are the script's scaled to the cut's length, so a beat SOCIA cut much shorter gives its line less room.

### The script's last lines, narrowed (2026-12-25, Noah: "yes, narrow it and drop the rewording")

Third attempt, on Noah's word after the board row was Blocked. The step now only ever adds a line.

- [x] No rewording. No line already on the cut has its words changed, whoever wrote it.
- [x] A line is added only when its words are nowhere on the cut (whole words, in order), no line close to it is on
      during its beat (at least two shared words and 60% of them), and the request check still lists the line and
      has no ask of the person's own about it (`linesCheckWants`). With the check off, nothing is added.
- [x] Every line that is not on screen is named, whatever the reason, read from the final cut: put on, shortened,
      "Left alone, because a line close to it is already on screen", "Not on screen from your script ... You can add
      it in the editor, under Words." The untrue "SOCIA found no free moment" is gone.
- [x] A short line is no longer counted as on because its letters sit inside another word, or inside a longer line
      that is itself a script line. A line the script uses twice gets both notes when one use went on and one did not.
      A line that is only emoji is looked for and named. The notes can not throw.
- [x] The result screen's label for a scripted cut is now "The words on screen", with no claim about whose they are.
- [x] Tests: 30 in `scriptLinesFill.test.ts`, including the second review's three blockers as cases. Type check and
      lint clean; whole suite 838 files, 9,019 tests.
- [x] Review round 3, 2026-12-25 at fb16a46e: qa FAILED (sentinel's report came after this was written, see the
      board). Blocked for Noah again.
      Blocker: a typed removal is undone. `linesCheckWants` lets a line on when a request item quotes it whole and is
      not met; "leave out the line <whole line>" is exactly that, because `met` describes the cut before the check's
      own fix took the line off. The same for "say X instead of <whole line>".
      Should-fix: a line used twice can be silent for one use when one close layer covers both; a cut-off long line
      (not marked shortened) counts as on; a line whose words sit inside a longer line elsewhere in the video is
      added again; a second run is not the same object in 15 of 12,000 cuts (the route runs it once).
      Sentinel FAILED it too, same root (`linesCheckWants`), plus: an earlier correction that quotes a line
      ("never put <line> on screen", from a lesson) lets the line on; a paraphrased ask ("leave out the last line",
      "no Christmas greeting at the end") is not seen when the check still lists the plan line. Should-fix: "You can
      add it in the editor" is untrue at 12 lines; the script's own Say text, read as a request, can hold a line
      back; an ask is cut to 160 characters, so a line over about 110 can only be named. Round 2's findings 1, 2, 5
      to 8 are fixed; the close rule hid nothing.
      Held (12,000 cuts, 20,997 lines added): no existing text changed, no overlap with text or graphics, none under
      a second or past the end, nothing of the person's moved, at most 12 layers.
- [ ] Named limits, left as they are: adding depends on the request check listing the line with its words in the
      item, so a check that rewrites its items adds nothing and the line is only named; a line of one template word
      ("Read", "Screen") can be read into another line's item; the finished-video repair, which runs after this step,
      can stretch an old too-short line 0.15 s onto an added one in another place on the frame (1 in 8,000 generated
      cuts in the second review); beat times are the script's scaled to the cut's length.

### The script's last lines, naming only (2026-12-25, Noah: "yes, cut it down to naming only")

Fourth version, on Noah's word after round 3 failed. The step that put lines on is deleted
(`scriptLinesFill.ts`). `lib/studioClips/scriptLinesNamed.ts` only reads the final cut and names lines.

- [x] The cut is never changed: nothing is added, moved or reworded, so nothing the person typed can be undone.
- [x] Each line of the script gets one standing, read from the final cut (after parting and repair): on, cut short,
      close (a line on during its beat shares at least two words and 60% of them), or not on screen.
- [x] Notes: "Cut short on screen: ... You can retype it in the editor, under Words."; "Not word for word on screen
      from your script, but a line close to it is: ..."; "Not on screen from your script: ... You can add it in the
      editor, under Words.", or at 12 lines of text, "... so remove one in the editor, under Words, to add it."
      "the script" when the script is SOCIA's fuller version of what the person typed.
- [x] Round 3's findings that still apply: a line used twice is looked for once per use and the note says which
      time; one longer layer covers one use; a line cut off at 60 letters or marked shortened is named as cut short;
      a line's own layer is not taken as the beginning of a longer line; words inside a longer layer count as on
      wherever the layer is; a repeated line is named once.
- [x] Tests: 16 in `scriptLinesNamed.test.ts` (the real remake's and the live make's cuts, each rule above, 3,000
      generated cuts, the route's order). Type check and lint clean; whole suite 838 files, 9,005 tests.
- [x] Review round 4, 2026-12-25 at 2b4eb1e3: sentinel FAILED (qa's report came after this was written, see the
      board). Blocked for Noah again. The naming itself held (nothing changes the cut, lines named correctly).
      Blocker 1: the lines are named at the check, but SOCIA's own review of the video runs after it in
      `QuickEdit.tsx` (`renderReviewed`) and can remove a text line or a shot; the names are not read again from the
      cut that is rendered, so a line can leave the video unnamed. The fix is to name from the final cut in
      `QuickEdit.tsx`, where the result's notes are built, not in the check route.
      Blocker 2: "You can retype it in the editor" and "You can add it" are untrue for a line over 80 characters
      (89 for a designed line): the editor's box stops there.
      Should-fix: when the check does not answer (429, 500, dropped connection) nothing is named; "$1.50 slices"
      and "$150 slices" count as the same words; the names sit inside the closed "What SOCIA did" section.
      Nits: accents stored two ways; a short line inside an opposite sentence counts as on; `scripted` carries
      "own"/"socia" but the label only tests that it is set.
- [ ] Left for later, if Noah wants nine of nine lines without a tap: make the request check's own "add this line"
      step take a shape the editor accepts. The check has read the person's words; this step has not.

### The script's last lines, named on the make screen (2026-12-25, Noah: "yes, move it to the make screen")

Fifth version, on Noah's word after round 4 failed with both reviewers on the same point.

- [x] The lines are named in `components/studio/QuickEdit.tsx` from `kept`, the cut that is rendered, after SOCIA's
      own review of the video (`renderReviewed`). The check route is main's again, untouched. A failed check no
      longer leaves the lines unnamed.
- [x] The names show as their own lines on the result screen, above the closed "What SOCIA did" section.
- [x] Wording made true: "Cut short on screen: ..." with no advice; a line longer than any style holds (80
      characters) is "longer than a line of text can be", with no "you can add it"; with no room, "one has to come
      off for each line you add"; with room for fewer than are missing, "there is room for only N more"; the close
      note is plural for several lines.
- [x] Numbers, money and percent signs are read exactly ("$1.50" is not "$150", "50% off" is not "$50 off"); an
      accent matches however it is stored; a line shown whole inside another layer is not called cut short.
- [x] Tests: 19 in `scriptLinesNamed.test.ts`. Type check and lint clean. Whole suite: 836 of 838 files in one
      pass (two unrelated files timed out at about 9 s under load, `lib/editingKnowledge/conflicts.test.ts` and
      `lib/studioFixes.test.ts`); both pass alone (22 tests).
- [x] Review round 5, 2026-12-25 at ea4cf43e: sentinel FAILED on wording only (qa's report came after this was
      written, see the board). Blocked for Noah. Round 4's blocker 1 is fixed: `kept` is the cut that is rendered
      on every path, and a failed check no longer matters.
      Blocker: "longer than a line of text can be (80 characters)" is untrue for a designed line, which holds 89
      (`DESIGNED_MAX`), and the length is counted in code units, so a 79-character line with three emoji is told
      it is over 80.
      Should-fix: nothing is named when the person's text has timed beats but no "On screen" lines and SOCIA's
      fuller version has them (`own` should follow `scriptChecksFor`); numbers joined by other signs still read as
      the same ("1/2 price" and "12 price", "5:30" and "530", "$5-10" and "$510"); a script made with a reference
      Reel or a plan names nothing, because the script guide is not set there.
      Nits: "Pick 7,8,9" against "Pick 7, 8, 9" reads as different; "Now here" and "Nowhere" read as the same.
- [ ] Left as they are: a short line counts as on when its words sit whole inside any layer, even an opposite
      sentence ("Open Christmas Day" inside "Not open Christmas Day"); an inch mark in a script line ends the quoted
      line early (the existing script reader); not seen in a browser, since the result screen needs a paid make.

### The script's last lines, the length sentence dropped (2026-12-25, Noah: "yes, drop the length sentence and review again")

Sixth version, on Noah's word after round 5 failed with both reviewers on one sentence.

- [x] A missing line is only named: "Not on screen from your script: ...". Nothing is said about whether it can be
      typed in, because how long a line may be depends on its style (80, or 89 for a designed line). The one
      sentence about adding is the room for it (12 lines of text), which holds for a line of any length.
- [x] Numbers are read with their signs: "1/2" is not "12", "5:30" not "530", "24/7" not "247", "$5-10" not
      "$510", ".50" not "50", "5+" not "5", "1,000" not "1000". Words are no longer run together ("Now here" is
      not "Nowhere"). Spacing and listing commas do not count ("5 %" is "5%", "7,8,9" is "7, 8, 9", "5:30pm" is
      "5:30 PM").
- [x] The script read is the one the checks read: SOCIA's fuller version when the person's own text has timed
      beats but no on-screen lines.
- [x] Tests: 21 in `scriptLinesNamed.test.ts`. Type check and lint clean; whole suite 838 files, 9,010 tests, in
      one pass.
- [x] Review round 6, 2026-12-25 at 26a1e132: sentinel PASSED and qa PASSED, no blockers. qa: whole suite 838
      files and 9,010 tests in one pass, 20,000 generated cuts with no unnamed line and no changed cut, the real
      remake and the live make name the right lines.
- [ ] Open from round 6, should-fix (both reviewers): a line on screen is named as missing when only the spacing
      or punctuation around a number's sign differs ("Open 9-5" against "Open 9 - 5", "24/7" against "24 / 7",
      a phone number written with dots or brackets). It over-names a line, it never hides one.
- [ ] Open from round 6, smaller: a sign in front of a number is ignored ("-20 degrees" reads as "20 degrees",
      "#1 pizza" as "1 pizza", "$5-$10" as "$5 $10"), so a near-twin line can count as on screen.
- [ ] Owed: look at the result screen on the first real scripted make (not seen in a browser yet).
- [ ] Left as they are: a script used with a reference Reel or a plan names nothing, because SOCIA does not treat
      that video as following the script (the existing checks do the same); a short line counts as on when its
      words sit whole inside any layer, even an opposite sentence; an inch mark ends a quoted script line early
      (the existing script reader); not seen in a browser, since the result screen needs a paid make.
