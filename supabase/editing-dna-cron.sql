-- Personal Editing DNA's scheduled job (lib/editingDna/runJob.ts): every two
-- minutes SOCIA picks up the studies of a brand's own videos that are waiting
-- and reads a few files of each. A study a person has just started is picked
-- up straight away by the route's own kick, so this carries the rest, and
-- takes over a pick-up that died.
--
-- DO NOT RUN THIS YET. It needs, in this order:
--   1. supabase/editing-dna.sql run on this database (the two tables).
--   2. the route /api/jobs/editing-dna deployed.
-- Until Personal Editing DNA is switched on (EDITING_KNOWLEDGE=1 on the server
-- and the account on the list) the job answers at once and reads nothing, so
-- scheduling it early costs one request every two minutes and nothing else.
--
-- Idempotent: re-running replaces the schedule. The job answers at once and
-- keeps working in the background (up to 5 minutes), so the short HTTP
-- timeout here is fine.
-- Replace <CRON_SECRET> with the project's CRON_SECRET (same as the publisher).

select cron.unschedule('socia-editing-dna')
  where exists (select 1 from cron.job where jobname = 'socia-editing-dna');

select cron.schedule(
  'socia-editing-dna',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := 'https://socia-concierge.vercel.app/api/jobs/editing-dna',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer <CRON_SECRET>',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 20000
  );
  $$
);
