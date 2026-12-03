-- Personal Editing DNA: what a person changed on a cut by hand, kept as
-- evidence (lib/editingDna/feedback.ts, brief section 25). One row for each
-- thing a person changed on one cut: its state before their first change and
-- its state now. A thing they put back where it started has no row.
--
-- Nothing reads this table to set or change a preference. It is evidence for
-- later analysis only.
--
-- Brand key, as everywhere else: workspace_id (not null) plus user_id = the
-- workspace OWNER. made_by is the person who made the change (the owner, an
-- Admin or a Member).
--
-- Server only, like the other Personal Editing DNA tables: row level security
-- on, no policy, and no privilege for anon or authenticated. Rows are written
-- by SOCIA's server with the service role, and only for a brand whose account
-- Personal Editing DNA is switched on for.
--
-- Run AFTER editing-dna.sql (it uses that file's guard) and studio.sql (the
-- cuts). Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to re-run:
-- it creates what is missing and never touches a row. Nothing existing changes.
--
-- Until this is run nothing is recorded and nothing breaks: a save of a cut
-- never waits on, or fails because of, this table.

create table if not exists public.editing_dna_feedback (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The cut the change was made on. A cut that is deleted takes its rows with it.
  build_id uuid not null references public.studio_builds (id) on delete cascade,
  project_id uuid,
  -- Which making of the cut this is: 0 for the first, one more each time SOCIA
  -- made the cut again. A change is a change to the cut the person was looking at.
  cut_round integer not null default 0 check (cut_round >= 0),
  -- Who made the cut the person changed: 'socia', or 'person' for their own edit.
  cut_by text not null check (cut_by in ('socia', 'person')),
  -- One of lib/editingDna/feedback.ts FEEDBACK_KINDS.
  kind text not null check (kind in (
    'font', 'caption_font', 'text_background', 'brand_colour',
    'caption_style', 'caption_position', 'caption_size', 'caption_highlight', 'caption_animation', 'captions_shown',
    'transitions', 'opening_shot', 'length', 'shots')),
  -- The style path the thing speaks to in the shared schema, when there is one.
  path text check (path is null or char_length(path) between 3 and 80),
  -- The thing's state before the person's first change to it on this cut, and
  -- its state now: small values as the editor holds them. {"v": <value>}.
  from_value jsonb not null check (jsonb_typeof(from_value) = 'object' and from_value ? 'v' and pg_column_size(from_value) <= 2000),
  to_value jsonb not null check (jsonb_typeof(to_value) = 'object' and to_value ? 'v' and pg_column_size(to_value) <= 2000),
  -- How many saves moved it.
  changes integer not null default 1 check (changes >= 1),
  made_by uuid not null references auth.users (id) on delete cascade,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editing_dna_feedback_one_per_thing unique (build_id, cut_round, kind),
  constraint editing_dna_feedback_changed check (from_value is distinct from to_value)
);

create index if not exists editing_dna_feedback_brand_idx on public.editing_dna_feedback (user_id, workspace_id, updated_at desc);

-- The same guard as the other Personal Editing DNA tables (editing-dna.sql): a
-- row names a brand and the owner of that brand, never moves to another, and
-- its version and updated_at move only when something in it changes.
drop trigger if exists dna_a_guard on public.editing_dna_feedback;
create trigger dna_a_guard before insert or update on public.editing_dna_feedback
  for each row execute function public.socia_dna_guard();

alter table public.editing_dna_feedback enable row level security;
revoke all on public.editing_dna_feedback from public, anon, authenticated;
grant select, insert, update, delete on public.editing_dna_feedback to service_role;
