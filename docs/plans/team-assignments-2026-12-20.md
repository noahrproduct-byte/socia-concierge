# Team assignments and protected weekly plans (brief 2026-12-20)

Goal: the owner plans the week, hands the filming out across the team, follows progress and receives the footage,
without managing it by hand. Members can never overwrite a plan the owner or an admin made.

Kept apart from the growth engine stage 3 work (`growth-engine` worktree, `growth-engine-stage-3` branch).

## What members can do today (read before changing)

- Roles live in `lib/context.ts`. A member has only `draft`: Studio uploads, cuts and exports (BUG-26), drafts in
  Create post. They cannot publish, connect accounts or hand out work (`assign_work` is owner and admin).
- Weekly plans have **no role check at all**. A member can start a plan for any week (`/api/plan/steps` start,
  `/api/generate`, `/api/manager/plan` with `force`), and can rewrite any plan through `PATCH /api/plans` and the
  Planner's day steps (accept, retry, edit, earlier, rewrite). A new plan for a week does not delete the old row; the
  Planner simply shows the newest, so a member's new plan hides the owner's.
- Plans hold no record of who made them.
- Footage for a plan post's shots is saved on the plan item (`footage`, `built`, `beats[k].takes`) through the same
  `PATCH /api/plans`, so a member adding footage today rewrites the whole plan.
- `plan_tasks` (PR #202): one person per plan post, `open` or `done`, written only by the server.

## Rules this adds

1. **Plans have a maker.** `plans.created_by` is stamped by the server when a plan is saved. Plans made before this
   (empty `created_by`) count as made by the owner.
2. **Owners and admins** create, replace and change any plan (new action `manage_plans`).
3. **A member** may start a plan only when the workspace has no plan for that week (any maker), and may change only
   a plan they made themselves.
4. **On a plan made by the owner or an admin a member may only add footage** to the videos and shots handed to them:
   `footage` (when the post has none yet), `built` (whole video only), and `beats[k].takes` / `beats[k].filmed` for
   their shots. Any other change is refused with a plain message, and nothing is saved.
5. The week a plan is for is `planWeekStart(weekMade(plan), tz)` with the brand's own time zone read on the server
   (`lib/planWeek.ts`, `lib/dailyRecs.ts`), never a zone the browser sends.

One pure module decides all of this: `lib/planPermissions.ts` (tested), with one server seam
`lib/planPermissionsServer.ts` that every route calls.

### Where it is enforced

| Path | What it does | Check |
|---|---|---|
| `POST /api/plan/steps` start | new plan | may start for the week |
| `POST /api/plan/steps` accept, retry, edit, earlier, rewrite | changes a plan | may change the plan |
| `POST /api/generate` | new plan (one go) | may start for this week |
| `POST /api/manager/plan` (incl. `force`) | new plan | may start for the week; `force` is refused for a member when one exists |
| `PATCH /api/plans` | rewrites a plan | may change, or footage-only on own assignments |
| `lib/initialPlan.ts` | first plan after onboarding | only runs with no plan at all, so a member passes; the check is still called |
| `saveGuideOnPlan` (Studio guide) | writes onto one plan post | owner/admin, the plan's maker, or the post's assignee |
| storyboard drawings (`/api/plan/storyboard`) | write onto one plan post | already `publish` only (spends the owner's credits) |
| `lib/autopilot/server.ts` `linkPlanItem`, `lib/claudeWeek/server.ts` id backfill | add a link or ids, never replace content | unchanged, noted here |
| `animated/week/pick`, `animated/week/schedule` | already `publish` only | unchanged |
| weekly plan cron (`lib/weeklyPlanJob.ts`) | SOCIA acting for the owner | unchanged |

## Task lifecycle (extends `plan_tasks`, no new task system)

Stages: `assigned` → `in_progress` → `footage_uploaded` → `needs_changes` → `approved` → `completed`.

| Who | May move a task to |
|---|---|
| The assignee | `in_progress`; `footage_uploaded` (Send for review); `completed` from any stage but needs changes |
| Owner and admins | any stage; `needs_changes` needs a note for the person |
| SOCIA | `assigned` → `in_progress` when the person first adds footage to their video or shot (records `footage_at`); a post saved with footage from the plan post moves it to `footage_uploaded` (was `done`) |

A task's stage is never the post's approval or publishing. Approving footage does not approve, schedule or publish a
post; those stay in `post_approvals`, ready for review and the Calendar.

Shot tasks: `shot` is the beat index (`-1` = the whole video). One person per video and one per shot; a shot task
names the shot it was given for (`shot_label`), so it reads well after edits. Whoever has the shot is responsible for
it; otherwise whoever has the video.

## Database (`supabase/team-assignments.sql`, idempotent, run after `team-work.sql`)

- `plans.created_by uuid` (references auth.users, on delete set null). No default: the server stamps it.
- `plan_tasks`: `shot int not null default -1`, `shot_label text`, `stage text not null default 'assigned'` with the
  six stages, `stage_at`, `footage_at`, `review_note`, `reviewed_by`, `reviewed_at`.
- Existing rows: `open` → `assigned` (or `footage_uploaded` when a post is linked), `done` → `completed`. `status` stays
  and is kept in step (`done` for approved and completed), so nothing reading it breaks.
- Unique index moves from `(plan_id, plan_item_id)` to `(plan_id, plan_item_id, shot)`.
- RLS unchanged: workspace people read, nobody writes from a session.

**Run it after the code is live.** Until it runs, the code works as today (whole videos, open or done), detected by a
probe, and plans have no maker so members cannot change a plan made by someone else.

## Screens

- **Planner** (`components/plan/PlanTasks.tsx`, `ContentPlanClient.tsx`): the owner hands out a video or one shot from
  the post itself, sees who has each one, its stage, when footage came in, and reviews it (Approve, Ask for changes,
  Mark completed). A member on a plan they didn't make sees a one-line note and no edit controls that would be refused.
- **Home** (`components/dashboard/YourTasks.tsx`): "Your assigned tasks", one line each, for example
  "Video A, Film product demonstration, Needs footage", with what to film, the owner's note or feedback, and the next
  step (Add footage, Send for review, Mark completed).
- Bell notices for the assignee (assigned, needs changes, approved) and for the person who handed it out (sent for
  review, completed).

## Tests

- `lib/planPermissions.test.ts`: who may start or change a plan, the week rule, footage-only diffs.
- `lib/teamWork.test.ts` additions: stage transitions by role, labels, grouping, responsibility.
- `supabase/tests/teamAssignments.test.ts`: migration maps old rows, shot uniqueness, stages checked, RLS unchanged,
  other workspaces read nothing, runs twice.
- Route tests for the 403 copy where the existing route tests cover these routes.
- Browser: dev lab page with made-up data, desktop and phone, light and dark, keyboard, reduced motion.

## Steps

- [x] 1. Plan permissions: `lib/planPermissions.ts` + server seam, `created_by` stamping, every route above, tests.
- [x] 2. SQL + DB tests: `supabase/team-assignments.sql`, `supabase/tests/teamAssignments.test.ts`.
- [x] 3. Task stages and shot tasks on the server: `lib/teamWork.ts`, `lib/teamWorkServer.ts`, `/api/tasks*`, footage
  hook in `PATCH /api/plans`, bells, tests.
- [x] 4. Planner: hand out videos and shots, review, member read-only note.
- [x] 5. Home: Your assigned tasks.
- [x] 6. Browser checks, tsc, eslint, full vitest, sentinel + qa, PR (not merged).

## Review round 1 (sentinel FAIL, fixed)

Noah's overnight rule: when a decision is unclear, take the safest reasonable option and write down why. These are
those decisions.

- **Week check followed the week the browser named, not the week the plan is saved for (blocker).** `refuseStart`
  now passes `weekOf` through the same `askedWeek` rule the save uses, so a far-off Monday is checked as this week.
  Route test added.
- **Two people on shots of one video.** A member's save no longer refuses footage that differs on shots that aren't
  theirs; it keeps the stored copy there. A teammate's newer take is never undone by an older page.
- **Member save racing an owner edit.** The member path re-reads the plan right before writing and starts again when
  it changed (up to three times, then a 409 asking to reload). What's left is the time of one database round trip.
  The owner's own path has always written without a version check and was left as it was: adding one would change
  how every Planner edit saves, which this task said not to touch. Follow-up: a plan version column for every writer.
- **Start check far from the save.** Every plan build (`/api/generate`, the step start, the first plan) asks again
  right before saving. A build refused at that point gives its plan allowance back.
- **Before `team-assignments.sql` runs, members can't start plans.** Without `created_by` a member's plan would count
  as the owner's and they couldn't finish it. Safest option: until the SQL runs, only the owner and admins start
  plans, with a message saying so. Run the SQL right after deploying.
- **Guide links on a locked plan.** Shown only for the member's own videos or a guide already written; the Studio
  guide route refuses a planned post the member can't change before any AI call, so nothing is charged.
- **Step plan still building.** A member sees its progress read-only, with no Accept, Retry, Edit or Rewrite.
- **Owner overview.** "Filming on this plan" above the posts: waiting for review, still to film, approved or
  completed, each opening its post.
- **Footage arriving during a review.** The stage change it makes now only happens from the stage it read.
- **Team work off.** Footage rights on a plan come only through `teamWorkFor` (flag on and the owner's plan has team).
- **Shots kept by position.** A shot task whose saved name no longer matches the shot at that place gives no footage
  rights and no directions on Home, and the owner sees "This shot changed after it was handed out". Change hands it
  out again and saves the new name.
- **Home** keeps approved tasks until they are marked completed.

## Review round 2 (sentinel FAIL, fixed)

- **Takes saved into a footage project the post no longer uses.** When two people add the first footage to one video
  at once, the second page made its own project. The merge now refuses such a save (code `footage_moved`) instead of
  keeping takes nobody can find, and the Planner reads the plan again at once so the next try adds to the real
  project. If who has which shot can't be read, a member's footage save is refused (503) rather than risk an
  overwrite.
- **Whole-video task over a shot handed to someone else.** A whole-video task now covers every shot except the ones
  handed to other people, on the server (`othersShots`) and in the Planner's shot list.
- **Guide links on a locked plan.** Decision: shown only on the member's own videos, even when a guide exists,
  because Studio's guide screen offers Edit and Write a new one, which only the post's owner side may use. Reading
  another video's guide stays possible for the owner and admins. Follow-up if members should read them: a read-only
  guide view.
- **A shot that was deleted** shows "This shot is no longer in the video" with Take back only (Change would fail).
- **Step plan controls** wait until the Planner knows who may change the plan.
- Route tests now cover a member's footage save succeeding, being refused for any other edit, and being refused when
  team work is off.
