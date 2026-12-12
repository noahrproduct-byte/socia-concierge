-- Guided Creation's creative plan on the editor project (lib/studioClips/creativePlan.ts): the brief, storyline,
-- script, each shot with the clip filmed for it, references and editing guidance, so the video editor keeps them after
-- a reload. Written only through PUT /api/studio/projects/[id]/creative-plan, owner and workspace scoped, sanitised.
--
-- Run once in the Supabase SQL editor, after deploying the code (the code works without it: the plan then lives only
-- in the browser tab, as before). Re-run safe. Existing row level security on studio_projects covers the column.
alter table public.studio_projects add column if not exists creative_plan jsonb;
