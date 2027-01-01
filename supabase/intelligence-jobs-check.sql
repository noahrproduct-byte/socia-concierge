-- READ ONLY. Signs that an intelligence_jobs row was written or changed by its
-- owner's own session rather than by SOCIA's server
-- (docs/security/intelligence-jobs-2026-12-07.md). Changes nothing; safe to
-- run any time in the Supabase SQL editor. Each row returned is a job to look
-- at, with the reasons it was flagged; an honest job can show up (for example
-- a brand whose plan changed during a scan), so read the reasons.
--
-- Also worth a look, separately: whether the niche scan's schedule exists.
--   select jobname, schedule, active from cron.job where jobname = 'socia-niche-scan';

with j as (
  select
    id, user_id, workspace_id, kind, status, attempts, created_at, started_at, finished_at, error, result,
    jsonb_typeof(result) as result_type,
    case when jsonb_typeof(result) = 'object' then result->>'size' end as size,
    case when jsonb_typeof(result) = 'object' and jsonb_typeof(result->'accounts') = 'array' then jsonb_array_length(result->'accounts') end as accounts,
    case when jsonb_typeof(result) = 'object' and jsonb_typeof(result->'picked') = 'array' then jsonb_array_length(result->'picked') end as picked,
    case when jsonb_typeof(result) = 'object' and (result->>'igRead') ~ '^[0-9]{1,6}$' then (result->>'igRead')::int end as ig_read,
    case when jsonb_typeof(result) = 'object' and (result->>'startedAt') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$' then (result->>'startedAt')::timestamptz end as state_started
  from public.intelligence_jobs
)
select
  j.id, j.user_id, j.workspace_id, j.kind, j.status, j.attempts, j.created_at, j.finished_at, j.size, j.accounts, j.picked, j.error,
  array_remove(array[
    case when j.kind = 'niche_scan' and (j.result_type is distinct from 'object') then 'no state' end,
    case when j.kind = 'niche_scan' and j.result_type = 'object' and j.size is distinct from 'full' and j.size is distinct from 'lite' then 'size not full or lite' end,
    case when j.kind = 'niche_scan' and j.size = 'full' and p.plan = 'free' then 'full scan on a Free account (check its plan history)' end,
    case when j.kind = 'niche_scan' and j.accounts > 28 then 'more accounts than any plan reads' end,
    case when j.kind = 'niche_scan' and j.ig_read > 20 then 'igRead past any plan' end,
    case when j.kind = 'niche_scan' and j.picked > 46 then 'more Reels picked than any plan studies' end,
    case when j.kind = 'niche_scan' and j.attempts > 16 then 'more steps than a job may have' end,
    case when j.kind = 'niche_scan' and j.state_started is not null and abs(extract(epoch from (j.created_at - j.state_started))) > 120 then 'created_at moved from the start the state records' end,
    case when j.kind = 'niche_scan' and j.result_type = 'object' and j.state_started is null then 'state has no readable start time' end,
    case when j.created_at > now() + interval '1 minute' then 'created in the future' end,
    case when j.finished_at > now() + interval '1 minute' then 'finished in the future' end,
    case when j.status in ('queued', 'running') and j.created_at < now() - interval '6 hours' then 'open past six hours' end,
    case when j.status = 'done' and j.finished_at is null then 'done without a finish time' end,
    case when j.kind not in ('niche_scan', 'refresh_insights', 'initial_plan', 'manager_note') then 'unknown kind' end
  ], null) as reasons
from j
left join public.profiles p on p.user_id = j.user_id
where array_length(array_remove(array[
    case when j.kind = 'niche_scan' and (j.result_type is distinct from 'object') then 1 end,
    case when j.kind = 'niche_scan' and j.result_type = 'object' and j.size is distinct from 'full' and j.size is distinct from 'lite' then 1 end,
    case when j.kind = 'niche_scan' and j.size = 'full' and p.plan = 'free' then 1 end,
    case when j.kind = 'niche_scan' and j.accounts > 28 then 1 end,
    case when j.kind = 'niche_scan' and j.ig_read > 20 then 1 end,
    case when j.kind = 'niche_scan' and j.picked > 46 then 1 end,
    case when j.kind = 'niche_scan' and j.attempts > 16 then 1 end,
    case when j.kind = 'niche_scan' and j.state_started is not null and abs(extract(epoch from (j.created_at - j.state_started))) > 120 then 1 end,
    case when j.kind = 'niche_scan' and j.result_type = 'object' and j.state_started is null then 1 end,
    case when j.created_at > now() + interval '1 minute' then 1 end,
    case when j.finished_at > now() + interval '1 minute' then 1 end,
    case when j.status in ('queued', 'running') and j.created_at < now() - interval '6 hours' then 1 end,
    case when j.status = 'done' and j.finished_at is null then 1 end,
    case when j.kind not in ('niche_scan', 'refresh_insights', 'initial_plan', 'manager_note') then 1 end
  ], null), 1) > 0
order by j.created_at desc
limit 500;

-- How many niche scans each brand started per day (honest: a few at most).
-- select user_id, workspace_id, date_trunc('day', created_at) as day, count(*)
-- from public.intelligence_jobs where kind = 'niche_scan'
-- group by 1, 2, 3 having count(*) > 4 order by day desc limit 200;
