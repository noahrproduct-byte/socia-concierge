# Noah's founder ad: motion patterns

Source: Noah's own edit of his founder ad (`Socia - Noah edit v5.mp4`, 60.3 s, his hand cut), studied frame by frame at 2 fps with local ffmpeg on 2026-12-13, with the raw clip's transcript from the case in `evals/out/editing-matrix/cases/founder-socia-ad/`. v4 and the raw clip's frames were not studied here. These are **creative preferences from one edit by the product's founder**, not established principles: a brand can state them, and SOCIA follows them where noted below. Nothing here claims more than the editor does.

Read these as **examples of good motion design** (timing, density, layout, one look), not as templates to pick from. Noah's direction (2026-12-13) is that SOCIA should invent the right animation for each video, moment by moment. The only part built from them is a free, deterministic fallback for covered footage (`lib/studioClips/coverStage.ts`). It fills only stretches nothing else covers, and any graphic the model or the person adds there replaces it. It will not be extended with more trigger phrases.

## The whole video

- One look throughout: black background, white type, one bold sans, no colour, no script, no stamps.
- On camera (0 to 20 s, and "all in one place" at about 30 s): the face stays clear. Graphics are small and sit above the head (a pill at the top). The captions sit below the chin, at about 72% of the height. The key word is in a white box.
- Covered (the notebook, 20 s onwards): the frame is a dark stage, and something new comes on every 1 to 2 s, always the words being said.
- After about 30 s the captions stop: the stage itself is the words.
- The "SOCIA ✦" wordmark sits small at the top centre on every later beat.

## Patterns, from the words that trigger them

| Said | On screen | Motion | SOCIA |
|---|---|---|---|
| A topic tag ("local business owners", "grow on social media") | White pill with an icon, top centre, above the head | Pops in, a thin ring draws round it, swaps to the next pill | Not built (on camera, pictures stay sparse) |
| "No time ... no budget" / "No expensive agencies, no complicated editing software, no hours ..." | Rows, each an icon or "NO" tag plus the phrase, entering in order | Each row slides in as said, then is struck through when the next comes | `coverStage.ts` noRows, as a `sequence`: each row on its word, no strike |
| "What to post, what to say, how to film it" | A checklist under a small kicker ("SOCIA TELLS YOU") | Rows start grey and tick white one by one on their words, with a ring pulse on each tick | `coverStage.ts` parallels, as a `sequence` (no ticks yet) |
| "Record ... upload ... edits ... schedules ... track" | A 5-step tracker: icons on a line at the top, the current step big in the middle ("STEP 2/5") | The current step's circle pulses, and the line fills step by step | Not built: the steps are said far apart (5 to 30 s), so the stage shows them as headlines |
| "SOCIA" | Wordmark, big | A thin ring draws round it, ticks round the ring, then it moves to the top as the header | `coverStage.ts` wordmarks, as a `line` spelled the brand's way |
| "Your entire social media team" | Wordmark with pill tags (Strategist, Editor, Scheduler, Analyst) | Pills tick in two by two | Headlines |
| "for the fraction of the cost" | Two bars, "Agency $$$$" long, "Socia $" short | The bars grow, and the short one stops early | Not built (needs two figures said: `chart` takes figures only) |
| "Simpler, faster, and more affordable" | Each word stacks under the last, the current one in a white box, a line chart rising under it | Each word enters on its word, and the box moves down | `coverStage.ts` parallels, as a `sequence` |
| "25% off their first month" | "25%" huge, with "OFF" boxed under it | Counts up to the figure, with a ring of ticks | `coverStage.ts` percents, as a plain `counter` with its label |
| "Saving time, saving money, growing your business" | Pills with icons, stacking | Each pill pops in on its word, with a ring | `coverStage.ts` parallels, as a `sequence` |
| "Comment SOCIA" | A comment box that types "SOCIA", with a Post button | Typing, then a link pill ("send you the link") | Not built |

## Decision rules SOCIA follows (lib/studioClips/coverStage.ts, placement.ts)

1. Over covered footage there is a new beat at most about every 3 s, built from the words said there. Each row of a list lands on its own word (the renderer does this for the stage's lists only), so each row counts as a beat.
2. Every word on a beat was said. A figure is never worked out or rounded.
3. On camera, captions go below the chin, or to the top when the face is low; never on the face (PR #603).
4. One look per video: a clean or black and white ask removes stamps and script (PR #602).

## Not built, by design

Strike-through on "no" rows, ticking checklists, the step tracker, the cost-bar comparison, rings that draw round a word and the comment-box ending are not being built as fixed templates. They are reference for what a model-designed beat can reach with composable parts.
