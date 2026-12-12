-- Autopilot: the post a draft became when it was published outside SOCIA, chosen by the person (2026-12-12).
-- Re-run safe. Run after supabase/autopilot.sql. Until it is run, "Link the post" says it isn't set up yet and
-- nothing else changes.
--
-- Shape (lib/planPosted.ts PlanPosted): { at, source: "platform" | "manual", platform?, mediaId?, url?, publishedAt? }.
-- Only "platform" links (a post chosen from the brand's own connected account, checked on the server) are measured.
alter table public.autopilot_opportunities add column if not exists posted jsonb;

-- Check: select count(*) filter (where posted is not null) as linked from public.autopilot_opportunities;
-- Roll back: alter table public.autopilot_opportunities drop column if exists posted;
