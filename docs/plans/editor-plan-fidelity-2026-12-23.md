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
- [ ] 2. The script's On screen lines are required: all of them, in order, word for word, each inside its beat.
      Check after the cut and repair or say why (the existing "carried out or answered with why" rule). The script
      stays labelled as SOCIA-written text (Noah's rule: SOCIA's guidance is never read as the customer's
      request); what makes the lines required is that the person chose to make this script. My reading: tell Noah.
- [ ] 3. Length follows the script's times when it gives them; the "15 to 30 seconds" guide line is dropped then.
- [ ] 4. Reading time: every line stays long enough to read and does not run past its beat; re-pacing keeps both.
- [ ] 5. No default end card ask when the script gives its own closing lines; the note and the card agree.
- [ ] 6. Designed text by default: bold sans line plus italic serif key words, settle entrance, soft shade, accent
      taken from the video; replaces the copied account look as the starting look (a look the person chose
      still wins). Push-in on shots if not already on.
- [ ] 7. The summary line states what was made (sound on or off, number of lines).
- [ ] 8. Tests, type check, lint, antiSlop and designBudget, full suite; lab browser check; qa; sentinel.
- [ ] 9. PR; ask Noah to merge; real remake of the Salvo's script needs his go (credits).

## Where this stopped (2026-12-23, disk full)

The Mac's disk filled (about 0.1 GB free) and no command could run. Step 1 is committed (91503beb). Steps 2
and 3 were written but the edit command never ran, so none of it is in the files. To redo:

- `lib/assistant/editorBrief.ts`: add `scriptBeats(body)` (reads "N. A to Bs" heads and "On screen:" lines, quoted
  lines split on "then"), `scriptSeconds`, `scriptGuide` (SOCIA's guidance: about N seconds, one part per beat,
  every On screen line word for word inside its beat, one after the other, no other text, no other closing ask or
  end card), `scriptCheckLines` (one check line per on-screen line plus the length).
- `components/studio/QuickEdit.tsx` near line 457: when there is no plan and no reference and `scriptGuide(choice.prompt)`
  is not null, drop ", 15 to 30 seconds" from `PICTURE_BRIEF` and put the script guide before it.
- `lib/studioClips/requestCheckRun.ts`: new arg `scriptLines?: string[]`, appended to the plan lines.
- `app/api/studio/builds/[id]/check/route.ts`: pass `scriptLines: scriptCheckLines(brief.prompt ?? brief.expanded)`.
- Tests in `lib/assistant/editorBrief.test.ts` on the fixture: beats [0,4] [4,13] [13,23] [23,31] [31,38], line
  counts 1, 2, 2, 1, 3, 38 seconds, and no beats found in words a person typed.

Steps 4 to 9 not started.

## Risks

- Mac disk under 0.3 GB free on 2026-12-23: test runs can fail for that reason alone.
- Weekly usage 29% against Noah's 35% stop (resets 2026-12-27 07:00 UTC).
- No keyword detectors for creative instructions: parsing SOCIA's own script format (its fixed headings) is
  structure, not interpretation; anything a person typed freely stays with the model.
