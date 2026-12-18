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

- [ ] A real conversation and a real plan run on a real account. Not run: it spends AI credits, and the local key has none. The lab (`/dev/manager-lab`) runs the real save, undo, approval and Planner-step code with the model's words scripted.
- [ ] Conversation kept across visits: the thread API saves to `conversations`; checked by type and code only, not signed in.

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
