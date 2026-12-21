-- Build my video saves its creative plan on the footage project (lib/studioClips/creativePlanServer.ts).
-- Where this column is missing the save answers 503 and the editor starts without the plan.
-- Safe to run more than once: it adds the column only when it isn't there, and changes no rows.
alter table public.studio_projects add column if not exists creative_plan jsonb;
