# Request checklist and learning from corrections

Noah, 2026-12-11: "SOCIA should automatically know how to do this. I shouldn't have to fix every small detail. Whenever a
command is given, it should fulfil it, find ways, and learn." Approved ("build everything") after the pasta and pizza
cut: the first cut grouped the numbers by dish, covered the hook, and dropped the ask to comment, and the existing
story check could not see any of it (it watches the footage, not what is drawn on it, and never goes through the
request point by point).

## Step 1: the checklist (this PR)

- After the cut is made and Tell SOCIA has carried out the prompt, SOCIA reads the person's own words again as a list of
  separate asks and checks each against the finished cut as `describeCut` writes it: shots, text lines, graphics, the
  ending, captions, music, stopwatch.
- Each ask comes back done, or not done with the change that would do it.
- The changes go through the Tell SOCIA engine (`runInstruct`, factored out of the instruct route), so anything Tell
  SOCIA can do, the first cut does without being asked twice. Graphics follow the same rules: the person's own words only.
- One pass, no loop: one model call when everything is done, two when something is missing.
- The person sees it in the cut's notes: what was checked, what SOCIA fixed, what it could not do and why.
- Where: `lib/studioClips/requestCheck.ts`, `lib/studioClips/instructRun.ts`, `app/api/studio/builds/[id]/check`,
  QuickEdit's make flow after "Following your instructions".

## Step 2: learning from corrections (this PR, needs `supabase/studio-lessons.sql`)

- Every change the person asks Tell SOCIA for on a cut (their own typed words, not SOCIA's first pass) that changed the
  cut is kept for the brand: `studio_lessons`.
- The next cut's checklist includes the brand's latest corrections as asks ("on earlier videos you asked: just the
  number, no card"), applied unless the new request says otherwise, and said in the notes ("Used what you told SOCIA
  before: …").
- Without the table the check runs without lessons; nothing fails.
- Decision recorded: this is a deliberate change from the Phase 3 rule that one hand change is not a preference. These
  are requests the person said in words, applied visibly per video, and Noah asked for it.

## Not in this PR

- Server-only builds (plan posts, Ask SOCIA batch) don't run the check yet.
- A screen to see and remove lessons.
