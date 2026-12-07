# Consolidated testing: the runbook

Status: written 2026-12-07, NOT run. Nothing below has been done. Every result goes into
`ACCEPTANCE-TRACKER.md`, in the row and column each step names, with the date and the evidence; a step not run stays
"deferred", and a deferred step is never written as passed.

The roadmap puts every paid, real-footage and production check in one stage (12-16 to 12-19). This is its single
ordered list. Each step says what it needs, its command, the most it can cost by the existing estimates, what
"passed" means and where the result is written.

## The most it can cost

**At most $36.25 in all, by estimate.** Every figure is an estimate from token ceilings and prices in SOCIA's own
table (`lib/aiSpend.ts`), not a measured cost and not a bill. Check the provider's price page before step 2.

| Part | Paid as | At most (estimate) | Basis |
| --- | --- | --- | --- |
| Evaluation levels 1 to 6, the decision cases (steps 2 to 6) | API money, through the guarded runners | $14.25 | `EVALUATIONS.md`, "Cost: measured without a model": 78 calls, every one at its worst case, no retry |
| Phase 3 on the two test brands' own videos (step 7) | API money, through the study's own limits | $5.60 | 40 videos (a study samples at most 20 a brand): a look at most $0.10 a video, a transcript at most $0.02, a reading at most $0.02 (`PERSONAL-DNA.md`) |
| A competitor video's look (step 8, only if workstream C is merged) | API money, through the look's own limit | $1.00 | 10 Reels at most $0.10 each |
| Cuts made on the live site (steps 9 to 11) | SOCIA credits on the test accounts; API money behind them | $15.40 | 11 cuts at about $1.40 each at worst (below) |

Steps 1, 12 and 13 cost nothing.

A cut made on the live site, at worst, by estimate: the brief cut's model call sends up to 24 frames (about 1,600
tokens each), its text (counted at 2 characters a token) and may write 16,000 answer tokens, about $0.26 on
`claude-sonnet-5-5`; an answer cut off at its limit is asked for once more with up to 32,000 (`lib/anthropic.ts`),
about $0.68 for the two; a cut far too short is asked for once more (`edlWithFloor`), so about $1.40 for one cut. Most
cuts make one call and cost far less. The screen shows each cut's price in credits before the button is pressed;
write it down before each press (the plans below ask for it). If the cut is pointed at an Opus model, double it.

## The ceiling to give the runner

Steps 2 to 6 run on one shared spend ledger, so one budget covers all three runners. Give every run in that folder
`--budget 14.25`, the worst case of all 78 calls. The runner adds each call's worst case before sending it and stops
before anything that would pass the budget; a pair is never split; nothing is retried (`EVALUATIONS.md`, "The
spending guard"). Give `--prior-spend <usd>` on the first run with any provider cost spent outside the runners
(a connectivity test).

Noah approved $10 on 2026-12-01 for levels 1 to 5 ($8.95 at worst). Level 6 ($4.20) and the decision cases ($1.10)
are beyond it: run steps 2 to 4 under `--budget 10` as approved, and steps 5 and 6 only once he has approved the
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
| Workstream D's decision step merged | 5, 12 | `EVALUATIONS.md`, "Decision cases" |

The test businesses are Keybits and Salvo's Pizza, on separate SOCIA accounts.

## The steps, in order

### 1. Free checks (no cost, no key)

- Command: `npx vitest run lib/studioClips/evals lib/creativeDecision lib/editingKnowledge`, then each runner's
  estimate: `env -u ANTHROPIC_API_KEY npx tsx scripts/evals/knowledge-influence.ts --estimate`, the same for
  `creative-properties.ts` and `decision-cases.ts`.
- Passed: every test passes (the skipped decision-step half of the end-to-end test is skipped only until D is merged);
  each estimate is at or under its figure in `EVALUATIONS.md`. A higher estimate is written there before step 2.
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

### 5. The decision cases (only after the decision step is merged)

- Needs: D merged and the runner scoring the decision step's record; Noah's approval beyond the $10. Command:
  `... decision-cases.ts --run-model --yes --budget 14.25 --out docs/editing-knowledge/evals/decision-<date>.json`.
- At most $1.10. Passed: all six cases "pass" on the record of the model's real answer.
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 6 rows 6b and 6f.

### 6. Level 6: the regressions

- Needs: Noah's approval beyond the $10. Commands: `... creative-properties.ts --run-model --yes --budget 14.25`
  (no `--level`, so the regressions after the answered levels 2 and 3) and `... knowledge-influence.ts --run-model
  --yes --budget 14.25` (the production case, recorded only).
- At most $4.20. Passed: as in step 3 for the creative cases; the production case is recorded, not passed.
- Written: `EVALUATIONS.md`, "Results"; tracker Phase 2 "Everything, level 6", Phase 6 row 6f.

### 7. Phase 3 on real videos: looks, transcripts and readings

- Needs: the Phase 3 SQL files in their order, the privacy policy, the switch on for the two test accounts, the three
  settings above. How: start the study for each brand from My editing style; the scheduled job picks it up.
- At most $5.60 (40 videos). Each look stops itself at 10 cents a video, each transcript and reading at 2 cents, and
  every cost counts toward the day's ceiling for automatic jobs.
- Passed: each sampled video is read or says why not; a reading of Instagram's real files works (the layout is
  unchecked today); each finding shows its counts and is confirmed or rejected by the customer's own answer; each
  row's recorded cost is at or under its estimate; nothing about one brand appears in the other's.
- Written: tracker Phase 3 rows 1, 2, 5, 6, 8, 9, 25 (live model and cost), with the counts seen.

### 8. A competitor video's look (only if workstream C is merged)

- Needs: step 7's `video-observations.sql` and `EDITING_DNA_LOOK=1`; a niche scan for one test brand.
- At most $1.00 (10 Reels). Passed: each look kept under the Reel's public key once, shared by no brand's
  preferences; a second scan pays for none of them again.
- Written: tracker Phase 5 row 5d.

### 9. The two-brand test

- Needs: the SQL pack, `EDITING_KNOWLEDGE=1`, both accounts listed, test preferences, footage.
- How: `docs/plans/phase-2-end-to-end-test.md`, every step for Keybits and Salvo's Pizza and the checks across them.
  About 6 cuts: at most $8.40 by the estimate above, shown on screen in credits before each press.
- Passed: every row of that plan's tables "pass", each under the kind of evidence that produced it (deterministic,
  live model, rendered). Differences in styling are not called personalised editing intelligence.
- Written: tracker Phase 2 "Personal preferences change a cut" and "Two-brand end-to-end with a rendered video";
  Phase 3 rows 18, 20, 21; Phase 6 rows 6a to 6e (live model, rendered output).

### 10. Rendered comparison, and the preview against the export

- How: `docs/plans/editor-439-end-to-end-test.md`, parts 2, 3 and 4 (2 cuts, at most $2.80; part 3 renders on this
  computer at no cost). For each cut of step 9 with a confirmed preference, compare the export with the preview at
  the same frame times as well: the first second, a caption, the ending.
- Passed: the same text, font, edge, box and position in the file as in the preview at each time; any difference
  written with its frame time.
- Written: tracker Phase 1 "Clean text defaults ...", rendered output; Phase 3 rows 22 and 23; Phase 4 row 4b (the
  technique checks run on the rendered cut's own record, if wanted).

### 11. Three instructions on the live site

- How: `docs/plans/editor-439-end-to-end-test.md`, part 5b (3 cuts, at most $4.20).
- Passed: the table of part 5b; "Lots of graphics but no animations" is a known gap, recorded, not failed.
- Written: tracker Phase 1 "Natural-language creative instructions", live model.

### 12. Speed and cost a cut (no cost)

- Needs: D's wiring of the record's cost (`EVALUATIONS.md`, "Cost and time on the record"); the cuts of steps 9 to
  11. Export, read only, in the SQL editor: `select id, edl -> 'decision' as decision from public.studio_builds
  where workspace_id in ('<Keybits brand id>', '<Salvo''s Pizza brand id>') and created_at >= '<first test day>'
  order by created_at;` saved as JSON; and, for dollars by task, the `props` of the two accounts' `ai_usage`
  product events over the same time.
- Command: `npx tsx scripts/evals/cut-cost.ts --cuts <cuts.json> --usage <usage.json>`.
- Passed: every cut of steps 9 to 11 has a record with its calls, tokens and time; the report's dollars a cut are
  at or under the $1.40 estimate. A slow or dear cut is written down with its task, not explained away.
- Written: tracker Phase 8 row 8c (live), with the figures a cut.

### 13. After the steps

Every tracker row named above holds the date and the evidence, or still says deferred and why. Phase 7's learning
on real posts (row 7d) cannot be shown in this stage: it needs settled results from cuts that carry a record.
Optimisation (Phase 8) follows these results and has no brief yet.
