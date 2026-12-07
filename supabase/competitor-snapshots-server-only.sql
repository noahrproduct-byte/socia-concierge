-- Server-only writes for data other customers or paid jobs rely on (security review, 2026-12-07).
--
-- DEPLOY THE CODE FIRST. The code from the same pull request reaches
-- ig_competitor_snapshots and intelligence_jobs with the service role
-- (lib/supabase/privateTables.ts); before it, the server read and wrote these
-- tables with the person's session, and running this file first would empty
-- every competitor view and stop analysis jobs being recorded until the code
-- is live. Then run this file in the Supabase SQL editor. Run after
-- schema.sql, plans-security-fix.sql, plans-and-usage.sql (socia_is_privileged)
-- and intelligence.sql. One transaction; safe to run more than once; deletes
-- no data. supabase/tests/ applies it on top of every earlier migration and
-- proves each rule (npx vitest run supabase/tests).
--
-- READ-ONLY AUDIT (docs/security/snapshots-audit.md). Rows written before this
-- file ran may have been planted by a browser session. Run these on their own,
-- any time; they change nothing.
--
--   -- A. Snapshots stamped in the future (the Trending pool ignores them, and
--   --    no column records when a row was really written, so they stay
--   --    ignored only while their stamp is ahead of the clock):
--   select user_id, handle, fetched_at from public.ig_competitor_snapshots
--    where fetched_at > now() + interval '5 minutes' order by fetched_at desc;
--
--   -- B. Analysis jobs with a future time or negative attempts:
--   select id, user_id, workspace_id, kind, status, attempts, created_at, finished_at
--     from public.intelligence_jobs
--    where created_at > now() + interval '5 minutes'
--       or finished_at > now() + interval '5 minutes'
--       or attempts < 0
--    order by created_at desc;
--
--   -- C. Playbook keys naming a workspace the key's user does not own:
--   select n.niche, n.updated_at from public.niche_trends n
--    where n.niche ~ ':playbook:v[0-9]+$'
--      and split_part(n.niche, ':', 2) <> 'playbook'
--      and not exists (select 1 from public.workspaces w
--                       where w.id::text = split_part(n.niche, ':', 2)
--                         and w.owner_id::text = split_part(n.niche, ':', 1));

begin;

-- ---------------------------------------------------------------------------
-- 1. ig_competitor_snapshots: written by SOCIA's own read from Meta only.
--    Its policies let a signed-in session insert and update its own rows with
--    every column free (posts, permalinks, thumbnails, captions, view counts,
--    fetched_at). The Trending pool (lib/discoverTrending.ts) reads EVERY
--    customer's rows with the service role, so one customer could put made-up
--    Reels into every other customer's Discover feed, Dashboard and AI
--    prompts, push real rows out with a future fetched_at, and choose which
--    Reels SOCIA pays to watch. The browser never reads the table either
--    (every reader is server code, now through the service role), so it gets
--    no access at all, not even to its own rows.
-- ---------------------------------------------------------------------------
drop policy if exists "Users read their own ig competitor snapshots" on public.ig_competitor_snapshots;
drop policy if exists "Users write their own ig competitor snapshots" on public.ig_competitor_snapshots;
drop policy if exists "Users update their own ig competitor snapshots" on public.ig_competitor_snapshots;
revoke all on public.ig_competitor_snapshots from anon, authenticated;
grant all on public.ig_competitor_snapshots to service_role;
-- The Trending pool reads every customer's recent rows newest first (lib/discoverTrending.ts).
create index if not exists ig_competitor_snapshots_fetched_idx on public.ig_competitor_snapshots (fetched_at desc);

-- ---------------------------------------------------------------------------
-- 2. intelligence_jobs: written by SOCIA's server only.
--    A session could insert a queued niche_scan job (or rewrite its own) with
--    any saved state: the scan size, the Reels picked to watch, created_at.
--    The niche-scan job (lib/nicheScan/run.ts) runs the oldest queued jobs of
--    every account with paid AI, so a customer could run a full scan on any
--    plan, choose which Reels SOCIA pays to watch, and queue old-dated jobs
--    that hold every other customer's scans back. No browser reads it.
-- ---------------------------------------------------------------------------
do $blk$
begin
  if to_regclass('public.intelligence_jobs') is not null then
    drop policy if exists "intelligence_jobs owner select" on public.intelligence_jobs;
    drop policy if exists "intelligence_jobs owner insert" on public.intelligence_jobs;
    drop policy if exists "intelligence_jobs owner update" on public.intelligence_jobs;
    drop policy if exists "intelligence_jobs owner delete" on public.intelligence_jobs;
    revoke all on public.intelligence_jobs from anon, authenticated;
    grant all on public.intelligence_jobs to service_role;
  end if;
end $blk$;

-- ---------------------------------------------------------------------------
-- 3. niche_trends: a brand's niche playbook (key '<owner>[:<workspace>]:playbook:v1')
--    is written by the niche-scan job only. The weekly refresh
--    (duePlaybooks in lib/nicheScan/run.ts) takes the two oldest playbooks of
--    ALL customers, so a session that wrote its own playbook keys with an old
--    updated_at would hold every other customer's refresh back for good. The
--    browser keeps its other keys (saved niches, analyses, opportunities).
--    A trigger rather than a policy, so re-running plans-security-fix.sql
--    (which recreates the niche_trends policies) can't undo it.
-- ---------------------------------------------------------------------------
-- Security invoker on purpose: socia_is_privileged() reads current_user, which
-- inside a security definer function is always the owner (postgres), so a
-- definer guard would wave every browser write through.
-- Made only when socia_is_privileged() exists (plans-and-usage.sql): without it
-- the trigger would fail every niche_trends write, the server's included. Then
-- nothing changes here and a notice says to run plans-and-usage.sql and this
-- file again.
do $blk$
begin
  if to_regprocedure('public.socia_is_privileged()') is null then
    raise notice 'socia_is_privileged() is missing: the niche playbook guard was not made. Run plans-and-usage.sql, then this file again.';
    return;
  end if;

  create or replace function public.socia_guard_niche_playbook()
  returns trigger
  language plpgsql
  security invoker
  set search_path = public, pg_temp
  as $fn$
  begin
    if public.socia_is_privileged() then
      return new;
    end if;
    if new.niche ~ ':playbook:v[0-9]+$' or (tg_op = 'UPDATE' and old.niche ~ ':playbook:v[0-9]+$') then
      raise exception 'Playbooks are written by SOCIA''s niche research only.' using errcode = '42501';
    end if;
    return new;
  end;
  $fn$;
  revoke execute on function public.socia_guard_niche_playbook() from public, anon, authenticated;

  drop trigger if exists socia_guard_niche_playbook on public.niche_trends;
  create trigger socia_guard_niche_playbook
    before insert or update on public.niche_trends
    for each row execute function public.socia_guard_niche_playbook();
end $blk$;

commit;

-- ---------------------------------------------------------------------------
-- OPTIONAL CLEANUP. Not run by default: everything below is commented out.
-- Run the audit queries above first and look at what they return. To remove
-- those rows, copy this block into the SQL editor without the leading "-- ".
-- It deletes exactly what audit queries A, B and C list.
-- ---------------------------------------------------------------------------
-- begin;
-- delete from public.ig_competitor_snapshots
--  where fetched_at > now() + interval '5 minutes';
-- delete from public.intelligence_jobs
--  where created_at > now() + interval '5 minutes'
--     or finished_at > now() + interval '5 minutes'
--     or attempts < 0;
-- delete from public.niche_trends n
--  where n.niche ~ ':playbook:v[0-9]+$'
--    and split_part(n.niche, ':', 2) <> 'playbook'
--    and not exists (select 1 from public.workspaces w
--                     where w.id::text = split_part(n.niche, ':', 2)
--                       and w.owner_id::text = split_part(n.niche, ':', 1));
-- commit;
