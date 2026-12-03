-- SOCIA: Reel observations for Discover's Trending (2026-12-02, P28).
--
-- Run in the Supabase SQL editor. Idempotent; safe to run again.
--
-- Each time SOCIA reads a public Instagram account through Business Discovery it now keeps the numbers Meta
-- returned for that account's recent Reels (under 30 days old): views, likes, comments, at the time read. One row
-- per Reel per six-hour window. Two readings of the same Reel at different times are what let Trending say a Reel
-- is gaining views (lib/trendMomentum.ts); without them it claims no growth. Public numbers of public posts only,
-- no customer data. Only the service role reads or writes (no policies). Rows older than 30 days are removed daily.

create table if not exists public.reel_observations (
  reel_key text not null,                 -- Instagram's short code (lib/discoverStyle.ts reelKey)
  bucket timestamptz not null,            -- observed_at rounded down to six hours: one row per window
  platform text not null default 'instagram',
  handle text not null,
  published_at timestamptz,
  views bigint,                           -- null when Meta returned none
  likes integer,
  comments integer,
  observed_at timestamptz not null default now(),
  primary key (reel_key, bucket)
);

create index if not exists reel_observations_recent on public.reel_observations (observed_at desc);

alter table public.reel_observations enable row level security;

-- Retention: 30 days.
create extension if not exists pg_cron;
select cron.unschedule('socia-reel-observations-prune')
  where exists (select 1 from cron.job where jobname = 'socia-reel-observations-prune');
select cron.schedule(
  'socia-reel-observations-prune',
  '40 3 * * *',
  $$ delete from public.reel_observations where observed_at < now() - interval '30 days' $$
);
