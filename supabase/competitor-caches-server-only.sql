-- The competitor caches become server-written only (docs/security/competitor-caches-2026-12-07.md).
--
-- ORDER: deploy the code first (branch ws-caches: every app write to these three tables goes through
-- lib/competitorCaches.ts with the service role, after a check of who is asking), THEN run this file. Run before
-- that deploy, the old code's writes from an owner's own session (the six-hour Instagram cache, the research run's
-- results) would be refused: nothing breaks, they are best effort, but Discover would read Instagram again on every
-- visit and research results would not be kept until the deploy.
--
-- No column is added: the server's mark on a snapshot row lives inside the row's existing media JSON (media[0].sig),
-- so there is no earlier migration to run.
--
-- What it does, on ig_competitor_snapshots, discovered_accounts and discovered_content:
--   - drops every policy that lets a session insert, update or delete (supabase/schema.sql made "Users write/update
--     their own ..." and, on the discovered tables, "Users delete their own ..."), so a signed-in owner can no
--     longer write these rows;
--   - keeps the owner's select policy (the owner still reads their own rows), and makes one if only an "all"
--     policy gave it;
--   - revokes everything from anon, and insert, update, delete, truncate, references and trigger from
--     authenticated (select stays);
--   - grants everything to service_role (the server, which passes row-level security).
-- discovery_runs is not changed here (it holds only when a run happened and how many rows it found).
--
-- Run it in the Supabase SQL editor: Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to re-run.

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['ig_competitor_snapshots', 'discovered_accounts', 'discovered_content'] loop
    -- Every policy that lets a session write: insert, update, delete, or all.
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL') loop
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
