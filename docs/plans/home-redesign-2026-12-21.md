# Home redesign and the filming page (2026-12-21)

Noah's brief, 2026-12-21: Home answers "What do I need to do today?" in five seconds, in at most two screens at
1440px. The shot-by-shot filming view moves to its own page. Layout, hierarchy and styling, plus one new section
("What SOCIA has learned"). No invented data.

## Noah's answers (2026-12-21)

- Appearance: follow the person's setting. The brief's palette is Home's and the filming page's dark look; light mode
  keeps the light palette with the new layout.
- Design system: the brief wins on heading weight 700 and the soft blue glow on the one primary button, recorded as
  exceptions (anti-slop standard 18.1, lib/designBudget.test.ts).
- "Now used for": per post. Each stored finding the plan writer is shown gets an id (F1...), a post cites it in its
  observed evidence, and the plan stores which finding each id was (`findingsUsed`). Older plans show no line.
- "Your numbers" returns to Home (replaces D1 of docs/plans/today-content-2026-12-20.md).
- The 18% usage stop was for the overnight run only.

## Steps

1. [x] lib/todayContent.ts: this week Monday to Sunday (`week`, `weekStart`), and each today post's `reading`.
2. [x] Plan writer cites findings (branch home-finding-refs): F# ids, filter, `findingsUsed`, lib/intel/findingUse.ts.
3. [x] Filming page /dashboard/film: header with ring and Build my video, shot timeline, 9:16 framing guide, Say this,
   three tips, upload and skip, up next. Same upload, take and build logic as GuidedShots.
4. [x] Home: greeting, Today's video, Your numbers, Next best move, This week, What SOCIA has learned, More.
5. [x] Goals and platforms page /dashboard/goals: goals, platforms, posting streak and first week, video ideas,
   posts worth sharing again. Competitors and viral Reels stay on Discover, charts and top posts on Analytics.
6. [ ] Review (sentinel), tests (qa), browser checks: signed in, desktop and phone, light and dark, keyboard.

## Where the old Home sections went

| Old section | Now |
| --- | --- |
| Views by day, performance chart, best post, next best | Analytics (already there) |
| Competitors, viral in your niche | Discover (already there) |
| Audience | Analytics, Audience (already there) |
| Goals, platforms, posting streak, first week, video ideas, worth posting again | /dashboard/goals |
| Daily recommendations (Growth+), this week's briefing lines | /dashboard/goals, Recommendations |
| What's working (formats, hooks, topics, niche trends) | /dashboard/goals, What's working (Home's learned cards show stored findings) |
| Account switcher, date range | /dashboard/goals header (the platform numbers follow the range) |
| What to do next (three) | Next best move (one) |
| This week's learning lines | What SOCIA has learned |
| Plan posts handed to you | Home, under Today's video, when there are any |
| Coming up, week strip, planned videos list | This week |
| Filming sessions | Plan (already there) |
| Growth opportunities | Strategy (already there) |

## Review round 1 (sentinel, 2026-12-21): failed, fixed

Missing sections restored (above); filming page got Move to shot, per-take notes, Previous, and the Member
hand-out rules merged from main (filmable shots, Build only when allowed); week status marks by shape and icon;
photo posts never link to the filming page; greeting counts by who makes each post; no repeated messages; no
week grid without a plan; bold limited to headings and big numbers inside .s-hm; a reason is never cut mid
sentence; "Now used for" only from a plan made in the last two weeks.

## Review round 2 (sentinel, 2026-12-21): failed, Blocked for Noah

Round 1 fixes confirmed. New findings, not fixed (team rule: two failures go to Noah):

- Must fix: an "Also today" row offers a Member "Start filming" on a video not handed to them (`actionOf` skips the access check); the filming page's "All your footage at once" (upload all, match) is not gated on handed shots.
- Medium: calendar-only and scheduled posts and `d.upcoming` no longer show on Home; last week's unposted plan videos (PlanRows), the plan focus line and "No longer showing" learnings render nowhere; a Claude-made post gets the same message three times and no review action when handed in; YourTasks buttons add more glowing primaries.
- Low: greeting fallback grammar ("Today's post is didn't go out."); "SOCIA makes these" over posts the person still starts; focus lost after Move to shot; "Build your video at the top" shown when a Member can't build; onboarding links and Ask SOCIA's product facts still point to the old Home.

## Review round 3 (2026-12-22): failed, fixed, waiting on Noah

Noah asked to keep the new look and bring back the current Home's content ("New look, current content"), done in e3eef0e6. Sentinel round 3 confirmed the round-2 must-fix items fixed but failed the restored content:

- [x] Greeting said "Today's post is with your team" for a solo owner's video with no shot list: counts now split the person's own videos from ones handed to someone else (`offersFootage`).
- [x] A plan post published on another day showed twice: published plan posts are matched to the platform's list by `published_media_id`, not by day.
- [x] A plan post's own Calendar draft (and a skipped post's entry) showed as a separate chip: Calendar posts with this week's `plan_id` stay on the plan chip.
- [x] The old Home's Next up list and "Nothing is set to publish in the next 3 days" line were gone: back under This week's Details, and the plan line shows without a plan this week.
- [x] Lows: focus after Move falls to the shot heading; glow on each page's one action and the anti-slop exception text matches; drafts never "go out"; "Your plan doesn't cover today" when the week has planned posts; public copy points the Today card to Goals; the key lists every mark; titles ending in ? or ! keep one mark.
- [ ] Review round 4 (sentinel + qa): waits on Noah, this is the third failure.

Fixes in 692539d4 (local, not pushed). tsc 0, eslint clean, 96 related tests pass, checked in /dev/dash-lab.

## Review round 4 (2026-12-22): qa passed, sentinel failed

All addressed in 45a97135 (This week rebuilt server-side in lib/homeWeek.ts) and 04ef2b21.

- [x] Plan post marked "Already posted" (no Calendar row, `item.posted.mediaId`) shows twice.
- [x] "Nothing is set to publish in the next 3 days" can be false: `d.upcoming` is cut to 4 rows (drafts included) before the status filter; use `d.calendar` instead.
- [x] Key misses "Skipped" (`off`).
- [x] A skipped plan post whose Calendar entry still went out is hidden.
- [x] Non-Instagram published Calendar posts can vanish (the by-day fallback).
- [x] Lows: Home.tsx:193 and features.ts:277 copy; second Calendar post from a plan day hidden; editor's saved draft can still chip; quiet line hidden with the week; Member team split; "Nothing left for you to make" for in-editor posts.

## Review round 5 (2026-12-22): failed, fixed, waiting on Noah

Noah: "yes, rebuild it that way and open the PR if it passes". Rebuilt in 45a97135 (lib/homeWeek.ts, run in lib/dashboardLoad.ts). qa found a sideways scroll at 375px (fixed, 45953e88). Sentinel round 5 failed:

- [x] A post out on Instagram but failed elsewhere (status failed, carries published_media_id) showed twice: any Calendar post with an Instagram id counts as out on Instagram.
- [x] A hand "Already posted" mark was matched to the day it was marked: only publishedAt is used, else the plan day; only on an Instagram plan post.
- [x] Next best move's "Schedule your next post" read the 4-row list: now goingOutSoon over a separate near-term Calendar read.
- [x] A post publishing now was not counted.
- [x] The near-term Calendar could be crowded out by the 200-row read: separate read, nine days back on.
- [x] "This week's next videos are below" with none this week; "one still needs making".
- [ ] Review round 6 (sentinel + qa), then PR: waits on Noah.

Fixes in 04ef2b21 (local, not pushed). tsc 0, eslint clean, 258 related tests (19 in homeWeek), lab checked.

## Review round 6 (2026-12-22): qa passed, sentinel failed, fixed

- [x] A failed Calendar post with an Instagram id showed "Didn't go out" before Instagram's list had it: posted.
- [x] Clear-day line and greeting counted skipped posts; "videos" for photo posts.
- [x] A failed near-term read looked like an empty Calendar: now no week extras and no next-post claims.
- [x] Stuck publishing rows counted as going out: six-hour limit.
- [x] Skipped plan post hid its Instagram-out post; captionless names beyond the 200-row read; stale comment; key label matches chips.
- [ ] Review round 7: waits on Noah.

## Review round 7 (2026-12-22): qa passed, sentinel failed on one item, fixed, re-check passed

- [x] A post stuck in publishing showed "Going out now" and counted as scheduled: now "Not out yet" (c3348bef).
- [x] A post already on Instagram was named as the next to go out; clear-day noun; key entry for Going out now; greeting says ready for approval.
- [x] Targeted sentinel re-check of c3348bef: pass.
- [x] Follow-up: a plan post whose own Calendar entry is stuck in publishing read Scheduled: now "Not out yet" (status stuck, one six-hour limit in lib/contentStatus.ts), links to the Calendar; a post with an Instagram id reads Published (branch home-followups).
- [x] Follow-up: the owner's line now says "Your video is ready for approval.", as the chip and key do; "Ready for review" stays the team feature's name (branch home-followups).
