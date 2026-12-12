-- One ledger for every paid provider operation SOCIA makes (lib/costLedger):
-- Claude calls (web searches folded into the same row), AssemblyAI
-- transcription, ElevenLabs music and voice, Higgsfield generations, Vizard
-- clipping and Microlink page captures. Each row says who it was for, which
-- feature and model, whether a person, an automatic job or a free feature
-- caused it, what it cost and in which units.
--
--   status        reserved   money set aside before a provider call (not yet paid)
--                 settled    the call is done; micro_usd is its cost, or
--                            cost_unknown says nobody knows it
--                 released   the call never reached the provider (micro_usd 0)
--                 uncertain  the outcome is unknown (a timeout after sending);
--                            the reserved amount keeps counting until the row
--                            is settled or released
--   micro_usd     the cost in millionths of a dollar; null while pending, and
--                 null on a settled row only when cost_unknown is true, so an
--                 unknown cost never reads as a confident zero. A cost that is
--                 SOCIA's estimate rather than the provider's bill carries
--                 units.estimated = true.
--   idempotency_key   one row per key, so a retried webhook or poll records once.
--   owner_deleted     the account that paid was deleted. When an account is
--                 deleted its foreign key sets user_id to null, and a trigger
--                 (socia_cost_forget_owner) clears with it everything else
--                 that could tie the row to that account: workspace_id,
--                 ref_id (the job's id) and idempotency_key (which holds job
--                 ids). What is left is anonymous: provider, feature, model,
--                 source, job name, status, amounts, units and timestamps.
--                 A row whose owner was deleted while its call was in flight
--                 is written this way from the start (lib/costLedger/store.ts).
--                 user_id is null on these rows too, so "SOCIA's own system
--                 work" is user_id is null AND NOT owner_deleted.
--
-- What a ceiling counts (socia_cost_counted), the one rule for every sum:
--   reserved and uncertain rows   their reserved amount, whatever period they
--                                 were made in, until settled or released
--   settled rows                  their cost, in the period they were settled
--                                 (settled_at); a settled row with an unknown
--                                 cost counts its reserved amount (0 for a
--                                 recorded row), the best figure there is
--   released rows                 nothing
--
-- What is guaranteed:
--   - socia_cost_reserve takes the system lock and then the owner's lock, on
--     every call, for the rest of its transaction. Two reservations therefore
--     never sum the ledger at the same time, and none can pass an account or
--     a system ceiling because of another reservation. The lock is taken even
--     without a system ceiling, so no caller has to remember to pass one for
--     the guarantee to hold; the price is that reservations run one at a
--     time. What they sum under the lock is read through partial indexes
--     (pending rows; rows settled in the period), not a table scan, but the
--     system total still reads every row settled in the period. Reservations
--     are for a few expensive jobs, not every call; if that ever becomes slow,
--     a running total per period is the next step.
--   - socia_cost_record takes no lock. It records a cost that has already
--     happened and can't be refused, so it never waits behind reservations.
--     A record committed while a reservation is summing is not in that sum:
--     a ceiling can be overshot by calls that were already paid for, never
--     by money that a reservation let through.
--   - One row per idempotency key across every function. A key that already
--     belongs to another owner is refused ('key_conflict') instead of raising.
--
-- This file measures and prepares: nothing here stops a customer. The reserve
-- function can refuse past a ceiling, but no customer action calls it yet.
--
-- Server only: RLS is on with no policies, the browser roles have no grants,
-- and every function is the service role's. Run after ai-spend.sql. Deploy
-- first or after, either order works (the code records nothing until this
-- has run). Safe to run again, over itself or over any earlier version of
-- this file (supabase/tests/costLedgerUpgrade.test.ts installs the first).

begin;

create table if not exists public.cost_ledger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  settled_at timestamptz null,
  -- the account that pays (the brand's owner); null for SOCIA's own system work
  user_id uuid null references auth.users (id) on delete set null,
  workspace_id uuid null,
  provider text not null check (provider in ('anthropic', 'assemblyai', 'elevenlabs', 'higgsfield', 'vizard', 'microlink', 'other')),
  feature text not null check (char_length(feature) between 1 and 80),
  model text null check (model is null or char_length(model) <= 120),
  -- user: a person pressed something; background: an automatic job; free: a feature that charges no credit
  source text not null check (source in ('user', 'background', 'free')),
  -- the automatic job this ran inside (lib/jobBudget.ts currentJob), if any
  job text null check (job is null or char_length(job) <= 80),
  status text not null check (status in ('reserved', 'settled', 'released', 'uncertain')),
  reserved_micro_usd bigint not null default 0 check (reserved_micro_usd >= 0),
  micro_usd bigint null check (micro_usd is null or micro_usd >= 0),
  -- true only on a settled row whose cost nobody knows (micro_usd is then null)
  cost_unknown boolean not null default false,
  -- tokens_in, tokens_out, cache_read, cache_write, web_searches, audio_seconds,
  -- characters, clip_minutes, requests, images, retried, estimated, price_basis ...
  units jsonb not null default '{}'::jsonb check (jsonb_typeof(units) = 'object'),
  -- what the row is about: ('clip_job', <id>), ('generation_job', <id>), ('action', <name>) ...
  ref_kind text null check (ref_kind is null or char_length(ref_kind) <= 40),
  ref_id text null check (ref_id is null or char_length(ref_id) <= 120),
  idempotency_key text null unique check (idempotency_key is null or char_length(idempotency_key) between 1 and 200),
  -- credits the customer was charged for this, when known
  credits integer null check (credits is null or credits >= 0)
);

-- Columns and rules added after the first version of this file, so running it over any earlier
-- version brings the table to this one.
alter table public.cost_ledger add column if not exists cost_unknown boolean not null default false;
alter table public.cost_ledger add column if not exists owner_deleted boolean not null default false;
-- A deleted owner's row keeps nothing that points at the account or its jobs.
alter table public.cost_ledger drop constraint if exists cost_ledger_owner_deleted_anonymous;
alter table public.cost_ledger add constraint cost_ledger_owner_deleted_anonymous check (
  not owner_deleted or (user_id is null and workspace_id is null and ref_id is null and idempotency_key is null)
);
alter table public.cost_ledger drop constraint if exists cost_ledger_cost_known;
alter table public.cost_ledger add constraint cost_ledger_cost_known check (
  (status in ('reserved', 'uncertain') and micro_usd is null and not cost_unknown)
  or (status = 'released' and micro_usd is not null and not cost_unknown)
  or (status = 'settled' and (micro_usd is null) = cost_unknown)
);

-- Per owner by month; per feature per day. The four sums a ceiling takes each have their own index:
-- pending rows and rows settled since the period began, for one owner and for everyone.
-- (cost_ledger_pending_idx was the first version's name; the two pending indexes below replace it.)
drop index if exists public.cost_ledger_pending_idx;
create index if not exists cost_ledger_owner_idx on public.cost_ledger (user_id, created_at);
create index if not exists cost_ledger_feature_idx on public.cost_ledger (feature, created_at);
create index if not exists cost_ledger_owner_settled_idx on public.cost_ledger (user_id, settled_at) where status = 'settled';
create index if not exists cost_ledger_owner_pending_idx on public.cost_ledger (user_id, created_at) where status in ('reserved', 'uncertain');
create index if not exists cost_ledger_settled_idx on public.cost_ledger (settled_at) where status = 'settled';
create index if not exists cost_ledger_all_pending_idx on public.cost_ledger (created_at) where status in ('reserved', 'uncertain');

-- Functions whose arguments or result changed since the first version: dropped by their old exact
-- signatures so no stray overload is left behind, then created again below.
drop function if exists public.socia_cost_counted(text, bigint, bigint);
drop function if exists public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer);

alter table public.cost_ledger enable row level security;
revoke all on public.cost_ledger from public, anon, authenticated;
grant all on public.cost_ledger to service_role;

-- When an account is deleted, the foreign key's ON DELETE SET NULL updates each of its rows (Postgres runs
-- referential actions as ordinary row updates, so row triggers fire). This trigger clears, in the same update,
-- everything else that would let the rows be grouped as that account's history, and marks them owner_deleted.
create or replace function public.socia_cost_forget_owner()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.user_id is not null and new.user_id is null then
    new.workspace_id := null;
    new.ref_id := null;
    new.idempotency_key := null;
    new.owner_deleted := true;
  end if;
  return new;
end;
$$;
drop trigger if exists cost_ledger_forget_owner on public.cost_ledger;
create trigger cost_ledger_forget_owner before update on public.cost_ledger
  for each row execute function public.socia_cost_forget_owner();

-- What a row counts toward a ceiling (see the rule at the top). Period
-- membership is decided by the caller's WHERE; this decides the amount.
create or replace function public.socia_cost_counted(p_status text, p_reserved bigint, p_micros bigint, p_unknown boolean)
returns bigint
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p_status in ('reserved', 'uncertain') then coalesce(p_reserved, 0)
              when p_status = 'settled' and coalesce(p_unknown, false) then coalesce(p_reserved, 0)
              when p_status = 'settled' then coalesce(p_micros, 0)
              else 0 end;
$$;

-- The first moment of the period that `p_now` falls in (UTC): 'month' or 'day'.
create or replace function public.socia_cost_period_start(p_period text, p_now timestamptz)
returns timestamptz
language sql
immutable
set search_path = public, pg_temp
as $$
  select date_trunc(case when p_period = 'day' then 'day' else 'month' end, p_now at time zone 'utc') at time zone 'utc';
$$;

-- What counts toward the period starting `p_from`: every pending row, and the
-- rows settled since p_from. p_all = true sums every owner (the system
-- ceiling). Each half reads its own partial index, so neither is a table scan;
-- the settled half still reads every row settled in the period.
create or replace function public.socia_cost_period_total(p_user uuid, p_all boolean, p_from timestamptz)
returns bigint
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare v_pending bigint; v_settled bigint;
begin
  if p_all then
    select coalesce(sum(reserved_micro_usd), 0) into v_pending
      from public.cost_ledger where status in ('reserved', 'uncertain');
    select coalesce(sum(public.socia_cost_counted(status, reserved_micro_usd, micro_usd, cost_unknown)), 0) into v_settled
      from public.cost_ledger where status = 'settled' and settled_at >= p_from;
  elsif p_user is null then
    -- SOCIA's own system work: no owner, and not a deleted customer's row.
    select coalesce(sum(reserved_micro_usd), 0) into v_pending
      from public.cost_ledger where status in ('reserved', 'uncertain') and user_id is null and not owner_deleted;
    select coalesce(sum(public.socia_cost_counted(status, reserved_micro_usd, micro_usd, cost_unknown)), 0) into v_settled
      from public.cost_ledger where status = 'settled' and settled_at >= p_from and user_id is null and not owner_deleted;
  else
    select coalesce(sum(reserved_micro_usd), 0) into v_pending
      from public.cost_ledger where status in ('reserved', 'uncertain') and user_id = p_user;
    select coalesce(sum(public.socia_cost_counted(status, reserved_micro_usd, micro_usd, cost_unknown)), 0) into v_settled
      from public.cost_ledger where status = 'settled' and settled_at >= p_from and user_id = p_user;
  end if;
  return v_pending + v_settled;
end;
$$;

-- Record a finished call (settled). p_micros null = the cost is unknown
-- (cost_unknown). A repeat with the same key adds nothing and returns the
-- first row (created = false); a key that belongs to another owner returns
-- refused = 'key_conflict'. Takes no lock (see the top of this file).
create or replace function public.socia_cost_record(
  p_user uuid, p_workspace uuid, p_provider text, p_feature text, p_model text, p_source text, p_job text,
  p_micros bigint, p_units jsonb, p_ref_kind text, p_ref_id text, p_key text, p_credits integer,
  p_owner_deleted boolean default false
)
returns table (entry_id uuid, entry_status text, created boolean, refused text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_row public.cost_ledger%rowtype; v_gone boolean := coalesce(p_owner_deleted, false);
begin
  -- p_owner_deleted: the owner was deleted while this call was in flight; the row is written anonymous.
  insert into public.cost_ledger (user_id, workspace_id, provider, feature, model, source, job, status, reserved_micro_usd, micro_usd, cost_unknown, settled_at, units, ref_kind, ref_id, idempotency_key, credits, owner_deleted)
  values (case when v_gone then null else p_user end, case when v_gone then null else p_workspace end,
          p_provider, p_feature, p_model, p_source, p_job, 'settled', 0,
          case when p_micros is null then null else greatest(p_micros, 0) end, p_micros is null, now(),
          coalesce(p_units, '{}'::jsonb), p_ref_kind, case when v_gone then null else p_ref_id end,
          case when v_gone then null else p_key end, p_credits, v_gone)
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  if v_id is not null then
    return query select v_id, 'settled'::text, true, null::text;
    return;
  end if;
  select * into v_row from public.cost_ledger where idempotency_key = p_key;
  if v_row.user_id is distinct from p_user then
    return query select null::uuid, null::text, false, 'key_conflict'::text;
    return;
  end if;
  return query select v_row.id, v_row.status, false, null::text;
end;
$$;

-- Set money aside before a provider call (see the guarantees at the top). A
-- repeat with the same key returns the first row without checking again
-- (created = false); a key that belongs to another owner is refused
-- ('key_conflict'). Past a ceiling nothing is inserted and refused says which
-- ('account_ceiling' or 'system_ceiling'); period_micros is the total checked.
create or replace function public.socia_cost_reserve(
  p_user uuid, p_workspace uuid, p_provider text, p_feature text, p_model text, p_source text, p_job text,
  p_reserve_micros bigint, p_units jsonb, p_ref_kind text, p_ref_id text, p_key text, p_credits integer,
  p_account_ceiling bigint default null, p_system_ceiling bigint default null,
  p_period text default 'month', p_now timestamptz default now()
)
returns table (entry_id uuid, entry_status text, created boolean, refused text, period_micros bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_amount bigint := greatest(coalesce(p_reserve_micros, 0), 0);
  v_from timestamptz := public.socia_cost_period_start(p_period, p_now);
  v_account bigint := null;
  v_system bigint := null;
  v_id uuid;
  v_row public.cost_ledger%rowtype;
begin
  if p_period not in ('month', 'day') then raise exception 'period must be month or day' using errcode = '22023'; end if;
  -- Always the system lock, then the owner's: every reservation waits for every other, so a system
  -- ceiling passed by one caller can't be outrun by a caller that passed none.
  perform pg_advisory_xact_lock(hashtext('socia_cost:system'));
  perform pg_advisory_xact_lock(hashtext('socia_cost:owner:' || coalesce(p_user::text, 'none')));

  if p_key is not null then
    select * into v_row from public.cost_ledger where idempotency_key = p_key;
    if found then
      if v_row.user_id is distinct from p_user then
        return query select null::uuid, null::text, false, 'key_conflict'::text, null::bigint;
      else
        return query select v_row.id, v_row.status, false, null::text, null::bigint;
      end if;
      return;
    end if;
  end if;

  if p_account_ceiling is not null then
    v_account := public.socia_cost_period_total(p_user, false, v_from);
    if v_account + v_amount > p_account_ceiling then
      return query select null::uuid, null::text, false, 'account_ceiling'::text, v_account;
      return;
    end if;
  end if;
  if p_system_ceiling is not null then
    v_system := public.socia_cost_period_total(null, true, v_from);
    if v_system + v_amount > p_system_ceiling then
      return query select null::uuid, null::text, false, 'system_ceiling'::text, v_system;
      return;
    end if;
  end if;

  -- The key can still be taken by socia_cost_record, which takes no lock: on a collision the row
  -- that won is returned, or refused when it is another owner's.
  insert into public.cost_ledger (created_at, user_id, workspace_id, provider, feature, model, source, job, status, reserved_micro_usd, micro_usd, units, ref_kind, ref_id, idempotency_key, credits)
  values (p_now, p_user, p_workspace, p_provider, p_feature, p_model, p_source, p_job, 'reserved', v_amount, null,
          coalesce(p_units, '{}'::jsonb), p_ref_kind, p_ref_id, p_key, p_credits)
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then
    select * into v_row from public.cost_ledger where idempotency_key = p_key;
    if v_row.user_id is distinct from p_user then
      return query select null::uuid, null::text, false, 'key_conflict'::text, null::bigint;
    else
      return query select v_row.id, v_row.status, false, null::text, null::bigint;
    end if;
    return;
  end if;
  return query select v_id, 'reserved'::text, true, null::text, coalesce(v_account, v_system, 0) + v_amount;
end;
$$;

-- A reservation's cost (reserved or uncertain -> settled). p_micros null = the
-- cost is unknown (cost_unknown). Units given are merged over the reserved
-- ones. Settling a settled row again changes nothing (changed = false); a
-- released row stays released.
create or replace function public.socia_cost_settle(p_id uuid, p_micros bigint, p_units jsonb default null, p_credits integer default null)
returns table (entry_id uuid, entry_status text, changed boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_row public.cost_ledger%rowtype;
begin
  update public.cost_ledger
     set status = 'settled', micro_usd = case when p_micros is null then null else greatest(p_micros, 0) end,
         cost_unknown = p_micros is null, settled_at = now(),
         units = units || coalesce(p_units, '{}'::jsonb), credits = coalesce(p_credits, credits)
   where id = p_id and status in ('reserved', 'uncertain')
  returning * into v_row;
  if found then
    return query select v_row.id, v_row.status, true;
    return;
  end if;
  return query select l.id, l.status, false from public.cost_ledger l where l.id = p_id;
end;
$$;

-- The call never reached the provider: nothing was paid (reserved or uncertain -> released, cost 0).
create or replace function public.socia_cost_release(p_id uuid, p_units jsonb default null)
returns table (entry_id uuid, entry_status text, changed boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_row public.cost_ledger%rowtype;
begin
  update public.cost_ledger
     set status = 'released', micro_usd = 0, cost_unknown = false, settled_at = now(), units = units || coalesce(p_units, '{}'::jsonb)
   where id = p_id and status in ('reserved', 'uncertain')
  returning * into v_row;
  if found then
    return query select v_row.id, v_row.status, true;
    return;
  end if;
  return query select l.id, l.status, false from public.cost_ledger l where l.id = p_id;
end;
$$;

-- The outcome is unknown (reserved -> uncertain). The reserved amount keeps counting.
create or replace function public.socia_cost_mark_uncertain(p_id uuid, p_units jsonb default null)
returns table (entry_id uuid, entry_status text, changed boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_row public.cost_ledger%rowtype;
begin
  update public.cost_ledger
     set status = 'uncertain', units = units || coalesce(p_units, '{}'::jsonb)
   where id = p_id and status = 'reserved'
  returning * into v_row;
  if found then
    return query select v_row.id, v_row.status, true;
    return;
  end if;
  return query select l.id, l.status, false from public.cost_ledger l where l.id = p_id;
end;
$$;

revoke all on function public.socia_cost_counted(text, bigint, bigint, boolean) from public, anon, authenticated;
revoke all on function public.socia_cost_period_start(text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_period_total(uuid, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, boolean) from public, anon, authenticated;
revoke all on function public.socia_cost_forget_owner() from public, anon, authenticated;
revoke all on function public.socia_cost_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, bigint, bigint, text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_settle(uuid, bigint, jsonb, integer) from public, anon, authenticated;
revoke all on function public.socia_cost_release(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.socia_cost_mark_uncertain(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.socia_cost_counted(text, bigint, bigint, boolean) to service_role;
grant execute on function public.socia_cost_period_start(text, timestamptz) to service_role;
grant execute on function public.socia_cost_period_total(uuid, boolean, timestamptz) to service_role;
grant execute on function public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, boolean) to service_role;
grant execute on function public.socia_cost_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, bigint, bigint, text, timestamptz) to service_role;
grant execute on function public.socia_cost_settle(uuid, bigint, jsonb, integer) to service_role;
grant execute on function public.socia_cost_release(uuid, jsonb) to service_role;
grant execute on function public.socia_cost_mark_uncertain(uuid, jsonb) to service_role;

commit;
