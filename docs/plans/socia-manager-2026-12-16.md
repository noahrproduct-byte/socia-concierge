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
