# Cost evaluation plan (slice B2)

What this is: one evaluation that compares today's settings of SOCIA's most expensive AI tasks with cheaper ones,
ready to run when Noah approves a budget. **Nothing has been run. No paid call has been made.** The code is
`lib/ai/evals/` and `scripts/evals/cost-efficiency.ts`; the registry it reads is `lib/ai/tasks.ts`
(`docs/ai/task-registry.md`).

Noah's rules it follows: do not blindly replace Opus with Sonnet or Haiku (one setting changes at a time); escalation
must not routinely pay for two models (no arm escalates; the report counts how often a cheaper arm fails, which is the
rate an escalation would pay twice); never claim quality is unchanged without evidence (the report gives counts and a
rule fixed in advance, never that sentence); give the plan and the maximum cost first; no paid run without approval.

## 1. Ranking (every number is an estimate)

Monthly cost per 100 accounts = cost per call x calls per account a month x share of accounts that use it x 100.
Cost per call: list prices in `lib/aiSpend.ts` (Opus $4/$20, Sonnet $2/$10 per million tokens in/out), the prompt
sizes measured from the real requests here (4 characters a token), and an assumed answer size (thinking included)
of about 40% of the limit at high effort, 25% at medium, 15% at low. Calls and shares come from
`docs/finance/feature-cost-inventory.md` (Noah's main checkout) where it gives them, otherwise they are guesses stated
here. None of it is measured: `docs/finance/spend-queries.sql` has not been run.

| # | Task | Today | Cost per call (est.) | Calls per account a month (est.) | Share of accounts (est.) | Per 100 accounts a month (est.) | In this evaluation |
|---|---|---|---|---|---|---|---|
| 1 | Niche scan: competitor search + study | Opus high, web search; Sonnet medium with frames | $0.30 to $1.50 a scan (inventory) | 4.3 (weekly refresh) | 100% of brands, Free included | about $390 | No: web search results change between calls and are paid per search, and the study sends frames. The bigger lever is D1 (only active brands) and D2 (batch). |
| 2 | content_plan | Opus high, 32,000 | $0.26 | 4.3 | 70% | about $78 | **Yes** |
| 3 | plan_step_post | Opus medium, 16,000 | $0.10 | 21 (5 days x 4.3) | 30% | about $65 | Not yet: same harness, needs an accepted idea per case; next |
| 4 | ask | Sonnet medium, 16,000 | $0.03 + repair | 30 | 60% | about $54 | Not yet: its context is gathered from live data inside a 493-line route; extracting it is its own slice |
| 5 | plan_step_idea | Opus medium, 8,000 | $0.05 (context cached) | 35 (8 per plan) | 30% | about $52 | **Yes** |
| 6 | video_ideas | Opus high, 10,000 | $0.17 | 4 | 50% | about $34 | **Yes** |
| 7 | studio_analyze (rater) | Opus medium, 20,000, up to 30 frames | $0.28 | 4 | 30% | about $34 | No: needs real video frames; the repo has none as fixtures |
| 8 | caption | Sonnet high, 3,000, up to 8 frames | $0.04 | 15 | 50% | about $30 | **Yes** (text only; see limits) |
| 9 | studio_clip, studio_edl | Sonnet high, frames | $0.02 a clip; $0.15 a cut | 60 clips; 8 cuts | 20% | about $24 each | No: frames |
| 10 | comment_reply | Sonnet low, 1,024 | $0.004 | 150 | 30% (Growth and up) | about $18 | **Yes** |
| 11 | discover_adapt | Opus medium, 8,000 | $0.07 | 6 | 40% | about $17 | **Yes** (cover image not sent) |
| 12 | animated_story | Opus medium, 14,000 | $0.25 | 4 | 15% | about $15 | No: the registry says "none yet" (the storyboard is the product) |
| 13 | niche_scan_templates | Opus medium, 2,500 | $0.03 | 4.3 | 100% of brands | about $13 | **Yes** (the text-only link of the niche scan) |
| 14 | improve | Sonnet high, 2,500 | $0.02 | 10 | 40% | about $8 | Not yet |
| 15 | account_audit | Opus high, 1,400 | $0.022 | 1.5 | 100% | about $3 | **Yes**: small money, but a light task on Opus at high effort is the clearest mismatch, and it costs under $1 to test |
| 16 | niche_describe | Opus high, 900 | $0.012 | 1 | 30% | under $1 | **Yes**, same reason |

## 2. Tasks, arms and cases

Arms change one setting at a time, never max_tokens (a cut-off answer must show, not be hidden):

- (a) **baseline**: the registry today, with no override set.
- (b) **effort-down**: same model, effort one step down; **effort-low**: low, added where the baseline is high.
- (c) **cheaper-model**: the next cheaper model (Opus to Sonnet, Sonnet to Haiku) at the baseline effort.
- (d) **cheaper-model-lower-effort**: (c)'s model with the lowest (b) effort, only where (b) and (c) are both
  plausible. Not for the Content Plan or video ideas: those are the product's main output, so each change is tested
  alone first.
- (e) trimmed prompts: out of scope. The report lists exact repeated lines as candidates; none were found.

Cases (4 to 6 per task) are fixed inputs built from fixture brands already in the repo: Salvo's Brentwood and Rise
Bakery (`lib/publishing/captionContext.test.ts`), BetaTwin (`lib/brandPitch.test.ts`), Dani Reyes
(`components/home/exampleWeek.ts`), a smash burger counter and its niche Reels (`components/studio/labFixtures.ts`),
the pizza, SaaS and fitness niche lines (`components/discover/FeedLab.tsx`). Their posts, numbers and comments are made
up (`lib/ai/evals/fixtures.ts`). No customer data. Each request is built by the product's own prompt code; four
builders were moved out of their files without a change so this could import them (section 7).

| Task | Cases |
|---|---|
| content_plan | Salvo's, Rise, BetaTwin (5 filmed posts); Dani (6); Smash (5). Evidence from the product's block builders (own posts, niche trends, proven Reels). |
| plan_step_idea | Salvo's first day with the person's own idea; Salvo's third day after two approved; Rise first day; Dani's second day after one idea passed on; BetaTwin's animated day. Sent with the product's 1-hour cache. |
| video_ideas | Five brands, different styles (face, in person, animation) and two with a topic. |
| caption | Salvo's video with speech; Rise carousel; Smash video from a plan day; Dani one caption per platform (Instagram, YouTube); BetaTwin "shorten". |
| comment_reply | Praise with automatic replies on; a question the facts can't answer; an angry complaint; "comment GUIDE"; spam; "when can I download this?". |
| discover_adapt | Salvo's adapts "Three outfits for three moods" (and a second version); Rise "The 6 AM dough nobody sees"; BetaTwin "Form check: the deadlift"; Smash "Day 1 of 30 scaling my app". |
| niche_scan_templates | Pizza, bakery, climbing, filming tips, burgers: 4 to 5 studied Reels each with repeated shapes. |
| account_audit | Each brand's posts and bio. |
| niche_describe | Each brand described in a sentence. |

## 3. Rubric per task

Three layers. **Deterministic checks** run first on every answer. **The blind judge** (Opus 5.5, effort medium,
2,000 tokens, never told which model or setting wrote what, the order set by a seed and the case and arm index) compares
the baseline with one arm per case, criterion by criterion: arm better, tie or baseline better, one sentence each.
**Noah's sheet** (`human-sheet.html`) shows the closest calls side by side, unlabelled; the key is a separate file.

| Task | Deterministic (from the product's own validators and rules) | Judge criteria |
|---|---|---|
| content_plan | parsePlanJson and every required part; exactly the posts asked for; weekday names; format labels; performance label at most 5 words; no em dash, stock phrase or prediction. Numbers not in the evidence are reported, not counted (the plan may derive ratios). | specific to the account; hooks are real first lines; evidence kept apart and cited; makeable this week; balance of proven and tests |
| plan_step_idea | cleanIdeaCard keeps it; title 8 words, pillar 4, description 200 characters; filmed day has no hook or template, animated day has both; keeps the person's own idea. | fit; different from approved and passed-on ideas; clear without claiming results; makeable |
| video_ideas | cleanIdeas keeps all 5; styles asked for; 3 to 8 shots; 7 to 60 seconds; on-screen text typed like a person; caption at most 3 hashtags; no em dash, marketing word or prediction (Noah's video ideas taste and FILMING_DIRECTION_RULE are in the prompt). | hook shows the moment; treatment follows the concept; selling stays light; filming directions name spot, camera, first frame; honest evidence |
| caption | captions array, one per target; hook under 125 characters; hashtags within hashtagMax and none generic; within the platform's length; at most 2 emojis; **no claim unverifiedClaims can't verify** (a failure is what makes the route pay for a repair call); no invented numbers. | hook; brand voice; one fitting ask; facts from the brief only |
| comment_reply | readDraft; spam gets NO_REPLY; reply under 220 characters, no hashtags or links, at most 1 emoji, no boilerplate thanks; "comment a word" never says sent or "link"; praise marked AUTO when automatic replies are on. | specific and warm; human; promises nothing, calm when hard |
| discover_adapt | cleanAdaptation keeps it; 4 to 7 steps, 2 to 6 shots, 1 to 5 texts, 7 to 60 seconds, hook 12 words; no number not given. | rebuilds the mechanism; only stated facts; a beginner can follow it; honest about what is known |
| niche_scan_templates | every template survives keepTemplates (2 Reels, 2 accounts); at least one; at most 6 each; no em dash, no number not given. | keeps the real shape; reusable; leaves weak patterns out |
| account_audit, niche_describe | niche on the allowed list and fair for the fixture; confidence 0 to 100; candidates rule; 3 to 6 (describe: 3 to 5) signals, each found in what was given. | pattern over one post; honest confidence; grounded; useful (describe: closest niche, grounded, plain) |

Every call records input, output, cache read and cache write tokens, cost from its usage at list price
(`claudeMicros`), duration, stop_reason, whether the product's cut-off retry would have fired (non-streamed tasks; it
never fires here), and every check.

## 4. The decision rule, fixed before any call

An arm is a candidate for a change only when all of these hold on the same cases: (1) every planned call of the arm
and the baseline was answered; (2) at least 4 cases were judged; (3) the arm passed every deterministic check on at
least as many cases as the baseline; (4) no more cut-off answers than the baseline; (5) the judge preferred the
baseline overall (more criteria) on at most 1 judged case; (6) its **cost per completed task** is lower than the
baseline's. Cost per completed task is everything the arm paid on these cases divided by the answers that passed every
check, so a cut-off, unreadable or failing answer is paid for and completes nothing. Meeting the rule is not evidence
that quality is unchanged; it means this sample found no sign of a loss. A candidate then goes to Noah with the sheet
before anything changes in `lib/ai/tasks.ts`.

## 5. Budgets (exact maximum, before any call)

| Plan | Maximum | Calls | What it covers |
|---|---|---|---|
| small | **$9.24** ($9.2440) | 84 arm + up to 50 judge = 134 | No Content Plan. plan_step_idea (c); video_ideas (b, c); caption (b, c); comment_reply (c, 6 cases); discover_adapt (c); templates (b, c); account_audit (b low, c); niche_describe (d). 4 cases each. |
| medium | **$17.27** ($17.2651) | 100 arm + up to 62 judge = 162 | The small plan plus content_plan (b, 4 cases), plan_step_idea (b), discover_adapt (b). |
| large | **$24.75** ($24.7478) | 150 arm + up to 106 judge = 256 | content_plan (b, c, 4 cases); plan_step_idea, discover_adapt, templates (b, c, d); caption (b, c, d); account_audit (b low, c, d); niche_describe (b low, d); video_ideas (b, c); comment_reply (c). 5 cases where there are 5 (templates 4, comment_reply 6). |

How the maximum is worked out: each request is built by the product's code and measured; input at 2 characters a
token (the repo's spend guard; English runs 3 to 4, so real input is about half this); the whole answer allowance
(max_tokens, thinking included) at the model's list price; no retry. Each judge call is counted with both answers at
their cut length (a per-task cap; longer answers are cut with a note). `lib/ai/evals/costEval.test.ts` checks the
sum and that each plan stays under its target. The run holds back a case's judge calls before sending its arms, so the
judge can't be starved, and stops before any group that could pass `--max-usd`, writing what it has. The Content Plan
dominates: one Opus call at 32,000 tokens can cost $0.68, so four cases with two arms are $5.42 at most. Real spend
should be well under these maxima (most answers use a fraction of their allowance), but this has not been measured.

**Check before approving:** `lib/aiSpend.ts` prices Haiku at $0.10/$0.50 per million tokens, lower than its own
long-prompt card ($0.50/$2.50). If Haiku 5.5 really costs more, the Haiku arms (caption, comment_reply) cost more
than shown and their savings are overstated. Every maximum here is only as right as that table.

## 6. What the run cannot tell us

- 4 to 6 cases per task is a small sample. A difference of one case is noise; a pass means "no sign of a loss here".
- The judge is Opus, the baseline model of most tasks: it may prefer answers in its own style. It reads only the brief.
- Fixture brands are not real customers, and their evidence is shorter and cleaner than a real account's.
- Images are not sent: Adapt runs without the Reel's cover, captions without frames (both are real product paths
  when the image is missing, but most real captions have frames). Image-heavy tasks are not covered at all.
- Each request is sent once; model output varies between calls.
- Speed is measured from this machine, streamed, one call at a time; production timings differ.
- Prompt caching: the report estimates each task's stable share and whether it passes the 512-token minimum, and
  records cache reads for the Planner (already cached). Whether caching pays across customers depends on traffic
  within 5 minutes, which this cannot measure.

## 7. Code moved so the evaluation sends the real prompt (no behaviour change, each pinned by a test)

- `lib/ideas/prompt.ts`: the video idea writer's instructions and message (from `lib/ideas/server.ts`).
- `lib/accountAudit.ts`: the audit and describe instructions, answer format, user messages, reader and tidy step
  (from `app/api/analyze-account/route.ts`).
- `lib/publishing/captionPrompt.ts`: the caption writer's instructions, format, platform notes and message (from
  `app/api/publishing/caption/route.ts`); `captionContextFrom` in `lib/publishing/captionContext.ts`, the second
  half of `buildCaptionContext`.
- `replyPrompt` in `lib/commentDrafts.ts`; `templatesUserMessage` in `lib/nicheScan/study.ts`.
- `lib/ai/evals/parity.test.ts` catches the request the product itself would send for the Content Plan, a comment
  reply and the templates, and checks it equals the evaluation's baseline request.

## 8. Commands

```
npx tsx scripts/evals/cost-efficiency.ts --plan small --plan-only     # the plan and its maximum; nothing sent
npx tsx scripts/evals/cost-efficiency.ts --plan small --dry-run       # whole pipeline on a stand-in; no key
```

What Noah's approval would trigger (one of these, with a key that has credit; the key is read from the environment
and never printed; results go to `evals/out/cost-efficiency/<plan>/`, gitignored):

```
SOCIA_EVAL_APPROVED=1 npx tsx scripts/evals/cost-efficiency.ts --plan small  --max-usd 10 --run
SOCIA_EVAL_APPROVED=1 npx tsx scripts/evals/cost-efficiency.ts --plan medium --max-usd 18 --run
SOCIA_EVAL_APPROVED=1 npx tsx scripts/evals/cost-efficiency.ts --plan large  --max-usd 25 --run
```

`--run` refuses unless both `SOCIA_EVAL_APPROVED=1` and `--max-usd` are given. Running the same command again
resumes from the journal and never pays for an answered call twice. Outputs: `results.json`, `report.md`,
`human-sheet.html` and `human-sheet-key.json`.
