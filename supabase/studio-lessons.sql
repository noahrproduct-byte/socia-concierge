-- What a person told Tell SOCIA to change on a cut, kept so the next cut of the brand does it without being told
-- (lib/studioClips/lessons.ts, docs/plans/request-checklist.md). One row per request that changed the cut, in the
-- person's own words. Written and read by SOCIA's server only; the owner can read their own rows.
-- Rows older than 120 days are deleted nightly (pg_cron, already used by studio-purge-cron.sql). Re-run safe.

create table if not exists public.studio_lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  build_id uuid references public.studio_builds (id) on delete set null,
  said text not null check (char_length(said) between 2 and 600),
  created_at timestamptz not null default now()
);

create index if not exists studio_lessons_recent
  on public.studio_lessons (user_id, workspace_id, created_at desc);

alter table public.studio_lessons enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'studio_lessons' and policyname = 'studio_lessons owner select') then
    create policy "studio_lessons owner select" on public.studio_lessons
      for select using (auth.uid() = user_id);
  end if;
end $$;

revoke all on public.studio_lessons from anon;
revoke insert, update, delete, truncate on public.studio_lessons from authenticated;
drop trigger if exists socia_guard_workspace_fk on public.studio_lessons;
create trigger socia_guard_workspace_fk before insert or update on public.studio_lessons
  for each row execute function public.socia_guard_workspace_fk();

-- 04:10 UTC: corrections older than 120 days are deleted (the privacy page says so; lessons.ts reads only newer ones).
select cron.unschedule('socia-studio-lessons-purge')
  where exists (select 1 from cron.job where jobname = 'socia-studio-lessons-purge');

select cron.schedule(
  'socia-studio-lessons-purge',
  '10 4 * * *',
  $$ delete from public.studio_lessons where created_at < now() - interval '120 days' $$
);
