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
