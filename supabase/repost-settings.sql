-- Smart reposting (lib/smartRepost.ts), a brand-level setting, OFF by default.
-- When on, the Dashboard offers the brand's evergreen top performers for
-- posting again on the same platform. Approval first: nothing is scheduled or
-- published from this setting; each repost is a draft the person schedules.
-- Run after supabase/rls-audit.sql (it uses public.socia_guard_workspace_fk).
-- Safe to re-run.

create table if not exists public.repost_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  enabled boolean not null default false,
  min_age_days integer not null default 60 check (min_age_days between 30 and 365),
  gap_days integer not null default 90 check (gap_days between 30 and 365),
  platforms text[] not null default array['instagram']::text[],
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create unique index if not exists repost_settings_key
  on public.repost_settings (user_id, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table public.repost_settings enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'repost_settings' and policyname = 'repost_settings owner select') then
    create policy "repost_settings owner select" on public.repost_settings
      for select using (auth.uid() = user_id);
  end if;
end $$;

-- Changes go through SOCIA's server (owner or Admin, app/api/reposting); the browser only reads it.
revoke all on public.repost_settings from anon;
revoke insert, update, delete, truncate on public.repost_settings from authenticated;
drop trigger if exists socia_guard_workspace_fk on public.repost_settings;
create trigger socia_guard_workspace_fk before insert or update on public.repost_settings
  for each row execute function public.socia_guard_workspace_fk();

-- Check: one row per brand at most, and every row off unless a person turned it on.
-- select count(*) filter (where enabled) as on_count, count(*) as rows from public.repost_settings;
