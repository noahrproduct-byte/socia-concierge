-- Personal Editing DNA: what a person changed on a cut by hand in the editor,
-- kept as evidence (lib/editingDna/feedback.ts, brief section 25). One row for
-- each thing changed on one making of one cut: its state before the first
-- recorded save that changed it, and its state after the latest.
--
-- A step is written only for a thing the video editor names as changed by the
-- person's own hand in that save (lib/editingDna/feedbackStore.ts says how the
-- editor decides, and what it cannot rule out). SOCIA's own saves name nothing.
--
-- Nothing reads this table to set or change a preference. It is evidence for
-- later analysis only.
--
-- Brand key, as everywhere else: workspace_id (not null) plus user_id = the
-- workspace OWNER. Who on the brand's team made a change is NOT kept: a row
-- says what changed on a cut, not which person changed it.
--
-- How a row is written: one upsert for each thing a save changed, carrying
-- that save's time. The row itself merges the step (the trigger below), in one
-- statement under the row's own lock, so two saves recorded at the same moment,
-- or an earlier save recorded after a later one, end at the same row:
--   from_value  the state before the EARLIEST recorded save that changed it
--   to_value    the state after the LATEST
-- A thing put back where it started keeps its row, with the two states equal
-- and net = false; a reader takes rows where net is true.
--
-- Server only, like the other Personal Editing DNA tables: row level security
-- on, no policy, and no privilege for anon or authenticated. Rows are written
-- by SOCIA's server with the service role, and only for a brand whose account
-- Personal Editing DNA is switched on for.
--
-- Run AFTER editing-dna.sql (it uses that file's guard) and studio.sql (the
-- cuts). Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to re-run:
-- it creates what is missing and never touches a row. Nothing existing changes.
-- This file has not been run on any database a customer uses.
--
-- Until this is run nothing is recorded and nothing breaks: a save of a cut
-- never waits on, or fails because of, this table.

create table if not exists public.editing_dna_feedback (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The cut the change was made on, which must be a cut of the same brand (the
  -- trigger below). A cut that is deleted takes its rows with it.
  build_id uuid not null references public.studio_builds (id) on delete cascade,
  -- Which making of the cut this is: 0 for the first, one more each time SOCIA
  -- made the cut again. A change is a change to the cut the person was looking at.
  cut_round integer not null default 0 check (cut_round >= 0),
  -- Who made the cut that was changed: 'socia', or 'person' for their own edit.
  cut_by text not null check (cut_by in ('socia', 'person')),
  -- One of lib/editingDna/feedback.ts FEEDBACK_KINDS.
  kind text not null check (kind in (
    'font', 'caption_font', 'text_background', 'brand_colour',
    'caption_style', 'caption_position', 'caption_size', 'caption_highlight', 'caption_animation', 'captions_shown',
    'transitions', 'opening_shot', 'length', 'shots')),
  -- The style path the thing speaks to in the shared schema, when there is one.
  path text check (path is null or char_length(path) between 3 and 80),
  -- Small values as the editor holds them: {"v": <value>}. from_at and to_at are
  -- the times of the saves the two states come from (the cut's own saved time).
  from_value jsonb not null check (jsonb_typeof(from_value) = 'object' and from_value ? 'v' and pg_column_size(from_value) <= 2000),
  from_at timestamptz not null,
  to_value jsonb not null check (jsonb_typeof(to_value) = 'object' and to_value ? 'v' and pg_column_size(to_value) <= 2000),
  to_at timestamptz not null,
  -- How many recorded saves changed it.
  changes integer not null default 1 check (changes >= 1),
  -- False: it was put back where it started, so in the end it was not changed.
  net boolean generated always as (from_value is distinct from to_value) stored,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editing_dna_feedback_one_per_thing unique (build_id, cut_round, kind),
  constraint editing_dna_feedback_in_order check (from_at <= to_at)
);

create index if not exists editing_dna_feedback_brand_idx on public.editing_dna_feedback (user_id, workspace_id, updated_at desc);

-- A row is written one step at a time, and merges each step itself.
--   insert  the first recorded step for the thing. The cut must be a cut of the
--           row's own brand, and a step carries the time of one save.
--   update  one more step (the upsert's "do update"). What arrives is the step;
--           what is kept is the earlier "from" of the two and the later "to".
--           Nothing else about the row can be changed.
-- The shared guard below checks the brand and moves version and updated_at;
-- neither trigger depends on which of the two runs first.
create or replace function public.socia_dna_feedback_merge()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.from_at is distinct from new.to_at then
    raise exception 'A feedback step carries the time of one save.' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.studio_builds b where b.id = new.build_id and b.user_id = new.user_id and b.workspace_id = new.workspace_id) then
      raise exception 'A feedback row names a cut of its own brand.' using errcode = '42501';
    end if;
    new.changes := 1;
    return new;
  end if;
  if new.to_at < old.from_at then
    new.to_value := old.to_value; new.to_at := old.to_at;
  elsif new.to_at > old.to_at then
    new.from_value := old.from_value; new.from_at := old.from_at;
  else
    new.from_value := old.from_value; new.from_at := old.from_at;
    new.to_value := old.to_value; new.to_at := old.to_at;
  end if;
  new.changes := old.changes + 1;
  new.id := old.id; new.build_id := old.build_id; new.cut_round := old.cut_round; new.kind := old.kind;
  new.cut_by := old.cut_by; new.path := old.path; new.created_at := old.created_at;
  return new;
end;
$$;
revoke execute on function public.socia_dna_feedback_merge() from public, anon, authenticated;

drop trigger if exists dna_0_merge on public.editing_dna_feedback;
create trigger dna_0_merge before insert or update on public.editing_dna_feedback
  for each row execute function public.socia_dna_feedback_merge();

-- The same guard as the other Personal Editing DNA tables (editing-dna.sql): a
-- row names a brand and the owner of that brand, never moves to another, and
-- its version and updated_at move only when something in it changes.
drop trigger if exists dna_a_guard on public.editing_dna_feedback;
create trigger dna_a_guard before insert or update on public.editing_dna_feedback
  for each row execute function public.socia_dna_guard();

alter table public.editing_dna_feedback enable row level security;
revoke all on public.editing_dna_feedback from public, anon, authenticated;
grant select, insert, update, delete on public.editing_dna_feedback to service_role;
