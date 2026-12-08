# Editing knowledge: production database rollout

For Noah, who runs the SQL himself in the Supabase SQL editor. Nobody else has or asks for
production database access. Nothing here turns the editing knowledge system on: `EDITING_KNOWLEDGE`
stays off before and after, and enabling an account (a row in `editing_knowledge_accounts`) is not
part of this pack.

The files, all in `supabase/`:

| File | What it does | Writes? |
| --- | --- | --- |
| `editing-knowledge-precheck.sql` | The verdict (fresh, fully applied, partly applied) and everything in the way | No, read only |
| `editing-knowledge-baseline.sql` | Records the starting point: which of the pack's objects already exist, row counts, stored technique ids | One new server-only table |
| `edit-patterns.sql` | Step 1: the pattern table (only if it was never run) | Yes |
| `editing-knowledge.sql` | Step 2: the three libraries, the history, their rules | Yes |
| `editing-knowledge-seed.sql` | Step 3: 270 techniques, SOCIA's own 63 and, since branch p4-int, 207 staged Phase 4 research entries (SOCIA's own: 25 until 2026-12-07, 34 until branch ws-rules, whose 18 editor rules need its new `reach` column; 52 until branch ws-phase4, whose 2 combinations need its new `detail` column and whose 3 staged techniques need code that knows `reach = 'staged'`: run it only once the branch's code is deployed, and do not roll the code back below it afterwards without first deprecating the staged rows) | Yes |
| `editing-knowledge-rollout.sql` | Step 4: the account list (identical to PR #447's file) | Yes |
| `editing-knowledge-postcheck.sql` | Checks everything landed and nothing else changed | No, read only |
| `editing-knowledge-delete-fix.sql` | Replaces one function, so a brand or an account that has editing knowledge can be deleted. Needed once on any database where `editing-knowledge.sql` was applied before this fix was merged. Not checked by the precheck or the postcheck: its own last row reads `fixed = true` | One function replaced; no table or row touched |
| `editing-knowledge-rollback.sql` | Removes only what this pack created after the baseline | Yes |
| `editing-knowledge-test-preferences.sql` | Optional, later, not part of the rollout | Yes |

**What re-running the seed overwrites.** The seed SQL overwrites a stored technique whose seed version in the file is
higher than the one it last took. Rows raised so far: main (PR #524) raised six hook entries sent as text from seed
version 1 to 2 (`hero-shot-first`, `sound-of-the-action`, `strongest-line-first`, `question-hook`, `pov-premise-line`,
`matched-before-after`); branch p4-int raised fifteen editor rules from 1 to 2 (`ask-in-post-caption`,
`end-on-the-payoff`, `one-hero-hold`, `cut-on-action`, `hook-inside-three-seconds`, `short-text-lines`, `no-shot-drags`,
`ending-room-to-land`, `text-time-to-read`, `short-form-average-cut`, `energetic-quick-cuts`, `calm-premium-long-shots`,
`punch-in-for-variety`, `text-starts-and-ends-with-its-shot`, `safe-zone-for-text`) and the staged `slow-push-or-hold`
from 1 to 2, and left every entry sent as text as main has it. On a database that took the earlier versions, those rows
are overwritten and each one's `version` rises. For the six text entries that changes what a cut's model reads for an
account on the knowledge switch: the knowledge block prints each technique's version, so their `v` label rises (and
their content is the new seed's). No account is on the switch today, so the seed SQL is run before any account is
switched on, and the paid evaluation in the consolidated testing stage is run against the seeded versions. Editor
rules and staged rows are never sent, so for them only the stored row and the decision record's version change. An
admin's correction to any of these rows made through the store is overwritten by the higher seed version (the history
keeps it), and a rollback does not undo these overwrites: it leaves a row the seed raised as it is.

How to run any of them: Supabase dashboard, SQL Editor, New query, paste the whole file, Run. The
editor shows only the last result of a file, so each file is written to end in one table: the
precheck and postcheck are one query each, read from the top; the baseline and the rollback end with
a table of what they did.

## Step 1: the precheck (every path starts here)

Open `editing-knowledge-precheck.sql`, paste, Run.

The first row is the verdict, in the `result` column:

- `nothing applied (fresh)`: none of the pack's objects is there. Go to path A.
- `fully applied (steps 1 to 3); step 4 not run yet`, or `fully applied`: go to path B. This is the
  likely one: the live admin page already shows the seeded techniques.
- `partly applied`: go to path C.

On the same row, `found` gives each file's state and `expected` says what to run next, in order. The
second row counts `STOP` rows: it must say `0` and `ok`. If it does not, stop there and send the
STOP rows; each says what is wrong. `edit_patterns` being there already never makes the database
"partly applied": it is the pattern library's table and the app writes it.

The precheck also shows the rows already in each table the files touch (`rows in ...`) and an
`edit_patterns fingerprint now`. Nothing to write down: the baseline records them.

For every file step below, type this as the first line of the new query, then paste the file under
it:

```sql
set lock_timeout = '5s';
```

It makes the file give up, rather than wait, if a busy session holds a table it needs ("Locks"
below). A good result is "Success. No rows returned" (or a table, for the baseline). Notices such as
"column already exists, skipping" are normal. "canceling statement due to lock timeout" means
nothing changed: wait a minute and run the same file again.

## Path A: fresh

2. `editing-knowledge-baseline.sql`. Good: a table whose first row is `baseline / recorded`.
3. `edit-patterns.sql`, only if the verdict row's `run next` lists it (step 1 `not applied`).
   Otherwise skip it: the table is there and holds brands' patterns.
4. `editing-knowledge.sql`.
5. `editing-knowledge-seed.sql`.
6. `editing-knowledge-rollout.sql`.
7. The postcheck (below).

## Path B: fully applied (likely)

The files were run earlier, by hand, before any baseline existed. Steps 1 to 3 are there; only the
account list may be missing.

If the verdict is `fully applied (steps 1 to 3); step 4 not run yet`, to add just the account list:

2. `editing-knowledge-baseline.sql`. It records the hand-applied objects as already there, so a
   rollback later never removes them.
3. `editing-knowledge-rollout.sql`. Only this file: it needs `auth.users` and nothing from the
   other files, creates one table and touches no other table's rows.
4. The postcheck.

If the verdict is `fully applied`: nothing to apply. Run the postcheck alone.

On either `fully applied` verdict, also run `editing-knowledge-delete-fix.sql` once (any time; it does not depend
on the steps above). The files that were run by hand hold the function as it was before the fix, and neither the
precheck nor the postcheck reads a function's body, so a clean postcheck does not show that the fix is in. The
file's own last row does: `fixed = true`. Without it, deleting a brand or an account that has an editing preference
or a reference video fails.

Do not re-run `editing-knowledge.sql` here: it is safe, but every run briefly takes an exclusive lock
on `edit_patterns` ("Locks").

## Path C: partly applied

The rows under the verdict name, per file, exactly what is present and what is missing
(`partly applied: present (n)` and `partly applied: missing (n)`). Every file is safe to run again,
and a re-run completes a file that stopped halfway.

2. If any row says `STOP`, stop and send them.
3. `editing-knowledge-baseline.sql`. What is there now is recorded as already there, so the rollback
   will keep it.
4. The files the verdict's `run next` lists, in that order. It starts at the first file that is not
   complete and runs every later file too.
5. The postcheck.

If you want to know why a file stopped halfway before going on, send the two `partly applied` rows.

## The postcheck

Open `editing-knowledge-postcheck.sql`, paste, Run. A good result: the first row, `summary`, says
`0 FAIL rows of ...` and `ok`.

It checks every table, column, constraint, index, function, trigger and policy the four files
create; row level security on every table and each policy's rule (owner only); who may reach each
table and function; the brand key; the 34 seeded techniques (each once, at its seed version, one
"create" in the history, no duplicate ids or names).

How the existing rows are compared: the baseline recorded the row count of every table the pack
touches and an md5 fingerprint of every `edit_patterns` row (without the columns
`editing-knowledge.sql` adds). The files never write `edit_patterns`, `editing_preferences`,
`reference_videos` or `editing_knowledge_accounts`, so their counts must equal the recorded ones: a
difference is a FAIL. For `edit_patterns` a difference is only a note, because the niche scan writes
it while the app runs; the `edit_patterns latest updated_at` row tells which: a time after the
baseline means the app wrote it. With no baseline recorded (files run earlier by hand), the rows say
"compare by eye with the precheck" and nothing fails.

The postcheck is meant for right after the rollout. Once an account has been enabled (a row added to
`editing_knowledge_accounts`, a separate decision), its `rows in editing_knowledge_accounts` row
fails by design and says so: that FAIL is expected after enabling and means nothing went wrong.

Each row is filed under the step whose file makes the table it is about (`edit_patterns` under step
1, `editing_knowledge_accounts` under step 4); the open-policy count covers every table and is filed
under `all steps`.

The postcheck works on its own on a database where the files were applied earlier, with no precheck
or baseline.

Then: leave `EDITING_KNOWLEDGE` off. Turning it on, and adding an account to
`editing_knowledge_accounts`, are separate decisions.

## If a step errors

1. Stop. Do not run the next file.
2. Copy the error message.
3. Check for a stuck session (below) and clear it. The SQL editor can leave a session "idle in
   transaction" after an error, holding locks that block the app.
4. Run the precheck again. The verdict shows how far the file got.
5. Then either run the same file again (a re-run completes it), or roll back. If the error is not a
   lock timeout and you are not sure, roll back and report.

Whether the editor runs a pasted file as one transaction (all or nothing) or keeps the part before
an error was not checked. Both cases are covered: the tests stop each file halfway, and the
precheck, the re-run and the rollback all handle it.

### Stuck sessions and locks

First, what this role may see and do. Seeing another role's session (its state and last statement)
needs membership of `pg_read_all_stats`; without it those sessions show an empty `state` and
`<insufficient privilege>` as the statement, so a stuck one does not show up as stuck, and the
precheck's session row then says `note: cannot tell` instead of `ok`. Ending another role's session
needs `pg_signal_backend` (and a superuser's session cannot be ended by a role that is not one).

```sql
select current_user, pg_has_role('pg_read_all_stats', 'member') as sees_other_sessions,
       pg_has_role('pg_signal_backend', 'member') as may_end_other_sessions;
```

If either is `false`, the queries below still run but show or clear only this role's sessions:
stop and ask rather than guess.

See sessions idle in a transaction or waiting for a lock:

```sql
select pid, usename, application_name, state, now() - xact_start as open_for,
       now() - state_change as idle_for, wait_event_type, pg_blocking_pids(pid) as blocked_by,
       left(query, 200) as last_statement
from pg_stat_activity
where datname = current_database() and pid <> pg_backend_pid()
  and (state like 'idle in transaction%' or wait_event_type = 'Lock')
order by xact_start;
```

See who holds or waits for a lock on the tables this rollout touches:

```sql
select l.pid, l.relation::regclass as table_name, l.mode, l.granted, a.state,
       now() - a.xact_start as open_for, pg_blocking_pids(l.pid) as blocked_by
from pg_locks l join pg_stat_activity a on a.pid = l.pid
where l.locktype = 'relation' and l.pid <> pg_backend_pid()
  and l.relation in (select to_regclass(t) from unnest(array[
    'public.edit_patterns', 'public.workspaces', 'auth.users', 'public.editing_preferences',
    'public.editing_techniques', 'public.reference_videos', 'public.editing_knowledge_history',
    'public.editing_knowledge_accounts']) as t
    where to_regclass(t) is not null)
order by l.granted, a.xact_start;
```

Clear one stuck session by its pid (from the first query; only a session that is `idle in
transaction` or `idle in transaction (aborted)`, never an active one you do not recognise):

```sql
select pg_terminate_backend(12345);  -- the pid
```

Or clear every session that has sat idle in a transaction for over a minute:

```sql
select pid, pg_terminate_backend(pid) as cleared
from pg_stat_activity
where state in ('idle in transaction', 'idle in transaction (aborted)')
  and now() - state_change > interval '1 minute' and pid <> pg_backend_pid();
```

Ending a session rolls back whatever it had not committed, which for a stuck editor session is the
failed file. Nothing committed is lost.

## Rolling back

Run `editing-knowledge-rollback.sql`. It sets its own lock timeout; if it stops on the timeout, run
it again. It ends with a table: each object `removed` or `kept`, and why. Then run the precheck.

How it tells what this pack created from what was there before: the baseline recorded, before the
files ran, whether each of the pack's objects (table, column, constraint, index, function, trigger,
policy) already existed. The rollback removes an object only if the baseline recorded it as not
there and it is there now. Everything recorded as there is kept, whoever made it: a same-named table
and its rows, a same-named column with its values, a same-named index.

Without a recorded baseline it removes nothing and says so. That is the case for files run earlier
by hand: they were there before any baseline, so this rollback never removes them. (Removing an
installation made before the baseline is a separate decision, with its own reviewed file; not part
of this pack.) After it runs, it removes the baseline too, so a second run removes nothing.

What it does to data:

- It deletes no row of a brand's and no row that was there before the baseline. What it does delete
  is SOCIA's own: the rows of the tables it drops (below), and the seed's techniques added since the
  baseline.
- Two limits on `reach`. The rollback drops only columns the baseline recorded as added, so on a database
  whose baseline was taken before the `reach` column existed, take a new baseline with the current pack
  before running the seed, or `reach` stays after a rollback. And after the seed has run, do not roll the
  CODE back to a version from before `reach` and `detail` while the knowledge switch is on for any account: that code
  reads the editor rules, the staged techniques and the combinations as ordinary techniques and sends them in the knowledge block. Roll the SQL
  back first, or turn the switch off first.
- It drops whole tables only if this rollout created them. It refuses, stopping with a message and
  changing nothing, while any table it would drop holds a brand's data: any row in
  `editing_preferences`, `reference_videos` or `editing_knowledge_accounts` (an enabled account), or
  a row of `editing_knowledge_history` about a brand's preferences, references or patterns. Also
  while a column it would drop from a kept table (on `edit_patterns`: `workspace_id`,
  `contradictions`, `explanation`, `explanation_basis`, `reference_ids`; on `editing_techniques`:
  `seed_version`, `reach`, `detail`) holds any value other than its default. The message says which. Do not delete
  those rows to make it run: ask.
- Dropped with their rows, as they hold no customer data: `editing_techniques` (the seed's
  techniques, any an admin added, and any admin change to them), `editing_knowledge_history` while
  it holds only the techniques' history, and `edit_patterns` while it is empty. The new tables hold
  no customer data until something writes them, and nothing does while `EDITING_KNOWLEDGE` is off.
- If `editing_techniques` was there before the baseline (for example `editing-knowledge.sql` was run
  by hand but not the seed), it stays, and the rollback deletes from it the techniques the seed added
  since the baseline (the baseline records every technique id already stored), with their history
  rows written since. An admin's change to one of those goes with it; the report counts them.
  Techniques that were there before, and any an admin made since outside the seed, stay. This is
  what lets the pack be applied again after a rollback: left behind without their seed version, the
  seed would treat them as an admin's and never update them.
- Columns the pack added to a table that stays are dropped with their contents (only after the
  check above found nothing in them). `version` and `change_*` are bookkeeping and are dropped
  whatever they hold; the report says how many rows held a value.
- Other rows the files added to, or changed in, a table that was there before stay: a technique the
  seed raised to a higher seed version, and history about what was there before.
- It never turns row level security off and never grants anything back, so access can only narrow.
  It does not restore a function body the files replaced, nor the old four-argument
  `socia_ek_history_write` that `editing-knowledge.sql` drops.
- It never touches `workspaces`, `auth.users`, `socia_guard_workspace_fk()` or any other object.
- After any rollback the pack can be applied again: run the precheck and follow its `run next`
  (tested from every state below).

`edit_patterns` and `edit-patterns.sql`: the earlier draft had a separate `edit-patterns-rollback.sql`.
It is gone, folded into the one rollback, because `edit_patterns` is written by the live app (the
niche scan, since PR #382) whatever `EDITING_KNOWLEDGE` says, so it may hold brands' patterns minutes
after it is made. The rollback drops it only if the baseline recorded it as not there (this rollout
ran `edit-patterns.sql`) and it holds no row, checked under an exclusive lock. With rows, it keeps the
table with its own definition and removes only what `editing-knowledge.sql` added to it.

## Later, optional: test preferences (do not run until Noah confirms the brands)

Not part of the rollout. Only after Noah has confirmed which account and brand to use, and that they
may be used.

`supabase/editing-knowledge-test-preferences.sql` stores a small set of test preferences for one
brand. Two sets, one per brand, contrasting in substance:

- Set A, a founder-led storytelling brand (talking head, software demonstrations): shots held 2.5 to
  6 s, hard cuts with almost no effects, music far under the voice (0.12), captions mid frame with no
  box, demo labels at the top.
- Set B, a restaurant brand (food preparation, cinematic product content): cuts with a push in,
  music carrying the video (0.7), one serif line low in the frame. No pacing: food preparation is
  what the footage shows, which a stored preference cannot express, and the brand's description
  names no pacing, so shot lengths are decided per video.

Every property is one the capability map marks fully supported, and every value is one the store
accepts (tested). To use one: copy only that set's statement, replace `OWNER-ID` and `BRAND-ID`
with the real ids, Run. Left unreplaced, it errors and stores nothing; a brand its owner does not
own stores nothing; run as a whole file, it stops at the top. Safe to run again. Its `remove`
statement deletes only that set's rows for that brand.

Once a set has been stored, the rollback refuses, and removing them does not make the rollback run:
the store and the removal each write rows about that brand to `editing_knowledge_history` (a
`create`, then a `remove`, per preference), and the rollback refuses while that table holds any row
about a brand (it never deletes a brand's history). So store a set only once rolling the pack back
is no longer wanted, or decide first. Do not delete the history to make the rollback run.

## Locks

Measured on the test database (Postgres 18, `editingKnowledgeSqlPack.test.ts`, "locks on existing
tables"). The precheck prints the production version; the lock levels are the same on the Postgres
versions Supabase runs, but were not measured there. On tables of a few thousand rows each statement
takes milliseconds. If the editor runs a file as one transaction, every lock is held until the whole
file finishes (well under a second on the test database).

The real risk is not how long a lock is held but the queue: if another session holds a conflicting
lock (a long query, or a stuck editor session), the file waits, and every later query on that table
waits behind it. That is why every file step starts with `set lock_timeout = '5s'` and the rollback
sets its own.

Existing tables only (the new tables are invisible to the app until the files finish):

| Statement | File | Table | Lock | Blocks |
| --- | --- | --- | --- | --- |
| row counts, fingerprint | precheck, baseline, postcheck | edit_patterns and the others | ACCESS SHARE | nothing |
| `create table editing_knowledge_rollout_baseline` (no foreign key) | baseline | none existing | none | nothing |
| `create table if not exists edit_patterns` (already there) | edit-patterns.sql | edit_patterns | none | nothing |
| `add constraint ... check` (only if missing) | edit-patterns.sql | edit_patterns | ACCESS EXCLUSIVE | reads and writes, while every row is checked |
| `create index if not exists edit_patterns_scope_idx` (already there) | edit-patterns.sql | edit_patterns | SHARE | writes, an instant |
| `alter table edit_patterns enable row level security` | edit-patterns.sql | edit_patterns | ACCESS EXCLUSIVE | reads and writes, an instant |
| `revoke` / `grant` on edit_patterns | edit-patterns.sql | edit_patterns | ACCESS SHARE | nothing |
| `create table editing_preferences` / `reference_videos` (foreign keys to `auth.users` and `workspaces`) | editing-knowledge.sql, first run only | auth.users, workspaces | SHARE ROW EXCLUSIVE | writes to them (sign-ups, sign-in updates, brand edits), not reads |
| `create table editing_knowledge_history` (foreign key to `workspaces`) | editing-knowledge.sql, first run only | workspaces | SHARE ROW EXCLUSIVE | writes, not reads |
| `alter table edit_patterns add column if not exists workspace_id ... references workspaces` | editing-knowledge.sql | edit_patterns; workspaces (first run) | ACCESS EXCLUSIVE; SHARE ROW EXCLUSIVE | edit_patterns reads and writes; workspaces writes. Checks every row (all empty) |
| five more `add column if not exists` on edit_patterns (constant defaults: no rewrite) | editing-knowledge.sql, every run | edit_patterns | ACCESS EXCLUSIVE | reads and writes, an instant; taken even when the column exists |
| `create index if not exists edit_patterns_workspace_idx` | editing-knowledge.sql | edit_patterns | SHARE | writes, while the index builds |
| `add constraint edit_patterns_explanation_basis_check` | editing-knowledge.sql, first run only | edit_patterns | ACCESS EXCLUSIVE | reads and writes, while every row is checked |
| `drop trigger if exists` / `create trigger ek_b_version on edit_patterns` | editing-knowledge.sql, every run | edit_patterns | ACCESS EXCLUSIVE / SHARE ROW EXCLUSIVE | reads and writes, an instant |
| `create or replace function socia_ek_pattern_workspace` | editing-knowledge.sql | workspaces | ACCESS SHARE | nothing |
| the seed | editing-knowledge-seed.sql | none existing | none | nothing |
| `create table editing_knowledge_accounts` (foreign key to `auth.users`) | editing-knowledge-rollout.sql, first run only | auth.users | SHARE ROW EXCLUSIVE | writes to auth.users (sign-ups, sign-in updates), not reads |
| re-run of editing-knowledge-rollout.sql | editing-knowledge-rollout.sql | none existing | none | nothing |
| rollback: lock and count a table it may drop, drop trigger, constraint, index and columns on edit_patterns | rollback | edit_patterns | ACCESS EXCLUSIVE | reads and writes, an instant |
| rollback: drop `workspace_id` and the new tables (removes their foreign keys) | rollback | workspaces, auth.users | ACCESS EXCLUSIVE | reads and writes on both, including sign-in, an instant |

Policy changes touch only the new tables. No statement rewrites an existing table. The only existing
rows any file writes: `editing-knowledge.sql` sets `change_by` to null on rows of its own three
tables that hold one (the precheck counts them; zero on a fresh database).

## What the tests prove

`supabase/tests/editingKnowledgeSqlPack.test.ts`, on the test database (PGlite, every migration in
production order up to these files, the authorization test customers, three `edit_patterns` rows as
the niche scan and the study leave them). The pack's file order lives in that test file, not in
`harness.ts` MIGRATIONS; `harness.ts` gains only a `stopBefore` option.

- The precheck and postcheck run inside a READ ONLY transaction and take only ACCESS SHARE locks.
- Fresh: the verdict says `nothing applied (fresh)`, `run next` lists the files (without
  `edit-patterns.sql` when it is there); baseline; apply; the postcheck has no FAIL and its row
  comparisons say `ok`; every row of every table that existed is unchanged, row by row; the precheck
  then says `fully applied`; everything applied twice (baseline included) changes neither the
  catalog nor a row; the rollback returns the catalog exactly to the start (tables, columns,
  constraints, indexes, policies, triggers including foreign key triggers on `workspaces` and
  `auth.users`, functions, grants, types, comments) with every row intact; a second rollback says
  `nothing removed`; apply, rollback, apply works.
- The postcheck fails when a table the files never write changed its row count; for an enabled
  account the row says that is expected after enabling. Its access rows are filed under each table's
  own step.
- Without a baseline: on a never-applied database the rollback removes nothing and says so; with a
  baseline but nothing applied, it removes only the baseline.
- Applied earlier by hand (no baseline): the verdict is `fully applied (steps 1 to 3); step 4 not run
  yet`; the rollback keeps everything; baseline, then step 4 alone, passes the postcheck; the rollback
  then removes only `editing_knowledge_accounts` and the baseline. The postcheck alone on four
  hand-applied files has no FAIL. With only `editing-knowledge.sql` run by hand, then baseline, seed
  and step 4, an admin's edit to a seed technique and an admin's own technique: the rollback removes
  the 34 seed techniques (counting the edited one) and their history, keeps the admin's technique
  unchanged, returns the catalog to the hand-applied one, and applying again as the precheck says
  passes the postcheck (every technique at its seed version, one create each) with the precheck
  `fully applied`.
- `edit_patterns` never applied: the verdict lists step 1; all files apply; the rollback returns
  exactly to the start. If the niche scan wrote patterns since, it keeps `edit_patterns` and its rows
  and removes only what `editing-knowledge.sql` added.
- Partly applied, by stopping each file halfway (edit-patterns.sql before its index;
  editing-knowledge.sql before sections 2, 3, 4, 5, 7 and 9; the seed after its column; the account
  file before its comment): the verdict is `partly applied`, the file's present and missing rows are
  filled, `run next` starts at that file; baseline, apply, postcheck pass; the rollback returns the
  catalog to the partial state except that row level security and revokes on kept tables stay on
  (and a table comment); every row that was there is still there; then, twice over, applying again
  as the precheck's `run next` says passes the postcheck and the precheck reads `fully applied`.
- Same-named objects there before the pack, with rows: a table of another shape (precheck stops; the
  rollback keeps it and its rows); a same-shaped `editing_techniques` with an admin's technique (kept
  with that row, exactly as it was, and applying again passes); an `edit_patterns.explanation` column with a value (kept with its value, catalog
  back to the start); an index of the same name with another definition (kept as it was); an index
  name taken on another table (precheck stops).
- The rollback refuses, changing nothing, for: a brand's preference, a reference video, an enabled
  account, a value in an added `edit_patterns` column, a pattern's history row.
- The precheck stops on: a check constraint name of the files on another table; `edit_patterns` with
  a different shape; an `edit_patterns` row its checks would refuse; an unknown `socia_ek_` function;
  a missing `socia_guard_workspace_fk()`.
- Locks on `edit_patterns`, `workspaces` and `auth.users` for each file are the ones in the table above.
- Every object the four files add is listed in the precheck, baseline and postcheck; the three share
  their lists word for word; their seed list matches `lib/editingKnowledge/seed/techniques.ts`;
  `editing-knowledge-rollout.sql` matches PR #447's file (md5).
- The test preferences: placeholders left, or the whole file run, store nothing; one set stores rows
  for one brand only; a re-run stores nothing; a brand its owner does not own stores nothing; another
  brand's preference is untouched; every value parses with the store's schema and uses only fully
  supported capabilities; the two sets differ in shot length and music level; the removal removes
  only its own set. Stored and removed again, the set leaves 10 history rows and the rollback still
  refuses, as the file and this guide say.
- The precheck's stuck-session row: `ok` with only its own session, `note: cannot tell` beside a
  session of another role it cannot see, `STOP` beside a visible session idle in a transaction
  (other sessions stood in by a temporary view).
- The stuck-session, lock and role queries in this guide run on Postgres.

Row level security and brand isolation of the new tables, tested elsewhere (not repeated):

- `supabase/tests/editing-knowledge.test.ts`: "Test B: two brands, each reads only its own Editing
  DNA" ("through the store", "through row-level security, with no filter at all"); "Test K:
  cross-customer access is refused" ("B cannot read, insert into, update or delete A's rows (RLS)",
  "the workspace guard alone refuses moving a row into another customer's workspace", "the store
  given B's context never returns or changes A's rows", "signed-out visitors and signed-in sessions
  cannot reach techniques or history"); "one owner, two brands: W1 never sees or changes W2" (owner,
  Member, Admin and job: "lists, reads and finds only W1", "cannot change or remove W2's entries",
  "reads no history of W2's entries"; "W2's owner context sees W2 only, and pattern history is
  brand-filtered both ways"); "versioning and history" ("an entry cannot be moved to another owner or
  brand, even by the server", "edit_patterns gains its columns and counts its versions"); "who made a
  change cannot be planted or carried to another row" ("a session's delete is always that session,
  whatever it names").
- `supabase/tests/editingKnowledgeSeed.test.ts`: "is still out of reach of signed-out and signed-in
  sessions".
- `supabase/tests/editingKnowledgeRetrieve.test.ts`: "test B through retrieval: the store's brand
  filter is a wall"; "another brand's workspace-scoped pattern in the same scope never reaches this
  brand".
- `supabase/tests/rerun.test.ts`: "re-running a migration keeps every security fix".

Added in `editingKnowledgeSqlPack.test.ts`, as they were missing: a signed-in customer calling
`socia_ek_remove_reference` with another customer's reference removes nothing; the account list
cannot be read, added to or emptied by signed-out visitors or signed-in customers, only by the
server.

## Risks found in the existing files

None needed a change to the files. What to know:

1. **Locks on `auth.users` and `workspaces`.** The first run of `editing-knowledge.sql` and of
   `editing-knowledge-rollout.sql` takes SHARE ROW EXCLUSIVE on them (new foreign keys), which pauses
   sign-ups, sign-in updates and brand edits while the file runs. No apply file sets a lock timeout,
   so behind a busy session it would wait and make sign-ins queue. Covered by the `set lock_timeout`
   line. The rollback takes ACCESS EXCLUSIVE on both, and sets its own timeout.
2. **Every re-run of `editing-knowledge.sql` takes ACCESS EXCLUSIVE on `edit_patterns`**, even when
   nothing is missing (`add column if not exists` locks before it checks; the trigger is dropped and
   made again). Brief, but not free on a busy table. Path B does not re-run it.
3. **The version trigger on `edit_patterns` changes how updates behave**: each update bumps
   `version`, writes a history row, and a row's `workspace_id` cannot change once set. The app today
   only deletes and inserts `edit_patterns` rows (`lib/editPatterns/store.ts`), so nothing it does now
   changes. A side effect for the rollback: such a history row is a brand's data, so it refuses.
4. **`workspace_id` on `edit_patterns` cascades**: deleting a workspace deletes its patterns that
   carry its `workspace_id`. No row carries one today.
5. **Constraint guards look a name up across the whole database**, not on their own table. A check
   constraint of the same name on another table makes the file skip it silently. The precheck
   reports this as STOP; likewise an index name taken by another table. None is expected.
6. **The files assume Supabase's default grants** (`authenticated` may use new tables, limited by the
   policies). If production's defaults differ, the owner's own session could not use its rows; the
   postcheck reports that as FAIL.
7. **`editing-knowledge.sql` drops the old four-argument `socia_ek_history_write`** if it is there;
   no rollback brings it back. Nothing uses it.

## Not verified

- Anything about the real production database: which files ran and how completely, its Postgres
  version, its default grants, its row counts, whether a same-named object exists. The coordinator
  saw the seeded techniques and the capability map on the live admin page (read only), so steps 2
  and 3 look applied; the precheck is there to tell exactly.
- Whether the Supabase SQL editor runs a pasted file as one transaction. The pack is safe either way.
- That `query_to_xml` (used by the check files to read tables that may not exist) is allowed for
  the SQL editor's role in production. It is standard Postgres and works on the test database.
- Lock levels and timings on production: measured on Postgres 18 in the test process only.
- Whether the SQL editor's role in production is a member of `pg_read_all_stats` and
  `pg_signal_backend` (needed to see and end other roles' stuck sessions). The guide's first query
  in "Stuck sessions and locks" shows it; the precheck's session row says `note: cannot tell` when
  it cannot see them. On the test database there is one session, so the hidden case is tested with
  a stand-in view.
- The test preferences file has not been run anywhere but the test database, and no account, brand,
  footage authorization or production permission is assumed.
