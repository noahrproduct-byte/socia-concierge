# Reel research: proving the intelligence improves the content (handoff)

Status: **E1 built on branch `research-evidence` (2026-12-24), not merged.** Noah's brief of 2026-12-24 authorises
this work. Its 18% usage ceiling was stale; he set 40% the same day ("raise the ceiling to 40% and start phase 1").
Usage was 36% then ("Weekly · all models", resets 2026-12-27 07:00 UTC).

Progress:
- E1: DONE as code. `lib/library/evidence.ts`: every new study records its sources (frames and how many, how far
  into the video, cover, caption, numbers, file measured; sound and transcript always false today) in the scan state
  and the study cache; the cache also keeps each finding's basis and confidence, decided by code. Older cached
  studies get their sources worked out from `read`, with the frame count left unknown. A playbook counts its studies
  by basis (`scanned.basis`) and each format says how many of its Reels were seen in the video (`fromFrames`). With
  `LIBRARY_READ` on, the prompt text says so and marks a format judged from covers only; off, the text is unchanged
  (test). The niche research card and the format finding's limitations say it too.
  NOT done in E1: `techniqueBasis()` is not yet fed into pattern rows; the trend watch and `lib/intel/reelRead.ts`
  keep no sources; Discover and Planner reference cards show no basis; nothing was opened in a browser (the new
  wording only appears on a playbook built after the merge); no sentinel or qa review. Frames are still only the
  first six seconds (1.5 s, 3.5 s, 6 s), so "frames" means the opening, not the whole video; the wording says so.

Builds on `docs/plans/creative-intelligence-engine-2026-12-20.md` (on main since PRs #645 and #655). Start a new
branch from origin/main; the old worktree `.claude/worktrees/research-p0` is on the merged branch `research-p1`.

- E2: DONE on branch `research-reliability`, stacked on `research-evidence` (investigation read only, then code).
  Code: an expired link or a missing video found while studying is kept on `public_reels.availability`
  (`recordFetchFailures`, only with `LIBRARY_WRITE`, only that column, only existing rows); `/admin/research` has a
  Scheduled job card (last refresh run, last scan it started, scans open over 6 hours) and a Shared Reel record card
  (kept, no video file, link expired or gone), and its "Older than 14 days" note is corrected. Checked on
  `/dev/research-lab` with sample facts and with every read failed. Not opened as an admin on production data.
  Investigation findings:
  - `no_file` is set when the account is read, not after a download: `lib/library/publicReels.ts` marks a Reel
    `no_file` when Business Discovery returned no `media_url` for it; the scan's `no_file` (frames.ts) is the same
    test. So all 1,492 of 3,250 are "Instagram gave no file". None is an expired link or a failed download.
  - Every row is a Reel (photos and carousels are left out before the table), so none is unsupported content.
  - It is not age: 51% of Reels under 30 days old have no file, 40% of those over 90 days. Expiry would show the reverse.
  - It clusters by account: of 149 accounts with five or more Reels, 41 have no file for any Reel, 26 have a file
    for every Reel, 71 are mixed. The API gives no reason per Reel; Meta's documented rule is that `media_url` is
    left out for media with copyrighted material such as licensed audio. Which Reels that explains cannot be told.
  - Download-stage failures (link expired, not found, timeout, unreadable) for Reels that did have a link: none
    recorded in the 9 scans since 2026-12-21.
  - Conclusion: retries cannot recover these, and nothing permitted can fetch them. The one retry that is
    permitted already exists: an expired link is re-read once through Business Discovery (`freshVideo.ts`).

- E3 map (read only, 2026-12-24), branch `research-read` from origin/main f4718394. Where each feature gets Reel research today:
  - A partial shared layer exists: `intelFor` / `nicheReadFor` (lib/intel/profileLoad.ts:124, :140), kept in
    `niche_trends` as `<owner>:<scope|default>:intel:v1`: `NicheRead {signals, proven: ProvenReel[]}` (max 16),
    built by lib/trendSignalsLoad.ts:58. It holds no playbook, no `reelstudy:` study, nothing from `public_reels`.
  - Manager: `loadManager` lib/manager/load.ts:76. No playbook, studies or competitor Reels; only insights and
    opportunities. Seam: the second Promise.all at load.ts:105 plus one block in `managerFacts` (lib/manager/converse.ts:104).
  - Planner: `loadEvidence` lib/planEvidence.ts:486 (`intelFor` live :499, `playbookTextFor` :522, snapshots :562).
    Seam: :560, attach studies to `proven`.
  - Ask: `gatherResearch` lib/research/gather.ts:85 (`nicheReadFor` saved :102) and `buildAskEvidence`
    lib/askContext.ts:151. Never reads the playbook or studies; a linked Instagram Reel is declared unreadable
    (gather.ts:70-82) though a study of it may exist. Seam: gather.ts:102.
  - Discover: `loadDiscoverData` lib/discoverData.ts:69. No playbook or studies. Its trend watch
    (`watchOne` lib/trendWatchServer.ts:231) keeps frame reads in `reel_watches`, a second cache that does not
    share with `reelstudy:`, so one Reel can be paid for twice. Seam: beside `readWatches`, discoverData.ts:376.
  - Editor: `accountContext` lib/studioClips/server.ts:363, playbook text only (:368). `breakDownReference`
    (lib/studioClips/analysis.ts:168) is a paid per-brand breakdown with timed shots; a study can add to it, not replace it.
  - No feature but the scan and that breakdown pays for a public Reel analysis at read time.
  - Hazards: `public_reels` has no caption, cover, account name or file link, so it cannot feed `provenReels`
    alone. Its multiplier (videos only, 5 or more) differs from `rankTrendingReels` (all posts, 3 or more); the
    "same floor" comment at publicReels.ts:47 is wrong. Playbook scope (`nicheScopeId`) differs from `intelFor`'s
    (`competitorScopeId`). `playbookTextFor` (run.ts:868) falls back to the owner's default-brand playbook when a
    workspace has none (the editor's read does not): check whether that crosses brands. Neither store has a niche field.

- E3: PARTLY DONE on branch `research-read`. Everything below is behind `LIBRARY_READ` (on in production); off, each prompt is unchanged.
  - `lib/library/read.ts`: `studiesFor()` reads the study cache for any list of Reels and hands each study on with
    its sources, level and per-finding basis; `studyLine()` / `studiesBlock()` put it in a prompt with cover-only
    judgements marked as guesses. It never starts a study, a frame read or a model call (test: only `niche_trends` is read).
  - Planner: the proven Reels in a plan's evidence say what a scan found inside them (`provenBlock`).
  - Ask: the examples it cites say the same, and a linked Instagram Reel it cannot open is answered from an earlier
    study when one exists (before: always "SOCIA hasn't seen this one").
  - Manager: reads the brand's own playbook text for the first time (`ManagerData.nicheResearch`), with no fallback to
    another brand's playbook.
  - Discover: "Adapt this Reel" gets the Reel's existing study with the cover, at no extra cost.
  - Editor: already reads the playbook text, which since E1 carries the basis split. No change.
  - NOT done, and why:
    - Nothing reads `public_reels` yet. It has no caption, cover, account name or file link, so it cannot replace
      the per-user snapshots without a join; that is a larger change than this phase.
    - Discover's trend watch (`reel_watches`) and the scan's study cache stay two caches. Their schemas differ (a
      watch has the opening, the people and the cut in words; a study has format, ask and text style), so neither
      can stand in for the other without inventing fields. One schema means changing a paid prompt: needs Noah.
    - The editor's reference breakdown is not fed a study (it works from the uploaded file's timed shots).
    - Discover and Planner cards show no "what this rests on" line (screen work, not started).
    - `managerFacts` has no unit test for the new block; Manager's wiring is covered by type check only.
    - Two rules for "times its usual" (see publicReels.ts MIN_BASELINE) are not yet one.
  - For Noah: `playbookTextFor` (lib/nicheScan/run.ts) gives a brand with no playbook of its own the owner's
    default-brand playbook. That predates this work and is used by the Planner. If the two brands are in different
    niches the plan gets the wrong niche's research. Not changed here.

## Rules from the brief

- Small phases, existing infrastructure only. Tests, type check and lint for each phase.
- No purchases, credits or subscriptions. No paid AI evaluation steps without Noah's approval.
- No destructive change to production data. No merge or deploy without his word.
- No scraping and no working around platform restrictions.
- Cautious wording: "associated with", never "causes".
- Check usage before substantial work; at the ceiling stop and hand off; never guess usage.

## Production state, read 2026-12-24 03:15 UTC (read only)

- `public_reels`: 3,230 Reels, 168 accounts; 3,154 with a result against the account's usual (3,026 on views);
  154 with no view count; 1,474 marked `no_file`.
- 236 Reel studies cached (`niche_trends` rows `reelstudy:`), 16 playbooks, 7 with one history entry, none with two.
- 9 scans since 2026-12-21: 675 Reels read, 226 proven, 219 studied, 120 from frames; frame failures recorded:
  93, every one `no_file`. No `link_expired`, `timeout`, `too_large` or `no_ffmpeg` was recorded.
- `video_observations` has 0 rows. `discovered_accounts` has 400 rows, none with a `verdict` (the write is not wired).
- Labelled data that exists: `docs/discover/examples.json` (Noah's verdicts), `competitor_dismissals` (30 rows).

## Phases, in order (all free code unless marked)

- [x] **E1 Evidence basis on every study** (brief 1). Each study and each finding records what it was read from:
  frames, audio, transcript, cover only, caption and metadata; plus a confidence per finding. A cover-only study
  may never be labelled or counted as a video analysis, in the playbook, in pattern evidence (`patternStatus.ts`)
  or on screen. Start from what exists: the study cache already knows frames versus cover, `frameFailures.ts`
  holds the reason, plan section 4.5 defines "every field states its basis". Public Reels have no audio or
  transcript today; say so in the record rather than leaving it blank.
- [x] **E2 Why there is no video file** (brief 6). Split `no_file` into: the platform gave no file (Business
  Discovery returns no `media_url`), link expired, download failed, media missing, unsupported type (carousel,
  image). Find out first whether `no_file` in `public_reels` is set at read time (no link given) or after a failed
  fetch; the scan counts suggest the first. Retry only `link_expired` and transient failures, through the existing
  fresh-link read (`freshVideo.ts`). Show the split on `/admin/research`, and add the "scheduled job last ran"
  line and correct the "Older than 14 days" note there.
- [ ] **E3 One read layer for the shared library** (brief 3). `lib/library/read.ts` over `public_reels`, the study
  cache, `edit_patterns` and playbooks: one call per question (proven Reels for a niche, studies for a Reel,
  patterns for a brand), never starting a new analysis when a study exists. Then list every feature that should
  read it and wire in this order: Manager, Planner, Ask, Discover, editor. Today all five get the playbook text
  only; nothing reads `public_reels`.
- [ ] **E4 Evaluation ledger** (brief 2). One record per recommendation that links: research pattern, the
  recommendation, the plan post, the published post, its result against the brand's own baseline, and the
  customer's feedback. Most links exist (`planPatterns.ts`, `brandResults*.ts`, `brandDecisions.ts`, plan loop
  `postResults`/`planOutcomes`, `lib/experiments.ts` verdict rule). New: the comparison "posts built on a research
  pattern versus the brand's other posts of the same format in the same weeks", with reach source and audience
  size noted as confounders, and an admin view. Under three measured posts it says "too early".
- [ ] **E5 Evaluation dataset and acceptance criteria** (brief 5). A fixed, representative sample of the cached
  studies (by niche, by frames versus cover, by account size) with a labelling sheet for hook, format, story
  structure, editing pattern, CTA, account relevance and industry relevance. Free part: the sample, the sheet,
  code checks (does the stated hook appear in the caption or first frames' text, is the format in the taxonomy),
  agreement between a cover-only and a frames study of the same Reel, and the pass marks. **Needs Noah:** a model
  grader is a paid step; human labels are his or Umar's time.
- [ ] **E6 Cross-industry techniques** (brief 4). Store patterns at industry scope across scans (the R1.6
  leftover), then wire `lib/library/crossIndustry.ts`: a technique must be established in two other industries,
  not established or faded in the brand's own, and not turned down recently; worded "an idea to try, not
  evidence"; never ranked by views alone.

## Needs Noah

- The usage ceiling for this work (see the log entry of 2026-12-24).
- Later: a budget for the paid evaluation in E5, and for the relevance model check, L1 screen and L2 breakdown.
- Still open from before: rotate `CRON_SECRET`; hashtag search and Ad Library applications.
