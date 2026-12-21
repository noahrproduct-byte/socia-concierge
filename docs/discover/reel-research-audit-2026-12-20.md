# Reel research and creative intelligence: what SOCIA has today

Audit of 2026-12-20. Investigation only: no code, prompts, settings or production data were changed and no paid calls were made. Code read at origin/main c33728df (production). Data read with read-only selects on the production database. Production environment variables could not be read (the Vercel tool is not installed on this machine), so every "is it switched on" answer that depends on one is marked UNKNOWN unless the data proves it.

Labels: **CONFIRMED** (verified in code or data), **PARTIAL** (some pieces exist, the workflow is incomplete), **PLANNED** (documented, not built), **UNKNOWN** (not enough evidence).

---

## 1. The short answers

| # | Question | Answer |
|---|---|---|
| 1 | What can SOCIA do today? | Read the last 30 posts of Instagram Business/Creator accounts it already has a name for, rank their Reels against each account's own usual, look at 3 to 6 still frames of some of them, and turn the result into a weekly "niche playbook" that the Content Plan and the video editor read. Search YouTube by keyword. Break down one reference video in depth when the customer hands it over. CONFIRMED |
| 2 | How does Reel discovery work? | It does not search Reels. A model with web search (Opus) names accounts, YouTube search names channels, the customer names competitors; SOCIA then reads each account by username through Instagram Business Discovery. Every Reel SOCIA knows comes from an account it was told about. CONFIRMED |
| 3 | Where does research come from? | Official APIs only: Instagram Business Discovery (customer's Page or SOCIA's research account), YouTube Data API, Anthropic web search. No TikTok, Facebook, Ad Library, Creative Center, hashtag search or paid scrapers. CONFIRMED |
| 4 | How well does it analyse a reference? | Shallowly at scale, deeply only on request. The weekly scan sees a cover, 3 frames (1.5 s, 3.5 s, 6 s) and the caption. The trend watch sees 6 frames up to 16 s. Nothing hears competitors' audio. The one deep reader (the editor's reference breakdown) sends the model only the first 10 frames, about the first 9 to 14 seconds. CONFIRMED |
| 5 | Persistent creative library? | Fragmented. Five separate per-Reel stores that don't read each other, a playbook that is overwritten each scan, and a static 94-Reel study hand-coded into the editor. PARTIAL |
| 6 | Does it learn from research? | Not in a loop. It learns from the customer's own post results, and separately from the niche, but never records "we used niche pattern X and it did Y for this customer". PARTIAL |
| 7 | How does research reach content? | Through the playbook text in the Content Plan and in the cut prompt, plus "proven Reels" as plan references. Ask SOCIA research reaches the plan only as pasted text; the Manager does no research. CONFIRMED |
| 8 | Why does it struggle to find useful Reels? | No way to search Instagram or TikTok by topic, place or hashtag; account names come from a model's web search that was never shown to be accurate; "successful" is judged on captions and cover images more than on the video; relevance checks are text only. See section 6. CONFIRMED |
| 9 | Biggest technical limits | Platform access (no Reel search), no audio for other people's videos, few frames, stores that don't join, research not attributed to results. Section 9. |
| 10 | What first? | Section 10. In short: make the research SOCIA already pays for usable (one shared record per Reel, full-length frames, results joined to patterns) before adding sources. |

---

## 2. Current workflow (simple diagram)

```
FIND NAMES                          READ NUMBERS                     LOOK AT THE VIDEO                       KEEP                                   USED BY
Customer's competitor list ─┐
Opus + web search (≤15) ────┼─► Instagram Business Discovery ──► pick "proven" Reels ──► niche scan study ──► playbook (per brand, ──► Content Plan prompt
YouTube channel search ─────┤   (last 30 posts, likes,           (≥1.5x the account's      Sonnet: cover +       overwritten weekly)      Studio cut prompt
@mentions, YouTube twins ───┘    comments, views if given,        median or ≥100k views)     3 frames + caption    edit_patterns (*)
                                 video link that expires)                                    + ffmpeg cut count    study cache (shared, 60 d)
                                         │
                                         ├──► Trending pool (all brands' reads) ─► caption-only niche judge ─► trend watch: 6 frames ─► Discover cards only
                                         └──► Discover "Reels you can copy": cover + caption judges ─► brand_detail.discover

Ask SOCIA question ─► model writes 2 YouTube searches ─► titles + numbers (not watched) ─► answer card ─► /plan?note= (text)
Manager message ─► no research
Help me make a video ─► YouTube + 3 Instagram names from model memory + Discover pool ─► Opus picks (captions only) ─► plan post + editor reference
Customer hands a reference to the editor ─► browser reads file: cuts, speech, music ─► Sonnet breakdown (first 10 frames) ─► the cut

(*) written each scan, read only when editing knowledge is on
```

---

## 3. Discovery, per platform

### Instagram (CONFIRMED unless marked)

| Capability | Today | Where |
|---|---|---|
| API | Official Graph API, `business_discovery.username(X)` | `lib/igBusinessDiscovery.ts businessDiscovery` |
| Whose token | Customer's own Facebook Page token if connected, else SOCIA's research account (`SOCIA_RESEARCH_IG_USERNAME` / `SOCIA_RESEARCH_USER_ID`) | `lib/igCompetitorData.ts igConnection`, `lib/igResearch.ts` |
| Search public Reels / by keyword / by hashtag / by location | **No.** No `ig_hashtag_search`, `top_media` or `recent_media` in code | log: "Instagram keyword/hashtag no (needs Meta Public Content Access)" |
| Find competitor accounts | PARTIAL: only by name, from the customer, web search, caption @mentions, YouTube twins | `lib/discoveryRun.ts`, `lib/competitorAutoPick.ts` |
| Find one Reel | PARTIAL: only if it is in its owner's last 30 posts and you know the owner | `app/api/studio/reference/reel` |
| Video file link | Yes, `media_url`; signed, expires, withheld for licensed music | |
| Watch the video | Yes, ffmpeg grabs stills from the link | `lib/nicheScan/frames.ts reelFrames` |
| Caption | Yes | |
| Transcript / audio | **No**, by design ("SOCIA gets no audio it could honestly describe") | `lib/trendWatch.ts` |
| Views | PARTIAL: `view_count` asked for, sometimes refused; then likes + comments are used | |
| Likes, comments | Yes (hidden likes stay empty) | |
| Shares, saves, reach, watch time | **No** (Business Discovery never returns them) | |
| Post date / recency | Yes | |
| Trending detection | PARTIAL: only among accounts already read; multiplier vs the account's median; views over time every 6 h | `lib/trendSignals.ts`, `lib/reelObservations.ts`, `lib/trendMomentum.ts` |
| Trending audio | PARTIAL: `lib/igAudio.ts trendingAudio` exists; only an admin diagnostic calls it | |
| Limits | 6 h cache per account, 6 accounts at a time, shared research token for everyone without a Page | `lib/igCompetitorData.ts` |

Risk noted in code and `reports/Instagram competitor data options.md`: the research account is one shared token; customers' own Pages likely lack the Advanced Access Business Discovery needs, and there is no fallback to the research account when that happens. UNKNOWN in production.

### TikTok
Own account only (Login Kit + Display API). No search, no competitors, no trends, no Research API, no Creative Center. A pasted TikTok link gets title, author and cover through oEmbed; the video itself is never fetched ("TikTok doesn't let apps download its videos"). CONFIRMED

### YouTube Shorts
Official Data API v3 with SOCIA's key. Keyword search for videos and channels: yes (`lib/youtube.ts searchVideos`, `researchVideos`, `searchChannels`). Views, likes, comments, date: yes. Video file: no; three YouTube still thumbnails stand in for frames. Transcripts: no. Quota: 100 units per search against 10,000 a day shared by all customers. CONFIRMED (key presence in production UNKNOWN; the data below shows YouTube results as recent as 12-13, so it worked then).

### Facebook
Own Page only. Accounts and video links found by web search are kept with no numbers and shown as unavailable. CONFIRMED

### Meta Ad Library, TikTok Creative Center, Google search, scrapers
- Meta Ad Library: not in code. Mentioned in research notes only. NOT SUPPORTED
- TikTok Creative Center: not in code (cited as a source in an editing-knowledge seed file). NOT SUPPORTED
- Google / web search: only Anthropic's web search tool inside `lib/discoveryRun.ts runFreshDiscovery` (task `competitor_search`, Opus, high effort, up to 5 searches a turn, 3 turns). No SerpAPI, Bing, Tavily. CONFIRMED
- Apify, RapidAPI, ScrapeCreators and similar: priced and advised against in `reports/Instagram competitor data options.md`; not in code. PLANNED as an option only
- Embed-page fetching, headless browsers: not in the product. NOT SUPPORTED

**There is no fragile scraping in production.** The fragile parts are the shared research token, expiring video links, and YouTube thumbnails used as if they were frames.

---

## 4. The restaurant request, traced

"Find successful Instagram Reels for restaurants and give me ideas for my restaurant."

**In SOCIA Manager (`/manager`): no research.** CONFIRMED
- `lib/assistant/brief.ts:86` research words are `what's working|research|examples|competitors|trending|what are others|niche`. "Find" and "successful" are not among them, so the message is answered as a plain answer.
- `app/api/manager/ask/route.ts:69` hard-codes `external: false, niche: false, competitors: false`.
- The model (task `manager`, Sonnet) sees only saved brand facts, the plan, own results and existing insights. Best case it points to Discover.

**In Ask SOCIA: the only on-demand research, and it returns YouTube Shorts, not Reels.** CONFIRMED / PARTIAL

| Step | What happens | Where |
|---|---|---|
| 1 Trigger | Message to `POST /api/ask` | `app/api/ask/route.ts` |
| 2 Intent | Task `ask_intent` (Sonnet, low, 400 tokens, 7 s) classifies and **writes up to 2 YouTube searches**. Its built-in example is "restaurant promo reel", "pizza restaurant short video". On timeout, a code fallback builds a poor query from the sentence ("restaurants give me ideas restaurant shorts") | `lib/research/readIntent.ts`, `lib/research/intent.ts` |
| 3 Sources | YouTube search (`order=relevance`, `videoDuration=short`, last 180 or 365 days, 15 results) plus the brand's saved niche profile | `lib/research/gather.ts` |
| 4 Returned | Titles, channel, views, likes, comments, length, date; the saved profile's "proven" Instagram Reels if the brand has competitors read | |
| 5 Selection | Code score: title-word match, multiple over the channel's lifetime average, freshness, views; max 10, one per creator | `lib/research/examples.ts rankExamples` |
| 6 Watched? | **No.** The prompt tells the model: never say you watched one, SOCIA read titles and numbers only | `RESEARCH_RULES` |
| 7 Models | `ask_intent` + `ask` (Sonnet, medium, 16k), one repair at most | `lib/ai/tasks.ts` |
| 8 Extracted | 3 to 4 picks, each labelled with one of 9 creative styles "as best read from its title, length and numbers" | `lib/research/direction.ts` |
| 9 Stored | Only the conversation text and a count of chosen styles (`brand_detail.creative`). YouTube results cached 6 h in one server's memory | `lib/creativePrefs.ts` |
| 10 Recommendation | A research card; the server fills real links and numbers | `lib/research/answer.ts` |
| 11 Planner | Only as a link `/plan?note=...` that pastes text into the plan form's ideas box | `components/ContentPlanClient.tsx:215` |
| 12 Remembered | No. Nothing reads the card again | |

Where it breaks: wrong platform (YouTube for an Instagram question); relevance rests on two model-written queries; "successful" is measured against a channel's lifetime average; nothing is watched; it ignores the niche playbook and every frame-based study SOCIA already has.

**The most complete path today is "Help me make a video" in the Planner** (`lib/videoWorkspaceServer.ts`, 8 credits): understand (Sonnet) → YouTube + up to 3 Instagram usernames **from the model's memory** + the brand's Discover Reels + the shared Trending pool → Opus picks references and 3 directions **from captions** ("known: caption") → a plan post that can be scheduled, and the chosen Reel's video file goes to the editor as a reference. Kept 24 h in storage. CONFIRMED

**The deepest automatic research (the niche scan) cannot be started from a question.** It runs at connect, onboarding, by hand from Settings, and weekly.

---

## 5. How individual Reels are analysed

Eight readers. Only two shape the video SOCIA makes: the **reference breakdown** (directly) and the **niche scan study** (as playbook text).

| Reader | Trigger | What the model gets | Model (task) | Output | Kept | Reaches the video? |
|---|---|---|---|---|---|---|
| A Reference breakdown | Customer gives the editor a Reel, link or file | **First 10 keyframes**, 480 px; cut times; timed speech (AssemblyAI, ≤1,500 chars); level. Music is measured in the browser but **not sent** | Sonnet, high, 6k (`reference_breakdown`) | `{summary, hook, pace, ending, beats[], text{position,box,case,size,font,accent}, captions, transitions, textPattern, layout}` | `niche_trends` `ref-breakdown:` per brand, 30 d | **Yes**: shot lengths, text style, joins, music match |
| B Trend watch | Discover refresh; 6-hourly auto (off per brand by default) | 6 frames at 0.5, 2, 4, 7, 11, 16 s. No caption, no audio | Sonnet, low, 900 (`trend_watch`) | `{format, opening, editing, on_screen[≤3], people}` | `reel_watches`, shared | **No**, Discover cards only |
| C Niche scan study | Weekly scan per brand | Cover + 3 frames (1.5, 3.5, 6 s) + caption + numbers, 4 Reels a call; ffmpeg cut count on the first 30 s | Sonnet, medium, 3.5k (`niche_scan_study`); Opus templates | `{format (14 kinds), on_screen_text, hook, cta_kind, cta_text, text_style, framing}` | study cache shared 60 d; playbook per brand | **Yes**, as playbook text |
| D Discover judges | Discover visit | Covers; cover + caption | Sonnet, low (`discover_styles`, `discover_reels`) | style label; `{copyable, make}` | `brand_detail.discover` | Plan style labels only |
| E Adapt to my business | Discover button | Cover + caption + numbers. "You have not seen or heard the video" | Opus, medium, 8k | an adapted concept | `brand_detail.adaptations` | No |
| F Brand read (own Reels) | Onboarding/profile | Cover + 2 frames of up to 10 own Reels | Opus (`brand_reel_read`) | about, formats, look | `brand_detail.growth` | Indirectly |
| G Video style (own + competitors) | Weekly | 5 frames of 8 own and 3 of 6 competitor Reels, first 15 s only; ffmpeg palette, cuts, voice | Sonnet (`video_style`) | identity, structure, measured | `brand_detail.videoStyle` | Yes, style when no reference |
| H Content Rater | Customer's draft | Up to 30 frames, audio measures, transcript | Opus (`studio_analyze`) | scores and fixes; virality and predicted views are **computed in code** (`lib/outlook.ts`) | rater log | Advice only |
| I Editing DNA looks | Off (`EDITING_DNA_LOOK` unset; `video_observations` empty) | Adaptive frames, ffmpeg cuts and dissolves | Sonnet | typography, composition, colour, story | `video_observations` (0 rows) | No |

**Defect, CONFIRMED.** Keyframes are taken about one per second plus one per scene, in time order, up to 40 (`lib/studioClips/facts.ts denseKeyframes`, `MAX_KEYFRAMES = 40`, `KEYFRAME_STEP_SEC = 1.0`). All three callers send `ingest.frames.slice(0, 10)` (`components/studio/useReference.ts:78`, `BriefPanel.tsx:142`, `readReferenceFile.ts:28`). The prompt asks for "beats... covering the whole video... the on-screen text exactly as written in the frames". On a 30 s Reel the model sees about the first 9 s; on a 60 s Reel about the first 14 s. The rest is guessed from cut times and speech.

### Field by field

M = measured by code, I = inferred by a model, R = retrieved from platform data or caption, no = not analysed.

| Field | Breakdown (A) | Trend watch (B) | Niche scan (C) | Discover / Adapt (D, E) |
|---|---|---|---|---|
| Opening hook | I | I | I + R (caption line) | R + code regex |
| Hook duration | M (first cut only) | no | M (first cut) | no |
| Story structure | I (beats, first ~10 s seen) | no (forbidden) | I (format enum) | no |
| Shot sequence | M shot lengths + I | no | no | no |
| Camera angles | I loosely | I loosely | I (`framing`) | no |
| Camera movement | no | I from stills (weak) | no | no |
| Transitions | I (first ~10 s) | I | no | no |
| Editing rhythm / pacing | M (browser cuts, 0.5 to 2 s precision) | I | M (first 30 s) | no |
| Text overlays | I verbatim + style | I (≤3 lines) | I | R caption only |
| Caption placement | I | I | I | no |
| Graphics | I (grid only) | I | no | I cover style |
| Music | M (bpm, drops, beat), not sent to the model | no | no | no |
| Sound effects | no | no | no | no |
| Voiceover | M (transcript) | no | no | no |
| CTA | I | no | I (`cta_kind`) | no |
| Duration | M | no | M | no |
| Visual style | I (text only) | I | I | I |
| Storytelling techniques | I | no | I + hook templates | I from caption |

Real outputs (from the database):
- Trend watch, the only successful watch ever (`reel_watches`, 2026-12-04, Sonnet, $0.0101): `{"format":"Fighter pizza challenge captions","opening":"Glitchy black and white blurred close-up... PICK YOUR FIGHTER","editing":"Glitch and noise transitions at the start, then cuts between two men with bold distressed-box captions...","onScreen":["PICK YOUR FIGHTER","ORDER THEIR PIZZA",...],"people":"on camera"}`
- Niche scan study (`reelstudy:v1`, 2026-12-13): `{"format":"process","hook":"YOUR CLAUDE GETS DUMBER","read":"frames","editing":{"cutsPer10s":0,"durationSec":53.33,"measuredSec":30,"medianShotSec":30},"cta":{"kind":"none"},"textStyle":"white bold condensed caps with orange highlight box..."}`
- Playbook (per brand, `<scope>:playbook:v1`): patterns like `{"key":"visit","label":"come visit or order","reels":4,"accounts":4,"medianMultiplier":1.6,"evidence":[{url, account, views, multiplier, publishedAt}]}`

---

## 6. Quality of what research finds (from production data)

All counts are from read-only queries on 2026-12-20/21. Brand ids are left out.

**Discovered videos (`discovered_content`, 147 rows, 8 owners)** CONFIRMED
- 139 from the YouTube API, 8 from web search. Only **3 are Instagram** and 5 Facebook, all without numbers.
- Age: 8 posted in the last 30 days, 73 at 30 to 90 days, 58 at 90 to 365 days, 8 unknown.
- 2 duplicate links. Last refreshed 2026-12-13.
- Example top results for a restaurant niche: "He Made His Shed London's Top Restaurant" (Zack D. Films, 17.9M views), "Giant Burrito random Bite Challenge #mukbang", "Trying Weird Food Combos". Popular food entertainment, not restaurants marketing themselves.

**Discovered accounts (`discovered_accounts`, 355)** CONFIRMED
- 251 Instagram (all from web search), 101 YouTube, 3 Facebook.
- **Location and category are empty on all 355**, so "near you" cannot be checked from this table.
- Classified 271 "adjacent", 44 local, 33 niche leader, 7 direct.
- The one recorded human check of suggestions (`docs/discover/examples.json`, 2026-11-16): 0 of 8 judged right.

**Proven Reels in brand profiles (13 profiles, 103 Reels)** CONFIRMED
- All distinct; 99 judged on views, 4 on likes and comments; 41 still carry a video link.
- For 32 of 103 (31%) SOCIA recognised no hook structure and no topic; the score rests on the multiplier alone.
- Relevance by brand, judged from titles:
  - Good: a pizza brand in Tennessee gets local pizzerias (Cicis, Five Points Pizza, Emmy Squared); the SOCIA brand gets AI-tool creators; a climbing app gets climbing and workout creators.
  - Poor: one Brentwood brand gets animation and meme pages ("Follow MEMEZAR for more"); one Nashville brand gets Uzbek restaurants in Berlin and Russian-language posts; a food brand's top two are giveaway posts ("DAY 12 OF 12... GIVEAWAY", 1,458x on likes and comments, no views); a musician's top Reels are "comment album and I'll DM you the link" bait.
- Conclusion: relevance is only as good as the account list. When the list is right, results are relevant; when web search or @mentions bring in the wrong accounts, the multiplier happily ranks giveaways and comment bait as "proven".

**Does SOCIA know why a Reel worked?** Partly. It knows *that* a Reel beat its account's usual (good: this is a real per-account baseline). It does not know *why*: the reason is inferred from a cover, 3 early frames and a caption. Comment-bait and giveaways are not filtered out. CONFIRMED

**Transferable techniques adapted to the business?** The playbook keeps only patterns seen on ≥2 Reels from ≥2 accounts and recomputes every number in code (good). Adaptation to the business happens in the plan and cut prompts, by the model, with no check. PARTIAL

**Watching actually happens rarely.**
- Trend watch: 3 attempts ever (2026-12-04): 2 failed "Video frames couldn't be read", 1 succeeded. CONFIRMED
- Study cache: 44 Reels studied, all on 2026-12-13; **30 from the cover only, 14 from frames**. CONFIRMED
- Reference rows (`reference_videos`, 64): 41 "unavailable", 23 "partial"; the typical limitation reads "The video file could not be read... Only the cover image and the caption were read." CONFIRMED
- Playbooks: 15, dated 2026-11-16 to 2026-12-13. **None newer than 12-13** although the refresh is weekly. Cause UNKNOWN (the refresh skips inactive brands and brands whose competitors haven't posted).

**Not enough data to judge:** whether Reels SOCIA recommended led to better posts (no attribution exists); accuracy of the format labels (no labelled set); whether the research account is configured today.

---

## 7. The creative intelligence library

| Store | Holds | Scope | Updated | Dedup / weak findings | Video link kept | Read by production | Status |
|---|---|---|---|---|---|---|---|
| Niche playbook `niche_trends <scope>:playbook:v1` | formats, CTAs, hooks, on-screen text templates, avoid | per brand | each scan, **overwritten**, no history | ≥2 Reels from ≥2 accounts; numbers from code | yes | Content Plan, Studio cut | CONFIRMED, 15 rows |
| Study cache `reelstudy:v1:<url>` | per-Reel study | shared | 60 d reuse | by URL | yes (key) | niche scan only | CONFIRMED, 44 rows |
| `reel_watches` | trend-watch observations | shared | per Reel, 45 d | by short code | short code | Discover cards | CONFIRMED, 3 rows |
| `reel_observations` | views/likes/comments every 6 h | shared | 30 d | per Reel per window | key | Trending momentum | CONFIRMED, 26,311 rows |
| `edit_patterns` | techniques from scans | per brand | replaced each scan | confidence high/medium/low; `results` column never written | yes | only editing-knowledge retrieval | PARTIAL, 21 rows (15 low, 6 medium) |
| `reference_videos` | competitor Reels as references | per brand | replaced each scan | yes | yes | only editing-knowledge retrieval | PARTIAL, 64 rows (12-11, 12-13) |
| `video_observations` | shared per-video looks | shared | | claim before paid call | key | Editing DNA (off) | PARTIAL, 0 rows |
| Editing DNA tables | the brand's own editing | per brand | | | permalink | off | PARTIAL, 7 videos, 1 profile |
| Intel profile `<scope>:intel:v1` | proven Reels, hooks, topics (regex on captions) | per brand | 24 h live / 7 d saved | | yes | Plan, Ask, rater, clipper | CONFIRMED, 30 rows |
| `brand_detail` (jsonb) | Discover memory, adaptations, video style, creative choices, Manager likes | per brand | various | | some | various | CONFIRMED |
| `studio_lessons` | what the customer said about a cut | per brand | 120 d | | no | next cut | CONFIRMED, 6 rows |
| 12-13 Reel study (`docs/video-editing/reel-research-2026-12-13`) | 94 Reels by hand, no audio | everyone | never (static) | | yes (in docs) | hand-coded into `lib/editingCraft/kinds.ts`, read by every cut (`STUDIO_CRAFT=1`) | CONFIRMED, static |
| `lib/knowledge/` (18 chapters) | hooks, retention, storytelling | | | | | untracked in the main checkout, not in production | PLANNED |

Does SOCIA learn from research or search and forget? **It remembers per brand for a week, then overwrites.** The study cache and trend watches are shared and kept, but nothing aggregates them across brands into an industry library. The only lasting industry knowledge is the static 94-Reel study, which needs a code change to grow.

**Contradiction found.** The log says editing knowledge is "on for no accounts", but `editing_knowledge_accounts` lists **18 owners**, added 2026-12-11 with the note "all owners 2026-12-10", and `reference_videos` rows were written on 12-11 and 12-13, which the code does only when the switch is on for that owner. So editing knowledge was on in production for at least those days. Whether `EDITING_KNOWLEDGE` is set today: UNKNOWN. Noah should check the Vercel setting.

---

## 8. Customer-specific learning

| Signal | Computed | Consumed | Status |
|---|---|---|---|
| Business category, location, audience | `profiles.niche`, `brand_detail` | discovery prompt, account ranking (`lib/intel/rank.ts`), niche judges | CONFIRMED; location only as text match |
| Competitors | `tracked_competitors` + auto-pick | scan reads them first | CONFIRMED |
| Own post performance vs own median | `lib/postResults.ts` (≥5 posts) | next plan (`lib/planOutcomes.ts`), cut prompt (`studioLearnedLine`) | CONFIRMED |
| Experiments | `lib/experiments.ts`, `growth_experiments` (20 rows since 12-20) | plan, Manager | CONFIRMED, no results yet |
| Own hooks/topics vs niche | `lib/intel/angles.ts`, `lib/intel/opportunities.ts` | Dashboard; plan "opportunities" | CONFIRMED, caption level |
| Feedback on cuts | `studio_lessons` | next cut | CONFIRMED |
| Approvals / rejections | `post_approvals` | nothing learns from them | CONFIRMED gap |
| Rater outcomes | `brand_detail.rater` | next rater call | CONFIRMED |

**Can it tell the three kinds of "popular" apart?**
- **(a) Popular in general:** yes, by raw thresholds (15,000 views for Trending, 100,000 when there is no baseline) and the static study. CONFIRMED
- **(b) Popular in an industry:** yes, and this is the strongest part: each Reel against its own creator's median, patterns needing ≥2 accounts. Only as good as the account list. CONFIRMED
- **(c) Works for this customer:** only at the level of whole posts and plans. Nothing joins "this customer used niche pattern X" to "it did Y×". `edit_patterns.results` is never written. The plan model sees niche patterns and own results as separate blocks and has to connect them itself. PARTIAL

---

## 9. Platform and data limits

| Platform | What the official API allows | What SOCIA needs and can't get |
|---|---|---|
| Instagram | Business Discovery: last posts of a named Business/Creator account; likes, comments, views sometimes, caption, date, video link | Topic, hashtag, place search (needs Public Content Access / App Review); shares, saves, reach, retention; audio; personal accounts |
| TikTok | Own account videos (Display API); oEmbed for a link | Any search, other accounts, files, numbers (Research API is for academics; Creative Center has no API) |
| YouTube | Search, channels, numbers | Video file, transcripts of others' videos (captions API needs owner auth) |
| Facebook | Own Page | Other Pages' videos (Page Public Content Access) |
| Meta Ad Library | Has an official API (ads_archive) | Not used; would need its own access |
| Web search | Anthropic tool, results are pages not numbers | Reliable account lists |

Public visibility is not API access. Every gap above is a platform permission, not a missing line of code, except the Ad Library and trending audio, which have APIs SOCIA does not call.

---

## 10. Gaps, by priority

### P0: research is unreliable today

1. **The reference breakdown sees only the first ~10 seconds.** Matters: it is the one reader that shapes the video. Reuse: `denseKeyframes` already spreads frames; `REF_MAX_FRAMES` is 10. Build: send 10 frames spread across the whole video (or raise the cap and measure cost), and send the measured music the browser already has.
2. **Wrong accounts in, wrong Reels out.** Matters: every Reel comes from the account list; web-search suggestions scored 0 of 8 in the one check; giveaways and comment bait rank as "proven". Reuse: `nicheCheck`, `discoverRules.ts`, Noah's verdicts in `docs/discover/examples.json`. Build: measure the account list against a labelled set per niche; filter giveaway and comment-bait Reels before ranking; keep `location`/`category`, which are empty on every row today.
3. **Most "watching" doesn't watch.** 30 of 44 studies were cover-only; 41 of 64 references "unavailable"; 2 of 3 watches failed. Reuse: `frames.ts`, `readableVideo`. Build: record why frames fail (expired link, withheld for music, timeout) and re-read before the link expires.
4. **Questions don't reach research.** The Manager never researches; Ask searches YouTube and ignores the playbook and studies SOCIA already paid for. Reuse: `intelFor`, `playbookTextFor`, `reel_watches`. Build: route "find Reels / ideas" to research, and have Ask answer from the brand's studied Reels first, YouTube second.
5. **Know what is switched on.** `EDITING_KNOWLEDGE` (data says it was on 12-11 to 12-13), the research account, the YouTube key, trend-watch auto, and why no playbook is newer than 12-13.

### P1: useful creative intelligence

6. **One record per public Reel.** Five stores analyse the same Reel separately (study cache by URL, `reel_watches` by short code, `video_observations`, per-brand breakdowns, cover styles) with three unrelated format vocabularies. Reuse: `video_observations` (shared key `ig:<code>`, claim-before-pay) and `REEL_FORMATS`. Build: one key, one vocabulary, every reader checks it first.
7. **Join results to patterns.** Reuse: `postResults`, `planOutcomes`, `growthEngine`, the empty `edit_patterns.results` column, plan `reference` ids. Build: when a post used pattern X or reference R, write its result back, per customer. This is what makes (c) possible.
8. **Keep playbook history** instead of overwriting, so a pattern's rise and fall is visible.
9. **Plan references reach the editor.** `lib/planEditorBrief.ts` passes hook, beats, CTA and editing text only; the plan post's reference Reel does not reach the cut.
10. **Learn from approvals and rejections** (`post_approvals` has no reader).

### P2: competitive advantage

11. **An industry library across brands** built from the shared per-Reel records (public content only), with a minimum of accounts per pattern, instead of a static file.
12. **Hearing reference audio** where SOCIA has the file (the editor already transcribes and measures music).
13. **New sources only after the above**: Meta Ad Library API, Instagram trending audio (`lib/igAudio.ts` exists), and Public Content Access through App Review. Each is an access decision for Noah, not code.

---

## 11. Cost

**Recorded spend** (`cost_ledger`, which starts 2026-12-07; all research in this period ≈ **$6.08 of $30.37** total AI spend):

| Feature | Model | Calls | Spend | Per call |
|---|---|---|---|---|
| competitor_research (web search discovery) | Opus 5.5 | 4 | $2.10 | $0.52 |
| competitor_research | Sonnet 5.5 | 2 | $0.03 | $0.02 |
| discover_styles (cover judges) | Sonnet | 29 | $1.57 | $0.054 |
| niche_scan (study + templates) | Sonnet / Opus | 44 / 4 | $1.14 / $0.12 | $0.026 |
| studio_analyze (Content Rater) | Opus | 3 | $0.95 | $0.32 |
| autopilot_discover | Sonnet | 4 | $0.37 | $0.09 |
| video_style | Sonnet | 6 | $0.30 | $0.05 |
| video_workspace_research | Opus / Sonnet | 2 / 8 | $0.22 / $0.11 | |
| trend_niche, trend_terms | Sonnet | 8 / 2 | $0.10 / $0.01 | |
| trend watch (`reel_watches.cost_micros`) | Sonnet | 1 | $0.01 | $0.01 |

**Estimates from code** (labelled estimates, not measured):
- Full niche scan: 1 discovery run (Opus, up to 15 web searches at $0.01 each), 1 niche check, ~12 study calls, 1 Opus template call. Estimate $0.30 to $1.50; the ledger suggests the discovery run alone is about $0.52. Free to the customer, counts toward the plan's monthly AI ceiling; the manual and onboarding scans skip the ceiling check.
- Ask research: about $0.035 average, up to ~$0.48.
- Help me make a video: about $0.15, up to ~$0.40, against 8 credits.
- Reference breakdown: about $0.02 to $0.07 plus transcription.
- Image cost: frames at 480 px are about 300 to 600 tokens each on Claude.

**Caching that exists:** Business Discovery 6 h; study cache 60 d shared; watches shared; playbook 7 d; profile 24 h; breakdowns 30 d per brand; YouTube 6 h in one server's memory.

**Waste and cheaper options:**
- Same public Reel analysed by up to five readers (section 7).
- The web-search discovery run is the single most expensive research call ($0.52 on Opus, high effort); the registry already lists Sonnet for the search turns as a candidate.
- `edit_patterns` and `reference_videos` are written on every scan but read only behind editing knowledge.
- Background study and watch calls could use the Batch API (half price; nobody waits for them).
- Brand-independent Discover verdicts are repeated per brand.

---

## 12. Duplicated systems (to merge, not rebuild)

- Per-Reel analysis: niche scan study, trend watch, Editing DNA looks, reference breakdown, cover styles.
- Format vocabularies: `REEL_FORMATS` (14), trend-watch free text, Ask `CREATIVE_STYLES` (9), Discover `STYLES`, `IDEA_STYLES`, `EDIT_STYLES`, `HOUSE_GENRES`, editing-knowledge `FORMATS`, editing-craft kinds, intel `VisualFormat`, `nicheFormats`, hook/topic regex tags.
- "What works in the niche": playbook, intel profile proven Reels, `nicheFormats`, Trending judgments, Discover memory, `insights`.
- Two YouTube search stacks: `lib/research/gather.ts` and `lib/discoveryRun.ts`.
- "Playbook" means three things: the niche playbook, the 2026-11-10 editing playbook (static rules), and the uncommitted `lib/knowledge/`.

---

## Key files

Discovery: `lib/discoveryRun.ts`, `lib/igBusinessDiscovery.ts`, `lib/igCompetitorData.ts`, `lib/igResearch.ts`, `lib/youtube.ts`, `lib/competitorAutoPick.ts`, `lib/discoverTrending.ts`, `lib/trendNiche.ts`, `lib/trendSignals.ts`.
Analysis: `lib/nicheScan/{run,study,frames,editing,playbook,studyCache}.ts`, `lib/trendWatch.ts`, `lib/trendWatchServer.ts`, `lib/studioClips/analysis.ts breakDownReference`, `lib/studioClips/facts.ts denseKeyframes`, `components/studio/useReference.ts`, `lib/discoverStyleLoad.ts`, `lib/discoverAdaptServer.ts`, `lib/videoStyleLoad.ts`, `lib/editingDna/*`, `lib/videoObservations/*`.
Requests: `app/api/ask/route.ts`, `lib/research/*`, `lib/assistant/brief.ts`, `app/api/manager/ask/route.ts`, `lib/videoWorkspaceServer.ts`.
Into content: `lib/planEvidence.ts`, `lib/prompt.ts`, `lib/planEditorBrief.ts`, `lib/studioClips/server.ts accountContext`, `lib/editingCraft/kinds.ts`, `lib/editingKnowledge/flag.ts`.
Tables: `discovered_accounts`, `discovered_content`, `discovery_runs`, `tracked_competitors`, `competitor_dismissals`, `ig_competitor_snapshots`, `competitor_snapshots`, `niche_trends`, `reel_observations`, `reel_watches`, `trend_discovery`, `reference_videos`, `edit_patterns`, `video_observations`, `editing_dna_*`, `editing_knowledge_accounts`, `intelligence_jobs`, `insights`, `studio_lessons`, `cost_ledger`.
Task registry: `lib/ai/tasks.ts` (`competitor_search`, `niche_check`, `niche_scan_study`, `niche_scan_templates`, `trend_watch`, `trend_terms`, `trend_niche`, `discover_styles`, `discover_fit`, `discover_reels`, `discover_adapt`, `ask_intent`, `video_workspace_research`, `reference_breakdown`, `video_style`, `brand_reel_read`).
