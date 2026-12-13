-- Smart reposting, "Suggest only": a brand may let SOCIA put ONE repost DRAFT in its Calendar a week for the person to
-- approve. Off by default. It never schedules or publishes. Run after supabase/repost-settings.sql. Safe to re-run.
alter table public.repost_settings add column if not exists calendar_drafts boolean not null default false;

-- Read-only check, run after the statement above:
-- select count(*) filter (where calendar_drafts) as calendar_suggest_on, count(*) filter (where enabled) as suggestions_on, count(*) as rows from public.repost_settings;
