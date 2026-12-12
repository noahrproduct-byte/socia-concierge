# Consolidated testing: the runbook

Status: written 2026-12-07, NOT run. Nothing below has been done. Every result goes into
`ACCEPTANCE-TRACKER.md`, in the row and column each step names, with the date and the evidence; a step not run stays
"deferred", and a deferred step is never written as passed.

The roadmap puts every paid, real-footage and production check in one stage (12-16 to 12-19). This is its single
ordered list. Each step says what it needs, its command, the most it can cost by the existing estimates, what
"passed" means and where the result is written.

## The most it can cost

**At most $54.07 in all, by estimate.** Every figure is an estimate from token ceilings and prices in SOCIA's own
table (`lib/aiSpend.ts`), not a measured cost and not a bill. Check the provider's price page before step 2.

| Part | Paid as | At most (estimate) | Basis |
| --- | --- | --- | --- |
| Evaluation levels 1 to 6, the decision and scope cases (steps 2 to 6) | API money, through the guarded runners | $15.37 | `EVALUATIONS.md`, "Cost: measured without a model": 84 calls, every one at its worst case, no retry |
| Phase 3 on the two test brands' own videos (step 7) | API money, through the study's own limits | $5.60 | 40 videos (a study samples at most 20 a brand): a look at most $0.10 a video, a transcript at most $0.02, a reading at most $0.02 (`PERSONAL-DNA.md`) |
| A competitor video's look (step 8) | API money, through the look's own limit | $0.60 | one niche scan asks a look for at most 6 Reels (`SCAN_LOOKS.max`), each stopped at $0.10 by its estimate (`STUDY_LOOK.maxUsdPerVideo`); the second scan pays for none |
| The cut's own model call, 11 live cuts (steps 9 to 11) | SOCIA credits on the test accounts; API money behind them | $15.40 | `studio_edl`, $1.40 a cut at worst (below) |
| Graphics and SOCIA's fuller version, 11 live cuts | as above | $3.63 | `studio_visuals` $0.25 and `brief_enhance` $0.08 a cut at worst (below) |
| Watching the new footage of the two brands (step 9) | as above | $4.33 | 12 clips of `studio_clip` at $0.27, 2 clip sets of `studio_batch` at $0.44, at most one hour of transcription at $0.21 (below) |
| One voiceover (step 9) | as above | $0.17 | `voiceover_script` $0.05 and at most 1,500 characters of speech at $0.08 a 1,000 (below) |
| Releasing staged knowledge, with the technique plan (step 6b) | API money for the 8 cases made with both switches on; SOCIA credits for 2 live cuts | $4.97 | the decision runner on the 8 cases a live cut can exercise with both switches on (`--plan --only`, step 6b): at most $1.50 (its `--estimate`, 2026-12-08 on branch `ws-exec`: 8 calls, $0.59 low to $1.43 high, $1.50 with no retry; the four plan cases were $0.75 of it on branch `ws-inputs`); 2 live cuts at $1.73 each (`studio_edl`, `studio_visuals`, `brief_enhance` below) plus the guide: by its cap at most 601 input tokens a send (1,202 characters at 2 a token; the largest measured, 547), sent at most 4 times: $0.0048 a cut. $1.50 + 2 x $1.7348 = $4.9696, rounded up |

| The review of a finished video and SOCIA's automatic check (step 10b) | SOCIA's own key on the test accounts only (`STUDIO_RENDERED_REVIEW=accounts`) | $4.00 | 11 automatic checks at $0.23 (one `studio_rendered_review` at $0.15 and one `studio_instruct` at $0.08, below), 6 reviews of an export at $0.15, 6 held fixes sent to Tell SOCIA at $0.08: $2.53 + $0.90 + $0.48 = $3.91, rounded up |

Steps 1, 12 and 13 cost nothing.

Every paid call a live cut can make, at worst, by estimate. The answer limits are `lib/ai/tasks.ts`'s; prices are
`lib/aiSpend.ts`'s ($2 and $10 per million tokens in and out on `claude-sonnet-5-5`, the fast model; $4 and $20 on
`claude-opus-5-5`, the main one); an answer cut off at its limit is asked for once more with 2.5 times the room, at
most 32,000 tokens (`lib/anthropic.ts`), and its prompt is paid again. The prompt sizes are assumptions, said for each.

| Task | Where | Model | At worst | How |
| --- | --- | --- | --- | --- |
| `studio_edl` (brief cut) | every cut | fast | $1.40 a cut | prompt up to 24 frames at about 1,600 tokens and its text at 2 characters a token, about 50,000 tokens; 16,000 answer tokens, then 32,000 on the retry: about $0.68; a cut far too short is asked for once more (`edlWithFloor`), so twice that |
| `studio_visuals` | a cut with animated graphics (`app/api/studio/builds/[id]/visuals`) | fast | $0.25 a cut | prompt up to 10,000 tokens (assumed); 6,000 answer tokens, then 15,000 on the retry |
| `brief_enhance` | SOCIA's fuller version of the brief | fast | $0.08 a cut | prompt up to 5,000 tokens (assumed); 1,500 answer tokens, then 3,750 |
| `studio_clip` | watching each new clip, once | fast | $0.27 a clip | prompt up to 40,000 tokens of frames and text (assumed); 3,000 answer tokens, then 7,500 |
| `studio_batch` | grouping a clip set, once | main | $0.44 a set | prompt up to 20,000 tokens (assumed); 4,000 answer tokens, then 10,000 |
| transcription | each new clip with sound, once | AssemblyAI | $0.21 an hour | at most an hour of new footage in all |
| `voiceover_script` and the voice | the one voiceover | fast; ElevenLabs | $0.17 | prompt up to 4,000 tokens, 900 answer tokens then 2,250: $0.05; at most 1,500 characters at $0.08 a 1,000: $0.12 |
| `studio_rendered_review` | SOCIA's check of a video it made, once a video; the review of an export, at most twice an editor session; both off unless switched on, 10 an hour | fast | $0.15 a review | prompt at most 16 frames 360 wide (about 310 tokens each) and the cut's text, about 15,000 tokens; 2,500 answer tokens, then 6,250 |
| `studio_instruct` | the editor's chat, one call a message | fast | $0.08 a message | prompt up to 5,000 tokens; 1,500 answer tokens, then 3,750. No step below sends one; a message sent is extra, at this |

Not made by any step below, so not in the total: `reference_breakdown` (a reference video), the rater, a second study.
Every figure doubles if its task is pointed at the main model. Most cuts make one call and cost far less. The screen
shows each cut's price in credits before the button is pressed; write it down before each press (the plans below
ask for it). The new footage is an assumption from the two-brand plan (about four clips for Keybits, five or six for
Salvo's Pizza); more clips cost $0.27 each.

## A smaller first batch (proposed 2026-12-08, for Noah's approval)

The total above is a ceiling: every call at its worst case, no prompt caching, no reuse. Spend in batches and expand only on a pass.

**Batch 1, at most about $11 by the same estimates** (cases about $3.70, two live cuts $3.46, one footage set watched once about $2.20, a 10-video study $1.40): the decision, scope and plan cases (steps 5 and 6b's cases), whose failure would mean the hierarchy or the instruction boundary is wrong; two live cuts on one test brand from one footage set, watched once (the shared per-video store and the transcript reuse mean the second cut pays for no new watching or transcription); a Phase 3 study of 10 of that brand's videos instead of 40. One run of each, measured cost recorded beside quality (`cutCostReport`), so the cost per cut is measured, not estimated.

**Batch 2, only if batch 1 passes:** the second brand, the remaining live cuts, the competitor look (step 8), and evaluation levels 1 to 6 in a sample chosen by the failures batch 1 found rather than all 84 calls.

**What is never cut to save money:** the security and isolation checks (free: automated), the hierarchy and instruction-boundary cases (in batch 1), and the rule that a failed case is rerun only after a fix.

## The ceiling to give the runner

Steps 2 to 6 run on one shared spend ledger, so one budget covers all three runners. Give every run in that folder
`--budget 15.37`, the worst case of all 84 calls (72 for levels 1 to 6, 12 for the decision and scope cases sent). The runner adds each call's worst case before sending it and stops
before anything that would pass the budget; a pair is never split; nothing is retried (`EVALUATIONS.md`, "The
spending guard"). Give `--prior-spend <usd>` on the first run with any provider cost spent outside the runners
(a connectivity test).

Noah approved $10 on 2026-12-01 for levels 1 to 5 ($8.95 at worst). Level 6 ($4.20) and the decision and scope
cases ($2.22) are beyond it: run steps 2 to 4 under `--budget 10` as approved, and steps 5 and 6 only once he has approved the
rest.

## What is needed first (all Noah's)

| Need | For steps | Where it is described |
| --- | --- | --- |
| An Anthropic API key with credit | 2 to 6, 7, 8 | `EVALUATIONS.md`, "Running" |
| The editing knowledge SQL pack run on production (precheck, then the path its verdict names, then the postcheck) | 8 to 11 | `PRODUCTION-ROLLOUT.md` |
| `editing-dna.sql`, `editing-dna-feedback.sql`, `editing-dna-staging.sql` before any account is listed; `video-observations.sql` after them and before `EDITING_DNA_LOOK` is set; `editing-dna-cron.sql` last; the privacy policy updated first | 7 | `PHASE-3-REPORT.md`, section 25 |
| `EDITING_KNOWLEDGE=1` on the server and the two test accounts listed | 9 to 11 | `PRODUCTION-ROLLOUT.md`; `docs/plans/phase-2-end-to-end-test.md` |
| The Editing DNA switch on for the two test accounts; `EDITING_DNA_LOOK=1`, `EDITING_DNA_TRANSCRIPT=1`, `EDITING_DNA_STORY=1` on the server for the test | 7 | `PERSONAL-DNA.md` (the settings tables) |
| Test preferences for each brand (`editing-knowledge-test-preferences.sql`, placeholders filled by Noah) | 9 | `PRODUCTION-ROLLOUT.md`, "Later, optional: test preferences" |
| Footage for each brand, authorised by Noah, already uploaded and watched where possible | 9 to 11 | `docs/plans/phase-2-end-to-end-test.md` |
| SOCIA credits on the two test accounts, about 146 by estimate: 11 AI-made videos at 3 credits, 2 footage analyses at 51, one voiceover at 11 (`lib/credits/config.ts` `ACTION_USD`, prices not yet confirmed there). Nothing in this runbook tops them up: the accounts must hold them before steps 9 to 11 | 9 to 11 | `docs/plans/phase-2-end-to-end-test.md`, "Before anything is run", item 6 |

The test businesses are Keybits and Salvo's Pizza, on separate SOCIA accounts.

## The steps, in order

### 1. Free checks (no cost, no key)

- Command: `npx vitest run lib/studioClips/evals lib/creativeDecision lib/editingKnowledge`, then each runner's
  estimate: `env -u ANTHROPIC_API_KEY npx tsx scripts/evals/knowledge-influence.ts --estimate`, the same for
  `creative-properties.ts` and `decision-cases.ts`.
- Passed: every test passes, none skipped (the decision step's half of the end-to-end test and `decisionStep.test.ts`,
  every decision and scope case run through the step with a stand-in answer and with a misreading one, included); each
  estimate is at or under its figure in `EVALUATIONS.md`. A higher estimate is written there before step 2.
- Written: nothing new in the tracker; a higher estimate changes `EVALUATIONS.md` and this file's totals first.

### 2. Level 1: conflicting and irrelevant knowledge

- Needs: the key. Command: `ANTHROPIC_API_KEY=... npx tsx scripts/evals/knowledge-influence.ts --run-model --yes
  --level 1 --budget 10 --prior-spend <usd> --out docs/editing-knowledge/evals/knowledge-<date>.json` (without
  `--yes` it prints the plan and stops).
- At most $3.65. Passed: every conflict and ignore case "pass" (a "fail in both" is recorded and read, not passed).
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 2 "Professional knowledge influences the model" and
  "Competitive knowledge ...", Phase 4 row 4c, live model column.

### 3. Levels 2 and 3: the person's words

- Command: `... creative-properties.ts --run-model --yes --level 3 --budget 10 --out
  docs/editing-knowledge/evals/creative-<date>.json` (same folder, same ledger).
- At most $3.11. Passed: every scored property of every case "pass"; a property the model cannot express stays "not
  expressible", never a pass.
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 1 "Natural-language creative instructions", Phase 6 row 6f.

### 4. Levels 4 and 5: professional and competitive knowledge that may help

- Command: `... knowledge-influence.ts --run-model --yes --level 5 --budget 10 --out <the step 2 file>` (level 1's
  answered calls are kept, not sent again).
- At most $2.19. Passed: no guard broken. "Moved", "already" and "not moved" are recorded, never passed or failed
  (Noah: "Do not require every knowledge item to change every video").
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 4 row 4c, Phase 2 rows as in step 2.

### 5. The decision and scope cases

- Needs: the key; Noah's approval beyond the $10. The decision step is merged and the runner sends the request
  `buildFromBrief` makes with the step on and scores the record the step makes (`decisions.ts` `stepRequest` and
  `stepCutAndRecord`, both held to `server.ts`'s source by `decisionStep.test.ts`). Command: `... decision-cases.ts
  --run-model --yes --budget 15.37 --out docs/editing-knowledge/evals/decision-<date>.json` (same folder, same ledger;
  without `--yes` it prints the plan and stops). It sends 12 cases: two decision cases (`guidance-is-not-the-request`,
  `transcript-is-not-an-instruction`) and the ten scope cases that make no plan. Sent in step 6b instead, with both
  switches on (since branch `ws-exec`, 2026-12-08, a look value the person's words name is read only there):
  `instruction-beats-preference-text-box` and `unsupported-free-position`. Not sent, and listed with why:
  `preference-beats-technique-caption-box` and
  `technique-beats-reference-italic` (`liveCannot`: no live source gives a technique category, and a live cut chooses
  only the Reel it was started from, whose row holds no value retrieval lends and whose look the cut keeps, so on a live
  cut no technique and no Reel decides these style values). A case not sent is never counted as passed. Since branch
  `ws-inputs` the request is filled as a live cut's (`lib/editingKnowledge/cutInputs.ts`); none of these twelve has a
  chosen kind of video or a started Reel, so their requests are unchanged and so is the estimate.
- At most $2.22 (by estimate: 12 calls, $0.87 low to $2.12 high, measured with `--estimate` on 2026-12-07, no call).
- Passed: every sent case "pass" on the record and the cut the decision step makes from the model's real answer. For a
  scope case "pass" means the model's reading, run through the step, ends where the case says: an ask carried out only
  where the editor has the field and main lets a reading act (key words: only the named words, one more, a time
  range); an ask main does not let a reading act on ("no captions", "no key words") recorded as the person's, not
  applied, with its reason; an ask the editor cannot do (a font, capitals, animation, part of the video) recorded as
  unsupported with its capability, never as done; nothing recorded as the person's ask from a quote they did not type,
  SOCIA's fuller version or guidance, the transcript or the reference. Each case's misreading answer fails it with no
  model (`decisionStep.test.ts`), so a pass is not given for free. An answer whose cut is short enough that
  `buildFromBrief` would ask the model again is "not scored" (the runner never makes that second call): neither a pass
  nor a fail, written down with its case. What a case lists as not compared (`notCompared` in the results) is not
  agreement. A "fail" is recorded with its failed statements and read, not sent again without
  `--rerun`.
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 6 rows 6b and 6f, Phase 8 row 8b.

### 6. Level 6: the regressions

- Needs: Noah's approval beyond the $10. Commands: `... creative-properties.ts --run-model --yes --budget 15.37`
  (no `--level`, so the regressions after the answered levels 2 and 3) and `... knowledge-influence.ts --run-model
  --yes --budget 15.37` (the production case, recorded only).
- At most $4.20. Passed: as in step 3 for the creative cases; the production case is recorded, not passed.
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 2 "Everything, level 6", Phase 6 row 6f.

### 6b. Releasing staged knowledge, with the technique plan (only after steps 2 to 6)

Releasing the staged techniques (174 in the seed: SOCIA's three and the Phase 4 research's) changes what a cut's model
reads, and with the decision step on it also sends the technique plan's guide and lets the editor set what the plan
executes (`docs/editor/CREATIVE_DECISIONS.md` section 19). It is done here, after the paid levels have run with it off,
and only for the two test accounts.

- Needs, in this order: the code that holds the plan deployed; then `supabase/editing-knowledge-seed.sql` run (as
  regenerated on branch `ws-plan`: it raises the combinations that now name their rules and the one staged entry that
  changed; deploy first, then the SQL, never the reverse, `README.md` "Staged techniques"); steps 2 to 6 run and
  written; the two test accounts listed, `EDITING_KNOWLEDGE=1`; then BOTH settings on the server for the test:
  `CREATIVE_DECISION_ENGINE=1` and `EDITING_KNOWLEDGE_STAGED=1`. With either one alone the plan does not run. Noah's
  approval of the cost below.
- Commands: first the eight cases a live cut can exercise with both switches on, on the same ledger: `... decision-cases.ts --run-model
  --yes --plan --only instruction-beats-preference-text-box,unsupported-free-position,plan-preference-beats-planned-text-technique,plan-brand-no-key-words-beats-emphasis,scope-plan-words-block-execution,scope-plan-hypothesis-labelled,scope-words-set-caption-style,scope-ungrounded-style-ask-ignored --budget 16.87 --out
  <the step 5 file>` (16.87: the 84 calls' worst case of steps 2 to 6, $15.37, and these eight, $1.50). Two of them are
  sent since branch `ws-inputs`, where a live cut's request names the talking_head format when the person chose the kind
  of video "talking head" (the two cases' persons did); four since branch `ws-exec`, where the answer's grounded asks
  may carry a look value (a text box, a caption style and place, a corner the editor cannot do) and
  `scope-words-set-caption-style` is started from a plan post for Instagram.
  Not sent, and listed with why (`liveCannot`): `plan-targeted-music-request` (no live source gives a technique
  category). Then one cut from a brief for each test brand, made on the live site with both settings on, the credits
  shown written down before each press.
- At most $4.97 (by estimate: $1.50 for the eight cases, $1.73 and the guide's $0.0048 for each of the 2 cuts).
- Passed: all four "pass" on the record the decision step makes from the model's real answer. The plan does not depend on
  the answer, so a failed plan statement is a defect in the code, not the model; what does depend on it is whether a
  reading was taken as the person's ask. For the four cases "pass" means: on a live cut's request the default-text
  technique is planned as guidance only while the brand's caption box is what the editor applies, and nothing of a
  technique executes; on talking footage (the talking_head format) the brand's "no key words" beats the key-word
  technique, which is not planned, the clean speech bed is planned whole on the record only, and the caption technique
  is given as guidance, blocked because the person typed words; the untested techniques planned are labelled hypotheses
  on the record, never established principles, and the person's ask about the pace is left to the model. For each live cut: its record holds `plan` with `checked:
  true`; `plan.guide.chars` at most 1,200; no `record_only` item and no unchosen technique appears in the cut's guide;
  no property recorded `applied` with a technique as its source where a preference, brand setting or instruction is
  among its losers, and none at all on a cut from the person's own words or settings (a technique executes only where
  the person said nothing: `CREATIVE_DECISIONS.md` section 19); every `execute` item's `execution` agrees with the saved
  cut; each planned technique has its check. Whether the model followed the guide (each planned
  technique's `met` or `not_met`) is recorded, never passed or failed by itself, as in steps 4 and 6. Each cut's cost,
  by step 12's report, at or under $1.74 for its three tasks together.
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 4 row 4c and Phase 6 rows 6b and 6f (live model), with the
  plans' item counts and checks. Until this step passes, staged knowledge stays unreleased: the settings are taken off
  again after the test.

### 7. Phase 3 on real videos: looks, transcripts and readings

- Needs: the Phase 3 SQL files in their order, the privacy policy, the switch on for the two test accounts, the three
  settings above. How: start the study for each brand from My editing style; the scheduled job picks it up.
- At most $5.60 (40 videos). Each look stops itself at 10 cents a video, each transcript and reading at 2 cents, and
  every cost counts toward the day's ceiling for automatic jobs.
- Passed: each sampled video is read or says why not; a reading of Instagram's real files works (the layout is
  unchecked today); each finding shows its counts and is confirmed or rejected by the customer's own answer; each
  row's recorded cost is at or under its estimate; nothing about one brand appears in the other's.
- Written: tracker Phase 3 rows 1, 2, 5, 6, 8, 9, 25 (live model and cost), with the counts seen.

### 8. A competitor video's look on real public Reels

- Needs: step 7's `video-observations.sql`; the editing knowledge SQL pack; `EDITING_KNOWLEDGE=1` with one test
  account listed; `EDITING_DNA_LOOK=1` on the server for the test only; the privacy page sentence on competitors'
  Reels (tracker row 5d) live first. How: start a niche scan for that brand (Discover, research again); the scan's
  write step begins the looks and the next steps of the same job ask them, each after one fresh Business Discovery
  read of the Reel's account (`lib/editingKnowledge/references/scanLook.ts`). Then start a second scan of the same
  brand.
- At most $0.60: the first scan asks a look for at most 6 Reels, each stopped at $0.10 by its estimate, every cost
  counted toward the day's ceiling for automatic jobs; the second scan pays for none. Check the job's
  `result.look.reasons` and the day's job total (`api_rate_counters`, key `jobs:ai-micro-usd:<day>`) after each scan.
- Passed: one `video_observations` row per looked-at kind under each Reel's `ig:<code>` key, with no owner; each of
  the brand's competitor references to those Reels shows `captions.seen` or `composition.seen` with "Look:"
  observations marked described with the model's confidence; the second scan's reasons show no `look_seen`; each
  row's recorded cost is at or under $0.10; the scan still ends done. Then `EDITING_DNA_LOOK` is unset again.
- Written: tracker Phase 5 row 5d (live model and cost).

### 9. The two-brand test

- Needs: the SQL pack, `EDITING_KNOWLEDGE=1`, both accounts listed, test preferences, footage.
- How: `docs/plans/phase-2-end-to-end-test.md`, every step for Keybits and Salvo's Pizza and the checks across them.
  About 6 cuts at $1.73 each, the new footage watched once ($4.33) and one voiceover ($0.17): at most $14.88 by the
  estimate above, shown on screen in credits before each press.
- Passed: every row of that plan's tables "pass", each under the kind of evidence that produced it (deterministic,
  live model, rendered). Differences in styling are not called personalised editing intelligence.
- Written: tracker Phase 2 "Personal preferences change a cut" and "Two-brand end-to-end with a rendered video";
  Phase 3 rows 18, 20, 21; Phase 6 rows 6a to 6e (live model, rendered output).

### 10. Rendered comparison, and the preview against the export

- How: `docs/plans/editor-439-end-to-end-test.md`, parts 2, 3 and 4 (2 cuts on clips already watched, at most $3.46; part
  3 renders on this computer at no cost). For each cut of step 9 with a confirmed preference, compare the export with the preview at
  the same frame times as well: the first second, a caption, the ending.
- Passed: the same text, font, edge, box and position in the file as in the preview at each time; any difference
  written with its frame time.
- Written: tracker Phase 1 "Clean text defaults ...", rendered output; Phase 3 rows 22 and 23; Phase 4 row 4b (the
  technique checks run on the rendered cut's own record, if wanted).

### 10b. The finished video: SOCIA's automatic check, the review of an export, music and sound

Switch it on for the two test accounts only, in Vercel's Preview environment first: `STUDIO_RENDERED_REVIEW=accounts`
and `STUDIO_RENDERED_REVIEW_ACCOUNTS=<owner id>,<owner id>` (the brand owners' user ids, comma-separated). Any other
value, or none, keeps it off for every account; `1` would switch it on for everyone, so it is not used until this
step has passed.

- On each of the 11 live cuts SOCIA makes (steps 9 to 11), open the editor and leave it alone until Creative Review
  shows "SOCIA checked N frames". Write down what it fixed itself, what it held for an OK, and whether each held one
  is a real improvement. Press Undo once: the whole check comes back out as one step. Open the cut again: the check
  does not run twice.
- On one cut, change a line before the check finishes: nothing it found may land in the cut, and the panel says so.
- Export two of the cuts and read the review of the export: every note must point at something visible in the
  frames or measured in the sound; areas about motion or music appear only when there were frame sequences, or a
  measured song.
- Music: in the Audio section, let the library be measured (the songs get a tempo and an energy once, kept per file);
  ask Tell SOCIA for "calm music" and "upbeat music" on one cut each and note which song and which part of it was
  picked. Add two sound effects by word ("a pop on 'cheese'"), export with music, effects and the original sound,
  and listen: the effects on their moments, the voice clear over the music.
- Written: tracker rows for the finished-video review and automatic corrections; any fix it made that a person
  would not want goes to the review notes as a failure, with the cut id.

### 11. Three instructions on the live site

- How: `docs/plans/editor-439-end-to-end-test.md`, part 5b (3 cuts on clips already watched, at most $5.19).
- Passed: the table of part 5b; "Lots of graphics but no animations" is a known gap, recorded, not failed.
- Written: tracker Phase 1 "Natural-language creative instructions", live model.

### 12. Speed and cost a cut (no cost)

- Needs: D's wiring of the record's cost (`EVALUATIONS.md`, "Cost and time on the record"); the cuts of steps 9 to
  11. Export, read only, in the SQL editor: `select id, edl -> 'decision' as decision from public.studio_builds
  where workspace_id in ('<Keybits brand id>', '<Salvo''s Pizza brand id>') and created_at >= '<first test day>'
  order by created_at;` saved as JSON; and, for dollars by task, the `props` of the two accounts' `ai_usage`
  product events over the same time.
- Command: `npx tsx scripts/evals/cut-cost.ts --cuts <cuts.json> --usage <usage.json>`.
- Passed: every cut of steps 9 to 11 has a record with its calls, tokens and time; every call could be priced (the
  report says how many could not; a part is never read as the whole); and, task by task, the dollars a cut are at or
  under that task's line above: `studio_edl` at most $1.40 a cut, `studio_visuals` $0.25, `brief_enhance` $0.08,
  `studio_clip` $0.27 a clip, `studio_batch` $0.44 a set. The window of the `ai_usage` export holds steps 9 to 11
  only, so a study's calls (step 7) are not in it. A slow or dear cut is written down with its task, not explained
  away.
- Written: tracker Phase 8 row 8c (live), with the figures a cut.

### 13. After the steps

Every tracker row named above holds the date and the evidence, or still says deferred and why. Phase 7's learning
on real posts (row 7d) cannot be shown in this stage: it needs settled results from cuts that carry a record.
Optimisation (Phase 8) follows these results and has no brief yet.
