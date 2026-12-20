# Plan approval and review (brief 2026-12-20)

Goal: after SOCIA writes a weekly plan, the customer approves it once, and only steps in where SOCIA can show a real reason.

## What exists (reuse, don't rebuild)

| Need | Already in the code |
|---|---|
| Bulk approve | `approveWeek()` in components/ContentPlanClient.tsx: every filmed day not turned down goes on the Calendar as a draft (POST /api/schedule), and only the days actually placed are marked approved. Partial failure is already safe. Animated days are excluded. |
| Per-item approve / turn down / edit | components/plan/PlanItemControls.tsx, `PlanDecision` in lib/schema.ts, saved by PATCH /api/plans. Turn-down reasons feed the next plan (lib/planItems.ts FEEDBACK_REASONS). |
| Review of made videos | lib/claudeWeek/server.ts `reviewVideos`: bulk approve (schedules) or send back with a note; states to_make / waiting_for_review / changes_requested / approved. |
| Quality checks | rendered review (app/api/studio/builds/[id]/rendered-review), SOCIA checks its own videos (STUDIO_MAKE_REVIEW, lib/studioClips/editQuality). |
| Preferences | Editing DNA (app/api/editing-dna/*, preferences + learned), plan feedback reasons, Autopilot learning (lib/autopilot/learning.ts). |
| Autonomy | Autopilot modes `suggest` / `auto_create` with weekly and monthly credit limits (lib/autopilot). Never publishes. |
| Publishing safeguards | Drafts never publish without media and the publish permission; team approvals (lib/approvals.ts) for Members. Unchanged by this work. |

## Honest limits

- A filmed day is a plan until the person films it. "Ready" for it means "plan approved, waiting for your footage", never "video ready".
- "Passed checks" is said only for videos with a stored check result. No result = "not checked yet", never "ready".

## Steps

1. **Plan summary and one action (free).** Top of the plan: pieces by kind (filmed, animated, other), progress, items needing attention, and one primary action, Approve plan, that runs the existing approveWeek for filmed and other pieces, then opens the animated maker (price shown, made only on confirm). Items collapse into a list opened on demand. Manager-voice line built only from real state (lib/planReview.ts, pure, tested). Status: built, PR open.
2. **Attention rules (free).** One pure function classifies each item: ready, needs your footage, needs attention (with the reason), failed checks, turned down. Reasons only from stored data: failed check, edit-DNA conflict, missing media, past date. Status: built for failed posts and passed days, PR open; check results and preference conflicts come with step 3.
3. **Review queue for made videos.** One place for every SOCIA-made video of the plan: preview, Accept, Request changes, Regenerate, Edit, reusing reviewVideos and the editor. Natural-language change requests go through the editor's existing Tell SOCIA path (its price applies). Status: to do.
4. **Learning.** Accepts, turn-downs and change requests are written to the existing Editing DNA / plan feedback, not a new store. Status: to do.
5. **Autonomy setting.** Review everything / Smart review / Delegate to SOCIA; existing customers stay on Review everything until they change it; never covers publishing. Status: waits for Noah's decisions.
6. **Tests and browser checks.** Desktop and phone, light and dark, signed in. Status: to do.

## Noah's decisions (2026-12-20)

- Approve plan shows the animated videos' price first and then makes them; they wait in review, nothing publishes.
- Autonomy is one per-brand setting that extends Autopilot; Delegate uses Autopilot's credit limits; existing customers start on Review everything.
- Change requests on a made video use the editor's existing Tell SOCIA price, shown before sending.
