# Planner: the week grouped by what needs doing (2026-12-27)

Noah's brief: a customer should see at once what needs attention today, what is next, what is being made, what waits on
someone else and what is done. The list was one flat row per post in weekday order, so with 16 videos a published post
came first and the late one was tenth.

- [x] `lib/plannerSections.ts`: Today's priorities, In production, Upcoming (by day), Waiting for someone else, Ready and
      published. Built from the same rows and statuses as before (`weekRows`, `whoHas`). No new status, table or read.
- [x] Today holds: didn't go out, not out yet, ready for approval, past its day, planned for today, the viewer's own
      deadline. With none of those, the next post shows as "Next up".
- [x] A handed-out video waits under its person, and comes back to the owner when it needs a yes or didn't go out.
- [x] A row says its title, when, status, person, progress and one action. Everything else is in the opened post.
- [x] The plan summary no longer repeats what Today says; once part of the plan is approved it moves under the week.
- [x] An open post stays in its section until it is closed, so an upload is never interrupted by the post moving.
- [x] The open post lives in one box that moves with its row, so a Calendar read or a new day never restarts an upload.
- [x] A row's action is only what the viewer and the post can do: View for a member who can't act, Open for a photo post.
- [x] Every post that needs the person says why on its row, in every section. A finished week says "Not finished".
- [x] Export as PDF prints every row. Focus follows a row that moves, folds or is revealed.
- [x] Long weeks: Today shows five, then Show more. Upcoming shows about eight rows, then Show more. Ready and published is folded.

The opened post, team hand-outs, Guided Creation, approval, Calendar and publishing are unchanged.
