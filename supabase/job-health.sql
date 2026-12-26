-- Job health: what each scheduled job last did (lib/jobHealth.ts).
-- One row per job: when it last started, last finished well, last failed and
-- why. The admin page /admin/jobs reads it, and the admins get a bell alert
-- when a job that used to run has stopped or keeps failing.
--
-- Server only: row-level security is on with no policy, so only the service
-- role reads or writes it. Safe to run more than once. Until it has run, the
-- jobs work exactly as before and record nothing.

create table if not exists public.job_health (
  job text primary key,
  last_started_at timestamptz,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_error text,
  last_duration_ms integer,
  consecutive_failures integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.job_health enable row level security;
revoke all on public.job_health from anon, authenticated;
