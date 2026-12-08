-- Niche playbooks are written by SOCIA's server only (security review, 2026-12-07).
--
-- DEPLOY THE CODE FIRST, then run this file in the Supabase SQL editor. The code
-- from the same pull request skips any niche-scan job or playbook key naming a
-- workspace its user does not own (lib/nicheScan/run.ts ctxLookup). Run after
-- schema.sql, plans-security-fix.sql and plans-and-usage.sql (socia_is_privileged).
-- One transaction; safe to run more than once; deletes no data.
-- supabase/tests/ applies it on top of every earlier migration and proves each
-- rule (npx vitest run supabase/tests).
--
-- Competitor caches (ig_competitor_snapshots, discovered_accounts, discovered
-- content) are not touched here: supabase/competitor-caches-server-only.sql
-- covers them. Analysis jobs: supabase/intelligence-jobs-server-only.sql. The
-- files can run in any order.
--
-- READ-ONLY AUDIT (docs/security/playbook-guard-audit.md). Playbook keys written
-- before this file ran may have been planted by a browser session. Run this on
-- its own, any time; it changes nothing.
--
--   -- Playbook keys naming a workspace the key's user does not own:
--   select n.niche, n.updated_at from public.niche_trends n
--    where n.niche ~ ':playbook:v[0-9]+$'
--      and split_part(n.niche, ':', 2) <> 'playbook'
--      and not exists (select 1 from public.workspaces w
--                       where w.id::text = split_part(n.niche, ':', 2)
--                         and w.owner_id::text = split_part(n.niche, ':', 1));

begin;

-- ---------------------------------------------------------------------------
-- niche_trends: a brand's niche playbook (key '<owner>[:<workspace>]:playbook:v1')
-- is written by the niche-scan job only. The weekly refresh
-- (duePlaybooks in lib/nicheScan/run.ts) takes the two oldest playbooks of
-- ALL customers, so a session that wrote its own playbook keys with an old
-- updated_at would hold every other customer's refresh back for good. The
-- browser keeps its other keys (saved niches, analyses, opportunities).
-- A trigger rather than a policy, so re-running plans-security-fix.sql
-- (which recreates the niche_trends policies) can't undo it.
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
-- Run the audit query above first and look at what it returns. To remove
-- those rows, copy this block into the SQL editor without the leading "-- ".
-- It deletes exactly what the audit query lists.
-- ---------------------------------------------------------------------------
-- begin;
-- delete from public.niche_trends n
--  where n.niche ~ ':playbook:v[0-9]+$'
--    and split_part(n.niche, ':', 2) <> 'playbook'
--    and not exists (select 1 from public.workspaces w
--                     where w.id::text = split_part(n.niche, ':', 2)
--                       and w.owner_id::text = split_part(n.niche, ':', 1));
-- commit;
