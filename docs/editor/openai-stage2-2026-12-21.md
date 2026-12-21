# OpenAI benchmark, stage 2: two finished founder ads, 2026-12-21

Noah approved stage 2 with a $10 cap. **Spent: $6.20 of $10**, counted conservatively (2 calls of a stopped run at
their worst case). Nothing touched production: no model, prompt, flag, Vercel variable, database row or customer
content changed, nothing was uploaded or published, and nothing went to stage 3.

**Your blind review comes first.** The two videos are in `evals/out/openai-bench/stage2/blind/`:
`video-1.mp4` and `video-2.mp4`. They are in random order, and their names say nothing about how they were made.
Please say, for each question, which one is better or that they tie:

1. Which looks more professional?
2. Which has the better editing?
3. Which follows the instructions better?
4. Which has the better motion graphics?
5. Which would you publish, if either?

Which configuration made which video is in `stage2/sealed.md` (and `stage2/blind-key.json`). Please open them
only after you have answered.

## What was compared

- **A, today's production:** Opus for the heavy steps (cut, story review, motion designs, finished-video review) and
  Sonnet for the light ones (decision read, visuals, instructions).
- **B, the hybrid:**
  - Sol: cut planning, the own-cut check, and the animated designs (pick, execute and review).
  - Terra: the decision read, visuals and instruction checks.
  - Sonnet: motion ideas.
  - Opus: the finished-video review.
- **The same inputs for both:**
  - your founder-ad footage and your original prompt, word for word
  - the same settings: SOCIA's own recommendation from the prompt, with "Some" graphics
  - the same brand assets and the same production switches
  - SOCIA's real Make steps and export code, run on this computer
- **No manual edits** to either video.

**How it ran.** SOCIA's real route handlers and the Make screen's own steps ran on this computer, against a stand-in
database. It reads production read-only and keeps every write on the Mac. A free replay first fed back the answers
production recorded on 12-20. It showed the local run asks all 25 of production's AI questions word for word, so the
comparison is the production pipeline with only the models changed.

**One deliberate difference from production:** the Socia workspace's "What you offer" holds Salvo's Pizza's website
read (see Brand below). That text was left out of both runs, so neither video is judged on a brand that isn't SOCIA's.

## Automated checks (by video)

| Check | video-1 | video-2 |
|---|---|---|
| Spoken words kept in the cut | 200 of 200 | 200 of 200 |
| Words heard in the MP4 (local Whisper) | 193 of 200 | 197 of 200 |
| Length (60 s asked) | 59.8 s | 64.2 s |
| Captions on the face (checked 4 times a second) | never | never |
| Repeated headline | "COMMENT SOCIA" twice at the end | "Comment SOCIA" twice at the end |
| Words run together, in the cut's own text | none | none |
| Offer (25%) on screen and spoken | yes | yes |
| "Comment SOCIA" on screen at the end, and spoken | yes | yes |
| Wrong brand anywhere | none | none |
| Black and white look (saturation at 5, 15, 25 s; raw footage 9.6, 6.7, 7.6) | 9.2, 8.4, 9.7: not applied | 11.6, 8.5, 9.3: not applied |
| Export's own render check | clean | clean |

On the "heard" row, the local transcriber hears "SOCIA" as "social" and spells "25%" its own way. Those are its
slips, not missing words. Both cuts keep every word.

**Problems both videos share.** These come from SOCIA's pipeline, not from the models:

- **Caption words run together.** For example "OWNERWHO'S" and "SOCIALMEDIA". This is the caption-spacing bug the
  12-20 assessment found, and it is the main reason neither judge would publish either video.
- **The ask appears twice at the end,** once in the last graphic and again on the end card, in another typeface.
- **No black and white grade** is applied to the footage.

## Judge scores (blind)

Each judge saw one video per call and never the other. It knew nothing about how the video was made. It scored the
10 areas of the 12-20 founder-ad assessment, out of 100 in all.

| Judge | video-1 | video-2 | Would publish |
|---|---|---|---|
| claude-opus-5-5 | 46 | 44 | neither |
| gpt-6.3-astra | 52 | 55.5 | neither |
| Average | 49.0 | 49.75 | |

The two judges disagree on which is better, and the averages are 0.75 points apart. On this one video, that is a
tie. Area by area, both judges put both videos within 1 point in every area. Both named the same leading faults:

- the caption spacing
- no designed hook
- no black and white grade
- empty black stretches
- the doubled ask

The full answers are in `stage2/blind/judges/`.

## Noah's blind verdict (2026-12-21)

Given before the key was opened:

- **He would choose video-1,** and called it a lot better. Its ending graphics are really good, and better than
  video-2's.
- **Neither is ideally good.**
- **For next time:** the prompt should ask for motion graphics on every clip. Every line should have some motion
  graphic that hooks the viewer.

video-1 is B, the hybrid. So on this one video the hybrid won Noah's blind pick, tied the judges, and cost 46% less.
It is still one sample.

## Cost, calls and reliability (by configuration)

| | A, production | B, hybrid |
|---|---|---|
| Cost of the video | $1.92 | $1.04 (46% less) |
| AI calls | 25 | 25 |
| Failed calls, retries, cut answers that ran out of room | 0 | 0 |
| SOCIA's finished-video review rounds | 3 | 2 |
| Corrections SOCIA made to its own video | 1 round | none |
| SOCIA's final verdict on its own video | needs work | needs work |

For comparison, production's own run on 12-20 cost $1.79 for its first round.

**Other spending in stage 2:**

| Item | Cost |
|---|---|
| A first run, void: this copy of SOCIA lacked the person cut-out's files, so behind-the-person graphics were drawn over the face | $1.97 |
| B run, stopped for the same reason | $0.64 |
| Judges | $0.71 |
| Replays | $0 |

## Brand finding

Full detail: `docs/editor/brand-context-salvos-in-socia-2026-12-20.md`.

- **What's wrong:** the Socia workspace's saved "What you offer" is Salvo's Family Pizza's website, read on 11-24.
- **Why:** the brand-knowledge save writes to whichever workspace is active when it lands, not the one the page shows.
- **Who else it affects:** any brand whose owner switches workspaces while that page saves.

The safe correction, still yours to approve:

1. Re-read sociaos.com in Settings, with Socia active and only one tab open.
2. A small code fix so the save names its workspace.
3. The Clipper fix, so it passes the real profile.

## Recommendation

**The hybrid has not yet proven it is better across videos.** On this video, it made an ad the judges scored the same as
production's, for 46% less, with no failures. That meets "at least as good" on one sample. One sample, with judges
who disagree, is not enough to change production, and cost savings alone don't count.

**A wider stage 3 is worth doing, after one fix:** make the caption spacing correct first. That bug dominates every
score and hides real differences between the models. Then compare A and B on about 5 different real videos, each
made twice, so run-to-run noise shows. That would cost about $16 to $20 including judges.

Stage 3 needs your separate approval, and nothing was started.

## Which is which

In `evals/out/openai-bench/stage2/sealed.md`. Please open it only after your verdict.

The work log for both runs is in `docs/plans/openai-benchmark-stage2-log.md`.
