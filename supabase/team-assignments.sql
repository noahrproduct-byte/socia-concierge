-- SOCIA: team assignments and protected weekly plans (2026-12-20).
-- docs/plans/team-assignments-2026-12-20.md, lib/planPermissions.ts, lib/teamWork.ts, lib/teamWorkServer.ts.
--
-- Run in the Supabase SQL editor AFTER team-work.sql, and AFTER the code that
-- uses it is live: the old code writes one task per plan post and relies on
-- the (plan_id, plan_item_id) index this file replaces. Idempotent: safe to
-- run again. Nothing is deleted; every existing plan and task stays.
--
-- 1. Who made each weekly plan: plans.created_by. SOCIA's server stamps it
--    when a person saves a plan; a plan SOCIA writes for the owner (the
--    Monday plan, the first plan) and every plan made before this file keep
--    it empty, and count as the owner's. A Member may change only a plan
--    they made, and add footage to the posts and shots handed to them.
-- 2. Tasks for one shot as well as a whole video: plan_tasks.shot is the
--    shot's place in the post's storyboard, -1 for the whole video. One
--    person per video and one per shot.
-- 3. The task's stage: assigned, in_progress, footage_uploaded,
--    needs_changes, approved, completed. Existing rows: open -> assigned (or
--    footage_uploaded when the person already linked a post), done ->
--    completed. `status` stays and a trigger keeps it in step with the
--    stage (done = approved or completed), so anything still reading or
--    writing only `status` keeps working.
--    A task's stage is never the post's approval or publishing.
-- Row rules are unchanged: the workspace's people read tasks, nobody writes
-- them from a session; SOCIA's server writes after its own role checks.

-- 1. The plan's maker
alter table public.plans add column if not exists created_by uuid references auth.users (id) on delete set null;

-- 2 and 3. Shots and stages
alter table public.plan_tasks add column if not exists shot integer not null default -1;
alter table public.plan_tasks add column if not exists shot_label text;
alter table public.plan_tasks add column if not exists stage text;
alter table public.plan_tasks add column if not exists stage_at timestamptz;
alter table public.plan_tasks add column if not exists footage_at timestamptz;
alter table public.plan_tasks add column if not exists review_note text;
alter table public.plan_tasks add column if not exists reviewed_by uuid references auth.users (id) on delete set null;
alter table public.plan_tasks add column if not exists reviewed_at timestamptz;

-- Existing rows get the stage their status means. Only rows without a stage are touched, so running this again
-- never moves a task back.
update public.plan_tasks
   set stage = case when status = 'done' then 'completed' when post_id is not null then 'footage_uploaded' else 'assigned' end,
       stage_at = coalesce(stage_at, done_at, updated_at, created_at)
 where stage is null;

alter table public.plan_tasks alter column stage set default 'assigned';
alter table public.plan_tasks alter column stage set not null;

do $blk$
begin
  if not exists (select 1 from pg_constraint where conname = 'plan_tasks_stage_check' and conrelid = 'public.plan_tasks'::regclass) then
    alter table public.plan_tasks add constraint plan_tasks_stage_check
      check (stage in ('assigned', 'in_progress', 'footage_uploaded', 'needs_changes', 'approved', 'completed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'plan_tasks_shot_check' and conrelid = 'public.plan_tasks'::regclass) then
    alter table public.plan_tasks add constraint plan_tasks_shot_check check (shot >= -1 and shot < 100);
  end if;
end $blk$;

-- status and stage stay in step whichever one a write sets: done = approved or completed. A write that sets only
-- status (code from before this file) moves the stage to match; a write that sets the stage sets status.
create or replace function public.plan_tasks_keep_status() returns trigger
language plpgsql set search_path = public, pg_temp as $fn$
begin
  -- Anything but open or done is left for the status check to refuse.
  if new.status not in ('open', 'done') then return new; end if;
  if tg_op = 'UPDATE' and new.stage is not distinct from old.stage and new.status is distinct from old.status then
    new.stage := case when new.status = 'done' then 'completed' when new.post_id is not null then 'footage_uploaded' else 'assigned' end;
    new.stage_at := now();
  end if;
  new.status := case when new.stage in ('approved', 'completed') then 'done' else 'open' end;
  return new;
end
$fn$;

drop trigger if exists plan_tasks_keep_status on public.plan_tasks;
create trigger plan_tasks_keep_status before insert or update on public.plan_tasks
  for each row execute function public.plan_tasks_keep_status();
revoke all on function public.plan_tasks_keep_status() from public, anon, authenticated;

-- One person per video and one per shot (was one per video).
create unique index if not exists plan_tasks_one_per_shot on public.plan_tasks (plan_id, plan_item_id, shot);
drop index if exists public.plan_tasks_one_per_item;
create index if not exists plan_tasks_stage on public.plan_tasks (user_id, workspace_id, stage, updated_at desc);
