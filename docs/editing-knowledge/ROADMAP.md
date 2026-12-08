# Roadmap: the intelligent video editing system, to launch readiness on 2026-12-20

The one roadmap. Progress against it is kept in one place, `ACCEPTANCE-TRACKER.md` (every requirement, built or
deferred). Nothing else restates either. Written 2026-12-07 from Noah's brief of that day ("complete the entire
intelligent editing system, not spend weeks perfecting individual components before the complete system exists").

## Rules of work until 12-20

- **Phase 3 scope is frozen** at the list below. New ideas go to "Backlog" at the end of this file or to a later
  phase, unless needed for correctness, security or to finish something already agreed.
- **One builder owns a whole slice** (library, screen, docs, tests) and it ships as one pull request. No halves.
- **One independent review a pull request.** Findings are classed: critical (security, privacy, money, data
  integrity), functional, significant quality or performance, minor (docs, wording, cosmetic). Critical and
  functional are fixed before merging and checked with a targeted re-check. Minor never blocks.
- **Implementation and final validation are separate.** Automated tests, security checks, integration and
  regression tests run all along. Paid model evaluations, real footage, customer-specific evaluations and
  production acceptance are one consolidated stage (12-16 to 12-19). A deferred test is never written as passed.
- **No duplicate systems.** Model choice: `lib/ai/tasks.ts`. Per-video analysis and its cache:
  `lib/videoObservations/`. Knowledge retrieval: `lib/editingKnowledge/`. Cost: `lib/aiUsage.ts` and the cost
  ledger. Evaluation runs: `lib/studioClips/evals/evalRun.ts`. The cost-efficiency work (its own plan and session)
  builds on the same files; neither waits for the other.
- **Asked of Noah only:** spend, production SQL, switching anything on, irreversible actions, major architecture,
  product decisions. Prices, allowances, entitlements, Stripe and API keys are not touched.

## Where each phase stands (2026-12-07)

Counted by requirements, not pull requests. "Items" are the implementation items listed under each phase; a
requirement built in part counts half.

| Phase | Implementation | What exists | What is left to build |
| --- | --- | --- | --- |
| 1 Editing engine fundamentals | 3 of 3 | Four-part brief, clean defaults, instruction cases | none (live checks deferred) |
| 2 Knowledge architecture | 10 of 10 | Three libraries, retrieval, conflict ladder, rollout switch | none (live checks deferred) |
| 3 Personal Editing DNA | 23.5 of 28 (about 85%) | Study, measures, looks, kinds, answers, levels, carry into the editor | see "Phase 3, frozen" |
| 4 Professional editing mastery | 0 of 2 | 25 sourced techniques reach the model as text. Branch `ws-phase4` (not merged): 63 seed entries (34 sent as text, 24 editor rules, 2 combinations, 3 staged: in the library, not released to cuts), 12 held back with reasons, 29 of 30 categories with a sourced entry (25 in the seed, 4 held back only; emotion has none); research fields, support levels, combinations and staged techniques in the type | 4a, 4b |
| 5 Competitive editing intelligence | 0 of 4 | Competitor numbers, watched Reels, measured pace patterns | 5a to 5d |
| 6 Unified creative decision engine | 5 of 5, behind switches set nowhere (row updated 2026-12-07, branch `ws-plan`; the other rows and the total below are as first written) | The record (6a, PR #511) and the decision step (6b to 6e, PRs #516, #521) on main. Branch `ws-plan` (not merged): the technique plan and its guide, behind the step and staged release both (`docs/editor/CREATIVE_DECISIONS.md` section 19) | none to build; 6f and every live check deferred to the consolidated stage |
| 7 Continuous learning | 0 of 3 | Hand edits are recorded; post results are read; nothing joins them | 7a to 7c |
| 8 Evaluation and optimisation | 0 of 3 | 55 cases and a guarded runner, never run | 8a to 8c |

Whole system: 36.5 of 58 implementation items (63%). Remaining build: about 22 builder-days (Phase 3: 2; phases 4
to 8: 20).

## Phase 3, frozen

1. Visual previews (pull request #508).
2. What was heard, hooks and storytelling, counted and shown (branch `dna-told`).
3. Cold start: a screen to add reference videos or pick a style when a brand has no videos of its own.
4. Two tests: a cut made with preferences stays editable; its preview and its export use the same settings.
5. The tracker and the Phase 3 report brought up to date.

Nothing left in Phase 3 blocks phases 4, 5, 7 or 8. Phase 6 needs the knowledge package, the per-video store, the
kind of video on a cut and `cutAuthority.ts`, all merged.

## Phases 4 to 8: minimum scope

No detailed brief exists for these; this scope is proposed from Noah's one-line description of each phase and the
architecture already written, and is his to correct. I = implementation. V = final validation, deferred to the
consolidated stage.

**Phase 4, professional editing mastery**
- 4a (I) The house-style genre rules and edit styles become sourced techniques in the library; each of the 30
  technique categories is listed as covered or "no source yet". No invented entry.
- 4b (I) Each technique's measurable checks run as software on a finished cut.
- 4c (V) Evaluation levels 1 and 4.
- Status (branch `p4-int`, 2026-12-07, not merged): the Phase 4 research is in the seed, staged: 270 entries (207 from
  the research: 171 staged techniques and 36 combinations, after merging 19 duplicate techniques and 1 combination),
  all 30 categories with entries; 481 evaluation lines, 110 measurable on a cut. Live and rendered checks not done; no
  paid evaluation run; staged knowledge not released.

**Phase 5, competitive editing intelligence**
- 5a (I) Reference videos written from data SOCIA already holds (niche scan, watched Reels, "make a video like
  this"), each saying honestly what of it was available.
- 5b (I) Measured pace, hooks and on-screen text mapped into the style schema on each reference.
- 5c (I) Patterns carry their reference videos, their contradictions and relative performance.
- 5d (I, then V) A competitor video's caption and typography look through the shared per-video store, built
  with stand-ins; real looks are paid and deferred.

**Phase 6, unified creative decision engine**
- 6a (I) A decision record, stored on every cut: each decision, its source, its rank, and what lost to it.
- 6b (I) One decision step reading the person's instruction, the footage, all three libraries, the objective and
  what the editor can do. Rule-decidable parts in software; the reading of the person's words inside the existing
  model call (no added call).
- 6c (I) The separate style and genre readers replaced behind a switch; with it off, every cut is as today.
- 6d (I) The cut's kind, a footage summary and asset roles passed into retrieval; lessons and the niche playbook
  become labelled items of the package.
- 6e (I) Instruction scope for key words (whole video or a time range): the step executes key-word asks only, and
  only as far as main's editor lets a reading of the person's words act (`decide.ts` Rule A and Rule B). A typed
  request about the captions (on, off, or over part of the video) is deliberately not turned into a caption change:
  it is recorded as not applied or unsupported. Every other scope is recorded as unsupported, never claimed.
- 6f (V) The 38 creative cases, the scope cases and new decision cases.
- Status (2026-12-07): 6a to 6e built and on main, behind `CREATIVE_DECISION_ENGINE` (set nowhere). Branch `ws-plan`
  (not merged): the cut's technique plan, where Phase 4 meets the step: with the step on and staged knowledge released,
  a cut plans a few professional techniques (executed by the editor's own rule, given to the model as a compact guide,
  or kept on the record only), sends the guide in its own section and records the plan with each technique's check of
  the finished cut; with either switch off, byte for byte main. Three plan cases join the decision cases. Nothing run
  against a model; 6f deferred.

**Phase 7, continuous learning**
- 7a (I) The decision record joined to post results: "results" evidence for each decision path.
- 7b (I) Counted proposals from hand edits, confirmed by the customer through the existing answer routes; nothing
  changes a preference by itself.
- 7c (I) "Remember this" in the editor saves a preference.
- 7d (V) Shown to learn on real posts.

**Phase 8, evaluation and optimisation**
- 8a (I) Tracker rows for phases 4 to 8.
- 8b (I) Decision evaluation cases on the existing runner, and one end-to-end test with a stand-in model.
- 8c (I) Calls, tokens and time for each cut on its decision record.
- 8d (V) One runbook with a stated maximum cost: every paid level, the two-brand test, rendered comparisons.

## Workstreams and who owns which files

No two workstreams own the same file. Interfaces agreed first (workstream A): the decision record
(`lib/creativeDecision/types.ts`, one optional field on the cut), the model's answer schema (one owner: D), new
task ids (one owner: A), the evaluation case format (the existing one).

| | Workstream | Owns | Builder-days | Depends on |
| --- | --- | --- | --- | --- |
| P3 | Phase 3 close (items 2 to 5) | `lib/editingDna/*`, `components/editingStyle/*` | 2 | none |
| A | Contracts (6a) | `lib/creativeDecision/types.ts`, `lib/studioClips/types.ts`, `lib/ai/tasks.ts`, `supabase/creative-decision.sql` | 1.5 | none |
| B | Professional (4a, 4b) | `lib/editingKnowledge/seed/*`, `lib/editingKnowledge/techniqueChecks.ts` | 2.5 | none |
| C | Competitive (5a to 5d) | `lib/editingKnowledge/references/*`, `lib/editPatterns/*`, `lib/nicheScan/run.ts` | 3.5 | none |
| D | Decision engine (6b to 6e) | `lib/creativeDecision/decide.ts`, `lib/studioClips/server.ts`, `analysis.ts`, `edl.ts`, `profiles.ts`, `lib/editingKnowledge/cut.ts`, `personalize.ts`, `contextBlock.ts` | 6 | A |
| E | Learning (7a to 7c) | `lib/editingLearning/*`, `lib/studioClips/learn.ts`, `learnLoad.ts`, `app/api/editing-dna/learned/` | 3 | A for 7a |
| F | Evaluation (8a to 8c) | `lib/studioClips/evals/*`, `scripts/evals/*`, `ACCEPTANCE-TRACKER.md`, `EVALUATIONS.md` | 3 | A, then D |

## Schedule

| Days | Running at once | Ends with |
| --- | --- | --- |
| 12-07 to 12-08 | P3 close; A; B; C | Phase 3 built; the decision record agreed and merged |
| 12-09 to 12-11 | D (critical path); B and C finish; E; F | B, C merged; E and F in review |
| 12-12 to 12-14 | D finishes; E and F merge; D reads B, C and E through the package | One decision step behind a switch, with its record |
| 12-15 | Integration: the end-to-end test over all three libraries; one consolidated review | Every implementation item merged |
| 12-16 to 12-18 | Consolidated testing (needs Noah: credit, the SQL pack run, test accounts switched on) | Paid levels, two-brand test, rendered comparisons, real footage |
| 12-19 | Critical fixes from the testing | |
| 12-20 | Production readiness: rollout document, settings list, what stays off | Ready for Noah's activation decision |

The critical path is A, then D, then integration. D is the one workstream that cannot be split across builders
(one 1,100-line file pinned by byte-for-byte tests).

## What cannot be finished by 12-20, and what would speed things up

Cannot, whatever the pace:
- **Learning shown on real posts (7d).** A lesson needs settled results (72 hours, at least three settled posts)
  from cuts that carry a decision record, and none can exist before the system is on for an account.
- **The professional library filled chapter by chapter.** Only Chapter 1 of the curriculum is written, and it is
  not merged (pull request #440). The library is consolidated and its gaps listed, not completed.
- **Competitor caption and typography facts at volume.** The path is built; each real look is paid.
- **The editor capability backlog** (static graphics, per-element typography, per-part pacing, scope beyond
  captions). Recorded as unsupported, not built.
- **Phase 8 optimisation.** It follows the paid results.

Bottlenecks, and how to remove them:
1. **The decision step's model answer cannot be checked without a paid call**, and this machine's key has no
   credit. A small early test (6 calls, about $1) on 12-10 would stop it being built blind. Needs Noah's word and
   credit.
2. **The consolidated stage is gated on Noah**: API credit (evaluations $5 to $13, looks and transcripts
   besides), the production SQL files run once as a pack, and the two test accounts switched on.
3. **Scope sign-off.** Phases 4 to 7 are built to the scope above unless Noah corrects it.
4. **One machine.** More than three or four builders at once makes tests time out; the schedule assumes four.

## Backlog (not in any phase's scope above)

A three-way choice for one kind of video. Stored video covers beside findings. Named-song detection. Forms beyond
ranges. Telling by kind of video. Curriculum chapters 2 onward. The ten items of
`EDITOR-CAPABILITY-BACKLOG.md`.
