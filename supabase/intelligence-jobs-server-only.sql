-- intelligence_jobs becomes server-written only (docs/security/intelligence-jobs-2026-12-07.md).
--
-- ORDER: deploy the code first (the branch that moved every write to
-- intelligence_jobs onto the service role, lib/intel/insightStore.ts
-- startJob/finishJob and lib/nicheScan/run.ts), THEN run this file. Run before
-- that deploy, the old code's owner-session writes (the insight refresh's job
-- record) would fail; they are best effort, so nothing breaks, but no record
-- would be kept until the deploy.
--
-- What it does:
--   - drops the owner's insert, update and delete policies on
--     intelligence_jobs (supabase/intelligence.sql created them), so a signed-in
--     owner can no longer write their job rows (the niche scan's working state,
--     its status, attempts and created_at);
--   - revokes insert, update, delete and truncate from anon and authenticated;
--   - keeps the owner's select policy (the owner still reads their own jobs);
--   - grants everything to service_role (the server, which passes RLS).
-- insights is not changed here.
--
-- Run it in the Supabase SQL editor: Dashboard -> SQL Editor -> New query ->
-- paste -> Run. Safe to re-run.

do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'intelligence_jobs' and policyname = 'intelligence_jobs owner insert') then
    drop policy "intelligence_jobs owner insert" on public.intelligence_jobs;
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'intelligence_jobs' and policyname = 'intelligence_jobs owner update') then
    drop policy "intelligence_jobs owner update" on public.intelligence_jobs;
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'intelligence_jobs' and policyname = 'intelligence_jobs owner delete') then
    drop policy "intelligence_jobs owner delete" on public.intelligence_jobs;
  end if;
  -- The owner's read stays (as intelligence.sql made it), created here if it is missing.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'intelligence_jobs' and policyname = 'intelligence_jobs owner select') then
    create policy "intelligence_jobs owner select" on public.intelligence_jobs for select using (auth.uid() = user_id);
  end if;
end $$;

alter table public.intelligence_jobs enable row level security;

revoke all on public.intelligence_jobs from anon;
revoke insert, update, delete, truncate, references, trigger on public.intelligence_jobs from authenticated;
grant select on public.intelligence_jobs to authenticated;
grant all on public.intelligence_jobs to service_role;
