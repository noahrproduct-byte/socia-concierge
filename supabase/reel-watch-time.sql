-- Growth engine stage 5 (docs/plans/growth-engine-2026-12-18.md, section 7c).
-- Two nullable columns on reel_history for the numbers Instagram gives only for Reels:
-- average watch time in milliseconds and the 3-second skip rate in percent.
-- Safe to run more than once; adds nothing else and changes no existing row.
-- Until it runs, the sync keeps writing the other numbers and the comparison leaves these out.

alter table public.reel_history add column if not exists avg_watch_time_ms integer;
alter table public.reel_history add column if not exists skip_rate numeric(4,1);

-- PostgREST picks the new columns up after a schema reload.
notify pgrst, 'reload schema';

-- Check: both rows should come back.
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'reel_history' and column_name in ('avg_watch_time_ms', 'skip_rate');
