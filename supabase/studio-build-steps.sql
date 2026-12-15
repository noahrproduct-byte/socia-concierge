-- SOCIA: the step record of a video being made (2026-12-15, lib/studioTrace).
--
-- Run in the Supabase SQL editor after studio.sql. Idempotent; safe to run again. Until it is run, nothing is recorded.
--
-- One row per step of making a video: each Claude call (what it was given, its answer, its reasoning summary, tokens,
-- cost, time) and the cut after each step of SOCIA's own code. Rows hold the customer's prompt and words said in their
-- clips, so only the server reads or writes them (RLS on, no policies, no grants) and only admins see them, on
-- /admin/videos. They are deleted after 30 days by the nightly job (app/api/jobs/studio-purge), and at once with the
-- video, project, brand or account they belong to.
--
-- build_id is empty on steps before the video exists (watching the clips, improving the prompt) and on a video that
-- could not be made.

create table if not exists public.studio_build_steps (
  id bigint generated always as identity primary key,
  run_id uuid not null,                     -- one request or job; its steps are in order of seq
  stage text not null,                      -- lib/studioTrace/record.ts Stage
  seq integer not null,
  kind text not null,                       -- ai | code | browser
  name text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  project_id uuid references public.studio_projects (id) on delete cascade,
  build_id uuid references public.studio_builds (id) on delete cascade,
  model text,
  instructions text,
  input text,
  output text,
  reasoning text,
  cut jsonb,                                -- lib/studioTrace/cut.ts CutSummary
  detail jsonb,
  input_tokens integer,
  output_tokens integer,
  thinking_tokens integer,
  cost_micros bigint,                       -- millionths of a dollar
  ms integer,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists studio_build_steps_build on public.studio_build_steps (build_id, created_at);
create index if not exists studio_build_steps_project on public.studio_build_steps (project_id, created_at);
create index if not exists studio_build_steps_run on public.studio_build_steps (run_id);
create index if not exists studio_build_steps_created on public.studio_build_steps (created_at desc);
create index if not exists studio_build_steps_user on public.studio_build_steps (user_id);
create index if not exists studio_build_steps_workspace on public.studio_build_steps (workspace_id);

alter table public.studio_build_steps enable row level security;
revoke all on public.studio_build_steps from anon, authenticated;
grant select, insert, update, delete on public.studio_build_steps to service_role;

-- Accounts that have, or ever had, a YouTube channel connected. SOCIA promises that people don't read what it gets from
-- one, and what SOCIA wrote while it knew a channel's results outlives the connection, so the mark stays after the
-- channel is disconnected, until the account is deleted. The step record keeps no words for these accounts
-- (lib/studioTrace/youtube.ts). It holds the account's id and a date, nothing about the channel.
create table if not exists public.youtube_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  since timestamptz not null default now()
);
alter table public.youtube_accounts enable row level security;
revoke all on public.youtube_accounts from anon, authenticated;
grant select, insert, update, delete on public.youtube_accounts to service_role;

-- Marked by the database itself as a channel is connected, whichever code connects it.
create or replace function public.mark_youtube_account() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.youtube_accounts (user_id) values (new.user_id) on conflict do nothing;
  return new;
end $$;
revoke all on function public.mark_youtube_account() from public, anon, authenticated;
drop trigger if exists mark_youtube_account on public.youtube_connections;
create trigger mark_youtube_account after insert on public.youtube_connections for each row execute function public.mark_youtube_account();

-- Those from before this file: connected now, posted to YouTube or deleted from it, or a YouTube video linked to a plan
-- or to Autopilot.
insert into public.youtube_accounts (user_id)
  select user_id from public.youtube_connections
  union select user_id from public.post_destinations where platform = 'youtube'
  union select user_id from public.plans where data @> '{"weeklyPlan":[{"posted":{"platform":"youtube"}}]}'
on conflict do nothing;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'autopilot_opportunities' and column_name = 'posted') then
    execute $q$insert into public.youtube_accounts (user_id) select distinct user_id from public.autopilot_opportunities where posted->>'platform' = 'youtube' on conflict do nothing$q$;
  end if;
  if to_regclass('public.platform_deletions') is not null then
    execute $q$insert into public.youtube_accounts (user_id) select distinct user_id from public.platform_deletions where platform = 'youtube' on conflict do nothing$q$;
  end if;
end $$;

-- Roll back, in this order: dropping youtube_accounts while its trigger is still there would stop people connecting YouTube.
--   drop trigger if exists mark_youtube_account on public.youtube_connections;
--   drop function if exists public.mark_youtube_account();
--   drop table if exists public.youtube_accounts;
--   drop table if exists public.studio_build_steps;
