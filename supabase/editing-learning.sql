-- Learning from a person's own edits (lib/editingLearning/fromEdits.ts): the
-- proposals a brand's owner or an Admin dismissed on My editing style, so a
-- dismissed proposal is not offered again for the same value. One row for each
-- dismissed proposal: the thing (one of lib/editingDna/feedback.ts
-- FEEDBACK_KINDS) and the value, as the key lib/editingLearning/editValues.ts
-- sameChangeKey makes of it. Nothing else is kept: no counts, no cut.
--
-- Nothing reads this table to set or change a preference or a cut. It only
-- stops a proposal being shown again.
--
-- Brand key, as everywhere else: workspace_id (not null) plus user_id = the
-- workspace OWNER. dismissed_by is the person who dismissed it.
--
-- Server only, like the other Personal Editing DNA tables: row level security
-- on, no policy, and no privilege for anon or authenticated. Rows are written
-- by SOCIA's server with the service role, for a brand whose account Personal
-- Editing DNA is switched on for (app/api/editing-dna/learned).
--
-- Run AFTER editing-dna.sql (it uses that file's guard). Dashboard -> SQL
-- Editor -> New query -> paste -> Run. Safe to re-run: it creates what is
-- missing and never touches a row. Nothing existing changes. This file has not
-- been run on any database a customer uses.
--
-- Until this is run, proposals are shown and can be confirmed; dismissing one
-- answers that SOCIA couldn't save it, and nothing else changes.

create table if not exists public.editing_learning_dismissed (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in (
    'font', 'caption_font', 'text_background', 'brand_colour',
    'caption_style', 'caption_position', 'caption_size', 'caption_highlight', 'caption_animation', 'captions_shown',
    'transitions', 'opening_shot', 'length', 'shots')),
  value_key text not null check (char_length(value_key) between 1 and 400),
  dismissed_by uuid references auth.users (id) on delete set null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editing_learning_dismissed_one unique (user_id, workspace_id, kind, value_key)
);

-- The same guard as the other Personal Editing DNA tables (editing-dna.sql): a
-- row names a brand and the owner of that brand, and never moves to another.
drop trigger if exists dna_a_guard on public.editing_learning_dismissed;
create trigger dna_a_guard before insert or update on public.editing_learning_dismissed
  for each row execute function public.socia_dna_guard();

alter table public.editing_learning_dismissed enable row level security;
revoke all on public.editing_learning_dismissed from public, anon, authenticated;
grant select, insert, update, delete on public.editing_learning_dismissed to service_role;
