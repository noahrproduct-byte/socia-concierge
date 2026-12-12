-- SOCIA Autopilot (lib/autopilot/*): the brand's footage library keeps being read, SOCIA finds videos the clips can
-- make together, says which shot is missing, and (only when the customer turns on Auto create) makes editable drafts.
-- It adds no storage or analysis of its own: clips, their cards, transcripts and facts stay in studio_clips; videos
-- are ordinary studio projects and builds; credits move through credit_ledger; notices go to alert_events.
--
-- Run once in the Supabase SQL editor, after deploying the code (the code works without these tables: Autopilot
-- shows that it isn't set up yet). Re-run safe. The pg_cron job at the bottom needs <CRON_SECRET> replaced.

-- ---------------------------------------------------------------------------
-- 1. Two columns on the studio tables
-- ---------------------------------------------------------------------------
-- 'footage': clips added from the Autopilot page (the job finishes reading them if the browser closed first).
-- 'video': a project Autopilot made a video in (its clips are copies, so the library skips them).
alter table public.studio_projects add column if not exists autopilot text;
alter table public.studio_projects drop constraint if exists studio_projects_autopilot_check;
alter table public.studio_projects add constraint studio_projects_autopilot_check check (autopilot is null or autopilot in ('footage', 'video'));

-- The customer's word on a clip: { verdict: 'good' | 'weak' | 'skip', at }. Set on every copy of the same footage.
alter table public.studio_clips add column if not exists feedback jsonb;

-- ---------------------------------------------------------------------------
-- 2. Settings: one row per brand. Off until the customer turns it on.
-- ---------------------------------------------------------------------------
create table if not exists public.autopilot_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  mode text not null default 'off' check (mode in ('off', 'suggest', 'auto_create')),
  weekly_max integer not null default 2 check (weekly_max between 0 and 14),
  monthly_credits integer not null default 0 check (monthly_credits between 0 and 100000),
  content_types text[] not null default '{}',
  platforms text[] not null default '{}',
  notify jsonb not null default '{"ready": true, "missing": true, "budget": true, "failed": true}'::jsonb,
  reuse text not null default 'new_concepts' check (reuse in ('never', 'new_concepts')),
  -- What SOCIA has read about the brand from its footage, and the customer's corrections: { inferred: [...], confirmed: [...], wrong: [...] }
  memory jsonb not null default '{}'::jsonb,
  -- Event flags: set when footage arrives, finishes analysis, is removed, preferences change or results come in;
  -- the job looks only at brands whose library changed after it last looked (no polling of whole libraries).
  library_changed_at timestamptz,
  discovered_at timestamptz,
  -- One job at a time per brand.
  lock_until timestamptz,
  enabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists autopilot_settings_brand
  on public.autopilot_settings (user_id, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists autopilot_settings_due
  on public.autopilot_settings (library_changed_at) where mode <> 'off';

-- ---------------------------------------------------------------------------
-- 3. Opportunities: one per video concept the footage could make.
-- ---------------------------------------------------------------------------
create table if not exists public.autopilot_opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  concept_key text not null check (char_length(concept_key) between 2 and 80),
  title text not null,
  summary text,
  kind text,
  hook text,
  status text not null check (status in ('ready', 'almost', 'needs_footage', 'low_quality', 'covered', 'stale', 'dismissed', 'creating', 'created', 'failed')),
  reason text,
  clip_ids uuid[] not null default '{}',
  beats jsonb not null default '[]'::jsonb,
  missing jsonb not null default '[]'::jsonb,
  recommendation text,
  plan_ref jsonb,
  footage_sig text,
  project_id uuid references public.studio_projects (id) on delete set null,
  build_id uuid references public.studio_builds (id) on delete set null,
  credits integer,
  attempts integer not null default 0,
  last_error text,
  started_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists autopilot_opportunities_concept
  on public.autopilot_opportunities (user_id, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), concept_key);
create index if not exists autopilot_opportunities_brand
  on public.autopilot_opportunities (user_id, workspace_id, status, updated_at desc);

-- ---------------------------------------------------------------------------
-- 4. RLS: the owner may read their rows; every write goes through SOCIA's server (service role), after the plan,
--    the role and the budget were checked. Invited team members read through the server as well (lib/context.ts).
-- ---------------------------------------------------------------------------
alter table public.autopilot_settings enable row level security;
alter table public.autopilot_opportunities enable row level security;

do $$
declare t text;
begin
  foreach t in array array['autopilot_settings', 'autopilot_opportunities'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ' owner select') then
      execute format('create policy %I on public.%I for select using (auth.uid() = user_id)', t || ' owner select', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('drop trigger if exists socia_guard_workspace_fk on public.%I', t);
    execute format('create trigger socia_guard_workspace_fk before insert or update on public.%I for each row execute function public.socia_guard_workspace_fk()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. The job: every 10 minutes it looks only at brands whose footage changed, and makes at most one video a run.
--    Replace <CRON_SECRET> with the value in Vercel. Needs pg_cron + pg_net (already used by studio-purge-cron.sql).
-- ---------------------------------------------------------------------------
select cron.unschedule('socia-autopilot')
  where exists (select 1 from cron.job where jobname = 'socia-autopilot');

select cron.schedule(
  'socia-autopilot',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://socia-concierge.vercel.app/api/jobs/autopilot',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer <CRON_SECRET>',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 295000
  );
  $$
);
