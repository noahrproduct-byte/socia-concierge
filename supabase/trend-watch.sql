-- SOCIA: Trending watches Reels (2026-12-03, P28.2).
--
-- Run in the Supabase SQL editor AFTER reel-observations.sql. Idempotent; safe to run again.
-- Replace <CRON_SECRET> in the schedule below with the real secret before running (as in the other cron files).
--
-- reel_watches: what SOCIA saw in a public Instagram Reel's video (format, opening, editing, on-screen words),
-- watched once and shared by every brand that meets the Reel. Public content only: no brand, no customer, no
-- private brand knowledge is stored here. A row is claimed ('pending') before the paid call, so two brands can't
-- pay for the same Reel; a failed watch is tried again at most twice in all.
--
-- trend_discovery: one row per brand (brand_key = the workspace id, or 'default' for the account's own brand):
-- whether automatic trend discovery is on (off until the customer turns it on), when Discover was last opened for
-- it, when the newest data behind its trends was read (refreshed_at), when an automatic run last served it
-- (auto_at) and when its last manual refresh started (manual_at, for the cooldown). Only the service role reads or writes either table.

create table if not exists public.reel_watches (
  reel_key text primary key,                -- Instagram's short code
  handle text,
  status text not null default 'pending',   -- pending | ok | failed
  attempts integer not null default 1,
  observations jsonb,                       -- lib/trendWatch.ts Watch
  format text,                              -- the format label, lowercased, for counting
  model text,
  cost_micros bigint not null default 0,    -- what the call actually cost, in millionths of a dollar
  error text,
  claimed_at timestamptz not null default now(),
  watched_at timestamptz
);
create index if not exists reel_watches_watched on public.reel_watches (watched_at desc);
create index if not exists reel_watches_claimed on public.reel_watches (claimed_at desc);
alter table public.reel_watches enable row level security;

create table if not exists public.trend_discovery (
  owner_id uuid not null references auth.users (id) on delete cascade,
  brand_key text not null,
  auto boolean not null default false,
  seen_at timestamptz,
  refreshed_at timestamptz,
  auto_at timestamptz,
  manual_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (owner_id, brand_key)
);
alter table public.trend_discovery add column if not exists manual_at timestamptz;
create index if not exists trend_discovery_auto on public.trend_discovery (auto) where auto;
alter table public.trend_discovery enable row level security;

-- Watches older than 45 days are removed (Trending looks back 30 days at most).
create extension if not exists pg_cron;
select cron.unschedule('socia-reel-watches-prune')
  where exists (select 1 from cron.job where jobname = 'socia-reel-watches-prune');
select cron.schedule('socia-reel-watches-prune', '50 3 * * *',
  $$ delete from public.reel_watches where coalesce(watched_at, claimed_at) < now() - interval '45 days' $$);

-- Automatic trend discovery, every six hours, for brands that turned it on.
create extension if not exists pg_net;
select cron.unschedule('socia-trend-watch')
  where exists (select 1 from cron.job where jobname = 'socia-trend-watch');
select cron.schedule(
  'socia-trend-watch',
  '25 */6 * * *',
  $$
  select net.http_post(
    url := 'https://socia-concierge.vercel.app/api/jobs/trend-watch',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer <CRON_SECRET>',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 20000
  );
  $$
);
