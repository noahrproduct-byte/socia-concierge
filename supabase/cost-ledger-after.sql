-- The second step of supabase/cost-ledger.sql, run after it and NOT inside a transaction (each statement on
-- its own): the indexes this version adds, built CONCURRENTLY so writers never wait for them, and the rules
-- added NOT VALID checked for the rows already there (VALIDATE takes no lock that stops writes). Safe to run
-- again. Until it has run, everything works; the sweep's and the recorder's lookups are slower and the old
-- rows' rules are unchecked.

-- The sweep's overdue reservations.
create index concurrently if not exists cost_ledger_expiry_idx on public.cost_ledger (expires_at) where status = 'reserved';
-- Spend by source for reports.
create index concurrently if not exists cost_ledger_source_settled_idx on public.cost_ledger (source, settled_at) where status = 'settled';
-- An adjustment's corrected row.
create index concurrently if not exists cost_ledger_adjusts_idx on public.cost_ledger (adjusts) where adjusts is not null;
-- Shadow mode's would-be refusals.
create index concurrently if not exists cost_ledger_shadow_idx on public.cost_ledger (created_at) where would_refuse is not null;
-- A recorder finding its operation's reservation (socia_cost_record p_reservation_key).
create index concurrently if not exists cost_ledger_reservation_key_idx on public.cost_ledger (reservation_key) where reservation_key is not null;
-- The reconciler's Higgsfield and Vizard rows still open.
create index concurrently if not exists cost_ledger_provider_pending_idx on public.cost_ledger (provider, created_at) where status in ('reserved', 'uncertain');

alter table public.cost_ledger validate constraint cost_ledger_owner_deleted_anonymous;
alter table public.cost_ledger validate constraint cost_ledger_cost_known;
alter table public.cost_ledger validate constraint cost_ledger_guard_mode;
alter table public.cost_ledger validate constraint cost_ledger_would_refuse;
alter table public.cost_ledger validate constraint cost_ledger_guard_note;
alter table public.cost_ledger validate constraint cost_ledger_guard_object;
alter table public.cost_ledger validate constraint cost_ledger_reservation_key;
alter table public.cost_ledger validate constraint cost_ledger_micro_usd_sign;
