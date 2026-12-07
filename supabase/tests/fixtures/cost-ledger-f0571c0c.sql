-- One ledger for every paid provider operation SOCIA makes (lib/costLedger):
-- Claude calls (web searches folded into the same row), AssemblyAI
-- transcription, ElevenLabs music and voice, Higgsfield generations, Vizard
-- clipping and Microlink page captures. Each row says who it was for, which
-- feature and model, whether a person, an automatic job or a free feature
-- caused it, what it cost and in which units.
--
--   status      reserved   money set aside before a provider call (not yet paid)
--               settled    the call is done and micro_usd is its cost
--               released   the call never reached the provider (micro_usd 0)
--               uncertain  the outcome is unknown (a timeout after sending);
--                          the reserved amount keeps counting until it is
--                          settled or released by hand
--   micro_usd   the actual cost in millionths of a dollar (null until known).
--               When the provider's true bill is not known at that point the
--               row carries units.estimated = true; an estimate is never
--               presented as measured.
--   idempotency_key   one row per key, so a retried webhook or poll records once.
--
-- This file measures and prepares: nothing here stops a customer. The reserve
-- function can refuse past a ceiling, but no customer action calls it yet
-- (docs/plans/cost-efficiency-2026-12-06.md, slice A2).
--
-- Server only: RLS is on with no policies, the browser roles have no grants,
-- and every function is the service role's. Run after ai-spend.sql. Deploy
-- first or after, either order works (the code records nothing until this
-- has run). Safe to re-run.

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
  -- tokens_in, tokens_out, cache_read, cache_write, web_searches, audio_seconds,
  -- characters, clip_minutes, requests, images, retried, estimated, price_basis ...
  units jsonb not null default '{}'::jsonb check (jsonb_typeof(units) = 'object'),
  -- what the row is about: ('clip_job', <id>), ('generation_job', <id>), ('action', <name>) ...
  ref_kind text null check (ref_kind is null or char_length(ref_kind) <= 40),
  ref_id text null check (ref_id is null or char_length(ref_id) <= 120),
  idempotency_key text null unique check (idempotency_key is null or char_length(idempotency_key) between 1 and 200),
  -- credits the customer was charged for this, when known
  credits integer null check (credits is null or credits >= 0),
  -- a settled or released row always has its cost; a reserved or uncertain one doesn't yet
  constraint cost_ledger_cost_known check ((status in ('settled', 'released')) = (micro_usd is not null))
);

-- This month per owner; per feature per day; what is still pending.
create index if not exists cost_ledger_owner_idx on public.cost_ledger (user_id, created_at);
create index if not exists cost_ledger_feature_idx on public.cost_ledger (feature, created_at);
create index if not exists cost_ledger_pending_idx on public.cost_ledger (created_at) where status in ('reserved', 'uncertain');

alter table public.cost_ledger enable row level security;
revoke all on public.cost_ledger from public, anon, authenticated;
grant all on public.cost_ledger to service_role;

-- What a row counts toward a period: its cost once known, its reservation while pending.
create or replace function public.socia_cost_counted(p_status text, p_reserved bigint, p_micros bigint)
returns bigint
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p_status in ('reserved', 'uncertain') then coalesce(p_reserved, 0)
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

-- Record a finished call (settled). A repeat with the same key adds nothing and
-- returns the first row (created = false).
create or replace function public.socia_cost_record(
  p_user uuid, p_workspace uuid, p_provider text, p_feature text, p_model text, p_source text, p_job text,
  p_micros bigint, p_units jsonb, p_ref_kind text, p_ref_id text, p_key text, p_credits integer
)
returns table (entry_id uuid, entry_status text, created boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  insert into public.cost_ledger (user_id, workspace_id, provider, feature, model, source, job, status, reserved_micro_usd, micro_usd, settled_at, units, ref_kind, ref_id, idempotency_key, credits)
  values (p_user, p_workspace, p_provider, p_feature, p_model, p_source, p_job, 'settled', 0, greatest(coalesce(p_micros, 0), 0), now(),
          coalesce(p_units, '{}'::jsonb), p_ref_kind, p_ref_id, p_key, p_credits)
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  if v_id is not null then
    return query select v_id, 'settled'::text, true;
    return;
  end if;
  return query select l.id, l.status, false from public.cost_ledger l where l.idempotency_key = p_key;
end;
$$;

-- Set money aside before a provider call. Under a lock per owner (and a system
-- lock when a system ceiling is given), so concurrent calls can never reserve
-- past a ceiling between them. A repeat with the same key returns the first
-- row without checking again (created = false). Past a ceiling nothing is
-- inserted and refused says which one ('account_ceiling' or 'system_ceiling').
-- A ceiling counts every row in the period: settled costs, plus reserved and
-- uncertain amounts.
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
  v_account bigint := 0;
  v_system bigint := 0;
  v_row public.cost_ledger%rowtype;
begin
  if p_period not in ('month', 'day') then raise exception 'period must be month or day' using errcode = '22023'; end if;
  -- Always the system lock first, then the owner's, so two calls never wait on each other in a circle.
  if p_system_ceiling is not null then
    perform pg_advisory_xact_lock(hashtext('socia_cost:system'));
  end if;
  perform pg_advisory_xact_lock(hashtext('socia_cost:owner:' || coalesce(p_user::text, 'none')));

  if p_key is not null then
    select * into v_row from public.cost_ledger where idempotency_key = p_key;
    if found then
      return query select v_row.id, v_row.status, false, null::text, null::bigint;
      return;
    end if;
  end if;

  if p_account_ceiling is not null then
    select coalesce(sum(public.socia_cost_counted(status, reserved_micro_usd, micro_usd)), 0) into v_account
      from public.cost_ledger
      where user_id is not distinct from p_user and created_at >= v_from;
    if v_account + v_amount > p_account_ceiling then
      return query select null::uuid, null::text, false, 'account_ceiling'::text, v_account;
      return;
    end if;
  end if;
  if p_system_ceiling is not null then
    select coalesce(sum(public.socia_cost_counted(status, reserved_micro_usd, micro_usd)), 0) into v_system
      from public.cost_ledger
      where created_at >= v_from;
    if v_system + v_amount > p_system_ceiling then
      return query select null::uuid, null::text, false, 'system_ceiling'::text, v_system;
      return;
    end if;
  end if;

  insert into public.cost_ledger (created_at, user_id, workspace_id, provider, feature, model, source, job, status, reserved_micro_usd, micro_usd, units, ref_kind, ref_id, idempotency_key, credits)
  values (p_now, p_user, p_workspace, p_provider, p_feature, p_model, p_source, p_job, 'reserved', v_amount, null,
          coalesce(p_units, '{}'::jsonb), p_ref_kind, p_ref_id, p_key, p_credits)
  returning * into v_row;
  return query select v_row.id, v_row.status, true, null::text, (case when p_account_ceiling is not null then v_account else v_system end) + v_amount;
end;
$$;

-- A reservation's actual cost (reserved or uncertain -> settled). Units given
-- are merged over the reserved ones. Settling a settled row again changes
-- nothing (changed = false); a released row stays released.
create or replace function public.socia_cost_settle(p_id uuid, p_micros bigint, p_units jsonb default null, p_credits integer default null)
returns table (entry_id uuid, entry_status text, changed boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_row public.cost_ledger%rowtype;
begin
  update public.cost_ledger
     set status = 'settled', micro_usd = greatest(coalesce(p_micros, 0), 0), settled_at = now(),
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
     set status = 'released', micro_usd = 0, settled_at = now(), units = units || coalesce(p_units, '{}'::jsonb)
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

revoke all on function public.socia_cost_counted(text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.socia_cost_period_start(text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.socia_cost_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, bigint, bigint, text, timestamptz) from public, anon, authenticated;
revoke all on function public.socia_cost_settle(uuid, bigint, jsonb, integer) from public, anon, authenticated;
revoke all on function public.socia_cost_release(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.socia_cost_mark_uncertain(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.socia_cost_counted(text, bigint, bigint) to service_role;
grant execute on function public.socia_cost_period_start(text, timestamptz) to service_role;
grant execute on function public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer) to service_role;
grant execute on function public.socia_cost_reserve(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, bigint, bigint, text, timestamptz) to service_role;
grant execute on function public.socia_cost_settle(uuid, bigint, jsonb, integer) to service_role;
grant execute on function public.socia_cost_release(uuid, jsonb) to service_role;
grant execute on function public.socia_cost_mark_uncertain(uuid, jsonb) to service_role;

commit;
