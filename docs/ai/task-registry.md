# AI task registry

Every Claude call SOCIA makes names a task in `lib/ai/tasks.ts`. The task decides the model, the effort and the
answer limit. Cost efficiency slice B1 moved every call onto a task
**with the values it had before**; `lib/ai/tasks.test.ts` pins them. A change is made one task at a time, with
evidence (slice B2 builds the comparison).

## How a task's model is chosen

1. `SOCIA_MODEL_OVERRIDES`: JSON, task id to model, for example `{"caption":"claude-haiku-5-5"}`. Wins over all.
2. The task's own variable (column "Variable"). Some tasks share one, as they did before the registry.
3. Its base: `ANTHROPIC_MODEL` (default `claude-opus-5-5`, shown as Opus) or `ANTHROPIC_MODEL_FAST` (default
   `claude-sonnet-5-5`, shown as Sonnet).

Unknown ids in `SOCIA_MODEL_OVERRIDES` and unreadable JSON are ignored with one warning in the logs. Every usage row
(`product_events` "ai_usage") now also carries `task`, `stop_reason`, `retried: true` when the max_tokens retry
paid for a second call, and `duration_ms`.

## OpenAI for the video editor

Noah chose the hybrid editor of the stage 2 benchmark on 2026-12-21 (`docs/editor/openai-stage2-2026-12-21.md`).
Ten tasks, the video editor's steps, may be set to an OpenAI model; a `gpt-*` model set for any other task is
ignored with one warning (`OPENAI_TASKS` in `lib/ai/tasks.ts`). `lib/ai/openaiBridge.ts` sends such a call to
OpenAI's Responses API and hands the answer back in Claude's shape. The same step runs on the Claude model of the
same tier (Sol and Astra: `ANTHROPIC_MODEL`; Terra: `ANTHROPIC_MODEL_FAST`; Luna: Haiku) when there is no
`OPENAI_API_KEY`, when the request holds tools or documents, and when OpenAI fails, takes too long (45 seconds for
Terra's quick steps, 110 for Sol's) or sends an answer that can't be read. After a failure OpenAI is left alone for
a minute (ten after a refused key or an empty balance, which also puts an alert in the admins' bell), and a request
that fell back is not sent there again.

It is off until both are set in the environment:

- `OPENAI_API_KEY`
- `SOCIA_MODEL_OVERRIDES`, the hybrid of the benchmark:
  `{"studio_edl":"gpt-6.2-sol","studio_decision":"gpt-6.1-terra","studio_review":"gpt-6.2-sol","studio_visuals":"gpt-6.1-terra","studio_instruct":"gpt-6.1-terra","motion_explore":"claude-sonnet-5-5","motion_pick":"gpt-6.2-sol","motion_execute":"gpt-6.2-sol","motion_review":"gpt-6.2-sol","studio_make_review":"claude-opus-5-5"}`

To turn it off, take the `gpt-*` entries out of `SOCIA_MODEL_OVERRIDES` (or remove the key) and redeploy.

Money: a step set to an OpenAI model is reserved at OpenAI's price plus its stand-in's, since both can be billed.
An OpenAI answer that was thrown away gets its own ledger line at its real usage; one that was sent and never
answered is left uncertain.

Known limits: the cost ledger's provider column says `anthropic` for these calls (its check constraint has no
`openai` yet; the model column tells them apart). OpenAI's prices in `lib/aiSpend.ts` are the ones the benchmark's
ledger used; a cached read is priced at 0.1x, above OpenAI's rate. The stand-in is chosen by the OpenAI model's
tier, not by the task's own variable. `studio_make_review` stays on Claude in the hybrid: its route ends after 180
seconds, which leaves a stand-in little time after a Sol timeout. For the same reason `studio_instruct` and
`studio_visuals` (routes that end after 120 seconds) belong on Terra, not Sol.

## Prompt caching

Caching is used where the same instructions are sent again within five minutes. A cache write costs 1.25x the
input price (5-minute lifetime) or 2x (1-hour lifetime). A read costs 0.05x on Opus 5.5 and Sonnet 5.5 and 0.1x on
other models. `lib/aiSpend.ts` prices all of these per response, writes split by `usage.cache_creation`; it also
prices Haiku 5.5 at $0.50/$2.50 per million for a request whose prompt (input plus cache reads and writes) passes
100,000 tokens, applied to the whole request. The minimum cacheable prefix on Opus 5.5, Sonnet 5.5 and Haiku 5.5 is
512 tokens; a shorter one is not cached and costs nothing extra. Only stable text sits before a breakpoint; nothing
was reworded or reordered.

| Call | Breakpoint | Stable part, share of input (estimate) | When it is read back |
|---|---|---|---|
| Ask SOCIA answer and repair | two, same text and order: after the stable start (account, page rules, product facts), and at the end of the system prompt (research or no-research rules, brief and scheduling rules) | stable start about 1,500 to 5,000 tokens; the rest about 850 to 1,450; together roughly 40% of a first question | both: the repair pass, and a follow-up in the same mode within 5 minutes. The stable start only: a follow-up in the other mode (research, then a revision) |
| Build from Clips clip cards | end of the card instructions | about 620 tokens, 5 to 25% (frames dominate) | every card after the first four, in runs of 6 or more cards (`CARD_CACHE_FROM`) |
| Edit by instruction (editor chat) | end of the edit instructions | about 1,100 tokens, 40 to 70% | the next instruction within 5 minutes |
| Plan steps (already cached before B1) | system prompt and account context, 1 hour | most of the input | every step of the same plan |

## Tasks

Calls per action: provider calls one user action (or one job unit) makes. Effort "none" means no effort is sent
(the model's default). Background: "yes" runs with nobody waiting (a batch candidate), "sometimes" runs from a
job and from a click.

| Task | Tier | Model | Effort | max_tokens | Variable | Calls per action | Background | Cached | Candidate to benchmark |
|---|---|---|---|---|---|---|---|---|---|
| ask | standard | Sonnet | medium | 16,000 | ANTHROPIC_MODEL_ASK | 1 + at most 1 repair | no | yes (system) | effort low on answers with no draft |
| manager | standard | Sonnet | medium | 6,000 | ANTHROPIC_MODEL_ASK | 1 per message (charged as one Ask SOCIA question) | no | yes (system: the manager's rules and product facts) | effort low |
| manager_note | standard | Sonnet | low | 1,200 | ANTHROPIC_MODEL_ASK | 1 per brand, once (the welcome; not charged to the allowance, counted in the month's AI) | sometimes | no: one call | Haiku |
| ask_intent | light | Sonnet | low | 400 | ANTHROPIC_MODEL_ASK | 0 or 1 per question | no | no: prompt under the minimum and different from the answer's | Haiku, low |
| caption | standard | Sonnet | high | 3,000 | ANTHROPIC_MODEL_CAPTION | 1 + at most 1 repair | no | no: one call; the system is built per request | effort medium |
| improve | standard | Sonnet | high | 2,500 | ANTHROPIC_MODEL_IMPROVE | 1 | no | no: short system, one call | effort medium |
| voiceover_improve | standard | Sonnet | high | 1,500 | ANTHROPIC_MODEL_IMPROVE | 1 | no | no: one call | effort medium |
| voiceover_script | standard | Sonnet | high | 900 | ANTHROPIC_MODEL_VOICEOVER_SCRIPT | 1 | no | no: one call | effort medium |
| comment_reply | standard | Sonnet | low | 1,024 | ANTHROPIC_MODEL_COMMENT_REPLY | 1 per new comment, up to 20 per sync | sometimes | no: per-brand system of about 400 tokens, under the minimum | Haiku, low; batch for the job |
| content_guide | standard | Sonnet | medium | 4,000 | ANTHROPIC_MODEL_CONTENT_GUIDE | 1 | no | no: one call | effort low |
| brief_enhance | standard | Sonnet | medium | 1,500 | ANTHROPIC_MODEL_BRIEF_ENHANCE | 1 | no | no: one call | effort low |
| clipper_captions | standard | Sonnet | none | 4,000 | ANTHROPIC_MODEL_CLIPPER_CAPTIONS | 1 per clip job | yes | no: one call | effort low; batch |
| content_plan | advanced | Opus | high | 32,000 | ANTHROPIC_MODEL_CONTENT_PLAN | 1 (streamed) | sometimes | no: one call per plan (see follow-ups) | effort medium; batch for the Monday plan |
| animated_plan | advanced | Opus | low | 6,000 | ANTHROPIC_MODEL_ANIMATED_PLAN | 0 or 1 per plan | sometimes | no: one call | Sonnet, low |
| plan_step_idea | advanced | Opus | medium | 8,000 | ANTHROPIC_MODEL_PLAN_STEPS | 1 per post slot | no | yes, 1 hour (unchanged) | Sonnet, medium |
| plan_step_post | advanced | Opus | medium | 16,000 | ANTHROPIC_MODEL_PLAN_STEPS | 1 per accepted day | no | yes, 1 hour (unchanged) | effort low |
| plan_step_review | advanced | Opus | medium | 16,000 | ANTHROPIC_MODEL_PLAN_STEPS | 1 per plan | no | yes, 1 hour (unchanged) | effort low |
| video_ideas | standard | Opus | high | 10,000 | ANTHROPIC_MODEL_VIDEO_IDEAS | 1 | no | no: one call | effort medium, then Sonnet |
| discover_adapt | standard | Opus | medium | 8,000 | ANTHROPIC_MODEL_DISCOVER_ADAPT | 1 (answer cached per reel) | no | no: one call | Sonnet, medium |
| video_workspace_understand | light | Sonnet | low | 1,200 | ANTHROPIC_MODEL_VIDEO_WORKSPACE_UNDERSTAND | 1 per research | no | no: one call | Haiku, low |
| video_workspace_research | advanced | Opus | medium | 12,000 | ANTHROPIC_MODEL_VIDEO_WORKSPACE_RESEARCH | 1 per research | no | no: one call | effort low |
| video_workspace_details | standard | Sonnet | low | 2,500 | ANTHROPIC_MODEL_VIDEO_WORKSPACE_DETAILS | 3 in parallel | no | no: the three start together, so none could read another's cache | none yet |
| video_workspace_plan | advanced | Opus | medium | 6,000 | ANTHROPIC_MODEL_VIDEO_WORKSPACE_PLAN | 1 | no | no: one call | Sonnet, medium |
| account_audit | light | Opus | high | 1,400 | ANTHROPIC_MODEL_ACCOUNT_AUDIT | 1 | no | no: one call | Sonnet, low |
| niche_describe | light | Opus | high | 900 | ANTHROPIC_MODEL_NICHE_DESCRIBE | 1 | no | no: one call | Sonnet, low |
| brand_reel_read | standard | Opus | medium | 3,000 | ANTHROPIC_MODEL_BRAND_REEL_READ | 1 | no | no: one call | Sonnet, medium |
| brand_understanding | advanced | Opus | high | 1,600 | ANTHROPIC_MODEL_BRAND_UNDERSTANDING | 1 | no | no: one call | effort medium |
| growth_strategy | advanced | Sonnet | medium | 3,000 | ANTHROPIC_MODEL_GROWTH_STRATEGY | 1 | sometimes | no: one call | none yet |
| niche_analyze | advanced | Opus | high | 1,200 | ANTHROPIC_MODEL_NICHE_ANALYZE | 1 | no | no: one call | effort medium |
| niche_opportunity | advanced | Opus | high | 700 | ANTHROPIC_MODEL_NICHE_OPPORTUNITY | 1 | no | no: one call | effort medium |
| niche_formats | standard | Sonnet | medium | 4,000 | ANTHROPIC_MODEL_NICHE_FORMATS | 1 | no | no: one call | effort low |
| competitor_search | advanced | Opus | high | 4,000 | ANTHROPIC_SEARCH_MODEL | up to 3 (web search turns) | sometimes | no: see follow-ups | effort medium; Sonnet for the search turns |
| niche_check | light | Sonnet | high | 2,000 | ANTHROPIC_MODEL_NICHE_CHECK | 1 per discovery run | sometimes | no: one call | effort low |
| niche_scan_study | light | Sonnet | medium | 3,500 | ANTHROPIC_MODEL_NICHE_SCAN_STUDY | 1 per 4 Reels (2 to 10 per scan) | yes | no: instructions about 465 tokens, under the minimum | effort low; batch |
| niche_scan_templates | standard | Opus | medium | 2,500 | ANTHROPIC_MODEL_NICHE_SCAN_TEMPLATES | 1 per scan | yes | no: one call | Sonnet, medium; batch |
| discover_styles | light | Sonnet | low | 1,500 | ANTHROPIC_MODEL_DISCOVER_STYLES | 1 per 20 covers | yes | no: instructions under the minimum | Haiku |
| discover_fit | light | Sonnet | low | 800 | ANTHROPIC_MODEL_DISCOVER_FIT | 1 per 12 accounts | yes | no: instructions under the minimum | Haiku |
| discover_reels | light | Sonnet | low | 2,000 | ANTHROPIC_MODEL_DISCOVER_REELS | 1 per 12 Reels | yes | no: instructions about 350 tokens, under the minimum | Haiku |
| trend_terms | light | Sonnet | low | 600 | ANTHROPIC_MODEL_TREND_TERMS | 1 | yes | no: one call | Haiku |
| trend_niche | light | Sonnet | low | 7,000 | ANTHROPIC_MODEL_TREND_NICHE | 1 | yes | no: one call | Haiku |
| trend_watch | light | Sonnet | low | 900 | ANTHROPIC_MODEL_TREND_WATCH | judge + up to 5 watches | sometimes | no: instructions about 240 tokens and the frames come first | Haiku; batch for the job |
| video_style | standard | Sonnet | medium | 4,000 | ANTHROPIC_MODEL_VIDEO_STYLE | 1 | no | no: one call | effort low |
| place_scan | light | Sonnet | medium | 3,000 | ANTHROPIC_MODEL_PLACE_SCAN | 1 | no | no: one call | effort low |
| brand_knowledge | light | Sonnet | medium | 6,000 | ANTHROPIC_MODEL_BRAND_KNOWLEDGE | 1 | no | no: one call | effort low |
| animated_fit | standard | Sonnet | medium | 2,000 | ANTHROPIC_MODEL_ANIMATED_FIT | 1 | no | no: one call | effort low |
| animated_pick | light | Sonnet | low | 2,000 | ANTHROPIC_MODEL_ANIMATED_PICK | 1 | no | no: one call | Haiku |
| animated_story | advanced | Opus | medium | 14,000 | ANTHROPIC_MODEL_ANIMATED_STORY | 1, a second when the review asks for a rewrite | no | no: the rewrite isn't certain (see follow-ups) | none yet |
| animated_write | advanced | Opus | medium | 6,000 | ANTHROPIC_MODEL_ANIMATED_WRITE | 0 or 1 (template fallback) | no | no: one call | Sonnet, medium |
| animated_review | light | Sonnet | low | 1,200 | ANTHROPIC_MODEL_ANIMATED_REVIEW | 1 or 2 | no | no: instructions about 400 tokens, under the minimum | Haiku |
| studio_analyze | advanced | Opus | medium | 20,000 | ANTHROPIC_MODEL_STUDIO_ANALYZE | 1 | no | no: one call | max_tokens 12,000 |
| studio_clip | light | Sonnet | high | 3,000 | ANTHROPIC_MODEL_STUDIO_CLIP | 1 per clip (up to 60, 4 at a time; up to 40 frames a clip since 2026-12-11, was 24) | yes | yes, from 6 cards in a run | effort medium; batch |
| studio_batch | advanced | Opus | high | 4,000 | ANTHROPIC_MODEL_STUDIO_BATCH | 1 per run | yes | no: one call | effort medium |
| studio_edl | advanced | Opus | high | 8,000 (16,000 with a brief) | ANTHROPIC_MODEL_STUDIO_EDL | 1 per cut, a second when the review finds a problem | no | no: see follow-ups | effort medium |
| studio_review | advanced | Opus | medium | 4,000 | ANTHROPIC_MODEL_STUDIO_REVIEW | 1 per cut from the model (up to 36 frames; skipped past 100 s into the cut, off with STUDIO_STORY_CHECK=0) | no | no: one call | effort low |
| reference_breakdown | standard | Sonnet | high | 6,000 | ANTHROPIC_MODEL_STUDIO_EDL | 1 | no | no: one call | effort medium |
| studio_visuals | standard | Sonnet | medium | 6,000 | ANTHROPIC_MODEL_STUDIO_EDL | 1 | no | no: one call | effort low |
| studio_instruct | standard | Sonnet | low | 1,500 | ANTHROPIC_MODEL_STUDIO_INSTRUCT | 1 per message | no | yes (system) | none yet |
| clipper_pick (model only) | advanced | Opus | high (in its file) | 6,000 (in its file) | ANTHROPIC_MODEL_CLIPPER_PICK | 1 per attempt | yes | no: one call | effort medium; batch |
| clipper_frame | light | Sonnet | medium | 3,000 | ANTHROPIC_MODEL_CLIPPER_FRAME | 1 per reframe | no | no: system varies with the clip's share | effort low |
| motion_explore | advanced | Opus | high | 8,000 | ANTHROPIC_MODEL_MOTION_EXPLORE | 1 per cut, only with STUDIO_MOTION_SPEC=1 or a listed account (unset in production) | no | yes (system) | none until the evaluation |
| motion_pick | advanced | Opus | medium | 4,000 | ANTHROPIC_MODEL_MOTION_PICK | 1 per designed cut (scores explore's concepts blind), only with STUDIO_MOTION_SPEC=1 or a listed account | no | yes (system) | none until the evaluation |
| motion_execute | advanced | Opus | high | 12,000 | ANTHROPIC_MODEL_MOTION_EXECUTE | up to 2 per designed moment (one retry on a rejected spec), only with STUDIO_MOTION_SPEC=1 or a listed account | no | yes (system) | none until the evaluation |
| motion_review | advanced | Opus | medium | 3,000 | ANTHROPIC_MODEL_MOTION_REVIEW | 1 per designed cut (frames of each moment), only with STUDIO_MOTION_SPEC=1 or a listed account | no | yes (system) | none until the evaluation |

**clipper_pick** is wired for its model only: `lib/clipper/socia.ts` is pinned byte for byte by
`lib/studioClips/keyWordIdentity.test.ts`, so its effort (the default, high) and its 6,000 stay in that file. Both
override mechanisms move its model; its usage rows carry no `task`.

**Not in the registry:** the Editing DNA looks (`lib/videoObservations/askModel.ts` and `askStory.ts`, Phase 3). The first picks its own model
with `ANTHROPIC_MODEL_DNA_LOOK` (Sonnet by default, low effort, up to 6,000, sent once). `SOCIA_MODEL_OVERRIDES`
does not move it. It is not cached: the frames are sent before the prompt. The second (`askStory.ts`) uses
`ANTHROPIC_MODEL_DNA_STORY`, then `ANTHROPIC_MODEL_DNA_LOOK`, then Sonnet, at low effort.

## Follow-ups (not done in B1)

- **Same instructions across customers.** Many system prompts are constants (the plan writer, captions, video
  ideas). Requests from different accounts within five minutes share that prefix. Caching them pays only with
  enough traffic; measure `cache_read_input_tokens` first.
- **Competitor search turns.** Each `pause_turn` continuation resends the prompt plus all search results so far
  (tens of thousands of tokens). A breakpoint on the last message would make turn 3 read turn 2's prefix, but
  turn 2 happens only sometimes; measure how often first.
- **Ask: cache the evidence for the repair pass.** A third breakpoint at the end of the messages would let the
  repair read the whole evidence block, but every question would pay the write (0.25x extra against 0.95x saved
  per repair on Sonnet 5.5). Worth it only if the repair rate (logged as `[ask] turn ... problems`) is above about
  a quarter.
- **EDL and regenerations.** The cut's instructions are long (about 2,200 tokens plus the house style). A
  breakpoint helps only when a regenerate follows within five minutes; measure the gap first.
- **Animated story rewrite.** The rewrite resends the same system and brand block. Cache it only if rewrites are
  common.
- **Editing DNA looks** (`lib/videoObservations/askModel.ts`): the frames are sent before the prompt, so no stable
  prefix exists without reordering. Phase 3's call; left alone.
