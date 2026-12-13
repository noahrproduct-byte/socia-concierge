-- TikTok observed daily likes, comments and shares (2026-12-12).
-- Apply order: after supabase/platform-snapshots.sql (the table must exist). Nothing else depends on this file, and the
-- app works without it: until it runs, SOCIA records followers and views only and shows no daily engagement.
--
-- These are SOCIA-observed changes (the growth of each video's lifetime count between two daily syncs), stored on the
-- same row as that day's followers and views with source = 'tiktok_observed'. They are null on any day SOCIA couldn't
-- measure them. Never zero for "unknown", never back-filled: history starts the day after the first sync that has them.
-- Safe to run more than once.

alter table public.platform_snapshots add column if not exists likes integer;
alter table public.platform_snapshots add column if not exists comments integer;
alter table public.platform_snapshots add column if not exists shares integer;

-- Read-only check, run after the app has synced for two or more days (touches nothing):
--   select day, followers, views, likes, comments, shares, source
--   from public.platform_snapshots
--   where platform = 'tiktok'
--   order by day desc
--   limit 14;
-- Expected: columns exist from now on; likes/comments/shares are null on days before the second sync that measured
-- them, and filled (source = 'tiktok_observed') afterwards. A null is "not measured", not zero.
