-- The three editing knowledge libraries (Phase 2, PR 1; lib/editingKnowledge,
-- docs/editing-knowledge/README.md):
--   editing_preferences        Library 1, Personal Editing DNA: one row per
--                              preference of one brand, private to its owner
--   editing_techniques         Library 2, Professional Editing Mastery: SOCIA's
--                              shared, curated techniques; server only
--   reference_videos           Library 3, Competitive Editing Intelligence: one
--                              row per reference video a brand studies
--   edit_patterns (extended)   Library 3's patterns across many videos
--                              (supabase/edit-patterns.sql), gains a workspace,
--                              contradictions, a hypothesis kept apart from the
--                              facts, its reference videos and a version
--   editing_knowledge_history  every earlier version of every entry, with the
--                              kind of change and the reason; server only
--
-- Brand key: workspace_id (not null) on every per-brand row, plus user_id =
-- the workspace OWNER (lib/context.ts ownerId). Per-brand tables use the
-- owner-only row policies and the workspace guard trigger, like
-- intelligence.sql; team members act through the server's service role.
--
-- Run AFTER edit-patterns.sql and the workspace and team files (workspaces.sql,
-- team.sql, security-hardening.sql, which defines socia_guard_workspace_fk):
-- Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to re-run. Nothing
-- existing changes, except that edit_patterns gains columns with defaults and a
-- version that counts its updates.

-- ---------------------------------------------------------------------------
-- 1. Library 1: editing_preferences (per brand, private)
-- ---------------------------------------------------------------------------
create table if not exists public.editing_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- One of the twelve StyleSpec sections (lib/editingKnowledge/style.ts).
  category text not null,
  name text not null,
  -- A StyleSpec fragment holding only this category's section.
  value jsonb not null default '{}'::jsonb,
  -- Empty = every format / every platform.
  formats text[] not null default '{}',
  platforms text[] not null default '{}',
  -- explicit | observed | inferred | temporary | rejected (brief section 4)
  kind text not null,
  source text not null,
  confidence text not null default 'unknown',
  evidence jsonb not null default '[]'::jsonb,
  observations integer not null default 0,
  -- Set only for a temporary (one-project) preference.
  project_id uuid,
  status text not null default 'active',
  version integer not null default 1,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_synthetic boolean not null default false,
  -- Write-through: the kind and reason of the change being made, and the
  -- person making it when SOCIA's server acts for them (an invited Admin or
  -- Member). The history triggers record them; change_kind and change_by are
  -- cleared after every write.
  change_kind text,
  change_reason text,
  change_by uuid
);
alter table public.editing_preferences add column if not exists change_kind text;
alter table public.editing_preferences add column if not exists change_reason text;
alter table public.editing_preferences add column if not exists change_by uuid;
alter table public.editing_preferences add column if not exists is_synthetic boolean not null default false;
create index if not exists editing_preferences_brand_idx on public.editing_preferences (user_id, workspace_id, status, category);

-- ---------------------------------------------------------------------------
-- 2. Library 2: editing_techniques (shared, curated, server only)
-- ---------------------------------------------------------------------------
create table if not exists public.editing_techniques (
  -- A stable slug: "product-reveal".
  id text primary key,
  name text not null,
  category text not null,
  description text not null,
  purpose text not null,
  use_cases text[] not null default '{}',
  avoid_cases text[] not null default '{}',
  industries text[] not null default '{}',
  formats text[] not null default '{}',
  platforms text[] not null default '{}',
  objectives text[] not null default '{}',
  examples jsonb not null default '[]'::jsonb,
  mistakes text[] not null default '{}',
  -- Capability ids it needs (lib/editingKnowledge/capabilities.ts, PR 2).
  capabilities text[] not null default '{}',
  related text[] not null default '{}',
  conflicts text[] not null default '{}',
  evaluation text[] not null default '{}',
  -- A hook as more than a sentence: {openingFootage, spoken, text, camera, sound, timing, contrast, expectation, payoff, combinesWith}.
  hook jsonb,
  style jsonb not null default '{}'::jsonb,
  evidence jsonb not null default '[]'::jsonb,
  evidence_class text not null,
  confidence text not null default 'unknown',
  status text not null default 'active',
  version integer not null default 1,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_synthetic boolean not null default false,
  change_kind text,
  change_reason text,
  change_by uuid
);
alter table public.editing_techniques add column if not exists change_kind text;
alter table public.editing_techniques add column if not exists change_reason text;
alter table public.editing_techniques add column if not exists change_by uuid;
alter table public.editing_techniques add column if not exists is_synthetic boolean not null default false;
create index if not exists editing_techniques_category_idx on public.editing_techniques (category, status);

-- ---------------------------------------------------------------------------
-- 3. Library 3: reference_videos (per brand, private)
-- ---------------------------------------------------------------------------
create table if not exists public.reference_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  platform text not null,
  account_handle text,
  account_name text,
  -- The post's own link; with the brand and platform it identifies the reference, so it is never analysed twice.
  content_url text not null,
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  analyzed_at timestamptz,
  industry text,
  format text,
  -- {score 0..1, basis}: how the score was reached, in words.
  relevance jsonb,
  -- Only the metrics that were really available: {views, likes, comments, shares, saves, engagementRate}.
  metrics jsonb not null default '{}'::jsonb,
  metrics_at timestamptz,
  -- {median_views, sample, basis}, or null when the account has no usable baseline.
  baseline jsonb,
  performance text not null default 'unknown',
  -- What SOCIA can reach: {metadata, thumbnail, footage, audio, transcript}.
  availability jsonb not null default '{"metadata": true, "thumbnail": false, "footage": false, "audio": false, "transcript": false}'::jsonb,
  permissions text,
  analysis_status text not null default 'pending',
  limitations text[] not null default '{}',
  -- A StyleSpec of what was measured or described.
  characteristics jsonb not null default '{}'::jsonb,
  -- Timestamped: [{fromSec, toSec, kind, text, basis: measured|described}].
  observations jsonb not null default '[]'::jsonb,
  source text not null,
  source_ref text,
  is_synthetic boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  change_kind text,
  change_reason text,
  change_by uuid
);
alter table public.reference_videos add column if not exists change_kind text;
alter table public.reference_videos add column if not exists change_reason text;
alter table public.reference_videos add column if not exists change_by uuid;
alter table public.reference_videos add column if not exists is_synthetic boolean not null default false;
create unique index if not exists reference_videos_brand_url_idx on public.reference_videos (workspace_id, platform, content_url);
create index if not exists reference_videos_brand_idx on public.reference_videos (user_id, workspace_id, analysis_status);

-- ---------------------------------------------------------------------------
-- 4. Library 3: edit_patterns gains what the brief's pattern record needs.
--    observed / evidence stay the facts; explanation is the hypothesis.
-- ---------------------------------------------------------------------------
alter table public.edit_patterns add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.edit_patterns add column if not exists contradictions jsonb not null default '[]'::jsonb;
alter table public.edit_patterns add column if not exists explanation text;
alter table public.edit_patterns add column if not exists explanation_basis text not null default 'hypothesis';
alter table public.edit_patterns add column if not exists reference_ids uuid[] not null default '{}';
alter table public.edit_patterns add column if not exists version integer not null default 1;
alter table public.edit_patterns add column if not exists updated_at timestamptz not null default now();
create index if not exists edit_patterns_workspace_idx on public.edit_patterns (workspace_id) where workspace_id is not null;

-- ---------------------------------------------------------------------------
-- 5. History: every earlier version, server only
-- ---------------------------------------------------------------------------
create table if not exists public.editing_knowledge_history (
  id uuid primary key default gen_random_uuid(),
  -- preferences | techniques | references | patterns
  library text not null,
  entry_id text not null,
  -- The brand, for per-brand entries (null for techniques). A pattern's brand
  -- comes from its workspace_id, or else from its scope (owner, or owner:workspace).
  workspace_id uuid references public.workspaces (id) on delete cascade,
  -- The version this snapshot was (for a create: the first version).
  version integer not null,
  snapshot jsonb not null,
  -- create | update | deprecate | correct | remove | override
  change text not null,
  reason text,
  -- auth.uid() of the session; for SOCIA's server, the person it acted for
  -- (change_by), or "service" when it acted on its own (a job).
  changed_by text not null,
  changed_at timestamptz not null default now()
);
create index if not exists editing_knowledge_history_entry_idx on public.editing_knowledge_history (library, entry_id, version);
create index if not exists editing_knowledge_history_brand_idx on public.editing_knowledge_history (workspace_id, changed_at desc) where workspace_id is not null;

-- ---------------------------------------------------------------------------
-- 6. Allowed values (lib/editingKnowledge/style.ts and evidence.ts hold the same lists)
-- ---------------------------------------------------------------------------
do $$ begin
  -- editing_preferences
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_category_check') then
    alter table public.editing_preferences add constraint editing_preferences_category_check check (category in
      ('typography', 'captions', 'pacing', 'shots', 'composition', 'transitions', 'audio', 'color', 'animation', 'storytelling', 'hooks', 'cta'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_kind_check') then
    alter table public.editing_preferences add constraint editing_preferences_kind_check check (kind in ('explicit', 'observed', 'inferred', 'temporary', 'rejected'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_confidence_check') then
    alter table public.editing_preferences add constraint editing_preferences_confidence_check check (confidence in ('confirmed', 'high', 'medium', 'low', 'unknown'));
  end if;
  -- Confirmed means the customer stated or confirmed it: never an observation or an inference.
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_confirmed_check') then
    alter table public.editing_preferences add constraint editing_preferences_confirmed_check check (confidence <> 'confirmed' or kind in ('explicit', 'temporary', 'rejected'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_status_check') then
    alter table public.editing_preferences add constraint editing_preferences_status_check check (status in ('active', 'superseded', 'deprecated', 'removed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_project_check') then
    alter table public.editing_preferences add constraint editing_preferences_project_check check ((kind = 'temporary') = (project_id is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_formats_check') then
    alter table public.editing_preferences add constraint editing_preferences_formats_check check (formats <@ array
      ['talking_head', 'cinematic', 'educational', 'product_demo', 'restaurant', 'behind_the_scenes', 'pov', 'ugc', 'documentary', 'promotional']::text[]);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_platforms_check') then
    alter table public.editing_preferences add constraint editing_preferences_platforms_check check (platforms <@ array['instagram', 'tiktok', 'youtube', 'facebook']::text[]);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_observations_check') then
    alter table public.editing_preferences add constraint editing_preferences_observations_check check (observations >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_value_check') then
    alter table public.editing_preferences add constraint editing_preferences_value_check check (jsonb_typeof(value) = 'object' and jsonb_typeof(evidence) = 'array');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_preferences_change_check') then
    alter table public.editing_preferences add constraint editing_preferences_change_check check (change_kind is null or change_kind in ('update', 'correct', 'override', 'deprecate'));
  end if;

  -- editing_techniques
  if not exists (select 1 from pg_constraint where conname = 'editing_techniques_category_check') then
    alter table public.editing_techniques add constraint editing_techniques_category_check check (category in
      ('fundamentals', 'media_management', 'timeline', 'cutting', 'shot_selection', 'composition', 'typography', 'captions',
       'audio_editing', 'music', 'beat_sync', 'sound_design', 'transitions', 'animation', 'cinematography', 'color_grading',
       'visual_hooks', 'spoken_hooks', 'text_hooks', 'audio_hooks', 'storytelling', 'retention', 'attention', 'emotion',
       'formats', 'social_editing', 'platform', 'conversion', 'reference_analysis', 'quality_control'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_techniques_evidence_class_check') then
    alter table public.editing_techniques add constraint editing_techniques_evidence_class_check check (evidence_class in
      ('confirmed_preference', 'measured', 'technical_fact', 'professional_principle', 'research', 'statistical_association', 'inferred', 'hypothesis', 'missing'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_techniques_confidence_check') then
    alter table public.editing_techniques add constraint editing_techniques_confidence_check check (confidence in ('confirmed', 'high', 'medium', 'low', 'unknown'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_techniques_status_check') then
    alter table public.editing_techniques add constraint editing_techniques_status_check check (status in ('active', 'deprecated'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_techniques_id_check') then
    alter table public.editing_techniques add constraint editing_techniques_id_check check (id ~ '^[a-z0-9][a-z0-9-]{1,63}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_techniques_change_check') then
    alter table public.editing_techniques add constraint editing_techniques_change_check check (change_kind is null or change_kind in ('update', 'correct', 'override', 'deprecate'));
  end if;

  -- reference_videos
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_platform_check') then
    alter table public.reference_videos add constraint reference_videos_platform_check check (platform in ('instagram', 'tiktok', 'youtube', 'facebook'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_format_check') then
    alter table public.reference_videos add constraint reference_videos_format_check check (format is null or format in
      ('talking_head', 'cinematic', 'educational', 'product_demo', 'restaurant', 'behind_the_scenes', 'pov', 'ugc', 'documentary', 'promotional'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_performance_check') then
    alter table public.reference_videos add constraint reference_videos_performance_check check (performance in ('outperformer', 'typical', 'underperformer', 'unknown'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_status_check') then
    alter table public.reference_videos add constraint reference_videos_status_check check (analysis_status in
      ('pending', 'processing', 'partial', 'completed', 'failed', 'unavailable', 'outdated'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_source_check') then
    alter table public.reference_videos add constraint reference_videos_source_check check (source in ('discover', 'competitor', 'user_selected', 'own', 'test_fixture'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_shape_check') then
    alter table public.reference_videos add constraint reference_videos_shape_check check (
      jsonb_typeof(metrics) = 'object' and jsonb_typeof(availability) = 'object'
      and jsonb_typeof(characteristics) = 'object' and jsonb_typeof(observations) = 'array');
  end if;
  -- No footage, no visual facts: without accessible footage a reference may hold
  -- only audio characteristics and speech, music or sound observations.
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_metadata_only_check') then
    alter table public.reference_videos add constraint reference_videos_metadata_only_check check (
      coalesce(availability ->> 'footage', 'false') = 'true'
      or ((characteristics - 'audio') = '{}'::jsonb
          and not jsonb_path_exists(observations, '$[*] ? (!(@.kind == "speech" || @.kind == "music" || @.kind == "sound"))')));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reference_videos_change_check') then
    alter table public.reference_videos add constraint reference_videos_change_check check (change_kind is null or change_kind in ('update', 'correct', 'override', 'deprecate'));
  end if;

  -- edit_patterns: the explanation is never a measurement.
  if not exists (select 1 from pg_constraint where conname = 'edit_patterns_explanation_basis_check') then
    alter table public.edit_patterns add constraint edit_patterns_explanation_basis_check check (explanation_basis in
      ('professional_principle', 'research', 'statistical_association', 'inferred', 'hypothesis'));
  end if;

  -- history
  if not exists (select 1 from pg_constraint where conname = 'editing_knowledge_history_library_check') then
    alter table public.editing_knowledge_history add constraint editing_knowledge_history_library_check check (library in ('preferences', 'techniques', 'references', 'patterns'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_knowledge_history_change_check') then
    alter table public.editing_knowledge_history add constraint editing_knowledge_history_change_check check (change in ('create', 'update', 'deprecate', 'correct', 'remove', 'override'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. No silent downgrade: an observation or an inference never replaces what
--    the customer stated or confirmed. To change a confirmed preference the
--    customer changes it (kind explicit), or it is removed and recorded.
--    Judged from the row AND its history, so stepping down through temporary
--    or a lower confidence first does not get round it: once any version of a
--    preference was explicit, rejected or confirmed, no later version can be
--    observed or inferred. Runs as the function owner to read the history.
-- ---------------------------------------------------------------------------
create or replace function public.socia_ek_no_downgrade()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Writing only change_by changes nothing (socia_ek_before_update).
  if (to_jsonb(new) - 'change_by') = (to_jsonb(old) - 'change_by') then
    return new;
  end if;
  if new.kind in ('observed', 'inferred') and (
       old.kind in ('explicit', 'rejected') or old.confidence = 'confirmed'
       or exists (
         select 1 from public.editing_knowledge_history h
         where h.library = 'preferences' and h.entry_id = old.id::text
           and ((h.snapshot ->> 'kind') in ('explicit', 'rejected') or (h.snapshot ->> 'confidence') = 'confirmed'))) then
    raise exception 'A confirmed editing preference cannot be replaced by an observed or inferred one.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.socia_ek_no_downgrade() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Versions and history. Runs as the function owner so a person's own session
--    records history in a table it cannot read or write itself. An entry never
--    moves to another owner or brand.
--
--    Who made a change: a person's own session is always recorded as
--    auth.uid() (a session cannot name someone else). SOCIA's server acts for
--    invited Admins and Members through the service role, so it names the
--    person in change_by on the write; without it the change is "service".
--
--    change_by only ever describes the statement that wrote it: it is cleared
--    in a BEFORE trigger on every insert and update, so it is never stored and
--    nothing can plant a value for a later write or delete to pick up. A create
--    carries each row's person to its after-insert trigger keyed by that row's
--    id (one statement may insert many rows, each with its own person). A
--    delete carries no values, so it never reads change_by: a session is
--    recorded as itself, and SOCIA's server names the person only through
--    socia_ek_remove_reference, which sets the person for that one delete.
-- ---------------------------------------------------------------------------

-- A pattern's brand: its workspace_id, or the workspace its scope names
-- (lib/context.ts nicheScopeId: "owner:workspace", or "owner" for the
-- owner's default brand). Null when the scope names no workspace of its owner:
-- such a pattern's history keeps a null workspace_id, and the store's
-- listHistory (read for one brand only) does not return it.
create or replace function public.socia_ek_pattern_workspace(p_scope text)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select w.id from public.workspaces w
  where (p_scope ~ '^[0-9a-f-]{36}:[0-9a-f-]{36}$'
         and w.id::text = split_part(p_scope, ':', 2) and w.owner_id::text = split_part(p_scope, ':', 1))
     or (p_scope ~ '^[0-9a-f-]{36}$' and w.owner_id::text = p_scope and w.is_default)
  limit 1;
$$;
revoke execute on function public.socia_ek_pattern_workspace(text) from public, anon, authenticated;

-- The earlier four-argument version did not take the person.
drop function if exists public.socia_ek_history_write(text, jsonb, text, text);
-- A brand that is being deleted takes its history with it (workspace_id is ON
-- DELETE CASCADE), so nothing is written for it: its rows are deleted by the
-- same cascade, their delete triggers call this, and a row written now would
-- name a brand that is already gone and stop the whole deletion (a brand or an
-- account with any editing preference or reference could not be deleted;
-- fixed 2026-12-01, supabase/editing-knowledge-delete-fix.sql).
create or replace function public.socia_ek_history_write(p_library text, p_row jsonb, p_change text, p_reason text, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ws uuid := coalesce(nullif(p_row ->> 'workspace_id', '')::uuid,
                      case when p_library = 'patterns' then public.socia_ek_pattern_workspace(p_row ->> 'scope') end);
begin
  -- The brand is being deleted: nothing to record, its history goes with it.
  -- Two steps on purpose: the look at workspaces is only prepared when there
  -- is a brand to look for, so an entry of no brand (a shared technique, the
  -- seed) takes no lock on that table at all.
  if ws is not null then
    if not exists (select 1 from public.workspaces w where w.id = ws) then
      return;
    end if;
  end if;
  insert into public.editing_knowledge_history (library, entry_id, workspace_id, version, snapshot, change, reason, changed_by)
  values (p_library, p_row ->> 'id', ws,
          coalesce((p_row ->> 'version')::integer, 1),
          p_row - 'change_kind' - 'change_reason' - 'change_by', p_change, p_reason,
          coalesce(auth.uid()::text, nullif(p_by, ''), 'service'));
end;
$$;
revoke execute on function public.socia_ek_history_write(text, jsonb, text, text, text) from public, anon, authenticated;

create or replace function public.socia_ek_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
  k text;
  change text;
begin
  foreach k in array array['id', 'user_id', 'workspace_id'] loop
    if (o ->> k) is not null and (n ->> k) is distinct from (o ->> k) then
      raise exception 'An editing knowledge entry cannot move to another owner or brand.' using errcode = '42501';
    end if;
  end loop;
  -- Writing only change_by changes nothing: no version, no history, and the
  -- value is not kept (it is cleared on every write, below too).
  if (n - 'change_by') = (o - 'change_by') then
    new := jsonb_populate_record(new, jsonb_build_object('change_by', null));
    return new;
  end if;
  change := case
    when (n ->> 'status') = 'removed' and (o ->> 'status') is distinct from 'removed' then 'remove'
    when (n ->> 'status') = 'deprecated' and (o ->> 'status') is distinct from 'deprecated' then 'deprecate'
    when (n ->> 'change_kind') is not null and (n ->> 'change_kind') is distinct from (o ->> 'change_kind') then n ->> 'change_kind'
    else 'update'
  end;
  perform public.socia_ek_history_write(tg_argv[0], o, change,
    case when (n ->> 'change_reason') is distinct from (o ->> 'change_reason') then n ->> 'change_reason' end,
    -- Only a person named by this statement (a row stored before this fix may
    -- still hold one; it is cleared below and never counted).
    case when (n ->> 'change_by') is distinct from (o ->> 'change_by') then n ->> 'change_by' end);
  new := jsonb_populate_record(new, jsonb_build_object(
    'version', coalesce((o ->> 'version')::integer, 1) + 1,
    'updated_at', now(),
    'change_kind', null,
    'change_by', null));
  return new;
end;
$$;
revoke execute on function public.socia_ek_before_update() from public, anon, authenticated;

-- A create: the before trigger clears the column and keeps the row's person in
-- a transaction-local map keyed by table and row id; the row's own after
-- trigger takes its entry out of the map. The after-insert row triggers of a
-- statement run at its end, so a single value would give every row the last
-- row's person; the key keeps each row's own. The history is written after the
-- insert, so a row skipped by ON CONFLICT DO NOTHING records nothing.
create or replace function public.socia_ek_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m jsonb := coalesce(nullif(current_setting('socia.ek_actors', true), ''), '{}')::jsonb;
begin
  m := m || jsonb_build_object(tg_table_name || ':' || (to_jsonb(new) ->> 'id'),
                               coalesce(to_jsonb(new) ->> 'change_by', ''));
  perform set_config('socia.ek_actors', m::text, true);
  new := jsonb_populate_record(new, jsonb_build_object('change_by', null, 'change_kind', null));
  return new;
end;
$$;
revoke execute on function public.socia_ek_before_insert() from public, anon, authenticated;

create or replace function public.socia_ek_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m jsonb := coalesce(nullif(current_setting('socia.ek_actors', true), ''), '{}')::jsonb;
  k text := tg_table_name || ':' || (to_jsonb(new) ->> 'id');
begin
  perform set_config('socia.ek_actors', (m - k)::text, true);
  perform public.socia_ek_history_write(tg_argv[0], to_jsonb(new), 'create', to_jsonb(new) ->> 'change_reason', m ->> k);
  return null;
end;
$$;
revoke execute on function public.socia_ek_after_insert() from public, anon, authenticated;

-- A delete: a session is recorded as itself (socia_ek_history_write prefers
-- auth.uid()); otherwise the person socia_ek_remove_reference set for this
-- delete, or "service". Never the row's change_by.
create or replace function public.socia_ek_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.socia_ek_history_write(tg_argv[0], to_jsonb(old), 'remove', null,
    current_setting('socia.ek_delete_by', true));
  return null;
end;
$$;
revoke execute on function public.socia_ek_after_delete() from public, anon, authenticated;

-- Removes one reference of one brand and records who removed it. For SOCIA's
-- server acting for an invited Admin or Member (p_by = that person); a
-- session may call it too, and is recorded as itself. Runs as the caller, so
-- the owner-only row policies apply to a session. The person is set for this
-- one delete and cleared straight after; a failed delete rolls it back.
create or replace function public.socia_ek_remove_reference(p_id uuid, p_owner uuid, p_workspace uuid, p_by uuid default null)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  removed uuid;
begin
  perform set_config('socia.ek_delete_by', coalesce(p_by::text, ''), true);
  delete from public.reference_videos
  where id = p_id and user_id = p_owner and workspace_id = p_workspace
  returning id into removed;
  perform set_config('socia.ek_delete_by', '', true);
  return removed;
end;
$$;
revoke execute on function public.socia_ek_remove_reference(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.socia_ek_remove_reference(uuid, uuid, uuid, uuid) to authenticated, service_role;


-- Triggers fire in name order: the downgrade check (ek_a) before the version (ek_b).
drop trigger if exists ek_a_no_downgrade on public.editing_preferences;
create trigger ek_a_no_downgrade before update on public.editing_preferences
  for each row execute function public.socia_ek_no_downgrade();

do $blk$
declare
  t text;
  lib text;
begin
  for t, lib in select * from (values
    ('editing_preferences', 'preferences'), ('editing_techniques', 'techniques'), ('reference_videos', 'references'), ('edit_patterns', 'patterns')
  ) as v(t, lib) loop
    execute format('drop trigger if exists ek_b_version on public.%I', t);
    execute format('create trigger ek_b_version before update on public.%I for each row execute function public.socia_ek_before_update(%L)', t, lib);
  end loop;
  -- Creates and deletes are recorded for the three new tables. The niche scan
  -- replaces a brand's scan patterns wholesale on every run (lib/editPatterns/store.ts),
  -- so edit_patterns records only its updates.
  for t, lib in select * from (values
    ('editing_preferences', 'preferences'), ('editing_techniques', 'techniques'), ('reference_videos', 'references')
  ) as v(t, lib) loop
    execute format('drop trigger if exists ek_0_actor on public.%I', t);
    execute format('create trigger ek_0_actor before insert on public.%I for each row execute function public.socia_ek_before_insert()', t);
    execute format('drop trigger if exists ek_c_created on public.%I', t);
    execute format('create trigger ek_c_created after insert on public.%I for each row execute function public.socia_ek_after_insert(%L)', t, lib);
    execute format('drop trigger if exists ek_d_deleted on public.%I', t);
    execute format('create trigger ek_d_deleted after delete on public.%I for each row execute function public.socia_ek_after_delete(%L)', t, lib);
  end loop;
end $blk$;

-- No row keeps a person from before this fix (the update trigger treats
-- writing only change_by as no change, so this adds no version or history).
do $blk$
declare t text;
begin
  foreach t in array array['editing_preferences', 'editing_techniques', 'reference_videos'] loop
    execute format('update public.%I set change_by = null where change_by is not null', t);
  end loop;
end $blk$;

-- ---------------------------------------------------------------------------
-- 9. Row-level security
-- ---------------------------------------------------------------------------
alter table public.editing_preferences enable row level security;
alter table public.reference_videos enable row level security;
alter table public.editing_techniques enable row level security;
alter table public.editing_knowledge_history enable row level security;

-- Per brand: the owner's own session reads and writes their rows.
do $$
declare t text;
begin
  foreach t in array array['editing_preferences', 'reference_videos'] loop
    execute format('drop policy if exists %I on public.%I', t || ' owner select', t);
    execute format('create policy %I on public.%I for select using (auth.uid() = user_id)', t || ' owner select', t);
    execute format('drop policy if exists %I on public.%I', t || ' owner insert', t);
    execute format('create policy %I on public.%I for insert with check (auth.uid() = user_id)', t || ' owner insert', t);
    execute format('drop policy if exists %I on public.%I', t || ' owner update', t);
    execute format('create policy %I on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t || ' owner update', t);
    execute format('drop policy if exists %I on public.%I', t || ' owner delete', t);
    execute format('create policy %I on public.%I for delete using (auth.uid() = user_id)', t || ' owner delete', t);
  end loop;
end $$;
revoke all on public.editing_preferences from anon;
revoke all on public.reference_videos from anon;

-- A row may only name a workspace its owner owns.
do $blk$
declare t text;
begin
  foreach t in array array['editing_preferences', 'reference_videos'] loop
    execute format('drop trigger if exists socia_guard_workspace_fk on public.%I', t);
    execute format('create trigger socia_guard_workspace_fk before insert or update on public.%I for each row execute function public.socia_guard_workspace_fk()', t);
  end loop;
end $blk$;

-- Shared techniques and the history: only SOCIA's server.
revoke all on public.editing_techniques from anon, authenticated;
revoke all on public.editing_knowledge_history from anon, authenticated;
grant all on public.editing_techniques to service_role;
grant all on public.editing_knowledge_history to service_role;
