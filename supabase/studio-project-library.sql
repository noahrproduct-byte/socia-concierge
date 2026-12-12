-- Studio project library: archive a project and file it in a named folder.
-- Both are columns on studio_projects; nothing is deleted and no file moves. Safe to re-run.
-- Until this runs, the Studio lists projects as before and Archive / Folder answer that a database update is needed.

alter table public.studio_projects add column if not exists archived_at timestamptz;
alter table public.studio_projects add column if not exists folder text check (folder is null or char_length(folder) <= 40);

-- Read-only check, run after the two statements above:
-- select count(*) filter (where archived_at is not null) as archived, count(*) filter (where folder is not null) as filed, count(*) as total from public.studio_projects;
