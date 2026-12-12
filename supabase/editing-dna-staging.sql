-- ============================================================================
-- SOCIA: Personal Editing DNA, preferences set aside in My Editing Style
-- (Phase 3, part 13a)
-- ============================================================================
-- Noah, 2026-12-05: "Changes made while preparing an unconfirmed Personal
-- Editing DNA profile must remain staged until the customer confirms the
-- profile. Do not allow profile preparation to silently change existing
-- editing behavior."
--
-- A brand's preferences live in editing_preferences (editing-knowledge.sql),
-- and a cut made under the existing behaviour reads them. So nothing done on
-- the My Editing Style screen may remove or change one of those rows before
-- the profile is confirmed. Instead a row here says: this preference is set
-- aside. A cut reads the marks only when the confirmed profile governs it
-- (lib/editingDna/authority.ts), and then leaves a set-aside preference
-- unread. Before confirmation, and after a confirmation is taken back, the
-- marks change nothing: the preference is read exactly as it always was.
--
--   removed   the customer took the preference out on the screen
--   replaced  the customer put another preference in its place (replaced_by),
--             and the mark holds only while that other one is still in use
--
-- A mark is undone by deleting it; the preference itself is never touched, so
-- its history in editing_knowledge_history is whole.
--
-- Run AFTER editing-knowledge.sql and editing-dna.sql (it uses that file's
-- guard). Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to
-- re-run: it creates what is missing and never touches a row. Nothing existing
-- changes. This file has not been run on any database a customer uses.

create table if not exists public.editing_dna_set_aside (
  -- One mark for one preference. A preference that is deleted takes its mark.
  preference_id uuid primary key references public.editing_preferences (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('removed', 'replaced')),
  -- The preference put in its place, for 'replaced' and only then.
  replaced_by uuid references public.editing_preferences (id) on delete cascade,
  -- The person who did it (the owner or an Admin of the brand). No foreign key, like confirmed_by and excluded_by
  -- in editing-dna.sql: a person who later leaves must not take a brand's marks, and so what a cut reads, with them.
  set_by uuid not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editing_dna_set_aside_replacement check ((reason = 'replaced') = (replaced_by is not null)),
  constraint editing_dna_set_aside_not_itself check (replaced_by is distinct from preference_id)
);

create index if not exists editing_dna_set_aside_brand_idx on public.editing_dna_set_aside (user_id, workspace_id);

-- A mark names a preference of its own brand, and so does what replaces it.
create or replace function public.socia_dna_set_aside_own()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.preference_id is distinct from old.preference_id then
    raise exception 'A set-aside mark stays with its preference.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.editing_preferences p where p.id = new.preference_id and p.user_id = new.user_id and p.workspace_id = new.workspace_id) then
    raise exception 'A set-aside mark names a preference of its own brand.' using errcode = '42501';
  end if;
  -- A mark is made only for a preference that is part of the brand's style now. One that has been removed is not
  -- set aside: a request that read the brand a moment before it was removed is refused here, and makes nothing.
  if tg_op = 'INSERT' and not exists (select 1 from public.editing_preferences p where p.id = new.preference_id and p.status = 'active') then
    raise exception 'A set-aside mark names a preference that is in use.' using errcode = '42501';
  end if;
  if new.replaced_by is not null and not exists (select 1 from public.editing_preferences p where p.id = new.replaced_by and p.user_id = new.user_id and p.workspace_id = new.workspace_id) then
    raise exception 'A set-aside mark names a replacement of its own brand.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.socia_dna_set_aside_own() from public, anon, authenticated;

drop trigger if exists dna_0_own on public.editing_dna_set_aside;
create trigger dna_0_own before insert or update on public.editing_dna_set_aside
  for each row execute function public.socia_dna_set_aside_own();

-- The same guard as the other Personal Editing DNA tables (editing-dna.sql): a
-- row names a brand and the owner of that brand, never moves to another, and
-- its version and updated_at move only when something in it changes.
drop trigger if exists dna_a_guard on public.editing_dna_set_aside;
create trigger dna_a_guard before insert or update on public.editing_dna_set_aside
  for each row execute function public.socia_dna_guard();

alter table public.editing_dna_set_aside enable row level security;
revoke all on public.editing_dna_set_aside from public, anon, authenticated;
grant select, insert, update, delete on public.editing_dna_set_aside to service_role;

-- ---------------------------------------------------------------------------
-- One decision at a time for a brand
-- ---------------------------------------------------------------------------
-- A decision made in My Editing Style (an answer, a preference added, changed,
-- taken out or kept) reads how the brand's preferences and marks stand and
-- then writes on what it read. Two at the same moment could each write on a
-- reading the other had already changed. So a decision holds this row from its
-- first read to its last write: taking it is an INSERT, which one of two
-- requests can do, and the other is told the brand is busy. The row is deleted
-- when the decision ends. One left by a request that died is taken over after
-- 30 seconds (lib/editingDna/store.ts takeDecisionLock), by its token.
create table if not exists public.editing_dna_decision_lock (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  token uuid not null,
  taken_at timestamptz not null default now()
);

-- The lock names a brand and the owner of that brand, like every other row here.
create or replace function public.socia_dna_lock_own()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.workspaces w where w.id = new.workspace_id and w.owner_id = new.user_id) then
    raise exception 'A decision lock names a brand and the owner of that brand.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.socia_dna_lock_own() from public, anon, authenticated;

drop trigger if exists dna_0_own on public.editing_dna_decision_lock;
create trigger dna_0_own before insert on public.editing_dna_decision_lock
  for each row execute function public.socia_dna_lock_own();

-- The server takes it by an insert and gives it back by a delete; nothing updates it.
alter table public.editing_dna_decision_lock enable row level security;
revoke all on public.editing_dna_decision_lock from public, anon, authenticated;
grant select, insert, delete on public.editing_dna_decision_lock to service_role;

-- ---------------------------------------------------------------------------
-- A finding settled by the customer's own preference (Phase 3, part 13b)
-- ---------------------------------------------------------------------------
-- Noah, 2026-12-05: "When SOCIA discovers a preference that conflicts with an
-- existing customer preference, allow the customer to resolve the conflict
-- directly. ... Provide three options: Keep my preference. Use discovered
-- style. Customize."
--
-- "Use discovered style" ends with the finding answered and the customer's
-- preference replaced, so it needs no row here. The other two end with a
-- preference of the customer's own still standing where the finding is, and
-- the screen has to know the customer chose that, or it would ask again every
-- time. A row here says: for this thing (path), with what SOCIA had found then
-- (found), the customer kept this preference of theirs (how = kept) or set
-- their own numbers (how = customized). It is read by the screen only. No cut
-- reads it, and nothing is ever set from it.
--
-- The row holds only while that preference is still the one in the way and the
-- finding still has that value (lib/editingDna/profileView.ts): a finding that
-- has changed asks again. A preference that is deleted takes its row.
create table if not exists public.editing_dna_kept (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The style path the finding is about: "pacing.cutsPerMin".
  path text not null check (path ~ '^[a-z]+\.[a-zA-Z]+$' and char_length(path) <= 80),
  -- The customer's preference that stands in the finding's place.
  preference_id uuid not null references public.editing_preferences (id) on delete cascade,
  -- What SOCIA had found when the customer chose, as the profile held it.
  found jsonb not null check (jsonb_typeof(found) = 'object'),
  how text not null check (how in ('kept', 'customized')),
  -- The person who chose (the owner or an Admin of the brand). No foreign key, as for set_by above.
  set_by uuid not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, path)
);

-- The preference kept is one of the same brand.
create or replace function public.socia_dna_kept_own()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.editing_preferences p where p.id = new.preference_id and p.user_id = new.user_id and p.workspace_id = new.workspace_id) then
    raise exception 'A kept preference is one of its own brand.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.socia_dna_kept_own() from public, anon, authenticated;

drop trigger if exists dna_0_own on public.editing_dna_kept;
create trigger dna_0_own before insert or update on public.editing_dna_kept
  for each row execute function public.socia_dna_kept_own();

drop trigger if exists dna_a_guard on public.editing_dna_kept;
create trigger dna_a_guard before insert or update on public.editing_dna_kept
  for each row execute function public.socia_dna_guard();

alter table public.editing_dna_kept enable row level security;
revoke all on public.editing_dna_kept from public, anon, authenticated;
grant select, insert, update, delete on public.editing_dna_kept to service_role;
