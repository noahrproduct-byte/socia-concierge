-- Weekly repost suggestions (app/api/jobs/repost-suggestions): for brands that turned on Suggest to Calendar, SOCIA
-- makes at most ONE repost DRAFT per brand per run. A draft is never scheduled or published by the job.
-- Needs repost-settings.sql and repost-calendar-drafts.sql first. Idempotent: re-running replaces the schedule.
-- Replace <CRON_SECRET> with the project's CRON_SECRET (same as the publisher). NOT run by Claude.

select cron.unschedule('socia-repost-suggestions')
  where exists (select 1 from cron.job where jobname = 'socia-repost-suggestions');

select cron.schedule(
  'socia-repost-suggestions',
  '0 15 * * 1',
  $$
  select net.http_post(
    url := 'https://socia-concierge.vercel.app/api/jobs/repost-suggestions',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>', 'Content-Type', 'application/json'),
    timeout_milliseconds := 20000
  );
  $$
);

-- Read-only check after it has run once:
-- select jobname, schedule, active from cron.job where jobname = 'socia-repost-suggestions';
-- select count(*) from public.scheduled_posts where source = 'repurpose' and status = 'draft' and created_at > now() - interval '8 days';
