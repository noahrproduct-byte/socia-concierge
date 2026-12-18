-- Growth experiments, stage 2 (docs/plans/growth-engine-2026-12-18.md, lib/growthEngine/store.ts): a lasting record of
-- each experiment, and of every post that tests it.
--
-- The strategy stays the place the customer edits an experiment; it keeps at most four and a rewrite replaces them.
-- These tables keep the question and its answer after that, and each test post's numbers 1, 3, 7 and 14 days after it
-- went out, which no platform gives back later.
--
-- Run once in the Supabase SQL editor. Safe to run again. It only adds two tables: nothing existing is changed or
-- deleted, and no scheduled job is added (SOCIA's daily refresh fills them). The code works without them.

-- ---------------------------------------------------------------------------
-- 1. One row per experiment
-- ---------------------------------------------------------------------------
create table if not exists public.growth_experiments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  -- The experiment's id in the strategy, which its test posts carry.
  experiment_id text not null check (experiment_id ~ '^e[0-9a-z]{3,14}$'),
  objective text not null default '',
  hypothesis text not null,
  -- The one thing that changes: hook, topic, format, length or story.
  variable text check (variable is null or variable in ('hook', 'topic', 'format', 'length', 'story')),
  stays_same text,
  -- [{ key, label, does }], empty when its posts are compared with the account's usual.
  versions jsonb not null default '[]'::jsonb,
  posts_per_version integer not null default 4 check (posts_per_version between 1 and 20),
  -- 'replaced': a new strategy no longer has it.
  status text not null default 'running' check (status in ('running', 'done', 'stopped', 'replaced')),
  platform text check (platform is null or platform in ('instagram', 'facebook', 'youtube', 'tiktok')),
  -- Credits the customer approved for making its versions, and what was used. No limit means nothing was approved.
  credit_limit integer check (credit_limit is null or credit_limit between 0 and 100000),
  credits_used integer not null default 0 check (credits_used >= 0),
  -- The verdict, its leader and how many posts are behind it. No platform numbers.
  result jsonb,
  -- The experiment whose answer led to this one.
  follows uuid references public.growth_experiments (id) on delete set null,
  started_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists growth_experiments_one
  on public.growth_experiments (user_id, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), experiment_id);
create index if not exists growth_experiments_follows on public.growth_experiments (follows) where follows is not null;

-- ---------------------------------------------------------------------------
-- 2. One row per test post and platform
-- ---------------------------------------------------------------------------
create table if not exists public.growth_experiment_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  experiment uuid not null references public.growth_experiments (id) on delete cascade,
  version text check (version is null or version in ('a', 'b', 'c')),
  scheduled_post_id uuid references public.scheduled_posts (id) on delete set null,
  platform text not null check (platform in ('instagram', 'facebook', 'youtube', 'tiktok')),
  -- The connected account it went out on: disconnecting that account deletes these rows.
  account_id text not null,
  external_post_id text not null,
  trial boolean not null default false,
  published_at timestamptz not null,
  -- { number: 'interactions' | 'views', value, at }: what the platform said, and when SOCIA read it. Null: not read.
  day1 jsonb,
  day3 jsonb,
  day7 jsonb,
  day14 jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (experiment, platform, external_post_id)
);

create index if not exists growth_experiment_posts_account on public.growth_experiment_posts (platform, account_id);
create index if not exists growth_experiment_posts_user on public.growth_experiment_posts (user_id, external_post_id);
create index if not exists growth_experiment_posts_share on public.growth_experiment_posts (scheduled_post_id) where scheduled_post_id is not null;

-- ---------------------------------------------------------------------------
-- 3. The owner can read their rows. Only SOCIA's server writes, after checking the brand. Team members read through
--    the server (lib/context.ts).
-- ---------------------------------------------------------------------------
alter table public.growth_experiments enable row level security;
alter table public.growth_experiment_posts enable row level security;

do $$
declare t text;
begin
  foreach t in array array['growth_experiments', 'growth_experiment_posts'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ' owner select') then
      execute format('create policy %I on public.%I for select using (auth.uid() = user_id)', t || ' owner select', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('drop trigger if exists socia_guard_workspace_fk on public.%I', t);
    execute format('create trigger socia_guard_workspace_fk before insert or update on public.%I for each row execute function public.socia_guard_workspace_fk()', t);
  end loop;
end $$;
