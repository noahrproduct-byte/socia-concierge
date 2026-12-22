-- Research plan R1.1: one row per public video (lib/library/publicReels.ts). The only new table for the library.
-- Public data only: no owner, no brand, no customer data. Server only: row level security is on and there is no
-- policy, so only the service role reads or writes it (the same rule as reel_watches).
-- Additive and safe to run more than once. Nothing writes it until LIBRARY_WRITE is "1"; nothing reads it yet.
--
-- Not stored, on purpose: the video file, frames, the signed media link (it expires), audio, anyone's speech.
-- A number the platform didn't give is null, never 0. shares and saves are always null for other accounts'
-- Instagram Reels (Business Discovery never returns them); the columns exist so a permitted source can fill them.
--
-- Run order for the research work: relevance-check.sql (P0, optional), then this file. Neither depends on the other.

create table if not exists public.public_reels (
  video_key text primary key,                 -- ig:<short code> | yt:<video id>  (lib/videoObservations/keys.ts)
  platform text not null,                     -- instagram | youtube
  url text not null,                          -- the public permalink
  account_id text,
  account_handle text,
  published_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  media_type text,                            -- reel | video | short
  duration_sec numeric,                       -- only when measured
  availability text not null default 'ok',    -- ok | no_file | link_expired | gone | private
  views bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint,
  metrics_at timestamptz,
  baseline jsonb,                             -- {metric, median, sample, read_at}: the creator's usual at read time
  multiplier numeric,
  perf_basis text,                            -- views | likes_comments
  perf_confidence text,                       -- high | low
  flags text[] not null default '{}',         -- giveaway | comment_for_link | contest | paid_partnership
  levels jsonb not null default '{}'::jsonb,  -- highest analysis level done, and when
  constraint public_reels_key check (video_key ~ '^(ig|yt):[A-Za-z0-9_-]{4,40}$'),
  constraint public_reels_platform check (platform in ('instagram', 'youtube')),
  constraint public_reels_availability check (availability in ('ok', 'no_file', 'link_expired', 'gone', 'private'))
);
create index if not exists public_reels_account on public.public_reels (platform, account_handle);
create index if not exists public_reels_last_seen on public.public_reels (last_seen_at desc);
alter table public.public_reels enable row level security;
revoke all on public.public_reels from anon, authenticated;

-- Retention (plan section 11): Instagram rows go 180 days after they were last seen; every YouTube row goes after
-- 30 days (decision D8, the YouTube API's storage rule).
create extension if not exists pg_cron;
select cron.unschedule('socia-public-reels-prune')
  where exists (select 1 from cron.job where jobname = 'socia-public-reels-prune');
select cron.schedule('socia-public-reels-prune', '20 4 * * *',
  $$ delete from public.public_reels
     where (platform = 'instagram' and last_seen_at < now() - interval '180 days')
        or (platform = 'youtube' and last_seen_at < now() - interval '30 days') $$);
