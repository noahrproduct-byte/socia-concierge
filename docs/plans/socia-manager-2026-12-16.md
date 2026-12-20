# SOCIA Manager (2026-12-16)

Noah's brief: turn SOCIA's assistant into an AI social media manager with its own section. "You focus on your
business. SOCIA manages your social media." Interface and intelligence are one project.

## Decisions

1. **One memory.** Everything SOCIA knows stays in the brand's own details (`brand_detail`, niche, name, goals).
   One new key, `brand_detail.manager`, holds only what had no home: positioning, content direction, creative
   direction, remembered likes / dislikes / rules, and the log of changes with undo. `brandContext` prints it, so
   plans, ideas, scripts, captions and video edits all follow it. No new table, no SQL.
2. **The server decides what is saved at once.** A small, clear request in the customer's own words is saved and can
   be undone. Goal, audience, positioning, pillars, content direction and priorities, and anything SOCIA proposed,
   wait for the customer's approval. The model never says "saved": the card shows what the database holds.
3. **Plans use the Planner's engine** (`/api/plan/steps`), day by day, in the Planner from the first step. The limit of
   two plans a week and the price stay as they are. `weekOf` on a plan lets "next week" work on a Monday too.
4. **Scripts and scheduling use Ask SOCIA's engine** (`/api/ask`), rendered by the same answer view.
5. **The briefing is read from saved data.** Opening the section makes no AI call.
6. **The conversation** is one row per person and brand in the existing `conversations` table.
7. **Navigation:** `/manager`, opened from the top bar where "Ask SOCIA" was. Not a sixth hub.

## Steps

- [x] Memory and change rules (`lib/manager/memory.ts`, `changes.ts`) with tests
- [x] Remembered preferences reach every writer, with tests
- [x] `weekOf` on plans, everywhere a plan's week is worked out
- [x] Briefing loader and pure builder
- [x] Manager conversation API, changes API, thread API, plan start API
- [x] The section: landing, conversation, report, what SOCIA knows
- [x] Navigation, search, product facts, dev lab
- [x] Checks: types, lint, tests, browser (desktop and phone, light and dark, keyboard, reduced motion)

## Still open (needs Noah)

- [x] A real conversation and a real plan run on a real account: both run 2026-12-20 on Salvo's Pizza (below).
- [x] Conversation kept across visits: an earlier conversation was there on Salvo's Pizza, signed in, 2026-12-20.

## Checked in the lab (2026-12-17)

Briefing (desktop, phone 375px, light, dark), no sideways overflow on the phone; a clear preference saved with Undo, and Undo; a change of course held for approval, approved, then shown in the strategy card and in What SOCIA knows; an edit in What SOCIA knows; next week's plan made through the Planner's step engine to "Saved in your Planner"; a Member's change refused with "Nothing was saved or changed from this message."; a new account with nothing connected (no numbers shown as zero); keyboard focus; signed-out `/manager` redirects to sign in, the APIs answer 401.

# Flagship pass (2026-12-17, branch `socia-manager-flagship`)

Brief: "SOCIA Manager, the flagship experience". What already existed after PR #625 and is kept: the briefing from
saved data, the conversation with saved change cards and Undo, approval for changes of course, plans through the
Planner's engine, scripts and scheduling through Ask SOCIA's engine, the memory in `brand_detail.manager` read by
every writer. This pass changes how it looks and adds what the brief asks for that was missing.

## Decisions

1. **Name: SOCIA Manager.** "My Manager" says whose it is but loses the product name in the nav; the page itself
   says "Your social media manager", so it is personal where it is read.
2. **A desk, not a dashboard with a chat box.** Desktop: the conversation and briefing on the left, a strategy
   notebook on the right that is always open. A change saved from the conversation lands in the notebook in front
   of the customer (highlighted for a moment), which is the proof that it was saved. Phone: the notebook opens from
   the header and sits at the end of the briefing.
3. **One identity mark:** the greeting set large in Instrument Serif (already shipped in `components/fonts`),
   like a note from a person. Everything else stays in the app's tokens. One entrance (the greeting, then the
   rest), no keyframes, nothing on reduced motion.
4. **Progress from real rows only:** drafts (`scheduled_posts` status draft), waiting for approval (approvals),
   scheduled ahead, posted in the last 30 days (the platforms' own count). A count that can't be read is left out.
5. **Performance:** the latest posts on the brand's busiest platform that report the same number (views, else
   interactions), against their own median. Bars, one axis, a median line, the best post named. Fewer than three
   posts: no chart. Shown in the briefing and as a `performance` card in answers.
6. **"Make more like this" points at a real post.** The composer can attach one of the brand's recent posts. The
   server finds that post in what it read from the platform (the client sends only platform and id), gives it to
   the model, and a like or dislike saved from that message carries the post (`Remembered.ref`). The best recent
   post also has a direct "More like this" button that saves a like with no AI call. `managerLines` prints the post
   with the like, so every writer sees the example. Not a second store: Ask SOCIA's gallery choices
   (`brand_detail.creative`) stay as they are; they count style picks, not the customer's own posts.
7. **Since we last spoke:** from the person's own conversation row (`updated_at`), what went out since and how the
   best of it compares with the usual. Nothing when they were here in the last six hours.

## Steps

- [x] `PostRef` on remembered likes and dislikes, `refLine` in `managerLines`
- [x] Pure builders: `postsFrom`, `performanceFrom`, `sinceFrom`, `countsFrom`, loaded in `loadManager`
- [x] Ask route: attached post resolved server side, passed to the facts and to saved likes; `performance` card
- [x] Changes route: `ref` resolved server side for the direct "More like this"
- [x] The desk layout, notebook, greeting, since line, counts, performance chart, post picker
- [x] Lab fixtures and scripted replies for the new parts; tests for the pure builders
- [x] Checks: types, lint, tests, browser (desktop and phone, light and dark, keyboard, reduced motion)

## Checked in the lab (2026-12-17, flagship)

Desktop 1440 light: the desk (briefing left, notebook right, sticky), greeting, "since we last spoke", counts, the
chart with its hover note, "More like this" saved and undone (the notebook marks it, then drops it), a post attached
from the picker and "Make more like this" saved as a like that keeps the post, a performance question answered with
the chart card, a change of course approved and marked in the notebook. Phone 375 dark: one column, no sideways
overflow, notebook after the briefing, hidden in the conversation with "Our strategy" in the header. New brand: no
chart, no picker, no "since", approvals count left out. Member: no "More like this", notebook read-only. No console
errors. Signed out: `/manager` redirects, the APIs answer 401. Found and fixed through a test: Undo of a like that
keeps a post was refused (the stored post came back with its fields in another order).

Not run: a real conversation on a real account (spends Ask SOCIA credits; Noah's call), real post pictures from
Instagram in the picker (the lab has none; links that stop loading fall back to the format name).

# Intelligence redesign (2026-12-17, branch socia-manager-intelligence)

Noah's brief "Complete SOCIA Manager redesign: from dashboard to AI intelligence system", with his JARVIS app
screenshot as the reference (a dotted particle sphere in a hairline ring, one state word, the conversation beside
it). Visual and interaction change only: every capability, route, permission and credit rule stays as it is.

Decisions
- **Dark in every theme.** The manager sets the app's dark tokens on `<html>` while it is open and restores the
  person's theme when they leave, so the headbar, drawers and pickers match. Near-black ground from the dark tokens.
- **The sphere is SOCIA's.** Canvas, no library, adapted from Noah's own JARVIS `Orb.tsx`. It moves only to show what
  is really happening: idle (slow, dim), listening (the person is typing or the microphone is on), thinking (waiting
  for the first word), reading your post (waiting, with a post attached), writing (the answer is streaming), making
  the plan (the Planner engine is writing days), saving (a change is being saved), ready (a short beat after an
  answer or a save). Reduced motion: drawn once, still, colour still changes. Recorded as exception 18.1 in the
  anti-slop standard.
- **A week ring, not a decoration.** The hairline ring around the sphere carries the plan's week: one tick per day,
  a dot per planned post (filled when posted, ring when planned), today marked. Focusable, opens the week.
- **Nothing permanent but the sphere, one sentence and the input.** Strategy, this week, results, what needs you
  and what SOCIA knows open as views on a stage when asked for (a lens under the input, or the cards an answer
  points to), and close back to the sphere. No AI call to open a view; views are the same parts, restyled.
- **The conversation moves to a column** when a view is open (desktop), the stage is a sheet on the phone.
- **Voice** uses the browser's own speech recognition (`components/studio/useSpeech.ts`), shown only where the
  browser has it. No new services.

Steps
- [x] Sphere + week ring + state model.
- [x] Workspace rewrite: home, conversation, stage views, lenses, voice, theme.
- [x] Restyle the parts for the stage; PlanRun reports when it is working.
- [x] Lab fixtures; exception written into the standard.
- [x] Checks: types, lint, tests, lab browser (desktop, phone, keyboard; reduced motion in code only), real conversation on
      Salvo's Pizza (Noah asked for real conversations in the brief; any saved test change is undone).

Landed 2026-12-18 (branch socia-manager-intelligence). The dark room is a theme rule, not a component effect:
`isDarkOnly` in lib/appearance.ts, painted by the head script and ThemeProvider (the provider repainted over a
component effect). On wide screens the conversation sits beside a large sphere; a view opens beside the conversation.
On narrow screens a view is a sheet, and an answer's view waits behind its button so it never covers the reply.
Checks done in the lab: desktop and phone, every view, a saved preference with Undo, a plan built on the stage,
keyboard (focus into a view, Escape back to the input). Reduced motion is held still in code (one draw per state);
not toggled in the browser here. The real conversation was run on 2026-12-20, below.

## Real conversation, 2026-12-20 (Salvo's Pizza, live, two messages, Noah's OK)

Worked: the sphere followed the work (listening, thinking, writing, ready), Results and then Strategy opened by
themselves, the numbers matched the account's own posts, and "I want more behind-the-scenes videos" was saved as a like.

Found, and fixed with tests that first failed:
- Undo refused every remembered like, dislike or rule ("This was changed again since"). The database hands a saved row
  back with its keys in another order, and the check compared the raw text. The lab never stores, so it never showed.
- The newest message's card (with Undo) sat behind the input.
- "What's working" said no format has 3 posts when the formats had been compared and none was ahead.
- "Nothing was saved" showed under an answer that only mentioned "what we saved" earlier.

The test like was removed with Forget; the remembered list and every field matched the start. The two messages stay in
that brand's conversation. Not run: voice, reduced motion in a browser.

## Real plan, 2026-12-20 (Salvo's Pizza, live, Noah's request)

"Give me my content plan for next week" made 6 posts for December 21 to 26 in 2 min 26 s for 45 credits. The plan was
in the Planner, nothing was scheduled or published.

Fixed: the reasons showed internal codes (an experiment's id, "P13"); the progress line stood at "6 of 6 are written"
for 50 seconds while the week's summary was written; a "Saved" card stayed after its preference was removed with Forget.

The plan was written for YouTube (364 subscribers) and not Instagram (12,074 followers), because the Manager took the
first platform in the account-wide saved list. Noah's decision, 2026-12-20: a plan from the Manager is for the brand's
biggest connected audience (`biggestPlatform` in `lib/planPlatform.ts`), and the plan says which platform and why. When
no count can be read it keeps the account's choice. The plan after onboarding and a forced weekly run follow the same
rule (`planInputsFor`); the Sunday job itself only sends a reminder since 2026-11-23. The Planner's form still starts
from the account's list, where it can be seen and changed. Naming a platform in the message isn't read yet.

Run again for Instagram the same day: 6 Reels, 45 credits, 137 s. It showed post codes ("[P13]") in the audit, goals and
concepts too. `lib/plainReason.ts` now drops a code beside words that name the post, and says the post's own words (or
"an earlier post") where the code stood for it, when a plan is saved and when an older one is shown. The evidence list
keeps its codes, because it lists each post by its code.
