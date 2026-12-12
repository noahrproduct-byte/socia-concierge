-- Fix: a brand or an account with any editing preference or reference video
-- could not be deleted (found 2026-12-01).
--
-- Why it failed: deleting a brand deletes its editing_preferences and
-- reference_videos rows by cascade. Each of those deletes is recorded in
-- editing_knowledge_history, and the record named the brand, which by then was
-- already gone, so the database refused the record and with it the whole
-- deletion ("violates foreign key constraint
-- editing_knowledge_history_workspace_id_fkey").
--
-- The fix: nothing is written to the history for a brand that no longer
-- exists. Nothing is lost by that: the history of a brand is deleted with the
-- brand anyway (ON DELETE CASCADE). Every other change is recorded exactly as
-- before.
--
-- This file replaces one function and nothing else. No table, row, policy or
-- trigger changes. It is the same definition supabase/editing-knowledge.sql now
-- holds, so a database set up from scratch does not need it. Run it once on a
-- database where editing-knowledge.sql was applied before this fix was merged:
-- Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to re-run.

-- A brand that is being deleted takes its history with it (workspace_id is ON
-- DELETE CASCADE), so nothing is written for it: its rows are deleted by the
-- same cascade, their delete triggers call this, and a row written now would
-- name a brand that is already gone and stop the whole deletion (a brand or an
-- account with any editing preference or reference could not be deleted;
-- fixed 2026-12-01, supabase/editing-knowledge-delete-fix.sql).
create or replace function public.socia_ek_history_write(p_library text, p_row jsonb, p_change text, p_reason text, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ws uuid := coalesce(nullif(p_row ->> 'workspace_id', '')::uuid,
                      case when p_library = 'patterns' then public.socia_ek_pattern_workspace(p_row ->> 'scope') end);
begin
  -- The brand is being deleted: nothing to record, its history goes with it.
  -- Two steps on purpose: the look at workspaces is only prepared when there
  -- is a brand to look for, so an entry of no brand (a shared technique, the
  -- seed) takes no lock on that table at all.
  if ws is not null then
    if not exists (select 1 from public.workspaces w where w.id = ws) then
      return;
    end if;
  end if;
  insert into public.editing_knowledge_history (library, entry_id, workspace_id, version, snapshot, change, reason, changed_by)
  values (p_library, p_row ->> 'id', ws,
          coalesce((p_row ->> 'version')::integer, 1),
          p_row - 'change_kind' - 'change_reason' - 'change_by', p_change, p_reason,
          coalesce(auth.uid()::text, nullif(p_by, ''), 'service'));
end;
$$;
revoke execute on function public.socia_ek_history_write(text, jsonb, text, text, text) from public, anon, authenticated;

-- Reads back the fix: one row, fixed = true.
select 'socia_ek_history_write' as function,
       position('not exists (select 1 from public.workspaces' in p.prosrc) > 0 as fixed
from pg_proc p
where p.oid = 'public.socia_ek_history_write(text,jsonb,text,text,text)'::regprocedure;
