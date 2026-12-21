# Today's content: plan (2026-12-20)

Noah's brief: make SOCIA answer, the moment a business owner opens it, "What should I post today, what do I film, how do I film it, where do I upload it, what's next, what do you need from me?" SOCIA does the thinking; the owner films, uploads and approves.

Status: **Noah approved the plan and D1 to D5 on 2026-12-20. Phase 1 built (statuses and data, no UI), waiting for Noah's review before phase 2.** Branch `today-content` (worktree `.claude/worktrees/launch-offer`, base origin/main 7de66e80). The video editor is out of scope: we only use its existing entry points.

---

## 1. Audit of what exists

### Where "what to post today" lives now
- Sign-in lands on `/dashboard`. From the top, Home shows: the header, then stat rings (views, engagement, followers), then the "last 7 days" post grid, and only then "What to do next". Today's top recommendation is the first card there, Growth and up only. The full Today list is folded under Details. FilmingSessions sits lower down, with titles and hooks only.
- How to film something: Plan tab → pick the day → "Filming guide". That is 3 clicks.
- Where to upload: the Planner card's per-shot buttons, or "I filmed it. Open the editor". That is 3–4 clicks from Home.

### What already works and should be reused
- **Per-shot upload already exists.** `components/plan/GuidedShots.tsx` puts "Record this shot" (phone camera) and "Upload takes" (several files) on every shot of a planned post.
  - Clips are saved against the post (`item.footage`) and the shot (`beats[k].takes`, `lib/guidedCreation.ts`).
  - The shared upload is `lib/studioClips/clipUpload.ts`: resumable over 6 MB, re-encoded on the phone when needed.
  - "Build my video" hands the chosen clips to the editor through `POST /api/studio/projects {fromClips}` and `/studio?mode=edit&project=`. The editor itself is untouched.
- **One plan engine.** `startStepPlan` serves both the Planner and SOCIA Manager. Every writer reads one context, `brandContext` in `lib/prompt.ts`. That context includes niche, offer, website knowledge, place scan, growth answers, Manager memory, own results, niche Reels, trends and Calendar.
- **Planner card.** It already has stages, with the actions Filming guide, I filmed it, Open the editor and Build the post. It also has the text storyboard (`ShotPlan.tsx`) and a "Mark as filmed" tick per shot.
- **SOCIA Manager.** It saves likes, dislikes and rules, changes 20 brand fields with undo, starts a week's plan, and hands scripts and scheduling to Ask's engine. Its memory feeds every writer.
- **One near-overall status.** `planStatus()` (`lib/planStage.ts`, used by Planner, Calendar, Dashboard and Manager) returns Planned / Filming / Filmed / Editing / Ready to post / Scheduled / Posted / Skipped.
- **Permissions.** Members draft and owners/admins publish (`lib/context.ts`). Approvals, Claude-week review and Ready for review are all gated correctly.

### Problems found
1. **Home leads with numbers, not the day's job.** Analytics appears in five places: Home "More", /analytics, /reports, /roundup and Manager Performance.
2. **Filming instructions are free text.** A shot is one sentence (`show`). Camera position, movement and framing are guessed from the words by regex (`lib/shotDetail.ts`). Lighting and "include/avoid" don't exist. A post has no duration field.
3. **Ideas are only as local as the saved data.** Nothing is tailored per kind of business. A plumber with no place scan and no niche data gets generic ideas ("your counter").
4. **No status tells the owner what's next.** `planStatus` ignores:
   - review/approval state
   - whether a draft has its video
   - the shot ticks
   - whether every shot has footage

   So it cannot say "Needs footage", "Ready to create" or "Ready for approval".
5. **The editor's saved video doesn't link back to the plan.** `app/api/studio/builds/[id]/draft` makes a draft with no `plan_id`. After "Approve plan" one day can have two drafts, and the plan never moves forward by itself.
6. **"This week's plan" has four different rules** (Planner, Dashboard, Manager, Claude-week/Autopilot).
7. **Editor links use the post's position (`i`), not its id**, so moving posts can open the wrong one.
8. **Upload gaps:**
   - no cancel
   - removing a take leaves the file (it still counts against storage)
   - unfinished uploads are never cleaned up
   - each post's footage project is untitled and clutters Studio
   - no image uploads for carousel slides
   - `studio_projects.creative_plan` has no migration in `supabase/` (Build my video's plan save answers 503 where the column is missing)
9. **The Manager can't touch one post.** It can't move, replace or edit a single planned post, can't explain how to film a shot, can't see which footage is missing, and can't start a video.
10. **Smaller issues:**
    - Two AI entry points (Ask drawer and Manager), with two histories.
    - Home's FilmingSessions "edit in Content Studio" opens Rate, not the editor.
    - Two "post again" cards back to back.
    - "Help me make a video" is a second, browser-only workspace whose editor handoff has no plan link.
    - Members can edit plan JSON (PATCH /api/plans has no role check).

---

## 2. Proposed navigation

Keep the five destinations (Noah, 2026-12-15). No new hub.

| Hub | Pages | Change |
|---|---|---|
| **Home** | **Today** (`/dashboard`), Analytics, Weekly roundup, Reports | Home opens on Today. The stat rings and post grid move off the top (see D1). |
| Create | Content Studio, Create post, AI Clipper | none |
| **Plan** | Planner, **Upcoming** (`/plan/calendar`), Autopilot | Calendar gets an "Upcoming" list view with the six statuses (default on phones). The board view stays. |
| Inbox | Comments, Contacts | none |
| Grow | Discover, Strategy | none |

SOCIA Manager stays the top-bar button, and Settings stays in the account menu.

## 3. Proposed home screen (Today)

```
Monday, 21 December                                   [Ask SOCIA Manager]
Upload your three clips to start this video.          <- one next-action line

┌ TODAY ───────────────────────────────────────────────────────────────┐
│ Show how your dough is made                     Instagram · Reel · 20s │
│ Needs footage                         Why this: your behind-the-scenes │
│                                       Reels get 2.1x your usual views  │
│ 1  Preparation   Film flour and water going into the mixer.            │
│    How to film: phone upright at bench height, mixer in the middle,    │
│    hold still 5 s, window light from the side.      [Upload clip] ✓    │
│ 2  Process       ...                                 [Upload clip]     │
│ 3  Finished      ...                                 [Upload clip]     │
│                                  [Create my video]  (when all are in)  │
└───────────────────────────────────────────────────────────────────────┘

Coming up
  Tue  Customer favourite of the week   Instagram · Reel     Needs footage
  Wed  Quick tip: reheating pizza       TikTok · Reel        Ready to create
  Thu  Friday special                   Instagram · Post     Scheduled
                                                    [See the whole week]

Needs you (only when true): 2 videos to approve · 3 comments waiting

How your posts are doing ->   (Analytics)
```

- **The "Why this" line** uses only the post's real evidence. Numbers appear only when observed (anti-slop P0).
- **No plan this week:** "Make this week's plan" (the existing plan engine). Never a made-up recommendation.
- **Already scheduled or posted today:** the card says so, and Coming up leads.
- **On phones:** one column. Shot rows are full width. Upload opens the camera or the library.

### Six statuses and the next-action line (one function, `lib/contentStatus.ts`)

| Status | When | Line |
|---|---|---|
| Needs footage | a filmed post with shots still missing clips | "Upload your N clips to start creating this video." |
| Ready to create | every shot has a clip (or an animated / your-Claude post not made yet) | "Your footage is ready. Let SOCIA create your video." |
| In creation | a video project exists for it, or is rendering | "SOCIA is making your video." |
| Ready for approval | a draft with its video waiting for review or not yet scheduled | "Your video is ready for review." |
| Scheduled | going out | "Your post is scheduled for tomorrow at 6 pm." |
| Published | out | "Your post is out." (results are shown by the existing post results, not promised here) |

It extends `planStatus` and replaces nothing. Skipped and failed posts keep their own wording.

## 4. Existing features to reuse
- `GuidedShots` and `clipUpload`: per-shot upload, takes, Build my video.
- `planStatus`, `planLinks` and `planOutcomes`: the Calendar link.
- `ShotPlan` and `shotDetail`: the fallback for old plans.
- `startStepPlan` / `brandContext` / `FILMING_DIRECTION_RULE` / place scan: recommendations.
- `dailyRecs`: the "Needs you" items (comments waiting, failed post, approvals).
- Manager: memory, changes and undo, plan run, Ask engine.
- The `planWeekStart` week rule, which becomes the one rule everywhere.
- The approvals, Claude-week review and role checks, unchanged.

## 5. What's missing
1. Six-status function plus next-action line, and a server loader for today and the coming 7 days, including footage per shot and draft/review state.
2. The Today screen and the Upcoming list.
3. Structured filming steps per shot:
   - what to film
   - camera position
   - movement
   - light
   - seconds
   - include/avoid

   These are optional new beat fields written by the plan engine. Old plans fall back to today's text.
4. A short "what a local business can film with a phone" guide per kind of business (restaurant, salon, trades, retail, fitness, clinic…). It goes into the existing writer prompt, so there is no new AI call.
5. Upload polish:
   - cancel
   - remove that also deletes the file
   - titled footage projects, hidden from the Studio list
   - photo upload for carousel slides
   - clear progress
6. Linking:
   - the editor's saved video carries the plan post (see D3)
   - editor links use the post id
   - the FilmingSessions link fix
7. Manager:
   - reads today's and upcoming posts, their shots and missing footage
   - can explain how to film a shot
   - can change, move or replace one post (reusing Ask's `plan_day` proposal)
   - can start a video when the footage is in
   - its changes persist through the existing memory and plan save

## 6. Phased plan (one PR per phase, sentinel + qa on each)

| Phase | What | Risk |
|---|---|---|
| **1. Status + data** ✅ built 2026-12-20 | `lib/contentStatus.ts` (six statuses, next-action line); `lib/todayContent.ts` + `GET /api/today` (today, next 6 days, shot progress as ready/total, draft/review/approval state, Autopilot and Build My Video drafts through `studio_builds.post_id`); one "this week" rule (`datedItems`: newest plan for that week); D5 in `lib/planEditRole.ts`; tests. No UI. | low |
| **2. Today screen** ✅ built 2026-12-21 (branch today-screen) | Today at the top of `/dashboard`; Coming up; Needs you; GuidedShots moved into a shared hook and restyled for Today; stats move per D1; desktop + phone, light + dark, keyboard. | medium |
| **3. Filming steps** ✅ built 2026-12-21 (branch today-filming) | One "how to film" sentence per shot in the plan schema and writer (see section 10); the "How to film" display with fallback; the local-business filming guide in the prompt. New plans only; adds about 300 cached input tokens and up to about 130 output tokens per post. | medium |
| **4. Uploads** ◐ partly built 2026-12-21 (branch today-uploads) | Cancel, delete on remove, titled and hidden footage projects, photos for carousel slides, progress, mobile camera/library; `creative_plan` migration (SQL for Noah to run). | medium |
| **5. Upcoming + links** | Upcoming list with statuses on `/plan/calendar`; every item opens the same post view; editor draft linked to its plan post (D3); id-based editor links; FilmingSessions fix. | medium |
| **6. Manager** | Today/upcoming/missing-footage facts; explain a shot; change/move/replace one post; start creation. All through existing routes and memory. | medium |
| **7. End to end** | Signed in on a real account: desktop, phone, single and multiple uploads, footage on the right shot, status changes from Needs footage to Published, Planner updates, Manager changes, member vs owner permissions. | needs Noah's sign-in |

## 7. Decisions for Noah
- **D1 Stats on Home:**
  - (a) remove the stat rings and post grid from Home, with one link to Analytics, which already has them, and keep "More from your account" folded at the bottom; or
  - (b) keep the rings below Today.

  Recommend (a).
- **D2 Who gets Today:** the Today card is Growth+ now. Recommend that today's post, filming steps and uploads show on every plan, because plans and uploads are already on every plan. "Needs you" items keep their current gates. This changes a plan gate, so it needs your word.
- **D3 Editor link:** one small change to the editor's "save as draft" route so the draft carries its plan post. It is the only touch near the editor. Recommend yes, and to tell Umar.
- **D4 Ask drawer vs Manager:** leave both for now. Today's "Ask SOCIA Manager" goes to the Manager. Merging them later is its own project.
- **D5 Members editing plans:** PATCH /api/plans has no role check. Recommend making plan edits follow the same draft rule as everything else.


## 8. Phase 1 notes (2026-12-20)

- Done: the status function, the loader and its endpoint, and D5. A Member's plan save is merged onto the stored plan. Their making is always kept: shot footage, filmed ticks, footage, built, the filmed and edited marks, putting a post on the Calendar, and hiding the "already posted" suggestion. Any other change is refused with 403, and the saved plan comes back so the screen puts the change back.
- Changes Noah should know about:
  - A Member can no longer add a post to the plan from Help me make a video ("Start filming" or "Add to plan" on a new video). They also can't skip a post or mark one posted. Each now says why instead of "try again".
  - Plan content can still change outside this save: guide text (PUT /api/studio/guide), storyboard drawings, and new plans (/api/generate, /api/plan/steps). A Member's new plan for a week would replace the owner's on Today. Not covered by D5 as approved; to decide.
- Carried into later phases:
  - Photo posts get photo wording ("Upload your 2 photos..."), but shots can't take images until phase 4. Today (phase 2) must not show those lines before phase 4 lands, or must show them only with phase 4.
  - "SOCIA is making your video" was left out. The editor never stores a rendering state (render_status is only ever empty or done), so it could never show.
- Review 2 passed. Left as they are, with the reasons:
  - Two people saving footage on the same shot at once: whoever saves last wins, as before.
  - A plan saved before posts had ids can only be matched by position. Any save gives it ids, so this happens at most once per old plan.
  - A post with both a Build My Video project and an Autopilot draft is followed through Build My Video's.
  - Swapped posts keep the stored order; no screen reorders posts.

## 9. Phase 2 notes (2026-12-21)

- Built: Today leads Home (components/dashboard/TodayPlan.tsx). It has the next line, today's posts with their shots uploaded through GuidedShots and the plan save, Coming up, the no-plan state, and one Analytics link. D1: the stat row, the last-7-days grid and the "videos in the last 7 days" header count are gone.
- Decided alone:
  - "Planned videos" (PlanRows) shows only when Today has no plan. Two copies of one plan saving on one page would overwrite each other's footage.
  - The Growth+ Today recommendations card stays under "What to do next".
  - The "Last 30 days" picker stays, because it still drives the charts in the closed "More" section.
  - Photo posts are told to add their photos when they build the post, until phase 4 lets shots take photos.
- Not built yet:
  - "Needs you" (approvals and comments waiting) moves to phase 5, where the Upcoming list and approvals live.
  - No shared hook was needed: Today uses GuidedShots as it is, with its own save.
  - With Planned videos hidden while Today has a plan, "I filmed it" and "Not doing it" for coming days are in the Planner (Coming up links there).
- Same as the Planner: a long-open Home page saving footage still overwrites changes made elsewhere since it loaded (last writer wins).

## 10. Phase 3 notes (2026-12-21)

- Built:
  - Each planned shot gets one "how" sentence: phone position and distance, what the camera does, the light, and one thing to keep out of frame. What to film stays `show`, and the seconds stay `from`/`to`.
  - The shot card (Today and the Planner) shows it under "How to film", and the storyboard shows it under Camera. Older plans keep today's text, worked out from the direction.
  - A short one-phone filming guide by kind of business (restaurant, salon, trades, retail, fitness, clinic, other) is in the plan writer's prompt. There is no new AI call.
- Decided alone:
  - One sentence instead of four separate fields (camera, move, light, avoid). The plan's response format is compiled into a grammar that has a size limit, the full-plan writer has no fallback if that limit is passed, and checking it would need a paid call. One extra plain text field is the smallest change.
  - "Help me make a video" plans (lib/videoWorkspaceServer.ts) were not changed. They keep today's display.
  - Improve this idea keeps a shot's "how" only while the shot shows the same thing; a rewritten shot loses it and falls back to the direction.
  - The shot card shows the "how" sentence alone when there is one, and the storyboard calls it "How to film" too.
- Not checked: a real plan written with the new field. That needs a paid AI call, which is not allowed overnight. The first real plan after merge should be read for the "how" lines.

## 11. Phase 4 notes (2026-12-21, overnight, partly built)

- Built:
  - "Stop after this clip" while shots upload, shown only while more clips are waiting. The clip being read or uploaded finishes and the rest are not started; a status line (not an error) says how many uploaded and how many were not started. A clip is not stopped halfway, because its record is made before the file uploads and stopping would leave a clip with no file.
  - Footage projects made by shots are named "Footage: <post title>", so they can be told apart in the Content Studio.
  - `supabase/studio-creative-plan.sql`: the missing `creative_plan` column for Build my video's plan save. Noah runs it; it is safe to run more than once.
- Left for Noah, with the reasons:
  - Photos in shots, for carousel and photo posts. This needs its own upload and storage path and a post-builder handoff, which is bigger than the overnight rules allow at the usage left. Photo posts keep "add your photos when you build the post".
  - Deleting the file when a take is removed. A clip can be reused by another shot or project (`registerClipFile` reports `reused`), so deleting a customer's file needs an in-use check across projects. It should be decided with Noah awake.
  - Hiding footage projects from the Studio list. That needs a new column (another migration) and a Studio list change near Umar's editor work. The new names are the safe step for now.
  - Progress and the phone camera or library already exist (GuidedShots shows progress per clip and offers "Record this shot" on phones).
