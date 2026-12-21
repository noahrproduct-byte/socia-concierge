# SOCIA Creative Intelligence Engine: architecture proposal

Status: **P0 approved by Noah 2026-12-20 with the proposed defaults for D1 to D8; P1 to P3 not approved.** Build progress (branch `research-p0`):
- R0.4 one Reel key: DONE (1117185d)
- R0.1 reference breakdown sees the whole video: DONE (9de65f58). No `REF_FRAMES` switch: the picker runs in the browser, so rollback is reverting the commit.
- R0.3 bait and weak evidence: DONE (0b2d9a23). Not done: a "fewer examples, and why" line in the UI.
- R0.2 frame reads say why they failed: DONE (9de5fb8a). Reasons in lib/nicheScan/frameFailures.ts; trend watch error text "Video frames couldn't be read (<reason>)." (frameFailureOf reads it back); scan counts.frameFailures in the sealed state. lib/intel/reelRead.ts still uses plain reelFrames (no reason kept there).
- R0.6 research status page: DONE (d488a942, 86c39c18). /admin/research (admins only, read only); sample view at /dev/research-lab (development only).
- R0.5 relevance check v1: PARTLY DONE (77d3753a). Stage A code checks and Stage B's parser and decision rule, all behind RELEVANCE_CHECK (off). With it on, the niche scan leaves out Instagram accounts that fail Stage A. NOT done: Stage B's model call (needs the paid evaluation and a budget from Noah), auto-pick and Trending wiring, writing verdicts to discovered_accounts (needs supabase/relevance-check.sql run), a brand language source (the scan passes the niche text, which is usually too short, so the language check rarely applies).
- **P1 to P3 approved by Noah 2026-12-21** (same rules; usage ceiling raised to 25% for this work). P1 is on branch `research-p1`, stacked on `research-p0` (PR #645).
- R1.5 taxonomy: DONE (906b1f4e). lib/library/taxonomy.ts; old lists mapped, nothing deleted. No caller reads through it yet.
- R1.6 pattern evidence rules: PARTLY DONE (3d0a6056). lib/library/patternStatus.ts; scan patterns store status + missing in observed. NOT done: keys as <format>|<technique>, negatives as keys, general/industry scopes across scans, fading (needs the prior status read back), the playbook text built from patterns.
- R1.1 public_reels: PARTLY DONE (93251288). supabase/public-reels.sql (NOT run) + lib/library/publicReels.ts; igCompetitorRows writes it only with LIBRARY_WRITE=1 (off). NOT done: the YouTube writer, the backfill (M2), any reader.
- Playbook history: DONE. lib/nicheScan/playbookHistory.ts: a new playbook carries up to 12 summaries of earlier ones in the same guarded row (no migration); playbookTrends() says new / steady / back / dropped. No screen or prompt reads it yet.
- R1.7 (first part): DONE. With LIBRARY_READ=1 (off) the playbook text every writer reads (Planner, ideas, editor) says how long each format has held up and what dropped out; off, the text is identical (test). NOT done: lib/library/read.ts over edit_patterns and public_reels.
- R1.8: the handoff ALREADY EXISTS on main (lib/planReferences.ts planPostReference: a plan post's picked, film or built-on Reel reaches the editor as its reference). The server-side breakdown of that Reel waits for R1.3.
- Waiting for Noah, not started: R1.2 to R1.4, R1.9, R1.10. They need the SQL run (public-reels.sql, a video_observations constraint change) and paid model calls measured (the L1 screen and L2 breakdown), which the no-spend rule rules out.
- P2 started on the same branch. R2.2/R2.3/R2.4 rules: DONE as pure code, lib/library/brandResults.ts (too early under 3 measured tries; trials, collabs, boosted, deleted and early numbers never count; compared with the brand's other posts in the same 60 days; "associated", never causal; confounders noted; shrinkage ranking; a turned-down pattern left out for 4 weeks). R2.1 DONE: lib/library/planPatterns.ts; polishItem sets a post's `patterns` from the Reel it cites (hook structure as hooks.<slug>, the account's style as the format), never from the model; normalizePlanItem keeps only well-formed keys. R2.2 use: DONE without a job or table: lib/library/brandResultsFromPlans.ts reads the plan outcomes the plan writer already loads (ItemOutcome now carries `patterns`), counts a multi-platform video once at the median of its settled results, and with LIBRARY_READ=1 adds "what this account's own posts say about patterns it has tried" to the plan evidence. R2.4 DONE for plan decisions: lib/library/brandDecisions.ts joins the person's approve/turn-down calls with each post's patterns; a turned-down pattern rests four weeks (ended early by a later approval) and the plan writer is told, with LIBRARY_READ=1. NOT done in R2.4: `studio_lessons` and Manager dislikes as signals. NOT done: stored `edit_patterns` rows with source 'results' (only needed if another reader than the plan writer wants them); the earlier idea of a daily job that feeds brandResults from planLinks/postResults and writes edit_patterns rows (source 'results'), the Planner/Manager wording, R2.5.
- Full tsc clean at 8d4ccf0c (P1). brandResults.ts and planPatterns.ts were added after it: tsc clean again at e541ffac; `research-p1` pushed, PR #655 open with base `research-p0` (never merge).
- P3 started (free code only, on the same branch). Account quality + repost filter: DONE. lib/research/accountQuality.ts: a page that credits many different creators or carries the repost disclaimers fails Stage A as "reposts" (RELEVANCE_RULE_V is now 2; only runs with RELEVANCE_CHECK=1); accountQuality() grades a source strong / usable / thin with reasons; bestSourcesFirst() orders them. NOT wired: the grade is not yet used to order or cap what a scan studies, and is not stored in the verdict.
- R3.4 cross-industry inspiration: rule DONE, lib/library/crossIndustry.ts (established in two OTHER industries, not established/faded/retired in the brand's own, not turned down recently; worded "an idea to try, not evidence"). NOT wired: it needs industry-scope patterns stored across scans, which don't exist yet (R1.6 leftovers).
- Trend identification: playbookTrends() now gives each format's momentum (a larger or smaller share of the studied Reels than last scan), quiet on thin scans; shown in the playbook text with LIBRARY_READ=1.
- P3 NOT started and needing Noah: R3.1 (Instagram hashtag search needs App Review), R3.2 (Meta Ad Library API: identity confirmation, limits), R3.3, R3.5 (YouTube Shorts as library items), R3.6 (weekly digest).
- Switches, all off, none set in production: RELEVANCE_CHECK (code checks drop inactive, bait-heavy, repost and other-language accounts before a scan studies them; the model check is not connected), LIBRARY_WRITE (each Instagram read is also kept in public_reels; needs public-reels.sql first), LIBRARY_READ (prompts get playbook history and momentum, the account's own results per pattern, and its approvals and rejections per pattern).
- SQL, not run, in this order: supabase/relevance-check.sql (from P0, optional: adds `verdict jsonb` to discovered_accounts), then supabase/public-reels.sql (new table, RLS on, no policy, prune job). Neither depends on the other; both are additive and safe to run twice.
- PRs: #645 (P0, base main) then #655 (P1 to P3 so far, base research-p0). Neither merged.
- Tests: run with --testTimeout=60000; the machine's load (35 to 45) times out heavy suites at the 5 s default. Full tsc passed after R0.1 (about 8 minutes).

Original status: proposal. No code, prompts, switches, tables or production data were changed to write it, and no paid calls were made.

Based on: the audit `docs/discover/reel-research-audit-2026-12-20.md`, the production code at origin/main **7de66e80** (one merge after the audit's c33728df: #641 removed the Animate card; it touches no research code), read-only production data, and the platform-rules check in section 5.6.

Labels used: **EXISTS** (in production code, reused as is), **EXTEND** (exists, needs a change), **NEW** (genuinely has to be built), **RETIRE** (stop using once the replacement is verified).

---

## 1. Executive summary

SOCIA does not need a new research engine. It needs the pieces it already has to **share one memory and one vocabulary, look at whole videos, and write results back**. Today five readers analyse the same public Reel separately and forget most of what they find. The one reader that shapes videos only sees the first ten seconds. Customer results are never joined to the patterns that produced them.

The design has six parts, each built from existing code:

1. **One identity per video.** One key per public video (`ig:<shortcode>`, already in `lib/videoObservations/keys.ts`), plus one small NEW table, `public_reels`, that holds its source, availability and latest numbers. Every reader looks there before paying for anything.
2. **One analysis store, three levels.** `video_observations` (EXISTS, built for exactly this, 0 rows today) becomes the single store for what was seen in a video, at three levels:
   - Level 1 screen: cheap.
   - Level 2 breakdown: whole video, adaptive frames.
   - Level 3 deep: only when a customer uses the Reel.

   Frame choice reuses `lib/editingDna/framePlan.ts planFrames` (EXISTS, unused in production). Every field says whether it was measured, seen, inferred, read from metadata, or unavailable.
3. **Relevant sources first.** Every candidate account passes a relevance check before it becomes a research source: business, products, place, language, audience, activity, evidence. The check is graded against Noah's own verdicts and customers' dismissals.
4. **Patterns that need evidence.** `edit_patterns` (EXISTS) holds patterns at three scopes: general, industry and one brand. A pattern becomes "established" only with enough independent accounts, measured views and a span of time. One model describing one Reel is never enough.
5. **A learning loop from data SOCIA already keeps.** Plan items already record the Reel they were built on (`ref`), and `planLinks` already joins an item to its published post and result against the account's own median. The engine adds one thing: the plan item records which patterns it used. A deterministic job then writes per-brand results into `edit_patterns.results` (a column that exists and is never written today). Growth experiments (EXISTS) are the only route from "associated with" to "tested".
6. **Every product reads the same library.** The Content Planner, SOCIA Manager, Ask, Discover and the video editor read it through one read function. The playbook text the Planner and editor read today keeps its format, so nothing downstream breaks.

**What is genuinely new:**
- one table (`public_reels`);
- two extensions to existing tables (`video_observations` allows YouTube keys and three new kinds; `reference_videos` gains a `reel_key`);
- a relevance check;
- a pattern builder;
- a results job.

No new services, no scraping, no new subscriptions.

**What to do first (P0, all small):**
- Make the reference breakdown see the whole video.
- Record why frames fail to read.
- Stop giveaways and comment bait counting as "proven".
- Fix the Reel key mismatch.
- Gate account suggestions on relevance.
- Make the research switches visible.

---

## 2. Current architecture map, and what happens to each part

| System | Where | Verdict | Why |
|---|---|---|---|
| Instagram Business Discovery reads | `lib/igBusinessDiscovery.ts`, `lib/igCompetitorData.ts` (6 h cache `ig_competitor_snapshots`) | **Remain** | The only permitted Instagram source. Add one writer hook to `public_reels`. |
| SOCIA research account | `lib/igResearch.ts` | **Remain**, decide fallback | Add the missing fallback when a customer's Page lacks access (decision D3). |
| YouTube research | `lib/youtube.ts`, `lib/research/gather.ts`, `lib/discoveryRun.ts` | **Consolidate** | Two search stacks become one module. YouTube videos get `yt:` keys in the library. |
| Competitor discovery (web search) | `lib/discoveryRun.ts` (Opus, $0.52 a run measured) | **Improve** | Keep as one candidate source, behind the new relevance check. Run only when the roster needs filling. Sonnet for the search turns is already listed as a candidate in `lib/ai/tasks.ts`. |
| Auto-pick and top-up | `lib/competitorAutoPick.ts`, `competitorTopUp.ts` | **Improve** | Goes through the relevance check. |
| Niche scan | `lib/nicheScan/*` (`intelligence_jobs`, cron) | **Remain as the scheduler, improve inside** | The pick and playbook logic stays. Its study step becomes a Level 1 screen written to `video_observations`. Its editing measurement moves to the shared reader. |
| Study cache `reelstudy:v1:<url>` | `lib/nicheScan/studyCache.ts` | **Replace, then retire** | Becomes Level 1 rows. Its key lowercases the link, which breaks Instagram's case-sensitive short codes. Left to expire (60 days) after the switch. |
| Trend watch | `lib/trendWatch*.ts`, `reel_watches` | **Consolidate** | Its 6-frame watch becomes a Level 1 screen in the shared store. `reel_watches` stays readable until Discover reads the new store, then retires. |
| `reel_observations` (views every 6 h) | `lib/reelObservations.ts` | **Remain** | Already keyed by short code; the momentum source. |
| Reference breakdown | `lib/studioClips/analysis.ts breakDownReference`, `referenceStore.ts` | **Improve and split** | Spread frames across the video; send the measured music. Split into a brand-neutral breakdown (shared, Level 2 or 3) and a short per-brand adaptation. Today the whole breakdown is cached per brand only because the account text sits in the prompt. |
| Discover judges | `lib/discoverStyleLoad.ts` ($0.054 a call measured, Sonnet) | **Consolidate** | Cover style and "copyable" become Level 1 fields shared across brands. The brand-specific fit stays per brand. |
| Discover Adapt | `lib/discoverAdaptServer.ts` (Opus, cover and caption only) | **Improve** | Reads the Level 2 breakdown when one exists, instead of a cover. |
| Video style read | `lib/videoStyleLoad.ts` | **Remain** | It reads the customer's own identity. Competitor "structure" later comes from the library instead of a second look. |
| Editing knowledge (Library 1 to 3, `reference_videos`, `edit_patterns` retrieval) | `lib/editingKnowledge/*` | **Remain, decide switch** | `reference_videos` becomes the per-brand link table. `edit_patterns` becomes the pattern store. The switch state must be confirmed first (decision D1; data shows it was on 12-11 to 12-13). |
| Editing DNA (own videos) | `lib/editingDna/*` | **Remain**; reuse its parts | `planFrames` and `readFile` serve public Reels too. |
| Niche playbook | `lib/nicheScan/playbook.ts`, `niche_trends <scope>:playbook:v1` | **Remain as the read view** | It becomes a view built from patterns, in the same text format, so `planEvidence` and the cut prompt are unchanged. History comes from `edit_patterns.version`. |
| Intel profile (proven Reels, hook/topic tags) | `lib/intel/profile*.ts`, `lib/trendSignals.ts` | **Improve** | Keep ranking against each creator's median (it works). Add bait filters. Format and technique come from the library instead of caption regex. |
| Post results, plan outcomes | `lib/postResults.ts`, `lib/planOutcomes.ts`, `lib/planCalendar.ts planLinks` | **Remain** | The measuring stick for learning. |
| Growth experiments | `lib/experiments.ts`, `growth_experiments*` | **Remain** | The only route to "tested for this brand". |
| `studio_lessons`, Manager likes and dislikes, plan decisions | various | **Remain**, read by learning | Feedback inputs. |
| Static 94-Reel study | `docs/video-editing/reel-research-2026-12-13`, `lib/editingCraft/kinds.ts` | **Remain**, becomes evaluation data | Hand-annotated ground truth for testing Level 2. The craft guide stays on. |
| Ask research | `lib/research/*` | **Improve** | Reads the library first, YouTube second. |
| Manager | `app/api/manager/ask/route.ts` (research hard-coded off) | **Improve** | Gets a library source. |
| Format and style vocabularies (12 lists) | see audit section 12 | **Consolidate** | One taxonomy (section 7.1), old labels mapped, nothing deleted. |
| `lib/knowledge/` (uncommitted, main checkout) | not in production | **Leave out** | Noah decides separately (it is not research data). |

---

## 3. Proposed architecture

```
                         ┌────────────────────────────── SOURCES (official only) ─────────────────────────────┐
                         │ customer's competitor list · web-search suggestions · YouTube search · @mentions   │
                         │ (later, if approved: hashtag search, Ad Library)                                    │
                         └───────────────┬────────────────────────────────────────────────────────────────────┘
                                         ▼
  DISCOVER     relevance check (code gates + 1 cheap model check + Noah's verdicts as the test set) ─► discovered_accounts (EXTEND: verdict per dimension)
                                         ▼ accepted sources only
  COLLECT      Business Discovery / YouTube reads ─► public_reels (NEW: one row per video: source, availability, numbers, baseline)
                                         │                       reel_observations (EXISTS: numbers over time)
                                         ▼
  ANALYSE      L0 code (free): multiplier, recency, bait flags, dedup ──► L1 screen (cheap, batched) ──► L2 breakdown (whole video) ──► L3 deep (on use)
               shared reader: lib/editingDna/readFile.ts (cuts, dissolves, loudness, speech/music likely) + planFrames (adaptive frames)
                                         ▼
  UNDERSTAND   video_observations (EXTEND: kinds measure, screen, breakdown, deep; every field has a basis: measured | seen | inferred | metadata | unavailable)
                                         ▼
  STORE        edit_patterns (EXTEND use): scope general | industry:<niche> | <brand>;  candidate → established; evidence = Reel keys; negatives; versions
               reference_videos (EXTEND): which Reels matter to which brand, and why
                                         ▼
  ADAPT        one read function: library.forBrand(brand, need) → patterns ranked brand > industry > general, with examples and the limits of what is known
                    │                 │                     │                 │
                    ▼                 ▼                     ▼                 ▼
  CREATE       Content Planner    SOCIA Manager / Ask    Discover         Video editor
               (playbook text,    (research answers,     (examples,       (reference breakdown, playbook,
                plan refs,         why this idea)         explanations)    shot lengths, hooks)
                pattern ids on each item)
                                         ▼
  MEASURE      planLinks → postResults (multiplier vs the brand's own median, early vs final)  · growth_experiments verdicts
                                         ▼
  LEARN        results job: per brand, per pattern → edit_patterns.results (associated, not proven) ─► ranking for the next plan
               feedback: plan decisions, studio_lessons, Manager likes/dislikes → editing_preferences / pattern down-weights
```

---

## 4. Canonical Reel intelligence data model

### 4.1 Identity: one key per video (EXTEND `lib/videoObservations/keys.ts`)

| Source | Key | Status |
|---|---|---|
| Instagram post or Reel | `ig:<shortcode>`, short code **case kept** | EXISTS (`igKey`) |
| YouTube video or Short | `yt:<videoId>` | NEW helper, plus an extension to the `video_observations_whose` constraint |
| A customer's own file | `file:<owner>:<fingerprint>` | EXISTS (`fileKey`) |
| TikTok, Facebook | no key; not collectable (section 5.6) | |

**Defect to fix first (R0.4):** today four stores key the same Reel four ways.
- The study cache and `planEvidence.reelKey` lowercase the whole link, which loses a case-sensitive short code; `/reel/X` and `/p/X` also become two different entries.
- `reel_watches` uses the raw short code.
- `video_observations` uses `ig:<code>`.

One function, `videoKeyOf(url | platform+id)`, replaces all of them. Readers accept the old forms during the move.

### 4.2 `public_reels` (NEW, the only new table for the library)

One row per public video. **Public data only, no owner, no brand.**

| Column | Content | Basis |
|---|---|---|
| `video_key` (pk) | `ig:…` / `yt:…` | |
| `platform`, `url` (canonical permalink), `account_id`, `account_handle` | source | metadata |
| `published_at`, `first_seen_at`, `last_seen_at` | dates | metadata / code |
| `media_type`, `duration_sec` | Reel, video or Short; length when measured | metadata / measured |
| `availability` | `ok`, `no_file` (Meta withheld the file, e.g. licensed music), `link_expired`, `gone` (not in the account's posts any more), `private` | code |
| `views`, `likes`, `comments` + `metrics_at` | latest numbers; null when the platform gave none, **never 0** | metadata |
| `shares`, `saves` | always null for other accounts' Instagram Reels (Business Discovery never returns them); kept as columns so a permitted source can fill them | metadata |
| `baseline` | `{metric: "views" or "likes_comments", median, sample, read_at}` for the creator at read time | code |
| `multiplier`, `perf_basis`, `perf_confidence` | relative performance; confidence from sample size and basis (views ≥ 5 posts = high, likes and comments = low) | code |
| `flags` | `giveaway`, `comment_for_link`, `contest`, `paid_partnership`, `collab`, `repost` | code (caption rules) |
| `levels` | highest analysis level done and when | code |

**Not stored:** the video file, frames, the signed `media_url` (it expires and must be fetched fresh), audio, the transcript of someone else's speech (see 10.3).

Industry and location are not facts about the video. They come from the brand-to-source link (4.4) and the account's relevance verdict (5.3), so one Reel can serve several industries.

### 4.3 `video_observations` (EXTEND, the one store for what was seen)

It is kept as is (claim before paying, attempts, `cost_micros`, `frames` with times and reasons, versioned shapes, owner rule for files). Extend:
- the key rule to accept `yt:`;
- `OBSERVATION_KINDS` with four kinds.

| Kind | Level | Made by | Contents |
|---|---|---|---|
| `measure` v1 | L0 to L2 | code only: `lib/editingDna/readFile.ts` on the fetched file | duration, cut times, dissolves, shots, cutsPer10s, median shot, loudness, silence share, speech-likely and music-likely spans, likely text changes, brightness, contrast and warmth |
| `screen` v1 | L1 | one cheap batched model call | format (taxonomy 7.1), made-how, people, opening line on screen, CTA kind, text style, in-frame language, quality flags |
| `breakdown` v1 | L2 | one model call on adaptively chosen frames + `measure` | the canonical breakdown (4.5), **brand-neutral** |
| `deep` v1 | L3 | larger frame plan, plus speech where permitted | adds beat-level text verbatim, transitions per cut, camera movement, music fit, storytelling roles |

The existing kinds (`typography`, `composition`, `techniques`, `color`, `transcript`, `storytelling`) stay. `deep` may reuse them as parts.

### 4.4 `reference_videos` (EXTEND): why a video matters to a brand

The per-brand link already exists, with tenant isolation, per workspace, `industry`, `relevance`, `metrics`, `baseline`, `performance`, `availability`, `analysis_status`, `limitations` and `source`.

- Add `video_key` (nullable during the move).
- Add `role`: `direct_competitor`, `similar_business`, `industry_leader`, `local`, `inspiration`, `picked_by_person`, `used_in_post`.

Brand-specific judgments (fits this business, copyable for us) live here, never in `public_reels`.

### 4.5 The canonical breakdown, and how every field states its basis

Every field is `{ value, basis, confidence, at? }`:

| `basis` | Meaning |
|---|---|
| `measured` | Computed by code from the file: cuts, length, loudness, beat |
| `seen` | A model read it directly off a frame or transcript: words on screen, a face, a product in frame |
| `inferred` | A model's interpretation beyond what is visible: why the hook works, story intent |
| `metadata` | From the platform: caption, numbers, date |
| `unavailable` | Could not be known, with the reason |

`confidence` is `high`, `medium` or `low`, set by code rules, not by the model's own say:
- `seen` on 2 or more frames is high;
- `inferred` is never above medium;
- anything outside the frames looked at is low.

`at` lists the frame times or the speech span it rests on.

```jsonc
{
  "v": 1, "video_key": "ig:DgdX0AAyCIb", "level": 2,
  "coverage": { "duration_sec": 31.2, "frames": [0.3, 1.1, 2.4, 4.9, 8.6, 12.0, 15.8, 19.7, 24.1, 28.3, 30.6], "span": 0.98, "heard": false },
  "format":        { "value": "challenge", "basis": "inferred", "confidence": "medium" },
  "hook":          { "value": { "text_on_screen": "PICK YOUR FIGHTER", "shows": "close-up of a face, glitch effect", "device": "direct_challenge" }, "basis": "seen", "confidence": "high", "at": [0.3, 1.1] },
  "hook_sec":      { "value": 1.9, "basis": "measured", "confidence": "high" },
  "structure":     { "value": ["hook", "setup", "comparison", "payoff", "cta"], "basis": "inferred", "confidence": "medium" },
  "shots":         { "value": [{ "from": 0, "to": 1.9, "shows": "face close-up", "angle": "eye_level", "framing": "close" }], "basis": "seen", "confidence": "medium" },
  "camera_motion": { "value": "handheld", "basis": "inferred", "confidence": "low" },
  "rhythm":        { "value": { "cuts_per_10s": 4.2, "median_shot_sec": 1.6, "accelerates": true }, "basis": "measured", "confidence": "high" },
  "transitions":   { "value": [{ "at": 1.9, "kind": "glitch" }, { "at": 3.4, "kind": "cut" }], "basis": "seen", "confidence": "medium" },
  "text":          { "value": { "lines": ["PICK YOUR FIGHTER", "ORDER THEIR PIZZA"], "position": "middle", "box": "dark", "case": "upper" }, "basis": "seen", "confidence": "high" },
  "graphics":      { "value": ["scratch overlay", "colour stripes"], "basis": "seen", "confidence": "medium" },
  "music":         { "value": { "likely": true, "bpm": 128, "drops": [8.6] }, "basis": "measured", "confidence": "medium" },
  "sfx":           { "value": null, "basis": "unavailable", "why": "SOCIA does not identify sound effects" },
  "voice":         { "value": { "speech_likely_share": 0.0 }, "basis": "measured", "confidence": "medium" },
  "cta":           { "value": { "kind": "visit", "text": "THE COMPETITION IS GETTING INTERESTING" }, "basis": "seen", "confidence": "medium", "at": [28.3, 30.6] },
  "visual_style":  { "value": "high-contrast, black and white with green accents", "basis": "seen", "confidence": "medium" },
  "techniques":    { "value": ["hook.direct_challenge", "rhythm.fast_open", "text.word_by_word"], "basis": "inferred", "confidence": "medium" },
  "limitations":   ["No sound heard: music is measured, not identified.", "Camera movement judged from stills."],
  "model": "claude-sonnet-5-5", "prompt_v": "breakdown-1", "schema_v": 1, "cost_micros": 0
}
```

The shape keeps every field the editor uses today (`hook`, `pace`, `beats`, `text`, `transitions`, `layout`), so `referenceBrief()` and `referenceStyle()` read it through a small adapter.

---

## 5. Discovery workflow

### 5.1 Relationship types

| Type | Used for | Must match |
|---|---|---|
| Direct competitor | niche numbers, Planner references | same products or services, same market (city or region for local businesses), same language |
| Similar business | niche numbers | same category and products, any place, same language |
| Industry leader | patterns, inspiration | same category, large and active, any place |
| Local business | "near you" examples | same area, any related category |
| Cross-industry inspiration | creative techniques only, **never niche numbers** | a technique match, not a business match |

`discovered_accounts.classification` exists (direct, local, niche_leader, adjacent). Add `similar` and `inspiration`. `adjacent` maps to `similar` or is dropped.

### 5.2 Candidate sources (all exist)

- The customer's own list (`tracked_competitors`). It is trusted but still checked for activity and evidence.
- Web search suggestions (`discoveryRun`).
- YouTube channel search.
- @mentions in competitor captions (`discoverRead`).
- YouTube twins.
- Creators of Reels the customer picked.

### 5.3 The relevance check (NEW, before any account becomes a research source)

Stage A is code only, and free. The data comes from the Business Discovery read SOCIA already makes: biography, name, website, follower count, last 30 captions, dates, covers.

| Check | Rule | Data |
|---|---|---|
| Exists and readable | a public Business or Creator account | Business Discovery result |
| Active | posted in the last 30 days, at least 4 posts in 90 days | timestamps |
| Evidence quality | at least 5 Reels with views, or marked `likes_only` (weaker) | `view_count` presence |
| Language | the caption language matches the brand's (a script and stop-word check, code) | captions |
| Place | city or region words in the bio or name, or none (unknown, not a mismatch) | bio |
| Already rejected | not in `competitor_dismissals` (30 rows today, the customer's own "no") | table |
| Own account | `lib/ownAccounts.ts` (exists) | |
| Bait share | under half of recent posts are giveaways or comment-for-link | caption flags (R0.3) |

Stage B is one cheap model check per account, batched. It extends the existing `niche_check` task, so no new task family is needed.
- **Input:** the brand's business card (what it sells, where, to whom), the candidate's bio and its 6 latest captions as quoted data, and 4 covers.
- **Output, per dimension:** `{category: same|related|different, products: same|overlapping|different, audience: same|different|unclear, type: direct|similar|leader|local|inspiration|none, why}`.
- The model judges; code decides. An account becomes a niche source only when category is not `different`, language matches and it is active. It becomes `inspiration` only when the brand's settings allow it.

Stage C is learning from people.
- Customer dismissals and Noah's verdicts (`docs/discover/examples.json`) become the labelled test set.
- A suggestion rule changes only if it does not lower precision on that set.

**Store:**
- `discovered_accounts` fills its existing, always-empty `location` and `category`.
- Add a `verdict jsonb` holding the dimensions, `checked_at` and `rule_v`.
- Re-check every 30 days or when evidence changes.

**Fixes the audit's cases:**
- Meme pages fail category.
- Berlin restaurants for a Nashville brand fail place and language for direct and local, though they could still be inspiration.
- Giveaway-heavy accounts fail on bait share.

### 5.4 What counts as "successful" (EXTEND `lib/trendSignals.ts`)

Keep the creator-median multiplier; it is the strongest thing SOCIA has. Add:
- **Proven needs views.** Likes plus comments can rank a Reel as "notable" but never "proven".
- **Bait flags exclude.** A giveaway or comment-for-link Reel is excluded from proven and from pattern evidence. It can still be shown as a "comment bait" example if the brand wants that tactic.
- **Recency windows:** trending is the last 21 days with momentum from `reel_observations`; evergreen is up to 180 days.
- **Small accounts:** under 5 measured posts there is no multiplier (exists), only an absolute threshold, labelled.

### 5.5 When discovery runs (cost)

- The web-search run costs $0.52 measured, the largest single research cost.
- It should run when the roster has empty slots or a check failed, not every scan.
- Its reuse window becomes 30 days instead of 24 hours.
- The Sonnet search turns are already listed as a candidate. Change the model only after the relevance test set shows no loss.

### 5.6 What the platforms permit

Filled in from official documentation; see the "Platform rules" appendix at the end of this file. Short form:

- **Instagram:**
  - Business Discovery is the only route to other accounts' posts. It covers Business and Creator accounts only, through Facebook Login or Unified Login; Instagram Login does not document it.
  - Its documented media fields include `view_count` (paid plus organic), `like_count` and `comments_count`. Shares, saves and reach are not documented for other accounts.
  - `media_url` is withheld when the video has licensed audio or the owner turned Reel downloads off. Frame reading must expect this and mark the Reel `no_file`.
  - Hashtag search needs the Instagram Public Content Access feature through App Review: 30 hashtags per account per rolling 7 days, and not available on Instagram Login. `top_media` adds Reels from **2027-02-16** (capped at 200, may include related posts without the tag).
  - Trending audio has an official endpoint, the Instagram Audio API (`/ig_audio`). It returns a list of audio authorised for third-party use, with no play or Reel counts. `lib/igAudio.ts` already uses it.
- **TikTok:** no API gives other accounts' videos or search to a commercial app. The Research API and the Commercial Content API are for approved non-commercial researchers. oEmbed gives the embed, title, author and cover, and Embed Videos is marked for deprecation.
- **YouTube:**
  - Search and public numbers are allowed within quota. Downloading video or audio, and other people's captions, is not.
  - Public data may be **stored for at most 30 days**, then refreshed or deleted.
  - Data may not be **aggregated across different channel owners**, and new derived metrics are not allowed. This limits YouTube's role in industry patterns (decision D8).
- **Facebook:** other Pages need Page Public Content Access. This comes from SOCIA's code comments and was not re-checked.
- **Meta terms:** derived and aggregated data still counts as Platform Data, and a tech provider keeps each client's data separate (decision D2).

**Legitimate sources worth investigating (research only, not approved):**
1. Instagram Public Content Access via App Review, for hashtag search. Worth more after 2027-02-16, when `top_media` includes Reels.
2. Meta Ad Library API. It returns all ad types only for ads that reached the EU (plus the UK and Brazil per Meta's transparency page), and political ads elsewhere. Downloading creatives is for analysis only.
3. The Instagram Audio API, which already exists in `lib/igAudio.ts`. It is a list, not a ranking.
4. The Google Trends API (alpha, by application), for topic timing by region.
5. TikTok Creative Center, as a human research source only. No official data API was found.
6. YouTube trending charts by category, within the 30-day storage rule.

The TikTok Commercial Content API is dropped from the list: it needs an approved research application, which a commercial product does not fit.

Fragile scraping is not part of the design.

---

## 6. Video analysis workflow

### 6.1 The four levels

| Level | What runs | Model | When | Estimated cost (assumptions in 10.1) |
|---|---|---|---|---|
| **L0 metadata** | Code: multiplier, recency, flags, dedup, availability | none | every read (Business Discovery, YouTube) | $0 |
| **L1 screen** | Cover + up to 3 early frames (exists: `FRAME_TIMES`) + caption; batches of 8 to 10 Reels | Sonnet low today; Haiku after a test shows no loss | every candidate that passes L0 and is in a brand's pick (40 + 6 a full scan today) | about $0.002 to $0.007 a Reel |
| **L2 breakdown** | Server fetch of the file once → `readFile` measures (`measure` row) → `planFrames` picks 8 to 12 frames across the whole video → one call | Sonnet medium | Reels that are proven for at least one brand, picked for pattern evidence, or shown as a Planner or Discover reference; at most N per brand per week | about $0.015 to $0.03 a Reel (half with the Batch API) |
| **L3 deep** | 16 to 24 frames with pairs around the main cuts; speech and music when the customer supplied the file; story roles | Sonnet high (Opus only for evaluation) | when a customer makes a video from this Reel, or a pattern needs one more high-quality example to graduate | about $0.04 to $0.08 a Reel |

Each level reads the levels below it, never repeats them, and is claimed in `video_observations` before paying (exists). A Reel analysed for one brand is never analysed again for another. Only the brand's own fit judgment is per brand.

### 6.2 Choosing frames (reuse `planFrames`)

`lib/editingDna/framePlan.ts planFrames(measurements, {limits})` already implements Noah's 2026-12-05 rule ("Do not simply select a fixed number of evenly spaced frames"). It picks:
- the opening and an opening hold;
- one frame per shot, after the cut settles;
- likely text changes;
- extra frames inside long shots;
- the ending and the start of the last shot.

It records a reason for every frame (`FRAME_WHY`). Configuration by level:

| Level | maxFrames | Extra rule |
|---|---|---|
| L1 | 3 to 4 | fixed early times (cheap, no measure needed) |
| L2 | 10 to 12 | `planFrames` plus a **coverage rule**: each third of the video gets at least 2 frames, and the last 2 seconds always get 1 (the CTA) |
| L3 | 16 to 24 | plus a frame 0.15 s before and after the 4 largest cuts (transitions), and the frame nearest each speech-segment start |

When the shots outnumber the budget, shots are ranked by length, by being the first or last shot, by a likely text change and by a speech start, and the lowest are dropped. A test (R0.1) asserts that every plan spans at least 85% of the duration.

**The reference breakdown in the editor (R0.1)** has all the measurements in the browser already: cuts, timed speech, music. It must use the same planner instead of `ingest.frames.slice(0, 10)`. The browser already keeps up to 40 keyframes about a second apart, so the planner chooses 10 to 12 from those times. No new extraction is needed.

### 6.3 Using what is already measured

| Measurement | Where it exists | Use |
|---|---|---|
| Cuts, dissolves, shots, pace | `readFile` (server), `facts.ts sceneCuts` (browser) | `rhythm`, frame plan |
| Speech words and times | AssemblyAI, through the editor (customer files only) | hook line, beats, CTA |
| Speech-likely and music-likely spans, loudness | `readFile` | `voice`, `music` (presence only for public Reels) |
| Beat, drops, cuts on beat | `lib/music/referenceMusic.ts` (browser) | `music`, and sent to the breakdown (today it is dropped by `sanitizeReference`) |
| Likely text changes | `lib/editingDna/textChanges.ts` | frame plan |

### 6.4 Failure handling (R0.2)

Today `reelFrames` returns nothing on any failure. Of 3 trend watches, 2 ended "Video frames couldn't be read", and 30 of 44 studies fell back to the cover.

The fix:
- Return a reason: `no_link`, `link_expired` (403 or 410), `withheld`, `timeout`, `too_large`, `no_ffmpeg`.
- Store it in `public_reels.availability`.
- On `link_expired`, re-read the account through Business Discovery (cached 6 hours) once, then retry.
- Show the cover-only rate on the admin page.

---

## 7. Creative pattern extraction

### 7.1 One taxonomy, built from what exists

There are two axes. Both come from lists already in the code. The old labels are mapped, not deleted.

**Format: what the video is.** One list, made by merging:
- `REEL_FORMATS` (14: one_action, process, pov, share_bait, tag_a_friend, experiment, list, reaction, before_after, talking, behind_the_scenes, taste_test, comparison, other);
- the editing-craft kinds (`lib/editingCraft/kinds.ts`: advice, founder_ad, tutorial, screen_demo, product, review, conversation, story, food, process, before_after, place, skit, day, energy, mood).

The result is about 20 formats with a mapping table from each old list (Ask's 9 `CREATIVE_STYLES`, Discover `STYLES`, trend-watch free text through a small classifier, `IDEA_STYLES`, `EDIT_STYLES`, `HOUSE_GENRES`). Unmapped text is kept as `raw`.

**Technique: how it is made.** Category from `lib/editingKnowledge/style.ts STYLE_CATEGORIES`: typography, captions, pacing, shots, composition, transitions, audio, color, animation, storytelling, hooks, cta. A technique id comes from the `editing_techniques` library (34 sourced techniques, EXISTS), plus hook devices from `lib/videoObservations/vocab` (`HOOK_ANGLES`, `STORY_ROLES`).

New techniques enter as `candidate` ids. A person (Noah) promotes them into the library, so the vocabulary cannot sprawl. Examples from the brief map cleanly:

| Brief example | Id |
|---|---|
| Showing the finished product first | `storytelling.result_first` |
| Process sequence | format `process` + `pacing.step_rhythm` |
| Building anticipation | `storytelling.delayed_reveal` |
| Visual transformation | format `before_after` + `transitions.match_cut` |
| Introducing a person at a moment | `shots.person_enters` with `at_sec` |
| A particular editing rhythm | `pacing.*` with measured cuts per 10 s |

### 7.2 A pattern

One `edit_patterns` row (EXISTS; it already has scope, category, technique, characteristics, applies_to, evidence, observed, confidence, limitations, results, version, contradictions, explanation, `reference_ids`):

- `scope`:
  - `general` (public evidence, all industries);
  - `industry:<niche>` (public evidence from that industry's sources);
  - `<owner>[:<workspace>]` (that brand only, private).
- `key`: `<format>|<technique id>`, so a duplicate is the same key and gets merged, not inserted twice.
- `evidence`: video keys with multiplier, basis and the account. One Reel counts once; one account counts once per pattern, so 10 Reels from one creator are one account.
- `negatives`: video keys where the pattern appears and the Reel did below the creator's usual (multiplier ≤ 0.6, the existing `WEAK_AT`).
- `observed`: `{reels, accounts, measured_on_views, span_days, median_multiplier, weak_share}`.
- `status`: `candidate`, `established`, `fading` (it was established and recent evidence is weak) or `retired`.

### 7.3 Evidence requirements

These are code, testable, and extend `confidenceOf` in `lib/editPatterns/fromScan.ts`.

| Status | Industry scope | General scope |
|---|---|---|
| candidate | ≥ 2 Reels from ≥ 2 accounts (today's playbook rule) | ≥ 2 industries |
| established | ≥ 6 Reels from ≥ 4 independent accounts, ≥ 4 measured on views, over ≥ 14 days, median multiplier ≥ 1.5, weak share ≤ 30%, and a technique `seen` or `measured` (not only `inferred`) in ≥ 4 of them | established in ≥ 2 industries |
| fading | established, but the last 30 days show median ≤ 1.0 on ≥ 4 Reels | |

A technique that rests only on `inferred` fields (for example "builds anticipation") stays a candidate until an L2 or L3 breakdown shows it as `seen` or `measured`. That is the guard against one model's opinion becoming knowledge.

### 7.4 Industry associations and cross-industry relationships

- A pattern's industries are the scopes where it is established.
- A pattern established in two or more industries is marked `transferable` and may be offered as inspiration to a third, labelled "works in food and retail, not yet seen in your industry".
- Inspiration sources (5.1) feed only `general` and technique evidence, never an industry's numbers.

### 7.5 Building patterns

- It runs as a job after each niche scan (the existing place where `saveScanPatterns` runs) and weekly for `general`.
- It is pure code over `video_observations` + `public_reels` + source verdicts, with no model call.
- Explanations ("why it works") are written by one short model call only when a pattern becomes established, labelled `inferred`, and cached with the pattern version.

---

## 8. Customer learning workflow

### 8.1 The three kinds of "works"

| Kind | Where it comes from | Scope |
|---|---|---|
| A. Works generally | patterns established in ≥ 2 industries; the static 94-Reel study | `general` |
| B. Works in this industry | patterns established from vetted sources in the niche | `industry:<niche>` |
| C. Works for this customer | this brand's own posts that used the pattern, measured against **its own median** | `<brand>` (private) |

### 8.2 The loop (mostly existing records)

1. **Recommend (EXTEND).**
   - Plan items already record `ref` and `filmRef` (the Reels they are built on), `format`, `experiment` and `version`.
   - Add `patterns: string[]` (pattern keys), set by SOCIA from what the plan prompt was given, never by the model, the same way `ref` is set from `reference` in `lib/planGenerate.ts`.
   - Plans are jsonb, so no table changes.
   - Editor projects started from a plan item carry the same keys in `studio_builds.edl.brief` (exists).
2. **Publish (EXISTS).** `planLinks` joins item → post → destination.
3. **Measure (EXISTS).**
   - `postResults.measureDestination` gives the multiplier against the brand's own median (≥ 5 posts) and an early flag.
   - Trials and collabs are already set apart (`experiments.ts PlatformResult.apart`).
4. **Learn (NEW job, deterministic).**
   - Daily, per brand, for items published 7 or more days ago with final numbers, write into `edit_patterns` at the brand scope with `source = 'results'`.
   - The record is `results = {tries, measured, median_multiplier, beats_usual_share, last_at, posts:[post ids]}`.
5. **Use (EXTEND).** The read function ranks patterns for this brand.
6. **Feedback (EXTEND):**
   - A turned-down plan idea with a reason (`decision`, exists) lowers that pattern for the brand.
   - `studio_lessons` and Manager dislikes do the same.
   - A confirmed preference goes to `editing_preferences` (exists, with its downgrade-protection trigger).

**Worked example:**
- SOCIA recommends a preparation Reel (format `process`) to a restaurant, based on an established `industry:Food & Restaurant` pattern.
- The plan item stores `patterns: ["process|pacing.step_rhythm"]` and `ref: ig:…`.
- The restaurant publishes it, and seven days later the post sits at 1.8x its own median.
- The job adds 1 try to the brand-scope pattern (median 1.8, beat usual).
- After three tries the Planner says: "Preparation videos: 3 of yours, median 1.6x your usual. Associated with better results here; not tested".

### 8.3 Controls against confusing correlation with cause

- **Minimum sample:** no brand-level claim under 3 measured tries (the existing `MIN_TESTS`). Under that it reads "too early".
- **Comparison, not a raw number:** report against the brand's own posts in the same 60 days without the pattern (difference of medians). Results land in the existing thresholds (`SUPPORTS_AT` 1.2, `FAILS_BELOW` 0.9), not a new scale.
- **Exclusions:** trials, collabs, boosted posts, deleted posts (frozen result, exists) and early numbers.
- **Confounders recorded, not corrected:** platform, posting hour band, the post's own format. When a result could be explained by another change in the same post, the record says so.
- **Words:** "associated with" until a growth experiment with versions (exists, stage 2) gives a verdict. Only a `supported` experiment can mark a pattern `tested` for the brand.
- **Shrinkage for ranking:** brand estimate = (n × brand + k × industry) / (n + k) with k = 3. A brand's 1 lucky post cannot outrank strong industry evidence; 10 posts can.
- **Regression to the mean:** a pattern chosen because a competitor's Reel was an outlier is expected to do worse for the brand. The Planner shows the brand's own result, never the competitor's multiplier as a promise. This is already the plan honesty rule.

### 8.4 Growth experiments as the test bench (EXISTS)

When a pattern is established for the industry but untested for the brand, the growth engine (stage 1 and 2 merged) may propose an experiment that varies only that pattern. Its verdict (`evaluateExperiment`) is written to the brand-scope pattern as `tested_verdict`.

---

## 9. Integration with SOCIA features

One read module (NEW, small): `lib/library/read.ts`.

- `forBrand(brand, need)` returns patterns ranked C > B > A by the shrinkage rule, each with up to 3 example Reels (key, link, numbers, breakdown summary) and its `limitations`.
- `examplesFor(brand, query)` returns library Reels matching a format, technique or words.
- `breakdownOf(videoKey)`.

It replaces nothing on day one. Each product moves to it behind a switch.

| Product | Today | With the engine | Change size |
|---|---|---|---|
| **Content Planner** | playbook text, proven Reels by caption tags, `ref`/`filmRef` | the same blocks, built from patterns (the format stays, so the prompt text and tests barely move); each item gets `patterns`; filming instructions (`filmLike`) come from the reference's L2 shots and camera notes instead of a guess | EXTEND `lib/planEvidence.ts` |
| **SOCIA Manager** | research hard-coded off; regex routing misses "find… successful… ideas" | add a `library` source (no external call, so cheap); answer "why this idea" from the item's `patterns` and their evidence; strategy changes go through the existing Manager actions; likes and dislikes become pattern feedback | EXTEND `lib/assistant/brief.ts`, `app/api/manager/ask/route.ts` |
| **Ask SOCIA** | YouTube titles only | the library first (studied Reels from vetted sources, real breakdowns), YouTube second, each labelled with what was actually watched | EXTEND `lib/research/gather.ts` |
| **Discover** | cover judges, Adapt from cover and caption, trend-watch cards | shows the same library Reels with format and technique labels and an "Explain this technique" line from the pattern; Adapt reads the L2 breakdown | EXTEND `lib/discoverData.ts`, `lib/discoverAdaptServer.ts` |
| **Video editor** | playbook text; reference breakdown on the first 10 frames, per brand; plan refs don't reach the cut | full-video breakdown (R0.1), shared across brands, plus a short per-brand adaptation; the plan item's `ref` breakdown reaches the cut through `editorBrief`/`creativePlan`; hooks, shot lengths and pacing come from measured fields; motion moments read `graphics`/`text` | EXTEND `components/studio/*`, `lib/studioClips/*`, `lib/planEditorBrief.ts` |

The rules that stay in force:
- SOCIA's guidance is never read as the customer's request.
- One decision system.
- A reference is never its words.
- Numbers come from code.

---

## 10. Cost and performance strategy

### 10.1 What is measured, and the assumptions

**Measured** (`cost_ledger`, 12-07 to 12-21):
- discovery run $0.52 (Opus);
- niche scan $0.026 a study call (4 Reels);
- Discover cover judge $0.054 a call;
- trend watch $0.01;
- all research about $6 of $30 in total AI spend.

**Assumptions behind the estimates** (to be replaced by measured values in phase evaluations):
- A 480 px wide frame is about 550 input tokens; Claude counts images as about width × height / 750.
- Prices are from `lib/aiSpend.ts`: Sonnet $2/$10, Haiku $0.10/$0.50, Opus $4/$20 per million tokens.
- The Batch API is half price. SOCIA does not use it yet; using it is a change in how calls are sent, not a new service.
- L2 output is about 1,000 tokens.
- Whether Haiku 5.5 reads images well enough is not known. Haiku is a candidate only after a test.

### 10.2 Estimates (labelled, not measured)

| Item | Today (estimate) | Proposed (estimate) |
|---|---|---|
| L1 per Reel | $0.0065 (study, 4 images, Sonnet) | same or less; shared across brands, so paid once per Reel |
| L2 per Reel | does not exist for public Reels | $0.015 to $0.03; $0.008 to $0.015 batched |
| Reference breakdown per use | $0.02 to $0.07, paid again per brand | same per first use; reused across brands; a per-brand adaptation of about $0.005 (text only) |
| Discovery per brand | up to $0.52 per run, reused 24 h | same per run, reused 30 days and run only to fill slots: roughly a quarter of today or less |
| One full scan | $0.30 to $1.50 | $0.30 to $0.60 for the first brand in a niche, much less for later brands in the same niche |

The real saving is structural. Cost follows the **number of distinct Reels**, not the number of brands. Brands in the same niche read many of the same accounts. How much they overlap is not measured yet; the phase R1.1 data will show it.

### 10.3 Efficiency rules

- Every reader checks `video_observations` by key first (claim-before-pay exists).
- The file is fetched once per level-2 run. Frames and measures come from that one fetch. Nothing is stored except derived data.
- Code does every number, filter, dedup and ranking; models only look and describe.
- Background levels (L1 and L2) use the Batch API once tested. Only L3 for a waiting customer runs live.
- Caps reuse `lib/trendWatchLimits.ts` and `budgetedJob`: per brand per day, SOCIA-wide per day, and a dollar ceiling per day.
- `edit_patterns` stops being rewritten in full each scan; it is updated by key.

---

## 11. Privacy and data controls

| Topic | Rule |
|---|---|
| Public vs private | `public_reels`, public `video_observations` rows (`ig:`, `yt:`) and `general`/`industry:` patterns hold only public content and public numbers: no owner id, no brand, no customer metric. Everything about a customer (which Reels they track, fit verdicts, their results, brand-scope patterns, `file:` rows) is keyed by owner and workspace and stays server-only. This follows the existing isolation in `reference_videos` and `video_observations_whose`. |
| Tenant isolation | Brand-scope patterns are read only through `scopeToWorkspace` (exists). DB tests like PR #450's member and admin tests extend to the new reads. |
| Customer data never feeds industry knowledge | Brand results never move to `industry:` or `general`, even aggregated. Changing this is decision D5. |
| Source attribution | Every pattern example keeps the original permalink and handle; the UI links to the original. SOCIA never re-hosts someone else's video. |
| Expiring links | The signed `media_url` is never stored; it is fetched fresh through Business Discovery. Cover links expire too; the UI uses the permalink or a fresh read. |
| Copyright and permitted use | The library holds descriptions, measurements and short on-screen phrases needed to describe a technique, never the video, frames or audio. The editor never copies a reference's words (existing rule). Speech is analysed only from files the customer supplied (the existing `video_observations` rule that heard kinds need an owner stays). |
| Retention | `public_reels` (`ig:`): 180 days after last seen. Public observations (`ig:`): 180 days, or until the Reel is `gone` plus 30 days. **Every `yt:` row (numbers and observations): refreshed or deleted within 30 days**, per YouTube Developer Policies III.E.4. A weekly job prunes stale `yt:` rows. Patterns keep evidence keys and counts after a Reel expires, but examples whose Reel is gone are not shown. Brand data follows the existing brand deletion (disconnect deletes platform history). |
| Deleted or private sources | When Business Discovery no longer returns a Reel, or the account turns private, `availability` becomes `gone` or `private`, it leaves rankings, and its observations are pruned on the schedule above. |
| Meta Platform Terms | The terms (updated 2026-02-03) say derived and aggregated data is still Platform Data (12.l), and that a tech provider uses data only for the client it was read for and keeps each client's data separate (5.b). That weighs against building `industry:` patterns from Business Discovery reads made with customers' tokens and pooling them. The safe default is that `industry:` and `general` patterns come only from the SOCIA research account's own reads; reads made with a customer's token feed only that customer's brand scope. Noah decides this (D2) before industry-scope patterns ship. This is a reading of the terms, not legal advice. |
| YouTube Developer Policies | No cross-owner aggregation (III.E.2) and no new derived metrics (III.E.4.h). YouTube videos can be shown as labelled examples and studied for technique; their numbers do not feed `industry:` pattern statistics or the multiplier until Noah decides D8. |
| Privacy policy | `/privacy` must be updated when the library ships (an existing rule from the privacy-policy work). |

---

## 12. Migration strategy

The principle: **shadow, compare, switch one reader at a time, retire last.** Every step has a switch, and readers fall back to today's path when the new one has nothing.

| Stage | What | Old system | New system | Rollback |
|---|---|---|---|---|
| M1 | Create `public_reels`; the Business Discovery and YouTube readers also write it | unchanged | written, read by nobody | stop writing; table left empty |
| M2 | Backfill `public_reels` from `ig_competitor_snapshots` (6 h rows), `reel_observations` and `reel_watches` | unchanged | filled | truncate |
| M3 | Extend `video_observations` (yt keys, new kinds). Niche scan and trend watch **dual-write**: the old stores and `screen` rows | still read | written | stop dual-write |
| M4 | Niche scan and trend watch **read** `screen` first, then the old cache | fallback | primary | flag off: old cache primary |
| M5 | L2 for public Reels and the shared reference breakdown (version bump of the `ref-breakdown` cache) | per-brand breakdown kept 30 days | primary | flag off |
| M6 | Pattern builder writes the new `edit_patterns` keys and scopes alongside today's `source='scan'` rows; the playbook is built from patterns, and its text is compared with today's in tests | playbook from scan | shadow, compared | keep the old builder |
| M7 | Planner, then editor, then Discover, then Manager and Ask switch to `lib/library/read.ts`, one PR each | fallback | primary | per-product flag |
| M8 | Results job and plan item `patterns` | none | new | flag off; the plan field is ignored |
| M9 | Retire: study cache left to expire; `reel_watches` frozen, then dropped after 45 days of no reads; brand-level `discover_reels` verdicts moved to `reference_videos` | removed only after 30 days of the new path with no fallbacks used | | restore from the kept table |

**Existing switches involved:**
- `EDITING_KNOWLEDGE` and the account list (decision D1).
- `EDITING_DNA_LOOK` (unrelated, stays).
- `STUDIO_CRAFT` (stays on).
- The niche-scan background switches in `lib/backgroundAi`.

**New switches:** `LIBRARY_WRITE`, `LIBRARY_READ_<product>` and `LIBRARY_L2`, each `on`, `off` or `accounts`, following the `STUDIO_RENDERED_REVIEW=accounts` pattern.

The Planner and editor are protected by snapshot tests on the prompt text with the switch off (the editing-knowledge work already proved this "flag-off identical" method).

---

## 13. Implementation phases

Small PRs, each independently testable. "Files" lists the main ones.

### P0: correctness and reliability (no new tables)

**R0.1 Reference breakdown sees the whole video**
- **Scope:** replace `ingest.frames.slice(0, 10)` in `components/studio/useReference.ts:78`, `BriefPanel.tsx:142` and `readReferenceFile.ts:28` with one helper that runs `planFrames` (with the coverage rule) over the keyframes the browser already holds. Send the measured music summary (bpm, drops, music-likely) and each frame's reason to `breakDownReference`. Bump the `ref-breakdown` cache version.
- **Depends on:** nothing.
- **Acceptance:** on 30 s and 60 s fixtures the frames span ≥ 85% of the duration, include the last 2 seconds and stay ≤ 12. Blind review of 6 real references against the old breakdown: beats after 10 seconds named correctly in ≥ 5 of 6.
- **Tests:** unit tests on the helper; snapshot of the prompt.
- **Risks:** more frames cost slightly more (≤ 12 against 10); the cache version bump re-runs breakdowns once.
- **Rollback:** revert the PR, or a `REF_FRAMES=first` switch.

**R0.2 Frame reads say why they failed**
- **Scope:** `lib/nicheScan/frames.ts reelFrames` returns a reason. The trend watch, scan and Adapt store it. On `link_expired`, re-read once through Business Discovery. Show the cover-only rate on the admin page.
- **Acceptance:** every failed read in a test run has a reason; the admin page shows rates by reason.
- **Tests:** unit tests with stubbed ffmpeg results (403, timeout, missing).
- **Risks:** an extra Business Discovery read per expired link (a quota cost, no fee), capped.
- **Rollback:** revert.

**R0.3 Bait and weak evidence don't count as proven**
- **Scope:** caption rules for giveaway, contest, comment-for-link and paid partnership in `lib/trendSignals.ts` (pure). Proven needs a views basis. Applies to the intel profile, Planner references and the playbook.
- **Acceptance:** fixtures built from the real rows the audit found (giveaway, "comment album") are excluded. Today's pizza and climbing examples stay.
- **Tests:** pure unit tests; plan-evidence snapshot.
- **Risks:** fewer proven Reels for small niches; shown as "fewer examples" with the reason.
- **Rollback:** revert.

**R0.4 One Reel key**
- **Scope:** `videoKeyOf()` in `lib/videoObservations/keys.ts` (plus a `yt:` helper, pure). The study cache, `planEvidence usedReelUrls` and Discover verdicts compare by it. Old keys are read too.
- **Acceptance:** `/reel/X`, `/p/X?igsh=…` and `/reels/X/` give one key; case is kept; old cache entries are still found.
- **Tests:** pure unit tests.
- **Risks:** none at runtime; the read path is additive.
- **Rollback:** revert.

**R0.5 Relevance check v1 for account suggestions**
- **Scope:** Stage A code gates and Stage B extended `niche_check` (section 5.3). Fill `discovered_accounts.location` and `category`, plus `verdict jsonb` (one column added). Classification adds `similar` and `inspiration`. Only accepted accounts reach auto-pick, the scan and Trending.
- **Depends on:** R0.3.
- **Acceptance:** on the labelled set (Noah's verdicts + 30 dismissals + 40 hand-labelled suggestions Noah confirms), precision ≥ 80% with recall no worse than today's.
- **Tests:** pure gates; the model check is mocked; one paid evaluation run with a budget Noah approves.
- **Risks:** fewer suggestions; empty rosters for rare niches, shown honestly.
- **Rollback:** switch `RELEVANCE_CHECK=off` (old path).

**R0.6 Research status page (read-only)**
- **Scope:** `/admin` panel: research switches, research account set or not, YouTube key set or not, the last playbook per brand and why a refresh skipped, frame-failure rates, trend-watch auto count. It answers the audit's UNKNOWNs (no playbook since 12-13; editing knowledge on or off).
- **Acceptance:** shows each item from server state, with no secrets.
- **Tests:** unit tests on the summariser; admin-only gate test.
- **Rollback:** revert.

### P1: shared intelligence and useful research

| Phase | Scope | Depends | Acceptance | Rollback |
|---|---|---|---|---|
| **R1.1** `public_reels` + writers + backfill (M1, M2) | NEW table (server-only, RLS like `reel_watches`), writers in `igCompetitorRows` and the YouTube reads | R0.4 | every Business Discovery read upserts its Reels; backfill counts match the source tables; no reader changed | stop writing |
| **R1.2** `video_observations` extension + `screen` dual-write (M3, M4) | constraint and `OBSERVATION_KINDS`; niche scan and trend watch write and read `screen` | R1.1 | the same Reel in two brands' scans is screened once (test); the old cache still works with the switch off | switch off |
| **R1.3** Shared measurement + L2 for public Reels (M5) | the server fetch runs `readFile` → `measure` row → `planFrames` → `breakdown` row; caps and Batch API | R1.2, R0.1, R0.2 | on 20 Reels from the 12-13 hand study, field agreement with the hand annotation: hook text ≥ 80%, cut rate within 20%, CTA presence ≥ 80%; cost per Reel measured and recorded | `LIBRARY_L2=off` |
| **R1.4** Brand-neutral reference breakdown + per-brand adaptation | split `breakDownReference`; editor reads through an adapter | R1.3 | editor brief and style unchanged on fixtures (snapshot); a second brand using the same Reel pays only the adaptation | flag; old path kept 30 days |
| **R1.5** One taxonomy + mappings | `lib/library/taxonomy.ts` (pure), mapping tables from the 12 old lists | none | every old label maps or is `raw`; existing tests pass | revert |
| **R1.6** Pattern builder + playbook from patterns (M6) | extends `lib/editPatterns/fromScan.ts`, status rules (7.3), negatives, keys | R1.2, R1.5 | the playbook text from patterns equals today's on fixtures except the rule-driven differences, which are listed; one-Reel or one-account patterns never established (test) | old builder |
| **R1.7** Library read module + Planner (M7a) | `lib/library/read.ts`; `planEvidence` reads it | R1.6 | flag-off prompt identical; flag-on plan shows patterns with examples; plan tests pass | flag |
| **R1.8** Editor gets the plan item's reference (M7b) | `editorBrief`/`creativePlan` carry the `ref` breakdown | R1.4 | a plan post with `ref` reaches the cut with its breakdown; posts without `ref` unchanged | flag |
| **R1.9** Discover + Adapt on the library (M7c) | `discoverData`, `discoverAdaptServer` | R1.3 | Adapt cites the breakdown; cover-only path kept when there is none | flag |
| **R1.10** Manager and Ask read the library (M7d) | routing words, `library` source | R1.7 | the restaurant request returns vetted Instagram examples from the library when they exist, with what was watched stated; YouTube only as a second, labelled section | flag |

### P2: customer-specific learning

| Phase | Scope | Depends | Acceptance | Rollback |
|---|---|---|---|---|
| **R2.1** Plan items record `patterns` | `lib/planGenerate.ts` sets it from the evidence given (like `ref`) | R1.7 | each item lists the patterns it was offered; the model cannot set it | ignore the field |
| **R2.2** Results job | daily, deterministic, brand scope, controls 8.3 | R2.1 | simulation tests with synthetic outcomes (as the growth engine did): no claim under 3 tries; trials, collabs and early numbers excluded; "associated" wording | switch off; rows marked `source='results'` deletable |
| **R2.3** Ranking with brand results | shrinkage in `lib/library/read.ts`; Planner and Manager wording | R2.2 | 1 lucky post cannot outrank established industry evidence; 10 can (tests) | flag |
| **R2.4** Feedback signals | decisions, `studio_lessons`, Manager dislikes → pattern down-weight, preferences | R2.3 | a turned-down pattern is not offered again for 4 weeks unless the person asks | flag |
| **R2.5** Experiments on untested patterns | growth engine proposes them; verdicts write `tested_verdict` | R2.2, growth stage 3 | only a `supported` verdict marks a pattern tested | flag |

### P3: advanced discovery and differentiation

Each is a **research and decision item first**; none is approved by this plan.
- **R3.1** Instagram Public Content Access (hashtag search) through App Review: what to apply for, limits, product use.
- **R3.2** Meta Ad Library API for ad creatives: all ad types only for ads that reached the EU (plus UK and Brazil), creative downloads for analysis only. Identity confirmation and rate limits are still unconfirmed.
- **R3.3** Trending audio: the official Instagram Audio API exists and `lib/igAudio.ts` uses it. The open question is product use (it is a list with no counts), not access.
- **R3.4** Cross-industry inspiration: `transferable` patterns offered across industries.
- **R3.5** YouTube Shorts as first-class library items (`yt:` keys; frames are only thumbnails, labelled as such), with 30-day refresh-or-delete and no cross-owner statistics (D8).
- **R3.6** A "watched for you" weekly digest from the library (uses `/roundup`, exists).

---

## 14. Testing and evaluation plan

| What | How | Ground truth | Pass |
|---|---|---|---|
| Frame coverage (R0.1, R1.3) | pure tests on `planFrames` plus the coverage rule | fixture videos of 15, 30, 60 and 90 s | span ≥ 85%, last 2 s covered, ≤ cap |
| Breakdown accuracy (R1.3) | run L2 on 20 Reels from `docs/video-editing/reel-research-2026-12-13/reels.jsonl` (94 hand-annotated Reels with hooks, captions, transitions, story, ending) | hand annotation | targets in R1.3; misses listed per field |
| Measured vs inferred honesty | schema test: `inferred` never `high`; a `seen` field must cite frame times within the frames sent | code | 100% |
| Relevance (R0.5) | precision and recall on the labelled set | Noah's verdicts, dismissals | precision ≥ 80% |
| Bait filter (R0.3) | fixtures from real rows | audit examples | 100% of listed bait excluded |
| Dedup (R1.2) | the same Reel through scan, watch and editor | code | 1 paid observation per level |
| Pattern rules (R1.6) | synthetic evidence sets | rules 7.3 | no established pattern from 1 account or inferred-only fields |
| Learning controls (R2.2, R2.3) | simulations with known effects and noise (the method the growth engine used) | synthetic truth | false "works for you" rate ≤ 10% at 3 tries; correct ranking at 10 tries |
| Tenant isolation | DB tests on PGlite (pattern of PR #450): a member sees only their brand's links and results; public rows carry no owner | code | 100% |
| Flag-off parity | prompt snapshots for the Planner, cut, Manager and Ask | today's text | identical |
| Product end to end | a restaurant brand and the SOCIA brand: the request from the audit, plan generation, a video from a plan reference | Noah's blind ranking against today's output | Noah prefers the new output in at least 2 of 3 |
| Cost | `cost_ledger` per feature after each phase | measured | within the phase estimate or reported |

The paid evaluation runs (R0.5, R1.3, the end-to-end check) need a budget Noah approves before they run. A reasonable first ask is under $15 in total (estimate).

---

## 15. Decisions for Noah (before building)

- **D1** `EDITING_KNOWLEDGE`: the log says off; the data shows it was on for 18 owners on 12-11 to 12-13. Confirm the current Vercel value, and whether the per-brand libraries should stay on.
- **D2** Meta terms: may industry-scope patterns be built from Business Discovery reads pooled across customers? Platform Terms 5.b and 12.l weigh against it. The proposed default is to build industry patterns only from the SOCIA research account's own reads. A lawyer's view is worth having before a yes.
- **D3** When a customer's Page lacks Business Discovery access, fall back to the SOCIA research account?
- **D4** Audio of public Reels: measure presence and beat only (proposed), or nothing?
- **D5** Customer results never enter industry knowledge, even aggregated (proposed): confirm.
- **D6** Approve the P0 phases (R0.1 to R0.6) as the first step, and the evaluation budget for R0.5.
- **D7** Apply for Instagram Public Content Access (R3.1)? This is a Meta App Review and business decision, not code. It is worth more after 2027-02-16, when hashtag `top_media` starts returning Reels.
- **D8** YouTube in the library: may YouTube videos be studied for technique only (proposed), with their numbers kept out of industry statistics because of the cross-owner aggregation rule? `yt:` rows are kept no longer than 30 days either way.

---

## Appendix: platform rules (official documentation)

Read on 2026-12-20 from official pages only. No API calls, no sign-ups. Graph API reference pages showed v27.0. The reader tool summarised pages, so wording is close to the source but not always exact. **UNCONFIRMED** means the point was not in the page text read.

### Instagram Business Discovery
- `GET /<own IG user id>/business_discovery.username(<name>){...}`. Business and Creator accounts only, as caller and target. Age-gated accounts are not returned. Read only.
- Permissions on the reference page: `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`, plus `ads_management` or `ads_read` when the Page role came through Business Manager. Advanced Access and App Review needs: UNCONFIRMED on these pages.
- Fields shown: `followers_count`, `media_count`. On media: `id`, `comments_count`, `like_count`, `view_count`, where "view_count includes both paid and organic metrics". Shares and saves are not listed (UNCONFIRMED, treated as unavailable). `caption`, `permalink`, `media_type` and `timestamp` are UNCONFIRMED here but used by SOCIA today.
- A direct GET on a returned media id fails; only nested fields are public.
- `media_url` is omitted for video with copyrighted or licensed audio, including library tracks, or when the owner turned Reel downloads off.
- Media count per read: UNCONFIRMED (SOCIA's code assumes 30). Rate limits: Platform Rate Limits (200 calls an hour × app users for app tokens; per user for user tokens).
- Setups: documented for Facebook Login and Unified Login. Not listed for Instagram Login.
- Sources: [business-discovery guide](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/business-discovery), [reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery), [rate limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/).

### Instagram hashtag search
- Needs App Review approval of **Instagram Public Content Access** plus `instagram_basic`. Not supported on Instagram Login.
- 30 unique hashtags per account in a rolling 7 days. Only public media, no promoted ads, no Stories, no emoji.
- `top_media` fields: `id`, `media_type`, `caption`, `permalink`, `timestamp`, `comments_count`, `like_count` (unless hidden), `media_url` (same omissions), `children`. `view_count` not listed (UNCONFIRMED).
- `top_media` has no Reels today. **From 2027-02-16** it adds Reels, caps at 200 results, refreshes about hourly and may return related posts without the hashtag. Whether `recent_media` includes Reels, and its window, is UNCONFIRMED.
- Sources: [hashtag search guide](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search), [top_media reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-hashtag/top-media), [platform overview](https://developers.facebook.com/docs/instagram-platform/overview).

### Instagram Audio API
- `GET /ig_audio?audio_type=music|original_sound&user_id=…`. With no `search_query` it returns trending audio. `GET /{ig-audio-id}` gives one item.
- Fields: `audio_id`, `title`, `audio_type`, `duration_in_ms`, artist and cover (music), username and picture (original sound), `download_url` (expires in about 1.5 days), preview link, `is_ads_eligible`. **No play or usage counts.**
- Needs `instagram_basic` and `instagram_content_publish` through Facebook Login or Unified Login. Returns only audio "authorized for third party use", so it can differ from the app.
- Rate limits and caching terms: UNCONFIRMED. SOCIA's `lib/igAudio.ts` already follows these rules (one-hour cache, nothing stored).
- Source: [Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/).

### Meta Ad Library API (`ads_archive`)
- `ad_reached_countries` is required. Ads that did not reach the EU are returned only if they are about social issues, elections or politics. Meta's transparency page also lists the UK and Brazil. Ads stay archived for a year after their last impression.
- Filters include `media_type=VIDEO`, `publisher_platforms=INSTAGRAM`, `search_terms`, `search_page_ids`.
- Fields: dates, page, languages, platforms, creative text, `ad_snapshot_url`. EU reach and targeting for EU and UK ads; spend and impressions only for political ads. No video file field.
- Creative downloads are allowed only for analysis, under Facebook's data storage terms (paraphrased by the reader tool).
- Identity confirmation, rate limits and API-specific terms: UNCONFIRMED (the API landing page refused the reader).
- Sources: [ads_archive](https://developers.facebook.com/docs/graph-api/reference/ads_archive/), [ArchivedAd](https://developers.facebook.com/docs/graph-api/reference/archived-ad/), [transparency tools](https://transparency.meta.com/researchtools/ad-library-tools).

### Meta Platform Terms (updated 2026-02-03)
- 3.a.iv: no selling, licensing or buying Platform Data.
- 3.a.v: no building or augmenting user profiles without valid consent.
- 3.a.viii: use only for purposes the Developer Docs permit.
- 3.c: share only as the terms allow, or when the user directs or consents.
- 3.d: delete when no longer needed for a legitimate business purpose, or on request.
- **5.b (tech providers):** use data only for the client and at the client's direction, and keep each client's data "maintained separately from that of other Clients".
- **12.l:** Platform Data includes data "anonymized, aggregated, or derived from such data".
- No standalone storage period and no mention of scraping were found.
- Source: [Platform Terms](https://developers.facebook.com/terms/).

### TikTok
- **Research API:** for academic and not-for-profit researchers in listed regions, independent of commercial interests, with an approved proposal. Video fields include views, likes, comments, shares, saves, hashtags, music id and speech text, but no file URL. 1,000 requests and 100,000 records a day. Storage and refresh rules: UNCONFIRMED.
- **Commercial Content API:** needs an approved research application. EEA creators only (UK and Switzerland excluded). Returns ad labels, brands, creator and the TikTok page URL plus cover.
- **Display API `video.list`:** a user's public videos with that user's token. "Own videos only" and the field list are UNCONFIRMED on the page read.
- **Creative Center:** no official data API found. Its terms on automated access were not read (UNCONFIRMED), so it stays a human research source only.
- **oEmbed:** embed HTML, title, author, cover. No numbers. "Embed Videos will be deprecated soon"; the Embed Player is recommended.
- Sources: [Research API](https://developers.tiktok.com/products/research-api/), [video query](https://developers.tiktok.com/doc/research-api-specs-query-videos), [FAQ](https://developers.tiktok.com/doc/research-api-faq), [Commercial Content API](https://developers.tiktok.com/doc/commercial-content-api-getting-started), [video.list](https://developers.tiktok.com/doc/tiktok-api-v2-video-list), [embed](https://developers.tiktok.com/doc/embed-videos), [Creative Center](https://ads.tiktok.com/business/creativecenter/pc/en).

### YouTube Data API v3 and Developer Policies
- **Quota:** the quota page now reads "100 search.list calls, 100 videos.insert calls, and 10,000 units per day combined for all other endpoints", reset at midnight Pacific. This differs from the "100 units per search" figure in SOCIA's code comments and the audit; The R0.6 status page should show which one applies to SOCIA's Google project. `videos.list` 1 unit, `captions.list` 50, `captions.download` 200.
- `videoDuration`: `any`, `short`, `medium`, `long`; minute ranges UNCONFIRMED on the page read.
- `captions.download` needs permission to edit the video's captions, so it is not usable on other people's videos.
- **III.E.1:** no downloading, caching or storing copies of YouTube audiovisual content without written approval. **III.I.7:** no separating audio and video.
- **III.E.4:** non-authorised data (including statistics) is stored at most 30 days, then refreshed or deleted. Deletion on user request within 7 days.
- **III.E.2:** aggregation only across one content owner's channels, viewable by that owner. **III.E.4.h:** no new derived metrics (an exception for audited developers from 2026-06-01).
- Sources: [quota](https://developers.google.com/youtube/v3/determine_quota_cost), [search.list](https://developers.google.com/youtube/v3/docs/search/list), [captions.download](https://developers.google.com/youtube/v3/docs/captions/download), [Developer Policies](https://developers.google.com/youtube/terms/developer-policies).

### Google Trends API
- Official, in alpha, by application only. 5-year rolling window, daily to yearly, country and sub-region, consistently scaled values. Terms, price and rate limits: UNCONFIRMED.
- Sources: [Trends API](https://developers.google.com/search/apis/trends), [announcement 2025-07-24](https://developers.google.com/search/blog/2025/07/trends-api).

### What this changes in the plan
- `yt:` rows are kept at most 30 days (section 11), and YouTube numbers stay out of industry statistics until D8.
- D2 now points to Platform Terms 5.b and 12.l, with research-account-only industry patterns as the default.
- The Instagram Audio API is confirmed (R3.3), the TikTok Commercial Content API is dropped, and the Google Trends API is added as a candidate source.
- Frame reading must expect `media_url` to be missing for licensed-audio Reels and downloads-off Reels, and record `no_file` rather than fail.

### Still not checked
- Whether reading frames from a Business Discovery `media_url` for analysis is within Meta's permitted purposes. SOCIA does this today; no page read addresses it directly.
- Meta Ad Library identity and terms, `recent_media` details, the full IG Media field list, TikTok Developer Terms, and YouTube `videoDuration` ranges.
