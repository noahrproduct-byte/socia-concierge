# Planner redesign (brief 2026-12-21)

Branch `planner-redesign`. Separate from the research and Phase 1 bug-fix work. No merge or deploy without Noah. No spending.

## Audit (lab, 390 px, 3-video plan)

What a person sees today, top to bottom:

1. Page header, account line, New plan and settings.
2. Content ideas (two big buttons).
3. "This week: 3 videos", then the plan summary (PR #638).
4. A horizontal strip of day chips (one per post).
5. One post card, 1,700 px tall on a phone. It shows:
   - day, time, platform, format, length;
   - a four-step chip;
   - title, a primary action, goal, audience, duration, the ask and the hook;
   - the storyboard with a three-way switch (Storyboard, Timeline, Shot list), four shot tiles, then the open shot's what, how, framing, on-screen text and editing note;
   - previous and next shot, then three icon tabs (about this post), More, and previous and next post.
6. Plan section tabs (overview, audit, strategy, competitors, week).
7. "Your plan" again, further down.

37 controls are visible on one screen of a 3-video plan.

| Problem | Where |
|---|---|
| The same shots shown three ways (storyboard tiles, timeline, shot list), plus the open shot's detail and Guided Creation's own shot stepper | ShotPlan.tsx, GuidedShots.tsx |
| Only one post is visible at a time; the rest hide behind small horizontal chips | pf-strip in ContentPlanClient.tsx |
| Two status vocabularies: the Planner chip (lib/planStage.ts) against Home's six words (lib/contentStatus.ts), plus "approved" in the summary | PlanSummary, pf-card, TodayPlan |
| Editing notes, goal, evidence and filming all inside the same card | pf-card |
| The plan appears twice (the week, and "Your plan" below) | ContentPlanClient + dash-plan |
| No assignee anywhere | team assignments: PR #646 merged; the week list shows who has each video (phase 4) |

Useful and kept: the per-shot what, how and script (AI filming instructions); Guided Creation's upload per shot, takes, play and Move; Approve plan; the editor hand-off; the Calendar link; Ask SOCIA; the audit, strategy and competitor tabs.

## Proposal

**One vocabulary.** Every status on the Planner comes from `lib/contentStatus.ts`, the same words as Home: Needs footage, Ready to create, In creation, Ready for approval, Scheduled, Published, Skipped, Didn't go out.

**The week (main Planner).**
- Top: "Week of Dec 21" and four counts (planned, needs footage, ready to edit or approve, scheduled or posted). Then SOCIA's one line and one primary action (Approve plan while it waits, otherwise the most urgent item's next step).
- Then a single-column list, one row per post: title, day and time, status, assignee (when #646 lands), "2 of 5 shots filmed", and one action (Open).
- No storyboard and no editing notes in the list.

**The video (opened from a row).** A full page on a phone and a wide panel on desktop. In order:
- Primary: title, purpose, audience, hook, date, status.
- Filming: one shot at a time (Shot 1 of 5, its name, length, what to film, how to film, script), with Upload footage and Mark as filmed. A progress row of shot dots doubles as navigation. This is Guided Creation's stepper, reused, so uploads keep their shot.
- Collapsed below: All shots (the shot list), Editing notes, Why SOCIA picked this. The storyboard and timeline views move into All shots instead of competing at the top.
- One primary action at the bottom: the next step from `nextAction`, such as Upload footage, Open the editor or Approve.

**Teams (after PR #646 merges).** A "Your tasks" list at the top of the Planner for a member, built from the assignments on plan posts and shots. An owner sees an "Assign" control on the video page and on each shot. No new task system; the plan post and its shots stay the source.

**Mobile first.** Single column, 44 px targets, no horizontal strips, a sticky bottom bar holding the one primary action on the video page, and camera-roll upload from the shot. Checked at 320, 375, 390 and 430 px.

## Phases

1. **Week overview and list** (no backend change): counts, one action, post rows with the shared statuses, the chip strip gone, and a row opening the existing post card. Status: built (commit 0c9dc0fe).
2. **Video page**: the new order, Guided Creation's stepper as the filming area, the three views folded into All shots, and editing and evidence collapsed. Status: built (09915a2e): Guided Creation is the one filming view, the storyboard, timeline and shot list fold under All shots, Mark as filmed is on each shot. The sticky bottom action bar: built on planner-redesign-2 (the post's next step sits in a bar at the bottom of the open post on phones, above the app's tab bar).
3. **Mobile pass**: bottom action bar and checks at four widths. Status: checked at 320, 375, 390, 430 and 1024 px in the lab with no page-wide horizontal scroll; the bottom bar is built on planner-redesign-2.
4. **Teams**: on #646's data (merged f5f706c9). Status: built on branch planner-teams, sentinel passed after one round of fixes.
   - #646 already gives the assign controls on each post and shot, the owner's "Filming on this plan" overview, and Home's "Your assigned tasks", so phase 4 adds only what the week list lacked.
   - Each row shows who has the video (lib/plannerWeek.ts whoHas: the whole video's person, then "N shots to X", "You" for the viewer). It uses the open post's shot rule (sameShot) and leaves out finished tasks.
   - A teammate who can't hand out work, and has something given to them, sees "Given to you (n)" and "All posts (n)". It opens on their posts, the open post always stays listed, and the card's arrows walk the posts shown.
   - Dev check: /dev/plan-lab?film=1&team=owner or &team=member.
   - Not tested signed in with a real team. Needs supabase/team-assignments.sql run for shot tasks and stages.
5. **Checks**: tests, types, lint, browser on desktop and phone, screenshots, regressions in upload, editor, Calendar and approval. Status: to do.

## Fixed on planner-redesign-2

- One status read for Home and the Planner: lib/todayContent.ts statusFactsFor (Calendar entry by post id then day, the editor's saved post, destinations, team approvals sent back). GET /api/plans/[id]/outcomes returns it with the brand's time zone, so Calendar times show in the brand's zone. This closes the first known gap below.

## Known gaps (after review, 2026-12-21)

- Closed on planner-redesign-2 (see above): the Planner, its post buttons and Approve plan read the same facts as Home.
- Rows show no status until the Calendar is read, and none if that read fails (the plan summary says so).
