# Roadmap: the intelligent video editing system, to launch readiness on 2026-12-20

The one roadmap. Progress against it is kept in one place, `ACCEPTANCE-TRACKER.md` (every requirement, built or
deferred). Nothing else restates either. Written 2026-12-07 from Noah's brief of that day ("complete the entire
intelligent editing system, not spend weeks perfecting individual components before the complete system exists").
Brought up to date the same evening from the code on main at 27c5d9e0, after pull requests #511, #513, #514, #516,
#517, #519, #520, #521, #524, #525, #526 and #527 merged.

## What is Noah's (decisions and actions, one line each)

1. **Scope sign-off for phases 4 to 8.** The scope below is proposed from one line per phase; it is built to it
   unless corrected.
2. **API credit for the consolidated stage.** The runbook's maximum is $48.40 by estimate
   (`CONSOLIDATED-TESTING.md`, "The most it can cost"); $10 was approved on 2026-12-01 for levels 1 to 5, and the
   rest needs approval.
3. **The production SQL pack, run once, in order, after the code is deployed (deploy first, then SQL, never the
   reverse), and before any account is switched on**: see "The SQL pack" below.
4. **The two test accounts** (Keybits and Salvo's Pizza) listed for the editing knowledge and Personal Editing DNA,
   with about 146 SOCIA credits on them (`CONSOLIDATED-TESTING.md`, "What is needed first").
5. **Privacy page lines**: written (PR #534, 2026-12-08): what Personal Editing DNA keeps and what is kept about
   other accounts' Reels and references. Noah reviews the wording.
6. **The text safe zone** (decided 2026-12-08, built): `lib/safeZones.ts` is one table; organic keeps the editor's zone (no
   official organic figure), Meta ads use the official bottom 35%, TikTok and YouTube ads publish no figure so keep
   the editor's. A cut carries `safeZone` only when made for a Meta ad; saved cuts and hand-placed lines never move.
   Called on branch `ws-exec` in `buildFromBrief` with the step on and a plan post's platform, `ad` false. Owed: the
   cut path must say whether a destination is an ad (nothing knows yet), so today every cut is organic.
7. **Whether a brand look may be applied** (decided 2026-12-08, built): `lib/studioClips/brandLook.ts` applies a
   CONFIRMED look after correction, never over a project instruction or a chosen look, only for its kind of video.
   Called on branch `ws-exec` in `buildFromBrief` once the step has executed, only with the decision step on and the
   account on the rollout (the preferences retrieval loads), with the cut's kind, format and plan-post platform; never
   over a chosen look or a look value of the person's that won and was applied; carried by a cut made again. Not called
   on a suggested post's cut. Parity with the step off: `brandLook.parity.test.ts` (written by main's code).
8. **Meta's music rule for business accounts**, to be confirmed by a person who opens the help page signed in (same
   section).
9. **Reference videos and covers** (decided 2026-12-08, built in PR #534): identifiers and reusable analysis, never a
   media copy; Planner references kept apart from the person's ideas.
10. **Cost on every cut's record**: approve regenerating `__snapshots__/cutFunctions.flag-off.json` so a cut made with
    the decision step off also carries its cost (`lib/studioClips/server.ts` `COST_ON_SWITCH_OFF`).
11. **Where a chosen reference and a named technique rank** (`README.md`, "Open questions for Noah"; the cautious
    choice is in place).

### The SQL checklist

**A. Security, now: the code these need is deployed.** The protections already work in code without them; what each closes is said in its doc. Run each, then its check.

| Order | Run | Prerequisite | What it closes until run | Verify |
| --- | --- | --- | --- | --- |
| A1 | `intelligence-jobs-server-only.sql` | PR #531 deployed (done) | an owner's session can still write its own job rows (refused by the scan), edit its own insight-run rows, delete its own job history | `intelligence-jobs-check.sql` (read-only) lists tampered-looking rows; `docs/security/intelligence-jobs-2026-12-07.md` |
| A2 | `competitor-caches-server-only.sql` | PR #533 deployed (done) | an owner's session can still write its own cache rows (seen only by its own brand) | `competitor-caches-check.sql` (read-only; set `deployed_at` at its top); `docs/security/competitor-caches-2026-12-07.md` |
| A3 | `niche-playbook-guard.sql` | PR #522 deployed | session-writable playbook keys | the audit query in `docs/security/playbook-guard-audit.md` |

No security protection depends on these to stop another customer's data from being read or planted: every remaining exposure until they run is an account affecting itself.

**B. Editing intelligence, before any account is switched on.** The editing pack below, in its order. Deploy first, then SQL, never the reverse; a rollback of the code below a version that reads `reach` and `detail` needs the SQL rolled back first (`PRODUCTION-ROLLOUT.md`).

### The SQL pack

One ordered pack; each file's checks and reasons are in the document named, not repeated here.

1. Editing knowledge (`PRODUCTION-ROLLOUT.md`): `editing-knowledge-precheck.sql`, then the path its verdict names
   (`editing-knowledge-baseline.sql`, `edit-patterns.sql` only if listed, `editing-knowledge.sql`,
   `editing-knowledge-seed.sql` only once the code that reads its `reach` and `detail` columns is deployed,
   `editing-knowledge-rollout.sql`), then `editing-knowledge-postcheck.sql`. `editing-knowledge-delete-fix.sql` was run
   on production on 2026-12-01.
2. Personal Editing DNA (`PHASE-3-REPORT.md`, section 25): `editing-dna.sql`, `editing-dna-feedback.sql`,
   `editing-dna-staging.sql`, all before any account is listed; `video-observations.sql` after `editing-dna.sql` and
   before `EDITING_DNA_LOOK` or the heard settings are set; `editing-dna-kinds.sql` after `editing-knowledge.sql` and
   before `EDITING_DNA_KINDS`.
3. Learning: `editing-learning.sql`, after `editing-dna.sql` (`README.md`, "Order to run the SQL").
4. Last: `editing-dna-cron.sql`, with the cron secret filled in.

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

## Where each phase stands (2026-12-07, evening)

Counted by requirements, not pull requests. "Items" are the implementation items listed under each phase (for
Phase 3, the 28 rows of the tracker); a requirement built in part counts half. The count reads the tracker's
"Implementation" column, which was checked against the code on main. Built is not verified: no live model check,
real footage or rendered comparison has been run for any phase, and everything of phases 4 to 8 is behind settings
set on no server.

| Phase | Implementation | What exists | What is left to build |
| --- | --- | --- | --- |
| 1 Editing engine fundamentals | 3 of 3 | Four-part brief, clean defaults, instruction cases | none (live checks deferred) |
| 2 Knowledge architecture | 10 of 10 | Three libraries, retrieval, conflict ladder, rollout switch | none (live checks deferred) |
| 3 Personal Editing DNA | 16 of 28 (57%): 4 built, 24 built in part | Study, measures, looks, kinds, answers, levels, carry into the editor, visual previews (#508), what was heard counted and shown (#510), the start without videos and the two tests (#519) | Frozen list item 3 in part: a reference video cannot be added (waits on Noah's decision 9). The other rows' missing parts are listed in the tracker and are outside the frozen scope |
| 4 Professional editing mastery | 2 of 2 | 270 seed entries, all 30 categories covered, 174 staged; checks on a finished cut, called by the decision step | none; releasing staged knowledge and 4c are in the consolidated stage |
| 5 Competitive editing intelligence | 3 of 4: 5b, 5c built; 5a, 5d in part | The niche scan writes references and patterns that name them; the competitor look's guarded reader and payer | 5a: the trend watch and "make a video like this" write no reference. 5d: nothing calls the look and nothing maps it onto a reference |
| 6 Unified creative decision engine | 5 of 5 | The record, the step, editor rules on the record, the technique plan; behind `CREATIVE_DECISION_ENGINE` and `EDITING_KNOWLEDGE_STAGED`, set nowhere | none in 6a to 6e. For 6f (V): scope cases, and the decision runner pointed at the step |
| 7 Continuous learning | 3 of 3 | Proposals from hand edits, results joined to records, "remember this" route and the editor's prompt | none; 7d cannot be done by 12-20 |
| 8 Evaluation and optimisation | 2.5 of 3: 8a, 8b built; 8c in part | Cases, the three-part end-to-end test, cost on the record, the runbook ($48.40 at most) | 8c: cost on cuts made with the step off waits on Noah's decision 10 |

Whole system: 44.5 of 58 implementation items (77%). The earlier figure for Phase 3 (23.5 of 28) cannot be read
from the tracker's column, which has 4 rows built and 24 in part, so the whole-system figure of the morning (36.5)
is not comparable with this one.

## Phase 3, frozen

1. Visual previews: merged (#508).
2. What was heard, hooks and storytelling, counted and shown: merged (#510).
3. Cold start: built in part (#519). A brand with no videos of its own can pick one of the editor's ready-made
   styles; a reference video cannot be added (no route, no upload storage), which waits on Noah's decision 9.
4. Two tests, a cut made with preferences stays editable and its preview and export use the same settings: merged
   (#519, `personalizedCutEditable.test.ts`, `previewExportSettings.test.ts`).
5. The tracker and the Phase 3 report brought up to date: done in #519 for Phase 3.

Nothing left in Phase 3 blocks phases 4 to 8.

## Phases 4 to 8: minimum scope

No detailed brief exists for these; this scope is proposed from Noah's one-line description of each phase and the
architecture already written, and is his to correct. I = implementation. V = final validation, deferred to the
consolidated stage. Each item's state, tests, limits and cost are in its tracker row; only the state is said here.

**Phase 4, professional editing mastery**
- 4a (I) The house-style genre rules and edit styles become sourced techniques in the library; each of the 30
  technique categories is listed as covered or "no source yet". No invented entry.
- 4b (I) Each technique's measurable checks run as software on a finished cut.
- 4c (V) Evaluation levels 1 and 4.
- Widened by Noah on 2026-12-07: all 30 categories researched from public professional sources.
- Status: 4a and 4b built and on main. The seed holds 270 entries (SOCIA's own 63 and 207 from the research) and
  every one of the 30 categories has entries (`README.md`, "Professional library: what it covers", generated from
  the code). The research entries are staged: in the library, set aside by retrieval until `EDITING_KNOWLEDGE_STAGED`
  is "1", which is set nowhere. No research entry has been reviewed by a person. Releasing staged knowledge is
  deferred to the consolidated stage (runbook step 6b), after the paid levels. 481 evaluation lines, 110 of them can
  be met on a cut. 4c not run.

**Phase 5, competitive editing intelligence**
- 5a (I) Reference videos written from data SOCIA already holds (niche scan, watched Reels, "make a video like
  this"), each saying honestly what of it was available.
- 5b (I) Measured pace, hooks and on-screen text mapped into the style schema on each reference.
- 5c (I) Patterns carry their reference videos, their contradictions and relative performance.
- 5d (I, then V) A competitor video's caption and typography look through the shared per-video store, built
  with stand-ins; real looks are paid and deferred.
- Status (read from the code, `README.md` "Competitive library" is the one explanation): a niche scan
  (`lib/nicheScan/run.ts`, its write step) saves its studied Instagram Reels as the brand's references and saves
  patterns that name them, only for an account the editing knowledge switch is on for (none). The trend watch and
  "make a video like this" mappers exist and have no caller. `references/look.ts` is called by nothing; a look would
  need `EDITING_DNA_LOOK=1`, which no server has, and what it reads is not mapped onto any reference. A reference has
  no content format, so it reaches a cut only as a data line.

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
- Status: 6a to 6e built and on main: the record (#511), the step (#516), editor rules on the record with their
  checks (#521), and the technique plan with its guide (#527, `docs/editor/CREATIVE_DECISIONS.md` section 19). The
  step runs only with `CREATIVE_DECISION_ENGINE=1` and the knowledge switch on for the account; the plan also needs
  `EDITING_KNOWLEDGE_STAGED=1`. Neither setting is set anywhere, so every cut is made as before. For 6f, 38 creative
  cases, six decision cases, three plan cases and twelve scope cases exist, and the decision runner scores the record
  the step makes (#529). On branch `ws-inputs`, a live cut's request carries its honest inputs (with the step on only;
  `docs/editor/CREATIVE_DECISIONS.md` section 20): the content format from a kind of video the person chose that is named
  as a format, and the started Reel's reference row; no technique category, platform or objective, which no cut path
  knows. Such a request's package carries only the techniques the plan sends, never removes the brand's confirmed
  preferences, and keeps the footage analysis, the brand line and SOCIA's guidance ahead of everything unprotected. 16 of the 21 decision, plan and scope cases are sent (3 still need what no live cut has, 2 a style
  value read from words). Nothing run against a model.

**Phase 7, continuous learning**
- 7a (I) The decision record joined to post results: "results" evidence for each decision path.
- 7b (I) Counted proposals from hand edits, confirmed by the customer through the existing answer routes; nothing
  changes a preference by itself.
- 7c (I) "Remember this" in the editor saves a preference.
- 7d (V) Shown to learn on real posts.
- Status: 7a to 7c built and on main (#520, #525; `README.md`, "Learning: from edits and from results"): proposals
  from hand edits and results joined to records, both shown on My editing style; the remember route and the
  editor's prompt. Nothing changes a preference or a cut without the customer's yes. Results are shown, not fed back
  to retrieval. Only on accounts with Personal Editing DNA on (none). Not seen by a customer.

**Phase 8, evaluation and optimisation**
- 8a (I) Tracker rows for phases 4 to 8.
- 8b (I) Decision evaluation cases on the existing runner, and one end-to-end test with a stand-in model.
- 8c (I) Calls, tokens and time for each cut on its decision record.
- 8d (V) One runbook with a stated maximum cost: every paid level, the two-brand test, rendered comparisons.
- Status: 8a built (the tracker, checked against main on 2026-12-07). 8b built: nine cases and a three-part
  end-to-end test with a stand-in model. 8c built in part: cost is on the record of a cut the step makes, a cut made
  again and the whole video, not on a cut made with the step off (Noah's decision 10). 8d written: at most $48.40 by
  estimate (`CONSOLIDATED-TESTING.md`); nothing in it has run. Its step 5 needs the runner change below and its step 8
  needs the 5d caller.

## Workstreams and who owns which files

No two workstreams own the same file. Interfaces agreed first (workstream A): the decision record
(`lib/creativeDecision/types.ts`, one optional field on the cut), the model's answer schema (one owner: D), new
task ids (one owner: A), the evaluation case format (the existing one). The remaining build below keeps these owners.

| | Workstream | Owns | Builder-days (first estimate) | Depends on | State on main |
| --- | --- | --- | --- | --- | --- |
| P3 | Phase 3 close (items 2 to 5) | `lib/editingDna/*`, `components/editingStyle/*` | 2 | none | merged (#508, #510, #519); item 3 in part |
| A | Contracts (6a) | `lib/creativeDecision/types.ts`, `lib/studioClips/types.ts`, `lib/ai/tasks.ts`, `supabase/creative-decision.sql` | 1.5 | none | merged (#511); no SQL was needed |
| B | Professional (4a, 4b) | `lib/editingKnowledge/seed/*`, `lib/editingKnowledge/techniqueChecks.ts` | 2.5 | none | merged (#514, #524, #526) |
| C | Competitive (5a to 5d) | `lib/editingKnowledge/references/*`, `lib/editPatterns/*`, `lib/nicheScan/run.ts` | 3.5 | none | merged (#513); 5a and 5d in part |
| D | Decision engine (6b to 6e) | `lib/creativeDecision/decide.ts`, `lib/studioClips/server.ts`, `analysis.ts`, `edl.ts`, `profiles.ts`, `lib/editingKnowledge/cut.ts`, `personalize.ts`, `contextBlock.ts` | 6 | A | merged (#516, #521, #527) |
| E | Learning (7a to 7c) | `lib/editingLearning/*`, `lib/studioClips/learn.ts`, `learnLoad.ts`, `app/api/editing-dna/learned/` | 3 | A for 7a | merged (#520, #525) |
| F | Evaluation (8a to 8c) | `lib/studioClips/evals/*`, `scripts/evals/*`, `ACCEPTANCE-TRACKER.md`, `EVALUATIONS.md` | 3 | A, then D | merged (#517); 8c in part |

## Remaining build (estimates)

What is left to BUILD before the consolidated stage, in builder-days. These are estimates, not measurements.

| Item | What is missing | Estimate | Waits on |
| --- | --- | --- | --- |
| 6f, 8b | The decision runner scores the decision step's record (`decideCut`, `executeDecided`, `decidedRecord`) instead of today's steps, so runbook step 5 can pass | 1 | nothing |
| 6f | Scope cases: key words over the whole video and over a time range, and scopes the editor cannot do, scored on the record | 0.5 | the runner change |
| 5a | The trend watch and "make a video like this" write references through the one writer, for the right brand, behind the knowledge switch, with a rule for when they are removed | 1 | Noah's privacy lines before any account is on |
| 5d | A caller: the niche scan takes stills of a competitor file it measured and asks for one guarded look; what the store holds mapped onto the reference as described caption and typography values | 1.5 | nothing to build; real looks wait on `video-observations.sql` and `EDITING_DNA_LOOK` |
| 8c | Cost on a cut made with the step off: the setting flipped and the snapshot regenerated | 0.25 | Noah's decision 10 |
| Phase 3, item 3 | Adding a reference video on My editing style: a route and upload storage | 1.5 | Noah's decision 9 |
| Integration | One consolidated review of the above and a full test run | 1 | the items above |

Total: about 6.75 builder-days, of which about 5 need nothing from Noah. With two builders this fits 12-08 to 12-11.

## Schedule

| Days | Running at once | Ends with |
| --- | --- | --- |
| 12-07 | Phases 4, 6, 7 and 8 merged (done) | Every phase 4 to 8 item built but 5a, 5d and 8c in part |
| 12-08 to 12-10 | The runner change and scope cases; 5a; 5d | Each in review |
| 12-11 | 8c and the Phase 3 reference upload if Noah has decided; integration; one consolidated review | Every implementation item merged |
| 12-12 to 12-15 | Room for review findings; Noah runs the SQL pack after deploy and switches on the two test accounts | Ready for paid testing |
| 12-16 to 12-18 | Consolidated testing (needs Noah: credit, the SQL pack run, test accounts switched on) | Paid levels, two-brand test, rendered comparisons, real footage |
| 12-19 | Critical fixes from the testing | |
| 12-20 | Production readiness: rollout document, settings list, what stays off | Ready for Noah's activation decision |

The critical path is now Noah's: credit, the SQL pack and the two accounts by 12-15. Without them the consolidated
stage cannot start, and nothing of phases 3 to 8 can be called verified by 12-20.

## What cannot be finished by 12-20, and what would speed things up

Cannot, whatever the pace:
- **Learning shown on real posts (7d).** A lesson needs settled results (72 hours, at least three settled posts)
  from cuts that carry a decision record, and none can exist before the system is on for an account.
- **The professional library reviewed by a person.** All 30 categories have researched entries, staged and with
  `reviewedAt` null; Chapter 1 of the curriculum is still on unmerged pull request #440. A person's review of 207
  entries is not scheduled.
- **Competitor caption and typography facts at volume.** Once the caller is built, each real look is paid.
- **The editor capability backlog** (static graphics, per-element typography, per-part pacing, scope beyond
  captions, and the 55 missing capabilities of `CAPABILITY-BACKLOG.md`). Recorded as unsupported, not built.
- **Phase 8 optimisation.** It follows the paid results.

Bottlenecks, and how to remove them:
1. **The decision step's model answer has not been checked with a paid call**, and this machine's key has no
   credit. The step and the plan are built unchecked against a model. A small early run of the decision cases (once
   the runner change is in, at most $1.10 by estimate) before 12-16 would find answer-reading defects early. Needs
   Noah's word and credit.
2. **The consolidated stage is gated on Noah**: API credit (at most $48.40 by estimate for the whole runbook), the
   production SQL files run once as a pack, and the two test accounts switched on.
3. **Scope sign-off.** Phases 4 to 7 are built to the scope above unless Noah corrects it.
4. **One machine.** More than three or four builders at once makes tests time out.

## Backlog (not in any phase's scope above)

A three-way choice for one kind of video. Stored video covers beside findings. Named-song detection. Forms beyond
ranges. Telling by kind of video. Curriculum chapters 2 onward. The ten items of
`EDITOR-CAPABILITY-BACKLOG.md`.

Added from the reviews of 2026-12-07:
- The 55 missing editor capabilities, 48 with a technique waiting (`CAPABILITY-BACKLOG.md`, generated).
- When staged knowledge is released: the sources the research names for eight entries sent as text, and the reverse
  links from text entries (`docs/video-editing/professional/README.md`, "Open items for the owner").
- A person's review of the 207 research entries.
- Results as a "results" pattern in the pattern library, read by retrieval (`README.md`, "Learning: from edits and
  from results", "Not built").
- YouTube Shorts as references, once YouTube's rules on other channels' data are checked.
- Pruning the history copies of removed reference rows (SQL only Noah runs; `README.md`, "Competitive library").
- The technique plan made after the model's answer, so the style the answer decides reaches it (tracker 6b).
- Later editor calls for a cut (`studio_instruct`, `studio_visuals`) and a cut's whole time on its record (tracker 8c).
- Typed words about fonts or caption style overriding a preference (tracker Phase 3 row 21).
