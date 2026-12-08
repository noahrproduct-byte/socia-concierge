-- PROPOSAL ONLY. Not applied, not run, not part of supabase/ migrations.
-- docs/security/intelligence-jobs-2026-12-07.md, "Owner-writable caches".
--
-- Makes ig_competitor_snapshots, discovered_accounts and discovered_content
-- server-written only: the owner's session keeps reading its own rows but can
-- no longer insert, update or delete them. Today those rows feed every
-- brand's Trending (ig_competitor_snapshots), the niche scan, plans, ideas,
-- alerts and the weekly roundup, and the owner's own session can write them.
--
-- DO NOT RUN until every app path below writes with the service role, after
-- an explicit owner/Admin check in code (as lib/intel/insightStore.ts
-- mayRecordRun does for intelligence_jobs). Run before that, these writes
-- fail for owners (guests already go through the service role):
--
-- ig_competitor_snapshots (upsert in lib/igCompetitorData.ts igCompetitorRows,
-- with the client its caller passes; every caller below passes ctx.client,
-- which is the owner's session when the owner is signed in):
--   lib/discoverData.ts (175, a non-cache read), lib/discoverRead.ts (76, 126, 165),
--   lib/nicheFormatsLoad.ts (77), lib/trendWatchServer.ts (333, 334),
--   app/api/studio/reference/reel/route.ts (36),
--   lib/trendSignalsLoad.ts (100) and lib/competitorAutoPick.ts (157, 200) with
--   the client their callers pass. Calls with cacheOnly: true never write.
--   lib/competitorHistory.ts, scanLook.ts and the niche scan (lib/nicheScan/run.ts,
--   whose context is always the service role) already pass the service role.
-- discovered_accounts, discovered_content, discovery_runs (lib/discoveryRun.ts
-- runFreshDiscovery: upserts at about lines 454, 467, 499 and the prunes at 487,
-- 488, all with ctx.client), reached from app/api/competitors/intel/route.ts with
-- the person's context (the niche scan's discover step already runs as the service role).
-- (discovery_runs is listed for completeness; it is not changed below.)
--
-- Safe to re-run.

do $$
declare t text; p record;
begin
  foreach t in array array['ig_competitor_snapshots', 'discovered_accounts', 'discovered_content'] loop
    -- Every policy that lets a session write: insert, update, delete, or all.
    for p in select policyname, cmd from pg_policies where schemaname = 'public' and tablename = t and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL') loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    -- The owner's read stays; made here if only an "all" policy gave it.
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and cmd = 'SELECT') then
      execute format('create policy %I on public.%I for select using (auth.uid() = user_id)', t || ' owner select', t);
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
