# SOCIA editing intelligence: findings and plan

2026-12-15. From Noah's seven-part brief of the same day. Read from the code at `42d72e78` and from one real recorded
video (founder ad, build 6cc64d0c, `/admin/videos`). Slices 1 and 2 are built (2026-12-16); 3 to 6 are not started.
Figures marked (est.) are estimates. Builds on `docs/finance/creative-freedom-investigation-2026-12-13.md`.

**Goal:** SOCIA turns ordinary footage into a professionally edited video by deciding for itself what each moment needs.

## 1. What limits it today

The model is not the main limit. In order of damage:

| # | Limit | Evidence |
|---|---|---|
| 1 | **Code overrules the AI without telling it.** A 10 s cap drops the rest of a talking shot (and pauses count); the default look deletes the AI's speed changes and joins; joins are chosen again by rule; clips the AI left out are added back. | `pacing.ts:119`, `themes/apply.ts:125-137`, `joins.ts:53`, `server.ts:1023` |
| 2 | **The AI never sees its video.** Its one check with pictures looks at raw source frames, early, before graphics, look, text and repairs. After export, code looks only for black, frozen, silent or wrong-length files. | `server.ts:1535`, `renderCheck.ts` |
| 3 | **"Ready" means "it rendered".** A found fault adds a red line; the heading still says ready. | `QuickEdit.tsx:749, 1201` |
| 4 | **Later steps work blind.** Graphics see the words only. The last editing steps see a text description, on a smaller model, without each shot's purpose. The animation designer gets no frames and no head position. | `visualsModel.ts`, `motionSpec/prompts.ts:63`, `motion/route.ts:109` |
| 5 | **Tools are missing.** No picture over another clip's speech for the planner (the brief asks for it, the answer format has no field), no second video on screen (split, side by side, picture in picture), no J-cut, no speed change inside a shot, no sound cues from the planner, no tracking. | `analysis.ts:349`, `edl.ts:455`, `quickEdit.ts:185` |
| 6 | **Graphics are off by default** (Noah, 2026-11-29 and 11-30). The new brief asks for the opposite. | `creative.ts:65, 73, 153` |
| 7 | **Designed animations never reach a made video.** The animation system exists but only starts in the editor, and not for Make videos. | `server.ts:1479`, PR #616 |
| 8 | **The editing library is unused.** 270 entries with when, why, how and evidence, off by default, and even when on they reach only the cut planner. | `editingKnowledge/flag.ts:33`, `cut.ts:356` |
| 9 | **No matching of examples to the video.** Reference matching is by niche only. The 94 studied Reels (PR #605) are prose, not loaded. | `nicheScan/`, PR #605 |
| 10 | **Footage facts are thin.** Head position is measured at the end and thrown away. Text space, timed objects, camera movement and B-roll suitability are not stored. | `lookAtCut.ts`, `types.ts` ClipCard |

## 2. What is reused, not rebuilt

- Animation system: `lib/motionSpec` (explore 2 or 3 ideas, pick blind, design, review), its validator and player.
- Review of real frames: `renderedReview.ts`, `renderedReviewPlan.ts`, `autoQc.ts`, `sampleComposition` (draws frames without an export).
- Editing library, evidence grades, retrieval, budget and timeout: `lib/editingKnowledge`.
- Reel studies shared between brands for 60 days: `nicheScan/studyCache.ts`.
- Step recording: `lib/studioTrace`. Every new step is recorded there.
- Spend ledger, budget guard and resume: `evalRun.ts`, `spendGuard.ts`.

## 3. Proposed design

**One director owns the creative intent from start to finish.**

1. **Evidence.** Per shot: what happens, where the head is, where text can go, movement, usable moments, B-roll suitability. Measured free in the browser where possible; anything the model must judge is added to the one footage analysis already paid for.
2. **Knowledge.** The few library techniques and stored studies that fit this video's type, purpose, story and look. Reuse first. Never blocks a video.
3. **Direction.** After the story is set, each important moment gets options (clean, B-roll, split, animation, metaphor, sound, silence) and one choice with a reason. "Leave it clean" is always an option.
4. **Protected intent.** The director's choices carry their reason and are protected. Rules split in two:
   - **Hard limits stay in code:** real footage only, nothing said that wasn't said, safe areas, file validity, security and privacy.
   - **Taste rules become advice** (10 s cap, usual joins, usual length). When one is broken the director is told and decides.
5. **Look, judge, fix, look again.** On drawn frames before the export: the whole video with the request, the timed words and the plan. Then one export and a check of the real file and its sound.
6. **Honest result.** Ready only when the review passes. Otherwise say what is wrong. A review that failed to run is "not checked", never "ready". The person can still choose to use the video.
7. **Learning.** Videos Noah marks wrong or right become labelled examples. They are used to test the reviewer and, kept apart from the test ones, to teach it.

Bounds: at most 2 correction rounds before export and 1 re-export; a spending cap per video; every paid step claimed first.

## 4. Build order

Each slice is its own PR, off by default behind a **new** switch, with tests, then sentinel and qa. New switches matter:
`STUDIO_RENDERED_REVIEW` may already be on in production, so extending it would change customers' videos.

| Slice | What | Paid? |
|---|---|---|
| **1. See** (built 2026-12-16; paid test $1.43: both bad edits refused every time, Noah's edit passed once in two, so it may call a good video wrong. Noah asked for it to be switched on anyway, 2026-12-16, as there are no customers yet) | Finished-video review inside Make, with correction rounds and the honest result (`STUDIO_MAKE_REVIEW`). The test bench: makes a real video through Make's own path in local Chrome, and scores videos blind. | Test on existing videos, at most $3 |
| **2. Stop overruling** (built 2026-12-16: choices with a reason kept, lines timed from their words, head position measured and given to every step, captions in one clear place a shot. Text space is still to do) | Protected intent, taste rules as advice, one run order shared by Make and the bench (`STUDIO_DIRECTOR`). Head position and text space stored and given to every creative step. | Free until tested |
| **3. Tools** | B-roll over speech; second video on screen (split, side by side, picture in picture) from the existing grid drawing; J-cuts; sound cues and silence; speed change inside a shot; images, charts and line drawing in the animation system. | Free until tested |
| **4. Direct** | Moment-by-moment options and choice across all tools, with frames, before the export. Replaces PR #616's "when the editor opens". | Free until tested |
| **5. Learn** | PR #605 findings converted and tagged; library tagged by type, purpose, audience and look; stored studies searchable the same way; matching techniques sent to the director and the animation step. New research only when nothing stored fits. | Conversion free; new research capped |
| **6. Prove** | The five-way blind comparison. | See section 5 |

Object tracking is left out until the comparison shows it is needed.

**Other PRs:** #615 (text moves with its words), #616 (a video fresh from Make gets its designs when it first opens in
the editor; slice 4 does it earlier) and #622 (short spoken shots are kept) are part of this branch. Not in it, each
having failed three reviews: #617 (black and white footage; the director should decide it from the request, not word
rules) and #618 (its idea, timing text from spoken words, is in slice 2).

## 5. Comparison and cost

Arms: (1) today, (2) plus references, (3) plus creative direction, (4) both, (5) both plus review and correction.
Same footage and brief, real exported files, random names, scored by Noah and by an AI judge that does not know the arm.
Scores: quality, originality, animation, captions, editing, story, audio, follows the brief, plus time, cost and cost
per usable video (80 of 100 or more, no critical failure). Audio needs a person: the AI judge cannot hear.

| Cost per video | Amount |
|---|---|
| 1 today | $0.64 measured (one founder video) |
| 2 references | $0.70 (est.) |
| 3 direction | $1.20 (est.) |
| 4 both | $1.25 (est.) |
| 5 complete | $1.70 (est.) |

| Stage | Runs | Cost (est.) |
|---|---|---|
| A. Reviewer on videos that already exist | about 10 videos, two versions | at most $3 |
| B. All five arms on 2 content types | 10 videos | about $12 |
| C. Arms 1, 4 and 5 on the other 4 types | 12 videos | about $17 |
| **Total** | | **about $32** |

Recorded test spend is about $2.83, so about $3.17 is left before the $6 checkpoint and about $41 of the $44. That
excludes founder videos made on the live site. Stage A fits the checkpoint. B and C each need Noah's yes first. One run
per arm and case shows large differences only; small ones will be reported as undecided.

**Stage A passes when** the reviewer, not told what is wrong, names every critical fault in the bad videos, raises no
critical fault on Noah's own edit, and gives the same verdict when asked twice. Written before any run.

## 6. Risks

- **Cost:** the complete version may cost about 2.7 times today's, for the same 3 credits. No price change without Noah.
- **Time:** drawing frames and correcting adds waiting. Not measured; slice 1 measures it.
- **False alarms:** a reviewer that is too strict wastes money and ruins good edits. Hence Noah's edit as a control.
- **Sources:** Instagram gives files only for public business and creator accounts, and not for all of their Reels.
  YouTube, TikTok and Facebook do not give files. No scraping. Those need an upload.
- **Why a video did well** is never known from its numbers. It is stored as a guess, apart from what was observed.

## 7. Needs Noah

1. Done 2026-12-16: merge it and switch it on.
2. More good finished videos, not about SOCIA, and a yes to any further paid test of slice 1's reviewer ($1.43 of $3 spent).
3. Clips for the comparison: product, educational and cinematic, and a clean talking-head clip. Restaurant footage is on his Mac.
