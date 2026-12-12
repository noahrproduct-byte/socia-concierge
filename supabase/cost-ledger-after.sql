-- The second step of supabase/cost-ledger.sql: two indexes for reports, and the rules that file added NOT
-- VALID checked against the rows already there. Nothing depends on it to work; until it has run, two admin
-- reports read more slowly and the old rows' rules are unchecked.
--
-- HOW TO RUN IT (Supabase SQL Editor), after cost-ledger.sql has run:
--   Run the numbered statements 1 to 10 below ONE AT A TIME: select one statement (from its number to its
--   semicolon), press Run, wait for "Success", then the next.
--   Why one at a time: the editor runs a pasted block as one transaction, and an index built CONCURRENTLY
--   (so writes never wait for it) can't run inside one. Pasting the whole file gives
--   "CREATE INDEX CONCURRENTLY cannot run inside a transaction block": that is harmless (nothing was changed);
--   run the statements one at a time instead.
--   Every statement is safe to run again.

-- 1. Spend by source, for the admin spend page.
create index concurrently if not exists cost_ledger_source_settled_idx on public.cost_ledger (source, settled_at) where status = 'settled';

-- 2. Shadow mode's would-be refusals, for the admin spend page.
create index concurrently if not exists cost_ledger_shadow_idx on public.cost_ledger (created_at) where would_refuse is not null;

-- 3.
alter table public.cost_ledger validate constraint cost_ledger_owner_deleted_anonymous;
-- 4.
alter table public.cost_ledger validate constraint cost_ledger_cost_known;
-- 5.
alter table public.cost_ledger validate constraint cost_ledger_guard_mode;
-- 6.
alter table public.cost_ledger validate constraint cost_ledger_would_refuse;
-- 7.
alter table public.cost_ledger validate constraint cost_ledger_guard_note;
-- 8.
alter table public.cost_ledger validate constraint cost_ledger_guard_object;
-- 9.
alter table public.cost_ledger validate constraint cost_ledger_reservation_key;
-- 10.
alter table public.cost_ledger validate constraint cost_ledger_micro_usd_sign;

-- ONLY IF statement 1 or 2 was interrupted (a closed tab, a timeout): Postgres can then leave that index
-- INVALID. Check with this query:
--   select indexrelid::regclass as invalid_index from pg_index
--    where indrelid = 'public.cost_ledger'::regclass and not indisvalid;
-- No rows: all is well, stop here. A row naming cost_ledger_source_settled_idx: run 1b, then statement 1 again.
-- A row naming cost_ledger_shadow_idx: run 2b, then statement 2 again.

-- 1b.
drop index concurrently if exists public.cost_ledger_source_settled_idx;

-- 2b.
drop index concurrently if exists public.cost_ledger_shadow_idx;
