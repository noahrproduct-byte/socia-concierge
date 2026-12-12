-- The public waitlist (app/waitlist, app/api/waitlist). One row per address,
-- stored lower-cased and trimmed, so the same person can't join twice.
-- Nobody signed in or signed out can read or write it through Supabase's
-- REST API: only SOCIA's server (service role) adds rows, and only admins see
-- them, through /admin/waitlist. confirmation_sent_at is set when the
-- confirmation email went out. Safe to re-run.

create table if not exists public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  source text,
  created_at timestamptz not null default now(),
  confirmation_sent_at timestamptz,
  constraint waitlist_signups_email_lower check (email = lower(btrim(email))),
  constraint waitlist_signups_email_len check (char_length(email) between 6 and 254)
);

create unique index if not exists waitlist_signups_email_key on public.waitlist_signups (email);
create index if not exists waitlist_signups_created_idx on public.waitlist_signups (created_at desc);

alter table public.waitlist_signups enable row level security;
revoke all on public.waitlist_signups from anon, authenticated;
grant all on public.waitlist_signups to service_role;
