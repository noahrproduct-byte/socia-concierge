# Growth engine (2026-12-18)

Noah's brief: SOCIA's job isn't only to manage social media, it is to grow it. It analyses, proposes a test, makes the
versions, publishes with permission, measures, learns, and uses what it learned. It lives inside SOCIA Manager, not in
a new dashboard.

The loop is: analyse, find, hypothesise, create, test, measure, learn, improve, repeat. Most of its parts already
exist. This plan joins them and adds the four that are missing.

## 1. What exists and what is missing

| Area | Exists today | Missing for this brief |
|---|---|---|
| Autopilot (`lib/autopilot`) | Off, Suggest and Auto create; weekly and monthly credit limits; drafts only, never publishes; learns from three results or more, platforms kept apart | Making versions for an experiment; experiment limits |
| Publishing (`lib/publishing`) | Instagram, Facebook, YouTube and TikTok, with a capability list per platform and checks before posting | A link from a post to the experiment version it carries |
| Instagram permissions | Publishing, comments and insights, checked when an account connects | Nothing |
| Trial Reels (`lib/igPublish.ts`) | Publishes real Trial Reels. Never falls back to a normal post. A real one went out on 2026-10-17 | Reading how a trial did apart from normal Reels |
| TikTok | Direct posting since 2026-11-26; totals per video | No watch time or retention exists in the API SOCIA uses |
| YouTube | Publishing; analytics with watch time and average percentage viewed | Retention per video isn't read yet |
| Analytics | Every post against the account's own median (`lib/postResults.ts`); one reading a day of each Reel for 30 days (`reel_history`) | Until stage 1, nothing read `reel_history`. Average watch time and skip rate aren't requested |
| Content generation | Plans, ideas, scripts and captions, all reading what the brand knows | Versions that differ in exactly one thing |
| Editing intelligence | The story editor, music, captions, and SOCIA's check of its own videos | Nothing new: versions go through the same editor and the same check |
| SOCIA Manager (`lib/manager`) | Conversation, briefing, results, memory, changes with undo | Growth and experiments (stage 1 adds the reading) |
| Memory | Strategy experiments with ids, verdicts on them (`lib/experiments.ts`), the finding store (`lib/intel`), remembered preferences | A record of each version, and a history that outlives the last plans |
| Credits | One monthly balance, a price per action, the cost ledger | A budget for experiments inside that balance |

**The one real gap in the method:** a plan's test posts carry the experiment's id, but not which option they test.
"Question hook against bold claim" is judged today as "these posts against the usual", which can't say which of the two
did better. Stage 2 fixes that first.

## 2. Platform capability matrix

"Used for real" means SOCIA has done it on a live account. "Documented" means the platform's own page says so, read on
2026-12-18 (as a model's summary of the page), and SOCIA hasn't tried it. "Not found" means it isn't on the pages we
could read, which is not proof that it doesn't exist.

| | Instagram | Facebook | YouTube | TikTok |
|---|---|---|---|---|
| Publish through SOCIA | Used for real | Built | Built | Used for real |
| An official test post | **Trial Reel: used for real.** Shown to people who don't follow the account first | Not found | "Test and compare" is for titles and thumbnails, in YouTube Studio on a computer only, not for Shorts. No API found | Not found for normal posts |
| Who may use it | Not in the developer pages. Instagram's answer when publishing is the check | | | |
| Ending the trial | At publishing, choose "by hand in the Instagram app" or "by itself if it does well". No API to end one or read its status was found | | | |
| Numbers per post | Views, reach, likes, comments, saves, shares: used. Average watch time and 3-second skip rate: documented, not requested yet (skip rate is marked in development) | Reactions, comments, shares: used. Plays, replays, average watch time and a retention graph for Reels: documented, not requested | Views and comments: used. Watch time and average percentage viewed: used in Analytics. Retention curve: documented, not requested | Views, likes, comments, shares. Nothing on watch time, saves or reach |
| Follows or profile visits from one Reel | Not available for Reels | Followers gained per video: documented | Subscribers gained per video: documented, used in Analytics | Not available |
| Delay | Up to 48 hours | Not stated | 48 to 72 hours | Not stated |
| Publishing limit | 100 posts in 24 hours (one page says 50 for carousels) | 30 in 24 hours | 100 uploads a day for the whole SOCIA project | About 15 a day for each creator, shared with other apps |
| Publishing without asking each time | Not forbidden on the pages read. High-frequency and repetitive posting is | Same rules as Instagram | **Needs the person's specific, express consent** | **Needs express consent before each video is sent**, with a preview and their own privacy choice |
| Near-identical videos | Only the original is recommended. Repeated unoriginal posts can stop an account being recommended | Same | Repetitive, mass-produced videos can't earn money | Reused material isn't eligible for For You |

Couldn't be read: the Instagram Help Centre page on Trial Reels (who is eligible), TikTok's support pages, TikTok's
Business API, and whether a trial counts toward the 100-post limit.

### What follows from the matrix

1. **Instagram is the only platform with a real test post.** Trial Reels are used there and named as such.
2. **Everywhere else, a test is a normal public post, and SOCIA says so.** The best supported method: post the versions
   on different days at a similar time, and compare each at the same age with the account's usual.
3. **Posting without asking each time can only ever be for Instagram and Facebook.** On TikTok and YouTube the person
   approves every post, at every autonomy level.
4. **Versions must really differ.** The same video with another first line is the near-duplicate that platforms stop
   recommending. A version gets its own opening shot and its own cut.

## 3. How a test is judged

**From stage 1, with what SOCIA already stores:**

- **One platform at a time.** A test is read on the platform where most of its posts have a result. Platforms are never
  mixed, and a post that went out on several isn't judged by whichever did best.
- **Own usual.** Every result is a multiple of the account's own median on that platform. Collab posts are another
  account's and Trial Reels have another audience, so neither is part of the usual, and a Trial Reel isn't compared
  with it.
- **Named numbers.** Interactions on Instagram and Facebook, views on YouTube and TikTok. Where the test was meant to
  be judged by something else, such as visits, the screen shows both.
- **Low numbers wait.** Results are today's totals, so a newer post is at a disadvantage. "Didn't work" needs three posts
  at least two weeks old. Until then it is "below your usual so far". The rule sits in `lib/experiments.ts`, so the
  Strategy page, reports, the plan writer and the Manager all give the same answer.
- **Growth lines** need five posts in each period, a move of a fifth, and a difference wider than the posts' own spread
  (a rank test at one in twenty). Under ten posts the line says the sample is small. Reels are compared a week after
  posting where the daily readings exist; only then can SOCIA call a fall.
- **Standings:** collecting results; below your usual so far; promising, still early (fewer than six posts); confirmed
  so far (six or more); worked before, not lately; no clear answer; didn't work; ended early.

**Added by stage 2, for an experiment with versions (`lib/experimentVersions.ts`):**

- **One question, one difference.** Two or three versions that differ in one thing (hook, topic, format, length or
  story), and a sentence on what stays the same. Versions can't be changed once the experiment exists, because posts
  already out were made as one of them. An experiment without versions is still compared with the account's usual.
- **Version against version.** No verdict before **four** posts of each. The plan first said three; a simulation showed
  that with three, and the rank test used for growth lines, two identical versions look like a winner in about one test
  in five by the time eight of each are out. With four and a stricter rank test it is under one in ten.
- **What "ahead" takes.** A typical post at least a fifth higher, and a difference wider than the posts' own spread.
  Promising until six of each, then confirmed so far. Without that: too close to call, and after eight of each, use
  whichever is easier to make.
- **Same age.** Each post by its number a week after it went out (day 6 to 8.5): for Reels from `reel_history`, for
  everything else from the new table, so other formats and platforms have no version result until its SQL has run.
- **Only whole numbers, dated when they were read.** A day Instagram left out saves or shares is no reading, and posts
  kept from an earlier sync never pass for today's.
- **Trials with trials.** Trial Reels compared only with other Trial Reels, and one platform at a time.
- **Honest about cause.** Other things change in the same weeks, so the words are "a hint, not proof".

Still to come: the same question answered twice before a result counts as settled (stage 6).

## 4. What the data model adds (`supabase/growth-experiments.sql`, run 2026-12-20)

There is one idea of an experiment, not two. The strategy's experiment keeps its id, holds its versions, and stays the
place the customer edits; a plan post carries the experiment's id and the version's letter. Two tables hold what those
can't. The daily refresh (`lib/intel/runIntel.ts`) fills them, with no new job and no AI call:

- `growth_experiments`: brand, the strategy experiment's id, platform, objective, the one variable, what stays the
  same, versions (a short label, what it does, why it might work), planned posts for each version, status, the
  approved credit limit, credits used, the result, and the experiment it came from. The credit and "came from" columns
  stay empty until stages 3 and 6.
- `growth_experiment_posts`: experiment, version, the share or draft that carries it, the platform's post id, whether it
  was a Trial Reel, and its numbers at day 1, 3, 7 and 14. Deleted before that account's connection
  when it is disconnected, or when Meta asks; if that fails, the disconnect stops and says so, and Meta's request is
  recorded as incomplete.

Both follow `supabase/autopilot.sql`: the owner can read, only the server writes, workspace guard, safe to run twice.
Closed experiments stay, so a question isn't asked again without a reason.

Four kinds of knowledge stay apart everywhere, in the data and in the words: what a platform says about itself, what
this account's posts did, what was seen on other accounts, and what is only a guess.

## 5. Autonomy

| Level | What SOCIA does | What the person does |
|---|---|---|
| Suggest | Proposes tests and says why | Decides, makes and posts |
| Help me test | Makes the versions as drafts | Approves each post before it goes out |
| Run tests for me | Makes and schedules tests inside the limits, on Instagram and Facebook | Agrees once to the platforms, content types, posts a week, credits a month and Trial Reels or normal posts; can pause at any time |

"Run tests for me" is off until the person turns it on, and the screen that turns it on lists each limit. Pause stops
anything not yet posted. It stops by itself when the credit limit is reached, a post fails twice, or a version falls
well below the usual. It never buys followers, fakes engagement, repeats a near-identical video, or posts anything the
settings don't cover.

Settings extend Autopilot's row for the brand. Not a second settings page.

## 6. Cost

- Analysis, comparison, verdicts and "what to test next" are arithmetic over saved data. **No AI cost.**
- Versions are the cost: an animated video costs SOCIA about $0.26 and an edit of the customer's own clips about $0.02,
  plus writing (estimates in `lib/credits/config.ts`). Clips are only read once.
- A test shows its price in credits before it starts and reserves nothing without approval. Its limit sits inside the
  plan's monthly credits.
- One running test at a time on each platform, two for a brand.
- Readings at day 1, 3, 7 and 14 use the daily job that already runs. No new recurring AI cost.

## 7. Stages

- [x] **1. Growth data and account intelligence.** `lib/growthEngine`: whether the account is growing by the numbers
      that fit its goal, where each experiment stands, what is worth testing next. In SOCIA Manager as "Are we growing?"
      in Results and an Experiments view, and in the conversation. No SQL, no AI call of its own, nothing published.
- [x] **2. Experiment design and tracking.** The two tables; every test post knows its version; versions compared with
      each other at the same age. Tested on made-up data and on past posts before any new post. Merged and the SQL run
      2026-12-20.
- [x] **3. Creative versions.** Merged 2026-12-21 (PR #642, 10a752e2); first real AI run still needs Noah's word. One concept into two or three versions that differ in one thing, through the existing
      writer and editor. A check refuses near-identical versions. Costs AI credits. Built for filmed posts (section 7a)
      on branch growth-engine-stage-3, not merged: it has not passed independent review yet. No real AI run yet, which
      needs Noah's word.
- [x] **4. Test publishing.** Steps 1 to 3 merged 2026-12-21 (PR #649, d5cb3b5b); signed-in browser check of the composer line and the first real test post still need Noah. Trial Reels on Instagram; normal posts, labelled as normal, elsewhere. First real test on a
      test account, with Noah's word for each post.
- [ ] **5. Collection and comparison.** (Readings at day 1, 3, 7 and 14 came with stage 2.) Instagram's average watch time and skip rate
      requested and checked on a real account; trials kept apart.
- [x] **6. Lasting learning.** (sections 7d and 7e) Closed experiments feed the finding store, plans, ideas and Autopilot. A result that
      stops holding is marked and tested again.
- [ ] **7. Autonomy and controls.** The three levels, the limits, pause, notices.
- [ ] **8. In SOCIA Manager.** Start, approve, pause and change a test from the conversation.

Each stage ships on its own and is tested before the next one starts.

### 7a. How stage 3 works (`lib/planVersions.ts`, `app/api/plan/versions/route.ts`)

- **Where.** A planned post's More menu in the Planner, "Make versions to test", when a running experiment has versions.
  The post stays as it is and is one of the versions; SOCIA writes the others.
- **One difference, by construction.** The code, not the AI, puts back what the test doesn't vary, and a shot that is
  kept is the original's word for word, as long as it was, with the footage already chosen for it.
  - *Hook:* only the new opening is the AI's. Every later shot is the original's.
  - *Length:* one new opening shot with the original's first words, then the original's shots in their order: fewer of
    them and nothing new, or all of them, in order, and more. Leaving shots out and adding others, or changing their
    order, is refused as two changes. When the versions' names say how long they are ("Under 20 seconds", "Over a
    minute", "Long"), a version that comes out the other way round is refused too. Only the name is read for this:
    what a version does may describe one shot. A name that says neither ("Full walkthrough") isn't checked.
  - *Story:* one new opening shot that stands for one of the original's, then all the others in another order.
  - *Format:* shot for shot the original's words and times, with new pictures.
  - *Topic:* a new hook, idea and shots, about as long.
- **What still differs.** Every version opens on a picture of its own, because a repeat of the same opening is what
  platforms stop recommending (section 2). So a length or story test also changes the first picture. The filming and
  editing notes are written anew, and shown before accepting.
- **What is refused.** Two versions that open on the same shot; a hook test with nearly the same opening words (in the
  hook or said in the first shot), or an
  opening well short of a quarter of the video (ten seconds at most); lengths too close in a length test, or too far
  apart in any other; a story told in the same order; a format or topic test that is nearly the same video. The
  comparison is of written words and shots: it can't tell whether the new shots are about the right thing, or whether
  the filmed result looks alike. That is for the person to check. A refusal names the version and what to change (for
  example the number of shots a format test needs), and the second try is given that reason. The AI is told how long
  each piece of text may be, and text over a limit is cut the same way each time it is read.
- **Cost.** One price however many versions, 8 credits, shown on the button. A set that is refused is written once more
  for the same price. If that fails too, or SOCIA's own time limit is reached, the credits go back. What was charged is
  added to the experiment's `credits_used`. `credit_limit` stays empty until stage 7, when something can spend without
  being asked each time.
- **Saving.** The server adds accepted versions to the plan as it is stored at that moment, so a change made elsewhere
  while the dialog was open stays. It reads the plan again just before writing, and if another save landed in between
  it adds the versions to that one instead, holding it to the same checks. Accepting twice adds them once. The Planner then adds only the post's test
  mark and its versions to what it shows, so a change not saved yet stays on screen. A whole-plan save from a page with
  an older copy (another tab, a teammate, an upload finishing) keeps the versions and the post's test mark. The Planner
  can't remove a post, so a version missing from such a save was never taken out on purpose. What remains is the moment
  between that second read and the write, one trip to the database, which every plan save shares.
- **Footage.** A version shares the original's footage, so its kept shots are filmed once. Matching footage by what is
  in it never moves a clip that another version already put on its own shot.
- **Where it can't start.** A post that is already out, whoever published it, checked both when writing and when
  adding. A plan without a free weekday for each version: the Calendar matches posts to the plan by day, and a skipped
  post still holds its day, as does a filmed post already on the Calendar for that plan (an animated one is matched by
  its own name and leaves the day free). A day already over doesn't count either: it is offered until half a day after
  it starts, in the week the plan is for, both read on the person's own clock: the browser sends its time zone and the
  server works the dates out in it, as the Planner and Calendar show them (a plan made Wednesday evening in Chicago is
  that week's, even though it is Thursday in UTC). Without a usable zone the server falls back to its own clock. The
  server checks all of this before anything is charged and again when adding, and the dialog offers only the days the
  server found. A day ends 12 real hours after its midnight, as the Planner's "Already posted" does, so on the days
  the clocks change the two agree; where the clocks skip midnight itself (Havana, Santiago, the Azores), the day starts
  when the browser says it does, just after the gap. A chosen day that has since gone by is refused as over, not as taken. So a plan with a filmed post every day has no room.
- **Nothing happens by itself.** The versions are a proposal until the person adds them, each on a free day of its own
  (the Calendar matches posts to the plan by day). They are then filmed, edited and posted like any other post.
- **Not covered yet.** Animated videos: SOCIA redraws each one from scratch, so it can't hold the rest still. Editing
  style, sound and calls to action aren't things an experiment can vary yet (`EXPERIMENT_DIMENSIONS`).

### 7b. Stage 4: posting the tests (planned 2026-12-20, steps 1 to 3 built 2026-12-21 on `growth-engine-stage-4`)

Builds on stage 3 (PR #642), on branch `growth-engine-stage-4`. Nothing here posts by itself; a person schedules each
post as today, and the first real test still needs Noah's word for each post (section 8, item 2).

1. **The composer knows a test post.** When the composer opens a plan post that carries a test mark or is a version
   (`useComposer` already reads the plan day; `lib/planPosted.ts` links posts to plan items), it reads the test and
   the version from the plan. Pure helper `testForComposer(plan, planDay)` in `lib/planVersions.ts`, with tests.
2. **Instagram: Trial Reel by default for a version.** For an Instagram Reel destination, the existing Trial Reel
   switch (`components/composer/settings/InstagramSettingsForm.tsx`, `settings.trial`) starts on for a version and
   says why in one line ("Tests go to non-followers first, so your followers don't see two versions"). The person can
   turn it off. The original post is left as it is. Uses the documented `trial_params` path already in
   `lib/publishing/adapters/instagram.ts`; nothing new is sent to Instagram.
3. **Elsewhere: a normal post, said plainly.** For Facebook, YouTube and TikTok destinations the composer shows one
   line: "This test goes out as a normal post. Your followers may see more than one version." No switch, no fake
   trial.
4. **The scheduled post keeps its version.** Saving stamps the test and version on the post the same way stage 2
   reads them (`lib/experimentVersions.ts` reads `test.version`), so results are counted per version. Check that
   the posts route keeps it on edit, and that a Trial Reel is counted apart from normal posts (stage 5 needs this).
   Built so far: steps 1 to 3 (`testForComposer`, `testLines` in `lib/planVersions.ts`; the create page reads the
   owner's plan by id and day; `useComposer` seeds `trial: { share: "manual" }` on Instagram destinations for a
   version; the lines show under "Post to"). Step 4: stage 2 already finds a post's version through its plan day, so
   no new stamp is written; keeping Trial Reels apart from normal posts is left to stage 5.
5. **Tests:** pure tests for steps 1 and 4, a route test that a saved version keeps its mark, and the lab page for
   the composer line at desktop and phone, light and dark.

Decision taken without Noah (overnight rules, safest option): Trial Reel is the default for versions only, never for
the original post, and it can be turned off. Autonomy levels by plan wait for stage 7; the plan's suggestion stands
(Suggest wherever Manager is, "Help me test" from Growth, "Run tests for me" on Pro and up).

### 7c. Stage 5: collection and comparison (planned 2026-12-21, built 2026-12-21 on `growth-engine-stage-5`)

Built: steps 1, 3, 4 and 5 below. `reelOnlyMetrics` (lib/instagramSync.ts) asks Reels only for watch time and skip
rate; skip rate is asked by default because the real-account check passed, and `IG_SKIP_RATE=0` turns it off (decision
taken without Noah, the plan said off by default before the check). `reelDayRows` keeps both; `recordReelHistory`
and the experiments reader (`reelWeeks`) fall back to the old columns until `supabase/reel-watch-time.sql` has run
(owed by Noah). `evaluateVersions` returns `watchMs`/`skipRate` per version and `alsoRead` adds one sentence after the
call, only when every counted post of every version has the number. The verdict is unchanged.

Checked on main 2026-12-21, already true, nothing to build:
- Trial Reels are kept apart. `evaluateVersions` (`lib/experimentVersions.ts`) compares versions only inside one pool:
  one platform, and Trial Reels only with Trial Reels; collab posts never count. The loader
  (`lib/experimentsLoad.ts`) reads SOCIA's own Trial Reel record (`trialReelsByMedia`, from the Instagram
  destination's `settings.trial`, which the stage 4 composer sets) in strict mode, so an unreadable record fails the
  read instead of counting a Trial Reel as a normal post. "Your usual" leaves trials out too (`lib/postResults.ts`).
- Limit noted: `trialReelsByMedia` looks at the first 300 media ids. Experiments are far below that; raise or page it
  if one account ever has more test posts than that.
- Known gap: a Trial Reel the person later shares to followers in the Instagram app still reads as a trial (SOCIA
  cannot see that). Said in the UI already ("Only SOCIA's own record").

To build:
1. **Request watch time for Reels only.** In `lib/instagramSync.ts`, for media with `media_product_type` REELS, add
   `ig_reels_avg_watch_time` (documented) to the per-post insights call; the post list now asks for
   `media_product_type`, without which no post reads as a Reel (review 1 found it missing). `fetchInsights` already drops a metric
   Instagram rejects and keeps the rest, so a refusal costs one retry and nothing else. Skip rate
   (`reels_skip_rate`) is marked in development in Meta's docs: it has its own switch, on by default since a real
   account returned it (step 2), `IG_SKIP_RATE=0` turns it off. A refusal naming no metric drops the last asked, one
   per try, so the Reel-only numbers go first and the usual five are kept as before. Absent means unknown, never zero.
2. **Check on a real account before relying on it.** One read-only sync of Noah's own test account
   (@salvoshermitage) with the new metric, logging only which metric names came back and whether values are numbers.
   Needs Noah's word: it uses a stored token on production data, even though it reads only.
   **Done 2026-12-21 on Noah's word** (GET only, nothing written), after Noah reconnected the account (the old tokens
   had been invalidated by Meta; the cached profile was last read 2026-12-14). On 4 Reels from 2026-12-03 to 12-17:
   `ig_reels_avg_watch_time` came back a number in milliseconds (4,817 to 9,741), `reels_skip_rate` a percentage
   (32.4 to 56.1) and `ig_reels_video_view_total_time` milliseconds. On a feed post all three are refused with
   "does not support ... for this media product type", so ask only for Reels. Skip rate works here but Meta still
   marks it in development: keep it behind its own switch, and show it only when it came back.
3. **Keep it per day.** `reel_history` has no column for it: `supabase/reel-watch-time.sql` adds
   `avg_watch_time_ms` (nullable). Noah runs it; the writer (`lib/reelHistory.ts`) tolerates the column missing, as it
   tolerates the table missing today.
4. **Compare by it as a second number, never instead of the main one.** `evaluateVersions` keeps its verdict on
   interactions or views; watch time is shown beside each version ("held people 6.1 s on average") only when every
   version in the pool has it at the same age. Its own verdict would need its own thresholds and simulation, as the
   4-posts rule did (section 3), so that waits.
5. **Tests:** the insights request for Reels and not for photos; a rejected metric keeps the others; the row writer
   with and without the column; the comparison hiding watch time when one version lacks it.

### 7d. Stage 6: lasting learning (first slice built 2026-12-22 on `growth-engine-stage-6`)

What existed: experiments the strategy holds are read live from recent plans and already reach the plan writer, Ask
SOCIA and the finding store (`experimentsEvidence`, `experimentInsights`). Once the strategy drops one, or its plans
roll off, that lesson was lost, though `growth_experiments` keeps its question, versions, status and verdict.

Built (`lib/growthEngine/lessons.ts`, `loadLessons` in `lib/growthEngine/store.ts`):
1. **Lessons from ended experiments.** Rows with a kept verdict that are not running (an experiment the strategy still
   lists as done or stopped counts, so it survives its plans rolling off), one plain line each from the stored verdict
   only (no second rule), with its caveats ("a small sample", "a hint, not proof") and a next step by verdict
   (`lessonAction`): what wasn't supported is never "use it". Writers get the newest 8; the finding store keeps all.
2. **Into the writers.** `Evidence.lessonsBlock` goes to the plan writer (manual and the weekly job Autopilot uses) and
   the idea writer; Ask SOCIA gets it on the plan, Home and global pages. Prompts: build on what worked, don't repeat
   what wasn't supported.
3. **Into the finding store.** Producer `experiment_lessons`, fingerprint `lesson:<id>:<verdict>[:recheck]`, stored in
   the daily intel run only when the strategy was read, and never on a failed read (null), so kept lessons are not
   marked as no longer showing.
4. **Stops holding, tested again.** A lesson that faded, or ended over 90 days ago, is marked "Worth testing again" and
   points to starting it again as a new experiment in the strategy: only the strategy's experiments are measured, so
   the writers are told never to plan a post as a test of a lesson (review 1: such posts would never be judged).
5. **Members.** Read with the service role for the owner and workspace the server resolved, as hand-outs are, since a
   Member's own client cannot see the owner's rows.

Lessons are read for the brand's own workspace (brandWorkspaceId, or lessonsWorkspaceId from the idea writer), never
the competitor scope. Any failed read, a missing table or schema-cache error included, is null and stores nothing.

6. **Autopilot's discovery** (built 2026-12-22, `growth-engine-stage-6b`): the newest 4 lessons join its `learned`
   input (`lessonsForAutopilot`), as leads from small tests, never a reason to propose a video as a test.

7. **Manager's Experiments view** (built 2026-12-23, `manager-lessons`): `testsView` takes the lessons. A finished test is
   shown by its lesson, with its posts and numbers while their plans can still be read, so the page never advises what
   the regular posts since have answered; one the strategy dropped stays. "Worth testing again" when it faded, stopped or
   is old. The newest eight are shown, the rest under "older tests"; the conversation gets the same eight. When the
   lessons can't be read, the page says so and gives no advice on a finished test.

Not yet: a lesson's own page.

### 7e. Stage 6: does a lesson still hold in regular posts (built 2026-12-23 on `growth-engine-stage-6c`)

1. **Which posts count.** A plan post is asked to name the evidence it stands on by id. When a regular post cites an
   experiment that was supported or had a version ahead, and isn't marked for testing again, the code puts that
   experiment's id on it (`weeklyPlan[].builtOn`, set in `polishItem`, never taken from the model). A test post never
   has it. Citing the stored finding made of that experiment (`F#`, `lib/intel/findingUse.ts`) counts the same. SOCIA doesn't guess from wording: a post that uses a lesson without citing it isn't counted.
2. **How it is judged.** `lib/growthEngine/since.ts`, in the daily refresh: posts from the last 10 plans made after the
   experiment ended, once each, not Trial Reels or collabs, read by `evaluateExperiment`, the one verdict rule, against
   the account's own median. So it takes three settled posts, and two weeks before low numbers count.
3. **Where it is kept.** In `growth_experiments.result.since`, so there is no SQL: the verdict and how many posts are
   behind it, no platform numbers, like the result beside it. A failed read, or too few posts, leaves what was there; a
   platform that can't be read today never hands the question to another one. It names the end it counts from, so an
   experiment that was run again starts afresh.
4. **What it changes.** Below the usual (not supported, or faded): "Worth testing again", and the
   writers leave it out. Above the usual within 90 days: the lesson says so and isn't called old. An
   experiment that has become a lesson is said once, as the lesson, to the writers, Ask SOCIA and the finding store, so
   its live reading never advises the opposite. For a version that
   was ahead, this says how posts using it did against the usual, not whether it still beats the other version.
5. **A fault this fixed.** Before, a plan post citing a lesson or an experiment's result lost that line when it was
   saved, because only post ids counted as sources, and the post was then shown as "Thin data". Those ids are sources
   now, and the code is taken out of the line the customer reads.

Limit: plans made before this have no `builtOn`, so nothing is read until new plans cite lessons and their posts settle.

## 8. Decisions for Noah

1. ~~The SQL for stage 2 (two tables).~~ Run 2026-12-20.
2. The first real test: which account, and approval for each post. Nothing goes out before that.
3. The AI credits for a first real run of stage 3, and one real Manager conversation.
4. Which plan gets which autonomy level. Suggested: Suggest wherever Manager is, "Help me test" from Growth, "Run tests
   for me" on Pro and up.

## 9. Known difference in "your usual"

Experiments, the Calendar, repurposing and Autopilot leave collab posts and Trial Reels out of the account's usual.
Analytics, the Dashboard, `lib/api/read.ts` and `lib/askContext.ts` still count them, so on accounts that have them the
same post can show two figures, and the Manager's conversation can see both. Fixing it changes numbers customers already
see, so it is its own change.

Smaller limits. A Trial Reel that Instagram later shares with everyone is still read as a trial, so its week may hold
both audiences; stage 4 must settle that before a trial counts. The daily refresh visits brands with Instagram or
YouTube, so a brand with only Facebook or TikTok gets no kept readings. A brief failed read hides a stored experiment
finding until the next refresh. `detectPlanResults` sends one alert per post even when the comparison couldn't be
read. When one platform's test post settles first, posts on another platform read as "not compared" until theirs do;
and test posts deleted on YouTube itself read as "couldn't be read".

## 10. Not claimed

The screens haven't been opened on a real customer's account yet. Stage 1 was checked with tests and with sample data in
`/dev/manager-lab`, and the live `reel_history` table was confirmed to hold the readings it compares (2026-12-18). Average watch time, skip rate and everything marked "documented" above has not been tried.

Stage 2 was tried on made-up data, on a real database built from every SQL file, and read-only on the test account's
past Reels: nine had a one-week reading, and splitting them at random into two versions named a winner 2.5% of the
time. Its two tables exist in production since 2026-12-20. No customer has run a test with versions yet.

Stage 3 has never called the real AI. Its rules were tested on written examples, its route with a stand-in for the AI,
and its screen on made-up data in `/dev/plan-lab?versions=1`. How often a real answer is refused as too alike, and
whether the versions are any good, isn't known until a paid run.
