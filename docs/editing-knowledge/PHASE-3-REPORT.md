# Phase 3, Personal Editing DNA: consolidated implementation and acceptance report

State on 2026-12-03, late evening (US Central). This is the report the brief asks for in section 32, written
before Phase 3 is finished, so that what exists, what does not and what has not been checked are in one place. It
is updated as parts land. Nothing in it is a pass: Noah, 2026-12-01, "Do not confuse implementation completion
with final product acceptance."

**What is deferred, by Noah's decision of 2026-12-01, and not done:** every live model evaluation, production
activation, run on real footage and rendered comparison waits for Phase 8 (`ACCEPTANCE-TRACKER.md`;
`docs/editor/CREATIVE_DECISIONS.md` section 16). "Not run" below means deferred there, never passed. If a later
step truly needs a live check sooner, his rule is to report it and ask for "the smallest necessary test".

**In one paragraph.** SOCIA can list a brand's published videos, pick a representative sample, read each video's
file with ffmpeg (length, cuts, silence; no model), and say what the brand's own videos have in common in length
and pace, with counts. The owner can see that on a screen, say yes or no to each finding, mark videos, and
confirm the profile; a cut then reads what they set, through Phase 2's one resolver. **Not built:** anything a
model sees or describes (typography, captions, composition, music, colour, hooks, structure), preferences by kind
of video, a start from uploads or references, forms to add or change a preference, and previews. **Verified by
nothing but automated tests and independent reviews:** all of it, and less than that for three things no test
draws: the My editing style screen (seen once in a browser from a made-up fixture, signed out), the editor's
style panel in the state a confirmed profile puts it in, and the video editor's list of hand changes (not opened
in a browser at all). No part has run on production, on a real account, on a real Instagram file, or produced a
rendered video. Every customer is on the behaviour they had before Phase 3.

## Where the work is

Sixteen pull requests so far. The eleven that are not merged are stacked in this order, each on the one above
it; the last is this report.

| PR | Part | What | Reviews | State |
| --- | --- | --- | --- | --- |
| #454 | 1 | Tables | 3 failed, fixed | Merged on Noah's word, the last fix unreviewed |
| #457, #458 | 2, 3a | Sampling; the file reader | 2 failed each, fixed | Blocked, then merged on Noah's word with the last fixes checked only by their author |
| #459 | 3b | The run | 1 failed, fixed; the second was still running | Merged on Noah's word. That review then failed it; fixed in #460 |
| #460 | 3b fixes | Fixes for #459's second review | Its review was still running | Merged on Noah's word. That review then failed it on three points (among them an exclusion that was not honoured). **The fixes are in #461, which is not merged, so main carries those faults today.** Nothing in the product calls that code |
| #461 | 3c | The route that starts a run and shows progress; the scheduled pick-up | 2 failed, fixed | Blocked for Noah |
| #462 | 4 | What a profile can hold; one mark per style path saying what the editor does with it | 2 failed, fixed | Blocked for Noah |
| #463 | 5 | Patterns in length and pace | 2 failed, fixed | Blocked for Noah |
| #464 | 6 | The same patterns by kind of video | 2 failed, fixed | Blocked for Noah |
| #466 | 7a | The profile as a person is shown it; one gate for every route | 2 failed, fixed | Blocked for Noah |
| #467 | 7b | The customer's marks on a video | 2 failed, fixed | Blocked for Noah |
| #468 | 7c | The customer's decisions | 2 failed, fixed | Blocked for Noah |
| #469 | 9 | One style system for a cut | 2 failed, fixed | Blocked for Noah |
| #470 | 8a | The My editing style screen, first slice | 2 failed, fixed | Blocked for Noah |
| #471 | 10a | What a person changes by hand, kept as evidence | 2 failed, fixed | Blocked for Noah |
| #472 | 11 | This report | first review failed, fixed | In review |

"Blocked for Noah" means two independent reviews failed the change, every finding of both was fixed, and the last
fix has been checked only by its author. A third review and the merge need Noah's word. Every reviewer found that
nothing these changes do can reach a customer while the switch is off, with one exception that is not behaviour
but a field: #471 adds a list to the save request every customer's video editor sends (see "Known limitations").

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

## How each capability is classified

The brief's five classes. Every piece of Phase 3 work below is in exactly one; what Phase 3 reuses and did not
change is marked "existing, unchanged" and is not classified.

- **Verified**: fully implemented and verified. Nothing in Phase 3 is in this class. Verification means a real
  account, a real file or a rendered video, and none has been run.
- **Built, partly verified**: implemented but partially verified. The verification is automated tests and
  independent review, with no live run; where it is less than that (nothing draws it in a test), the row says so.
- **Partly built**: partially implemented. The row says what is missing.
- **Not built**: not implemented.
- **Editor cannot**: unsupported by the current editing engine.

## 1. Existing architecture reused

| What | From | Class |
| --- | --- | --- |
| The preference store, its history, "a weaker observation never replaces a confirmed preference" | Phase 2 (`lib/editingKnowledge/store.ts`) | Built, partly verified |
| The one resolver and the rules that set a cut | Phase 2 (`conflicts.ts`, `personalize.ts`, `cut.ts`) | Built, partly verified |
| The shared style schema and the capability map | Phase 2 (`style.ts`, `capabilities.ts`) | Built, partly verified |
| The account-by-account switch | Phase 2 (`flag.ts`) | Built, partly verified. This work switched no account on; the setting on production cannot be read from the repository |
| The connected account's media | The existing Instagram sync (`lib/instagramSync.ts`) | Existing, unchanged |
| ffmpeg shipped with the server | The existing clip pipeline | Existing, unchanged |
| The design system | `app/styles/*`, `components/system/*` | Existing, unchanged |

Phase 3 added no second place for preferences and no second decision system. One Phase 2 fault was found and
fixed on the way (#466): a path decided by a rejection was read as a confirmed value by the rules, so a rejected
text outline could be switched on. That fix changes Phase 2's own rules (`personalize.ts`, `conflicts.ts`) and
has been checked by no one but its author.

## 2. New architecture implemented

| What | Where | Class |
| --- | --- | --- |
| A profile row per brand (the run, its progress, its sample, its cost, the confirmation) and a row per studied video | `supabase/editing-dna.sql` | Built, partly verified. **Not run on production** |
| Sampling | `lib/editingDna/sampling.ts`, `samplePlan.ts` | Built, partly verified |
| Reading one video's file | `readFile.ts`, `probe.ts`, `measure.ts`, `fingerprint.ts` | Built, partly verified |
| The run: start, pick-ups, who holds it, progress counted from rows, cost once | `run.ts`, `runJob.ts`, `runDeps.ts` | Built, partly verified |
| Patterns, computed when asked and never stored | `patterns.ts`, `pace.ts`, `kindPatterns.ts` | Built, partly verified |
| What the editor does with each style path | `support.ts` | Built, partly verified |
| The profile as a person is shown it | `profileView.ts`, `words.ts` | Built, partly verified |
| The customer's answers and decisions | `answers.ts`, `decisions.ts` | Built, partly verified |
| Which system governs a cut | `authority.ts`, `cutAuthority.ts` | Built, partly verified |
| Feedback from hand edits | `feedback.ts`, `feedbackStore.ts`, `supabase/editing-dna-feedback.sql`, a list sent by the video editor's save (`components/studio/ClipBuilder.tsx`) | Built, partly verified: the table, the recorder and the route by tests; the editor's side by no test and not opened in a browser. **Not run on production** |
| Routes | `app/api/editing-dna/*`, `app/api/jobs/editing-dna` | Built, partly verified. Never called on a deployed server |
| The screen | `app/(app)/settings/editing-style`, `components/editingStyle/` | Built, partly verified, and less than the rest: who gets the page and every sentence on it are tested; the screen itself is drawn by no test and was seen in a browser only from a made-up fixture, signed out |

## 3. Social media content access

| Platform | What SOCIA can read today | Class |
| --- | --- | --- |
| Instagram | The connected account's latest sync: one page of up to 50 posts, each with a file link | Built, partly verified. **The file layout Instagram really serves has not been checked**: the reader takes unfragmented MP4 and MOV only |
| Facebook, YouTube, TikTok | Published details only (no file is fetched) | Partly built: listed as rows, never read |
| Uploads and customer-picked references | A row can hold one | Not built: nothing creates such a row |

## 4. Actual audiovisual analysis

Measured from the file with ffmpeg, no model: length, frame size and rate, where the picture cuts, shot lengths,
the first shot, whether there is sound, and the share that is silence. A file that is damaged, cut off or
fragmented is refused, with the reason kept. **Class: Partly built** (the tracker's word for it too). What is
built is tested on synthetic files only.

Not built: anything described or interpreted. No frame is looked at by a model, no speech is transcribed for this,
no text on screen is read, and music and voice are not told apart from other sound.

## 5 and 6. What can be identified, and what remains uncertain

| Property (brief sections 9 to 17) | Class | Note |
| --- | --- | --- |
| Length; cuts a minute; average shot; first shot; pace of each third; how even the cutting is | Built, partly verified | Eight measures. Cuts are "where the picture changes sharply": a fast pan or a flash can read as a cut. Not checked against real Reels |
| Silence share | Built, partly verified | Stored per video. No pattern is made from it yet |
| Typography (section 9) | Not built | The profile can hold it; nothing recognises it |
| Captions (10) | Not built | |
| Composition, framing (12) | Not built | |
| Transitions and effects (13) | Not built | A cut's kind (hard cut, fade) is not told apart |
| Music, voice, sound effects (14) | Not built | |
| Colour (15) | Not built | |
| Hooks (16), structure (17) | Not built | |

## 7. Profile structure

A profile is not one stored document. It is the profile row, the video rows, the patterns worked out from them
when asked, and the brand's Phase 2 preferences. **Class: Built, partly verified.** The schema can hold 79 style paths.
What the editor does with them today: set by a rule 8, the editor has the operation but no rule sets it 20, the
editor cannot 7, not recorded in the capability map 44.

## 8. Evidence and confidence

Every pattern carries how many videos had the measure, how many agree, which ones, how many of the newest third
agree, and a word (high, medium, low) from those counts by a stated rule. A usual value is stated only when three
in five agree and at least three videos were measured. A reference or an excluded video never counts. **Class:
Partly built.** Not built: confidence that takes the customer's feedback, the kind of video or how well a video
did into account.

## 9. Customer onboarding

**Not built.** There is no first-run flow, no start from uploads or chosen references, and no "choose a
professional style". A brand with nothing studied sees one sentence and one button on the screen.

## 10. The My editing style screen (section 21)

No test draws this screen. "Seen from a fixture" means looked at once in a browser, signed out, with made-up rows
put through the real view; no action has been seen to succeed there, because every request is refused when
signed out. The routes behind the actions are tested.

| The customer can see | Class |
| --- | --- |
| Pacing findings, the videos studied, the evidence for each finding, how consistent it is, the last study's date | Built, partly verified (seen from a fixture only) |
| Kinds of video with their own findings | Partly built: shown (seen from a fixture only), cannot be answered |
| Typography, captions, visuals, music, transitions, hooks | Not built (nothing measures them; the screen says so) |
| Visual previews | Not built |

| The customer can | Class |
| --- | --- |
| Confirm or reject a finding; exclude a video; name its kind; mark a favourite; ask for another study; remove a preference; see why a finding was made; confirm the profile or stop using it | Built, partly verified (routes tested; no action seen to succeed in a browser) |
| See which of their preferences are not used yet (made on the page before the profile is confirmed) | Built, partly verified (seen from a fixture only) |
| Change a preference; add one by hand | Partly built: the routes exist and are tested; there is no form |

## 11. Preference management

**Partly built.** An answer to a finding is told apart from a preference the customer wrote by hand; an
answer never replaces one. A decision that would contradict or repeat the customer's own preference is refused
and names it, by the resolver's own test. Every change is in Phase 2's history with who made it. Known limits:
nothing in the database stops two answers written at the same moment (the code settles them after each answer).
Not built: a form to add or change a preference, "reset everything", and preferences for one kind of video.

## 12. Content-format-specific profiles (section 18)

**Partly built.** Patterns are worked out per kind of video, and say on whose word each video is in a kind.
**Not built:** preferences per kind, answers per kind, and any tie between a brand's own kinds and the style
schema's ten formats. A cut sends no format, so no preference for one kind reaches it.

## 13. Editor integration (section 23)

**Partly built.** Decided once per cut: until the customer confirms the profile, a cut is made as before and
does not read what was made in My editing style; once confirmed, those preferences go through Phase 2's resolver
and rules, and a read of the account's Reels that nobody saved is no longer handed to the cut. Asking which of
the two governs has the same 1.5 second limit as the cut's own knowledge. The editor's style panel is written to
say which is in force; the sentence it picks is tested, but the panel has not been drawn by a test or seen in a
browser in that state. Not built: the ten steps of section 23 as one flow, identifying the kind of video,
verifying the preview and the render. "Make it again" reads no stored preferences at all, as before Phase 3.

## 14 and 15. Supported and unsupported editing operations

Eight style paths have a Phase 2 rule behind them (`support.ts`, on `personalize.ts`): the font, the text
background, the text outline, the text shadow, the caption style, the caption position, the caption background
and the key-word highlight. That is not eight things always set:

- the font is set only when the stored value is an exact match for one of the editor's fonts;
- the text background only when the stored value is none, or a box in black or in white (any other colour is
  not set);
- the text outline sets nothing by itself: it is read only together with the text background;
- the caption box is switched on or off whatever colour was stored, and a caption position's slot is set without
  its exact place;
- the key-word highlight is set in part (chosen key words, and their colour when one is stored), and "no key
  words" only on a cut the person typed nothing for;
- the shadow depends on the cut's own text background.

Everything about length and pace, which is all Phase 3 can find so far, is **not** among the eight: a confirmed
pace reaches the editing model as guidance and no editor setting is made from it.

**What confirming a profile changes on a cut today:**

1. The answers the customer gave on the screen (all about length and pace) start reaching the editing model as
   guidance. No editor setting is made from them.
2. A look SOCIA read from the account's Reels that nobody saved is no longer handed to the cut. That read is the
   cut's starting look, so confirming can change how a cut looks by taking it away.
3. A preference added through the route for adding one (no form calls it yet) can name any style path. If it
   names one of the eight above, Phase 2's rules set it on the cut once the profile is confirmed.

So through the screen as built, nothing the customer confirms becomes an editor setting; 2 and 3 are the only
ways a confirmed profile moves a setting, and neither is the customer's own measured style being applied. That
is not personalization in the brief's sense (section 23).

The editor cannot, among the profile's 79 paths: place text freely (it has three slots), and set the look of one
kind of on-screen text field by field (headline, supporting text, label, call to action, end card, animated text).
Seven paths. The wider list of what the editor lacks, including Noah's ten, is in
`EDITOR-CAPABILITY-BACKLOG.md`.

## 16 to 21. Live results

| Item | State |
| --- | --- |
| Keybits test results | **Not run** (deferred to Phase 8). Keybits has not been identified or inspected |
| Salvo's Pizza test results | **Not run** (deferred to Phase 8) |
| Cross-account isolation | Automated only: every store call is scoped to the owner and brand the server resolved, tested on the real migrations with two owners and sibling brands. Not run with the two real accounts |
| Rendered video comparisons | **None** (deferred to Phase 8) |
| Video quality benchmark | **None** (deferred to Phase 8) |
| Processing time | Not measured on real videos. Limits in code: 150 seconds to read one file; four files a pick-up; one call of the scheduled job may run 300 seconds, takes up to three runs, and begins no file or run after its first 120 seconds; a run nobody has heard from for 280 seconds may be taken over by the next pick-up |

## 22 and 23. Costs and credits

No model is called anywhere in Phase 3's code, so the analysis has no AI cost. Reading a file costs server time
and the bytes fetched, which each video and each run record; no real figure exists because no real run has been
made. A start and every pick-up also load the connected Instagram account through the existing sync, which
re-reads the account from Instagram and rewrites what SOCIA holds when that is stale: calls to Instagram's API
that are not counted in the run's cost. No customer credit is charged for any of it, and none was introduced (Noah: "Do not introduce a new
customer credit charge yet").

## 24. Security verification

**Built, partly verified.**

- The feature is off for every account unless the server's setting is on and the owner is listed. Off, a
  signed-in person is answered 404 on every route and the page, and no Personal Editing DNA table is read. Tested
  on the real gate, switch and stores.
- The tables are server only: row level security on, no policy, nothing granted to a browser session.
- Nothing in a request chooses the owner or the brand. Owner and Admins manage; a Member is refused.
- A file is fetched only from Instagram's and Facebook's media hosts, at most 40 MB, with no redirect followed.
- No secret was printed, no production credential touched, no production data read or written.

Not done: a security review by a person; any check on production.

## 25. Known limitations

- Only length and pace are found. A profile today says nothing about how a brand's videos look or sound.
- Nothing the customer confirms on the screen becomes an editor setting (see 14 and 15 for the two ways a
  confirmed profile can still move one).
- Main carries the faults #460's review found until #461 is merged (see "Where the work is").
- The real Instagram file layout is unchecked. If Reels are served fragmented, no video is read.
- A study sees only the latest sync's 50 posts.
- Every PR after #460 is unmerged, and ten are blocked after two failed reviews each. The last fix of each is
  unreviewed.
- One change in the unmerged work reaches every customer when merged, switch or no switch: the video editor's
  save request can carry a list naming what the person changed by hand (#471). The server ignores it while the
  switch is off, and the cut that is saved is the same.
- Two SQL files have not been run on production: `editing-dna.sql`, `editing-dna-feedback.sql`. A third,
  `editing-dna-cron.sql`, schedules the pick-up and must wait for the route to be deployed.
- The privacy policy (`/privacy`) describes only "Your video style" (up to eight Reels). It does not mention
  what Phase 3 keeps, and has to before any account is switched on: per-video measurements and a file
  fingerprint for up to 60 of a brand's own Reels, kept with the brand and deleted with it
  (`editing-dna.sql`); and, for hand edits, which setting changed on a cut, its value before and after, and when,
  for as long as the cut exists, with no person named (`editing-dna-feedback.sql`).
- Phase 2's own live acceptance is still deferred, and Phase 3 stands on it.

## 26. Recommendations

For Phase 4 itself there is no recommendation yet beyond the choice in item 4: Phase 3 is not finished.

Before Phase 4, in this order:

1. Decide the ten blocked PRs: a third review each, or merge. #471 deserves the third review most: its editor
   side is untested, and it is the one part that touches a file every customer's editor loads. #461 matters for
   another reason: it holds the fixes for faults that are on main now.
2. Consider one check ahead of Phase 8, as "the smallest necessary test": one real Instagram Reel put through
   the file reader (no model, no cost, no account switched on). Everything Phase 3 measures depends on the
   reader accepting the files Instagram serves, and that is unknown. This brings one Phase 8 check forward and
   needs Noah's word.
3. A study on a real account (Salvo's Pizza, switched on for that account only) is Phase 8 work. If Noah wants
   it sooner, it needs, in this order: #461 onward merged and deployed; `supabase/editing-dna.sql` run on
   production; `supabase/editing-dna-cron.sql` run with the cron secret filled in; the privacy policy brought up
   to date; and item 2 done first.
4. Decide whether the next work is the editor setting pace from a confirmed preference (the smallest step that
   makes what a customer confirms change a cut), or recognising typography and captions with a model (the larger
   part of the brief, with a real cost per video).

## Questions for Noah

- Uploads that are not MP4 or MOV: refuse, or convert?
- Excluding a reference: should it also exclude the brand's own post of the same file?
- A deleted cut takes its feedback rows with it. Keep them instead?
- A customer who holds their own value for something cannot confirm SOCIA's finding for it until they change or
  remove theirs. Should confirming offer to replace it in one step?
- The privacy policy: who writes the two additions (above, under "Known limitations"), and are they wanted
  before the unmerged work is merged or only before an account is switched on?
- #471 adds a field to every customer's editor save request when merged. Is that acceptable ahead of the
  feature being switched on, or should the field wait behind the switch too?
