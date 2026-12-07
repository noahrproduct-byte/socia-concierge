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
--   expires_at    when a reservation is overdue: socia_cost_sweep turns an
--                 overdue reserved row into uncertain (it keeps counting).
--   adjusts       on an adjustment row: the settled row it corrects. A cost
--                 that turns out different after settling is never edited;
--                 a row with the difference (which may be negative) is added.
--   guard_mode, would_refuse, guard
--                 how the guard (lib/costLedger/guard.ts) reserved the row:
--                 in 'shadow' it reserves but never refuses, and would_refuse
--                 says what enforce mode would have refused (and guard holds
--                 the numbers: scope, period, total, ceiling).
--
-- Running totals (cost_ledger_totals). Every insert, update or delete of a
-- ledger row moves its counted amount (the rule above) in one table, in the
-- same transaction, by a trigger: per scope ('system', 'system:<source>',
-- 'account:<user>', 'account:<user>:<source>') and bucket ('pending',
-- 'month:YYYY-MM', 'day:YYYY-MM-DD', UTC, by settled_at). A scope's total for
-- a period is its pending bucket plus that period's bucket. The busy shared
-- scopes ('system', 'system:user', 'system:free') are split in 16 stripes by
-- the row's id, so writers rarely meet on one row; the others are one row.
--
-- What is guaranteed (socia_cost_guard_reserve; socia_cost_reserve is the
-- same function with an account and a system ceiling):
--   - Strict scopes: an account ('account:<user>', 'account:<user>:<source>')
--     and the background source ('system:background'). A reservation locks
--     those rows (pending and the period checked) before it reads them and
--     holds the locks to the end of its transaction, and every write that
--     changes them (reserve, record, settle, release, uncertain, adjust,
--     attribute, sweep, an owner's deletion) updates them through the trigger,
--     which waits on the same locks. So a strict ceiling is never passed:
--     not by two reservations at once, and not by a cost recorded while a
--     reservation sums (closing the first version's "record takes no lock").
--   - Shared scopes ('system', 'system:user', 'system:free'): read without a
--     lock (optimistic). Reservations for different accounts never wait for
--     each other here, so the system does not run one reservation at a time.
--     The price: reservations in flight at the same instant can't see each
--     other, so a shared ceiling can be passed by at most the sum of the
--     reservations that were in flight together (each one bounded by its own
--     estimate). These are abnormal-spend ceilings set far above normal use,
--     so that bound is the trade made on purpose.
--   - Locks are always taken in one order (scope, bucket, stripe), by the
--     reservation up front and by the trigger, so the locking never deadlocks.
--   - No advisory locks remain.
--   - One row per idempotency key across every function. A key that already
--     belongs to another owner is refused ('key_conflict') instead of raising.
--     Reservation keys have their own key space: a guard reservation's key
--     starts with 'reserve:', and socia_cost_record refuses such a key
--     ('key_space'), so a recorder can never find a reservation by accident
--     (and settles one only when it is told its key). A repeated reservation
--     key returns the first row and its status, never a fresh reservation.
--
-- This file measures and prepares. The guard reserves in front of paid calls
-- in shadow mode by default (COST_GUARD_MODE): nothing here stops a customer
-- until Noah sets enforce.
--
-- Server only: RLS is on with no policies, the browser roles have no grants,
-- and every function is the service role's. Run after ai-spend.sql. Deploy
-- first or after, either order works (the code records and reserves nothing
-- until this has run). Safe to run again, over itself or over any earlier
-- version of this file (supabase/tests/costLedgerUpgrade.test.ts installs each
-- one). It takes a short lock on cost_ledger while it rebuilds the totals.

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
  micro_usd bigint null,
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
-- Reserve and settle (this version): an expiry on each reservation, adjustment rows, and what the guard did.
alter table public.cost_ledger add column if not exists expires_at timestamptz null;
alter table public.cost_ledger add column if not exists adjusts uuid null references public.cost_ledger (id);
alter table public.cost_ledger add column if not exists guard_mode text null;
alter table public.cost_ledger add column if not exists would_refuse text null;
alter table public.cost_ledger add column if not exists guard jsonb null;
alter table public.cost_ledger drop constraint if exists cost_ledger_guard_mode;
alter table public.cost_ledger add constraint cost_ledger_guard_mode check (guard_mode is null or guard_mode in ('shadow', 'enforce'));
alter table public.cost_ledger drop constraint if exists cost_ledger_would_refuse;
alter table public.cost_ledger add constraint cost_ledger_would_refuse check (would_refuse is null or char_length(would_refuse) between 1 and 40);
alter table public.cost_ledger drop constraint if exists cost_ledger_guard_object;
alter table public.cost_ledger add constraint cost_ledger_guard_object check (guard is null or jsonb_typeof(guard) = 'object');
-- A cost is never negative, except on an adjustment row, whose difference can go either way. (The
-- earlier versions' column check, cost_ledger_micro_usd_check, is replaced by this one.)
alter table public.cost_ledger drop constraint if exists cost_ledger_micro_usd_check;
alter table public.cost_ledger drop constraint if exists cost_ledger_micro_usd_sign;
alter table public.cost_ledger add constraint cost_ledger_micro_usd_sign check (micro_usd is null or micro_usd >= 0 or (adjusts is not null and status = 'settled'));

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
-- The sweep's overdue reservations, spend by source for reports, and one adjustment per corrected row's key.
create index if not exists cost_ledger_expiry_idx on public.cost_ledger (expires_at) where status = 'reserved';
create index if not exists cost_ledger_source_settled_idx on public.cost_ledger (source, settled_at) where status = 'settled';
create index if not exists cost_ledger_adjusts_idx on public.cost_ledger (adjusts) where adjusts is not null;
create index if not exists cost_ledger_shadow_idx on public.cost_ledger (created_at) where would_refuse is not null;

-- Functions whose arguments or result changed since the first version: dropped by their old exact
-- signatures so no stray overload is left behind, then created again below.
drop function if exists public.socia_cost_counted(text, bigint, bigint);
drop function if exists public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer);
drop function if exists public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, boolean);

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

-- ---- Running totals ----------------------------------------------------------------------------

create table if not exists public.cost_ledger_totals (
  -- 'system', 'system:<source>', 'account:<user>', 'account:<user>:<source>'
  scope text not null check (char_length(scope) between 1 and 120),
  -- 'pending', 'month:YYYY-MM' or 'day:YYYY-MM-DD' (UTC, by settled_at)
  bucket text not null check (bucket = 'pending' or bucket ~ '^(month:[0-9]{4}-[0-9]{2}|day:[0-9]{4}-[0-9]{2}-[0-9]{2})$'),
  stripe smallint not null default 0 check (stripe between 0 and 15),
  micros bigint not null default 0,
  primary key (scope, bucket, stripe)
);
alter table public.cost_ledger_totals enable row level security;
revoke all on public.cost_ledger_totals from public, anon, authenticated;
grant all on public.cost_ledger_totals to service_role;

-- A scope's name for a row of `p_source` paid by `p_user` ('account' and 'account_source' need an owner). Pure.
create or replace function public.socia_cost_scope_name(p_kind text, p_user uuid, p_source text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_kind
    when 'system' then 'system'
    when 'system_source' then 'system:' || p_source
    when 'account' then case when p_user is null then null else 'account:' || p_user::text end
    when 'account_source' then case when p_user is null then null else 'account:' || p_user::text || ':' || p_source end
    else null end;
$$;

-- Whether a scope is strict (locked while a reservation reads it; see the top of this file). Pure.
create or replace function public.socia_cost_scope_strict(p_kind text, p_source text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select p_kind in ('account', 'account_source') or (p_kind = 'system_source' and p_source = 'background');
$$;

-- The bucket a period of `p_now` is counted in: 'month:YYYY-MM' or 'day:YYYY-MM-DD' (UTC). Pure.
create or replace function public.socia_cost_bucket(p_period text, p_now timestamptz)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p_period = 'day' then 'day:' || to_char(p_now at time zone 'utc', 'YYYY-MM-DD')
              else 'month:' || to_char(p_now at time zone 'utc', 'YYYY-MM') end;
$$;

-- What one ledger row adds to the running totals: its counted amount, in every scope and bucket it belongs to. Pure.
create or replace function public.socia_cost_contrib(
  p_id uuid, p_user uuid, p_source text, p_status text, p_reserved bigint, p_micros bigint, p_unknown boolean, p_settled_at timestamptz
)
returns table (scope text, bucket text, stripe smallint, micros bigint)
language sql
immutable
set search_path = public, pg_temp
as $$
  with v as (
    select public.socia_cost_counted(p_status, p_reserved, p_micros, p_unknown) a,
           (hashtext(coalesce(p_id::text, '')) & 15)::smallint s
  ),
  b(bucket) as (
    select 'pending'::text where p_status in ('reserved', 'uncertain')
    union all select public.socia_cost_bucket('month', p_settled_at) where p_status = 'settled' and p_settled_at is not null
    union all select public.socia_cost_bucket('day', p_settled_at) where p_status = 'settled' and p_settled_at is not null
  ),
  sc(scope, stripe) as (
    select 'system'::text, (select s from v)
    union all select 'system:' || p_source, case when p_source = 'background' then 0::smallint else (select s from v) end
    union all select 'account:' || p_user::text, 0::smallint where p_user is not null
    union all select 'account:' || p_user::text || ':' || p_source, 0::smallint where p_user is not null
  )
  select sc.scope, b.bucket, sc.stripe, (select a from v) from sc cross join b where (select a from v) <> 0 and p_source is not null;
$$;

-- Keeps cost_ledger_totals equal to the rows, in the same transaction as each change, touching the totals
-- rows in one order (scope, bucket, stripe) so it never deadlocks with a reservation.
create or replace function public.socia_cost_totals_apply()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare r record;
begin
  for r in
    select d.scope, d.bucket, d.stripe, sum(d.micros)::bigint m from (
      select c.scope, c.bucket, c.stripe, c.micros
        from public.socia_cost_contrib(new.id, new.user_id, new.source, new.status, new.reserved_micro_usd, new.micro_usd, new.cost_unknown, new.settled_at) c
       where tg_op in ('INSERT', 'UPDATE')
      union all
      select c.scope, c.bucket, c.stripe, -c.micros
        from public.socia_cost_contrib(old.id, old.user_id, old.source, old.status, old.reserved_micro_usd, old.micro_usd, old.cost_unknown, old.settled_at) c
       where tg_op in ('UPDATE', 'DELETE')
    ) d
    group by d.scope, d.bucket, d.stripe
    having sum(d.micros) <> 0
    order by d.scope, d.bucket, d.stripe
  loop
    insert into public.cost_ledger_totals as t (scope, bucket, stripe, micros) values (r.scope, r.bucket, r.stripe, r.m)
    on conflict (scope, bucket, stripe) do update set micros = t.micros + excluded.micros;
  end loop;
  -- An account's deletion leaves no totals row named after it once its rows are anonymous.
  if tg_op = 'UPDATE' and old.user_id is not null and new.user_id is null then
    delete from public.cost_ledger_totals t where t.scope like 'account:' || old.user_id::text || '%' and t.micros = 0;
  end if;
  return null;
end;
$$;

-- Rebuilt from the rows on every run of this file (over any earlier version too), under a lock that stops
-- writes for the moment it takes, then kept by the trigger.
lock table public.cost_ledger in share row exclusive mode;
drop trigger if exists cost_ledger_totals on public.cost_ledger;
delete from public.cost_ledger_totals;
insert into public.cost_ledger_totals (scope, bucket, stripe, micros)
  select c.scope, c.bucket, c.stripe, sum(c.micros)::bigint
    from public.cost_ledger l
    cross join lateral public.socia_cost_contrib(l.id, l.user_id, l.source, l.status, l.reserved_micro_usd, l.micro_usd, l.cost_unknown, l.settled_at) c
   group by c.scope, c.bucket, c.stripe
  having sum(c.micros) <> 0;
create trigger cost_ledger_totals after insert or update or delete on public.cost_ledger
  for each row execute function public.socia_cost_totals_apply();

-- A scope's counted total for the period whose bucket is `p_bucket`: its pending rows plus that period's settled rows.
create or replace function public.socia_cost_scope_total(p_scope text, p_bucket text)
returns bigint
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(sum(micros), 0)::bigint from public.cost_ledger_totals where scope = p_scope and bucket in ('pending', p_bucket);
$$;

-- Record a finished call (settled). p_micros null = the cost is unknown
-- (cost_unknown). A repeat with the same key adds nothing and returns the
-- first row (created = false); a key that belongs to another owner returns
-- refused = 'key_conflict'; a key in the reservations' key space ('reserve:')
-- is refused ('key_space'). p_reservation_key: the guard's reservation for
-- this same call; when it exists for this owner, it is settled with this
-- cost instead of a second row being written (so a job reserved at submit and
-- recorded at finish counts once).
create or replace function public.socia_cost_record(
  p_user uuid, p_workspace uuid, p_provider text, p_feature text, p_model text, p_source text, p_job text,
  p_micros bigint, p_units jsonb, p_ref_kind text, p_ref_id text, p_key text, p_credits integer,
  p_owner_deleted boolean default false, p_reservation_key text default null
)
returns table (entry_id uuid, entry_status text, created boolean, refused text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_row public.cost_ledger%rowtype; v_gone boolean := coalesce(p_owner_deleted, false);
begin
  if p_key like 'reserve:%' then
    return query select null::uuid, null::text, false, 'key_space'::text;
    return;
  end if;
  if p_reservation_key is not null and not v_gone then
    -- The reservation is the key itself or one of its numbered attempts ('<key>#<n>', lib/costLedger/retries.ts):
    -- the one still open, else the one settled, else the latest.
    select * into v_row from public.cost_ledger
     where idempotency_key = p_reservation_key or left(idempotency_key, char_length(p_reservation_key) + 1) = p_reservation_key || '#'
     order by (status in ('reserved', 'uncertain')) desc, (status = 'settled') desc, created_at desc
     limit 1;
    -- Only released attempts: the call was billed after all, so it is recorded as its own row below.
    if found and v_row.status <> 'released' then
      if v_row.user_id is distinct from p_user then
        return query select null::uuid, null::text, false, 'key_conflict'::text;
        return;
      end if;
      update public.cost_ledger
         set status = 'settled', micro_usd = case when p_micros is null then null else greatest(p_micros, 0) end,
             cost_unknown = p_micros is null, settled_at = now(),
             units = units || coalesce(p_units, '{}'::jsonb), credits = coalesce(p_credits, credits)
       where id = v_row.id and status in ('reserved', 'uncertain');
      return query select l.id, l.status, false, null::text from public.cost_ledger l where l.id = v_row.id;
      return;
    end if;
  end if;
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

-- Set money aside before a provider call, under the ceilings in p_limits (see the guarantees at the top).
--   p_limits   a JSON array of {"scope": "account" | "account_source" | "system" | "system_source",
--              "period": "month" | "day", "micros": <ceiling>, "soft": <bool>}. A soft limit never refuses:
--              passing it is noted (would_refuse) and the reservation goes ahead (an enabled automation).
--   p_mode     'enforce': past a hard limit nothing is written and refused says which
--              ('account_ceiling', 'account_source_ceiling', 'system_ceiling', 'system_source_ceiling').
--              'shadow': the row is written anyway, with would_refuse and guard saying what enforce would
--              have refused and the numbers; refused stays null.
--   p_flag     a reason to note on the row when no ceiling is passed ('no_estimate', 'duplicate').
--   p_ttl_seconds  when the reservation is overdue (socia_cost_sweep).
-- A repeat with the same key returns the first row and its status (created = false) without checking or
-- writing anything: never a fresh reservation. A key must start with 'reserve:'.
create or replace function public.socia_cost_guard_reserve(
  p_user uuid, p_workspace uuid, p_provider text, p_feature text, p_model text, p_source text, p_job text,
  p_reserve_micros bigint, p_units jsonb, p_ref_kind text, p_ref_id text, p_key text, p_credits integer,
  p_limits jsonb default '[]'::jsonb, p_mode text default 'enforce', p_ttl_seconds integer default 900,
  p_flag text default null, p_now timestamptz default now()
)
returns table (entry_id uuid, entry_status text, created boolean, refused text, would_refuse text, period_micros bigint, ceiling_micros bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_amount bigint := greatest(coalesce(p_reserve_micros, 0), 0);
  v_id uuid := gen_random_uuid();
  v_row public.cost_ledger%rowtype;
  v_lim jsonb;
  v_kind text; v_scope text; v_period text; v_cap bigint; v_total bigint; v_soft boolean;
  v_first bigint := null;
  v_hit text := null; v_hit_soft boolean := false; v_hit_total bigint := null; v_hit_cap bigint := null; v_hit_detail jsonb := null;
  k record;
begin
  if p_mode not in ('enforce', 'shadow') then raise exception 'mode must be enforce or shadow' using errcode = '22023'; end if;
  if p_key is not null and p_key not like 'reserve:%' then raise exception 'a reservation key starts with reserve:' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_limits, '[]'::jsonb)) <> 'array' then raise exception 'limits must be an array' using errcode = '22023'; end if;
  for v_lim in select value from jsonb_array_elements(coalesce(p_limits, '[]'::jsonb)) loop
    if coalesce(v_lim->>'period', '') not in ('month', 'day') then raise exception 'period must be month or day' using errcode = '22023'; end if;
    if coalesce(v_lim->>'scope', '') not in ('account', 'account_source', 'system', 'system_source') then raise exception 'unknown limit scope' using errcode = '22023'; end if;
  end loop;

  -- A repeat: the first row, as it is now.
  if p_key is not null then
    select * into v_row from public.cost_ledger where idempotency_key = p_key;
    if found then
      if v_row.user_id is distinct from p_user then
        return query select null::uuid, null::text, false, 'key_conflict'::text, null::text, null::bigint, null::bigint;
      else
        return query select v_row.id, v_row.status, false, null::text, v_row.would_refuse, null::bigint, null::bigint;
      end if;
      return;
    end if;
  end if;

  -- Lock, in one order, every totals row this reservation reads under a lock (strict scopes: pending and the
  -- period checked) or will write (its own pending rows, including the shared stripe its id falls in).
  for k in
    select distinct x.scope, x.bucket, x.stripe from (
      select public.socia_cost_scope_name(l.value->>'scope', p_user, p_source) scope, b.bucket, 0::smallint stripe
        from jsonb_array_elements(coalesce(p_limits, '[]'::jsonb)) l
        cross join lateral (values ('pending'::text), (public.socia_cost_bucket(l.value->>'period', p_now))) b(bucket)
       where public.socia_cost_scope_strict(l.value->>'scope', p_source)
      union all
      select c.scope, c.bucket, c.stripe from public.socia_cost_contrib(v_id, p_user, p_source, 'reserved', greatest(v_amount, 1), null, false, null) c
    ) x
    where x.scope is not null
    order by x.scope, x.bucket, x.stripe
  loop
    insert into public.cost_ledger_totals (scope, bucket, stripe, micros) values (k.scope, k.bucket, k.stripe, 0)
    on conflict (scope, bucket, stripe) do nothing;
    perform 1 from public.cost_ledger_totals t where t.scope = k.scope and t.bucket = k.bucket and t.stripe = k.stripe for update;
  end loop;

  -- Check each limit; the first hard one passed decides (a soft one is noted only if no hard one is passed).
  for v_lim in select value from jsonb_array_elements(coalesce(p_limits, '[]'::jsonb)) loop
    v_kind := v_lim->>'scope';
    v_scope := public.socia_cost_scope_name(v_kind, p_user, p_source);
    if v_scope is null or v_lim->>'micros' is null then continue; end if;
    v_period := v_lim->>'period';
    v_cap := greatest((v_lim->>'micros')::bigint, 0);
    v_soft := coalesce((v_lim->>'soft')::boolean, false);
    v_total := public.socia_cost_scope_total(v_scope, public.socia_cost_bucket(v_period, p_now));
    if v_first is null then v_first := v_total; end if;
    if v_total + v_amount > v_cap and (v_hit is null or (v_hit_soft and not v_soft)) then
      v_hit := v_kind || '_ceiling'; v_hit_soft := v_soft; v_hit_total := v_total; v_hit_cap := v_cap;
      v_hit_detail := jsonb_build_object('scope', v_kind, 'period', v_period, 'total', v_total, 'ceiling', v_cap, 'amount', v_amount, 'soft', v_soft);
    end if;
  end loop;

  if v_hit is not null and p_mode = 'enforce' and not v_hit_soft then
    return query select null::uuid, null::text, false, v_hit, v_hit, v_hit_total, v_hit_cap;
    return;
  end if;

  insert into public.cost_ledger (id, created_at, user_id, workspace_id, provider, feature, model, source, job, status, reserved_micro_usd, micro_usd,
                                  units, ref_kind, ref_id, idempotency_key, credits, expires_at, guard_mode, would_refuse, guard)
  values (v_id, p_now, p_user, p_workspace, p_provider, p_feature, p_model, p_source, p_job, 'reserved', v_amount, null,
          coalesce(p_units, '{}'::jsonb), p_ref_kind, p_ref_id, p_key, p_credits,
          p_now + make_interval(secs => greatest(coalesce(p_ttl_seconds, 900), 1)), p_mode,
          coalesce(v_hit, left(p_flag, 40)), v_hit_detail)
  on conflict (idempotency_key) do nothing;
  if not found then
    -- The key was taken meanwhile (by a reservation that committed first): its row, as it is.
    select * into v_row from public.cost_ledger where idempotency_key = p_key;
    if v_row.user_id is distinct from p_user then
      return query select null::uuid, null::text, false, 'key_conflict'::text, null::text, null::bigint, null::bigint;
    else
      return query select v_row.id, v_row.status, false, null::text, v_row.would_refuse, null::bigint, null::bigint;
    end if;
    return;
  end if;
  return query select v_id, 'reserved'::text, true, null::text, coalesce(v_hit, left(p_flag, 40)), coalesce(v_first, 0) + v_amount, v_hit_cap;
end;
$$;

-- The first version's reservation (an account and a system ceiling, one period), kept for its callers: the
-- same function in enforce mode. A key outside 'reserve:' is accepted here, as before.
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
declare v_limits jsonb := '[]'::jsonb; v_row public.cost_ledger%rowtype; r record;
begin
  if p_period not in ('month', 'day') then raise exception 'period must be month or day' using errcode = '22023'; end if;
  if p_account_ceiling is not null then
    v_limits := v_limits || jsonb_build_array(jsonb_build_object('scope', 'account', 'period', p_period, 'micros', p_account_ceiling));
  end if;
  if p_system_ceiling is not null then
    v_limits := v_limits || jsonb_build_array(jsonb_build_object('scope', 'system', 'period', p_period, 'micros', p_system_ceiling));
  end if;
  -- Keys of this older call may be any text: a repeat is answered here, a new one goes through the guard
  -- without a key and is given its key after.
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
  select * into r from public.socia_cost_guard_reserve(p_user, p_workspace, p_provider, p_feature, p_model, p_source, p_job,
    p_reserve_micros, p_units, p_ref_kind, p_ref_id, null, p_credits, v_limits, 'enforce', 86400, null, p_now);
  if r.refused is not null then
    return query select null::uuid, null::text, false, r.refused, r.period_micros;
    return;
  end if;
  if p_key is not null then
    begin
      update public.cost_ledger set idempotency_key = p_key where id = r.entry_id;
    exception when unique_violation then
      -- Taken by a concurrent call meanwhile: this reservation is withdrawn and that row answers.
      update public.cost_ledger set status = 'released', micro_usd = 0, settled_at = now() where id = r.entry_id;
      select * into v_row from public.cost_ledger where idempotency_key = p_key;
      if v_row.user_id is distinct from p_user then
        return query select null::uuid, null::text, false, 'key_conflict'::text, null::bigint;
      else
        return query select v_row.id, v_row.status, false, null::text, null::bigint;
      end if;
      return;
    end;
  end if;
  return query select r.entry_id, r.entry_status, r.created, null::text, r.period_micros;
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

-- Name the owner and feature of a row reserved before they were known (a Claude call is reserved by the shared
-- client, which knows the request but not whose it is; lib/aiUsage.ts names it when the answer is recorded).
-- Only a row with no owner yet (or this owner) and never an anonymous row is changed; units are merged.
create or replace function public.socia_cost_attribute(p_id uuid, p_user uuid, p_workspace uuid, p_feature text, p_units jsonb default null)
returns table (entry_id uuid, changed boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  update public.cost_ledger
     set user_id = coalesce(user_id, p_user), workspace_id = coalesce(workspace_id, p_workspace),
         feature = coalesce(nullif(left(p_feature, 80), ''), feature), units = units || coalesce(p_units, '{}'::jsonb)
   where id = p_id and not owner_deleted and (user_id is null or user_id = p_user)
  returning id into v_id;
  return query select p_id, v_id is not null;
end;
$$;

-- Correct a settled row whose real cost turned out different (a provider's bill read later): a new settled
-- row with the difference (negative when it cost less), pointing at it (adjusts). The settled row is never
-- edited. p_actual_micros is the whole real cost; what earlier adjustments already moved is taken into account,
-- so the same figure twice adds nothing. Keys start with 'adjust:'; a repeat returns the first row.
create or replace function public.socia_cost_adjust(p_id uuid, p_actual_micros bigint, p_units jsonb, p_key text)
returns table (entry_id uuid, created boolean, delta_micros bigint, refused text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_row public.cost_ledger%rowtype; v_now bigint; v_delta bigint; v_id uuid; v_old public.cost_ledger%rowtype;
begin
  if p_key is null or p_key not like 'adjust:%' then raise exception 'an adjustment key starts with adjust:' using errcode = '22023'; end if;
  if p_actual_micros is null or p_actual_micros < 0 then raise exception 'the real cost is a known amount' using errcode = '22023'; end if;
  select * into v_old from public.cost_ledger where idempotency_key = p_key;
  if found then
    return query select v_old.id, false, v_old.micro_usd, null::text;
    return;
  end if;
  -- One adjustment of a row at a time.
  select * into v_row from public.cost_ledger where id = p_id for update;
  if not found or v_row.status <> 'settled' or v_row.adjusts is not null then
    return query select null::uuid, false, null::bigint, 'not_settled'::text;
    return;
  end if;
  v_now := public.socia_cost_counted(v_row.status, v_row.reserved_micro_usd, v_row.micro_usd, v_row.cost_unknown)
         + coalesce((select sum(micro_usd) from public.cost_ledger where adjusts = p_id and status = 'settled'), 0);
  v_delta := p_actual_micros - v_now;
  if v_delta = 0 then
    return query select null::uuid, false, 0::bigint, null::text;
    return;
  end if;
  insert into public.cost_ledger (user_id, workspace_id, provider, feature, model, source, job, status, reserved_micro_usd, micro_usd,
                                  cost_unknown, settled_at, units, ref_kind, ref_id, idempotency_key, credits, owner_deleted, adjusts)
  values (v_row.user_id, v_row.workspace_id, v_row.provider, v_row.feature, v_row.model, v_row.source, v_row.job, 'settled', 0, v_delta,
          false, now(), coalesce(p_units, '{}'::jsonb) || '{"adjustment": true}'::jsonb, v_row.ref_kind, v_row.ref_id,
          case when v_row.owner_deleted then null else p_key end, null, v_row.owner_deleted, p_id)
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then
    select * into v_old from public.cost_ledger where idempotency_key = p_key;
    return query select v_old.id, false, v_old.micro_usd, null::text;
    return;
  end if;
  return query select v_id, true, v_delta, null::text;
end;
$$;

-- Overdue reservations, called by an existing scheduled job (lib/costLedger/sweep.ts from /api/jobs/ai-poll):
--   1. a reserved row past expires_at becomes uncertain (nobody settled or released it, so whether the
--      provider billed is unknown); it keeps counting its reserved amount;
--   2. an uncertain row older than p_unknown_after_seconds from a provider whose status can't be read again
--      (Claude, AssemblyAI, ElevenLabs, Microlink, other) is settled with its cost unknown: it then counts its
--      reserved amount, the worst case, in the period it was swept, and stops counting in every later period.
--      Higgsfield and Vizard rows stay uncertain for the reconciler, which reads their status from the provider.
-- At most p_limit rows each; rows another transaction holds are skipped and taken next time.
create or replace function public.socia_cost_sweep(p_now timestamptz default now(), p_limit integer default 500, p_unknown_after_seconds integer default 172800)
returns table (to_uncertain integer, settled_unknown integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_a integer; v_b integer; v_lim integer := least(greatest(coalesce(p_limit, 500), 1), 5000);
begin
  with due as (
    select id from public.cost_ledger where status = 'reserved' and expires_at is not null and expires_at < p_now
     order by expires_at limit v_lim for update skip locked
  )
  update public.cost_ledger l set status = 'uncertain', units = l.units || '{"expired": true}'::jsonb from due where l.id = due.id;
  get diagnostics v_a = row_count;
  with old as (
    select id from public.cost_ledger where status = 'uncertain' and provider not in ('higgsfield', 'vizard')
       and created_at < p_now - make_interval(secs => greatest(coalesce(p_unknown_after_seconds, 172800), 60))
     order by created_at limit v_lim for update skip locked
  )
  update public.cost_ledger l set status = 'settled', micro_usd = null, cost_unknown = true, settled_at = p_now, units = l.units || '{"swept": true}'::jsonb
    from old where l.id = old.id;
  get diagnostics v_b = row_count;
  return query select v_a, v_b;
end;
$$;

revoke all on function public.socia_cost_counted(text, bigint, bigint, boolean) from public, anon, authenticated;
revoke all on function public.socia_cost_period_start(text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_period_total(uuid, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, boolean, text) from public, anon, authenticated;
revoke all on function public.socia_cost_forget_owner() from public, anon, authenticated;
revoke all on function public.socia_cost_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, bigint, bigint, text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_settle(uuid, bigint, jsonb, integer) from public, anon, authenticated;
revoke all on function public.socia_cost_release(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.socia_cost_mark_uncertain(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.socia_cost_counted(text, bigint, bigint, boolean) to service_role;
grant execute on function public.socia_cost_period_start(text, timestamptz) to service_role;
grant execute on function public.socia_cost_period_total(uuid, boolean, timestamptz) to service_role;
grant execute on function public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, boolean, text) to service_role;
grant execute on function public.socia_cost_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, bigint, bigint, text, timestamptz) to service_role;
grant execute on function public.socia_cost_settle(uuid, bigint, jsonb, integer) to service_role;
grant execute on function public.socia_cost_release(uuid, jsonb) to service_role;
grant execute on function public.socia_cost_mark_uncertain(uuid, jsonb) to service_role;

revoke all on function public.socia_cost_totals_apply() from public, anon, authenticated;
revoke all on function public.socia_cost_scope_name(text, uuid, text) from public, anon, authenticated;
revoke all on function public.socia_cost_scope_strict(text, text) from public, anon, authenticated;
revoke all on function public.socia_cost_bucket(text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_contrib(uuid, uuid, text, text, bigint, bigint, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_scope_total(text, text) from public, anon, authenticated;
revoke all on function public.socia_cost_guard_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, jsonb, text, integer, text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_attribute(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.socia_cost_adjust(uuid, bigint, jsonb, text) from public, anon, authenticated;
revoke all on function public.socia_cost_sweep(timestamptz, integer, integer) from public, anon, authenticated;
grant execute on function public.socia_cost_scope_name(text, uuid, text) to service_role;
grant execute on function public.socia_cost_scope_strict(text, text) to service_role;
grant execute on function public.socia_cost_bucket(text, timestamptz) to service_role;
grant execute on function public.socia_cost_contrib(uuid, uuid, text, text, bigint, bigint, boolean, timestamptz) to service_role;
grant execute on function public.socia_cost_scope_total(text, text) to service_role;
grant execute on function public.socia_cost_guard_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, jsonb, text, integer, text, timestamptz) to service_role;
grant execute on function public.socia_cost_attribute(uuid, uuid, uuid, text, jsonb) to service_role;
grant execute on function public.socia_cost_adjust(uuid, bigint, jsonb, text) to service_role;
grant execute on function public.socia_cost_sweep(timestamptz, integer, integer) to service_role;

commit;
