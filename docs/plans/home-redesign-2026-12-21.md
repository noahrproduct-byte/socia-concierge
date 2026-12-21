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
| What to do next (three) | Next best move (one) |
| What's working, this week's learning | What SOCIA has learned |
| Coming up, week strip | This week |
| Growth opportunities | Strategy (already there) |
