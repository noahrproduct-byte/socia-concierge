-- Editing knowledge rollout, BASELINE: records the starting point, once.
-- Guide: docs/editing-knowledge/PRODUCTION-ROLLOUT.md (step 2).
--
-- Run it after the precheck and BEFORE any of the files it lists, in the
-- Supabase SQL editor: Dashboard -> SQL Editor -> New query -> paste this
-- whole file -> Run. It ends with one table: what it recorded.
--
-- Why: the rollback (editing-knowledge-rollback.sql) must never remove
-- something that was there before the rollout. This file writes down, for
-- every table, column, constraint, index, function, trigger and policy the
-- four files can create, whether it ALREADY EXISTS now. The rollback removes
-- only objects recorded here as absent; anything recorded as present is left
-- alone, whoever made it. It also records the row counts of the tables the
-- pack touches and a fingerprint of the edit_patterns rows, which the
-- postcheck compares with, and the id of every technique already stored, so
-- the rollback removes only the techniques the seed added after it.
--
-- What it writes: one new table, public.editing_knowledge_rollout_baseline,
-- server only (row level security on, no policy, no access for anon or
-- authenticated). It holds object names, row counts, an md5 fingerprint and
-- technique ids, no customer data. It reads every other table and changes none.
--
-- Safe to run again: once a starting point is recorded, running it again
-- records nothing and shows the starting point already there. (So it must run
-- BEFORE the files: run after them, it records their objects as already
-- there, and the rollback then keeps them. That fails safe: nothing is
-- removed that should not be.)
--
-- Locks: creating a new table with no foreign key locks no existing table.
-- Counting rows takes ACCESS SHARE (blocks nothing).

create table if not exists public.editing_knowledge_rollout_baseline (
  -- table | column | constraint | index | function | trigger | policy | rows | fingerprint | technique | baseline
  kind text not null,
  -- The object: "public.edit_patterns", "edit_patterns.workspace_id", a function signature, ...
  name text not null,
  step text not null,
  tbl text,
  obj text,
  -- Whether the object already existed when the starting point was recorded.
  existed boolean not null,
  detail text,
  recorded_at timestamptz not null default now(),
  primary key (kind, name)
);
alter table public.editing_knowledge_rollout_baseline enable row level security;
revoke all on public.editing_knowledge_rollout_baseline from public, anon, authenticated;

insert into public.editing_knowledge_rollout_baseline (kind, name, step, tbl, obj, existed, detail)
with
-- ---------------------------------------------------------------------------
-- What the files create. These lists are the same, word for word, in
-- editing-knowledge-precheck.sql and editing-knowledge-postcheck.sql.
-- ---------------------------------------------------------------------------
expected_tables(step, tbl) as (values
  ('1 edit-patterns.sql', 'edit_patterns'),
  ('2 editing-knowledge.sql', 'editing_preferences'),
  ('2 editing-knowledge.sql', 'editing_techniques'),
  ('2 editing-knowledge.sql', 'reference_videos'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history'),
  ('4 editing-knowledge-rollout.sql', 'editing_knowledge_accounts')
),
expected_columns(step, tbl, col, typ) as (values
  ('1 edit-patterns.sql', 'edit_patterns', 'id', 'uuid'),
  ('1 edit-patterns.sql', 'edit_patterns', 'scope', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'key', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'source', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'niche', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'category', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'platform', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'technique', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'summary', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'characteristics', 'jsonb'),
  ('1 edit-patterns.sql', 'edit_patterns', 'applies_to', 'text[]'),
  ('1 edit-patterns.sql', 'edit_patterns', 'evidence', 'jsonb'),
  ('1 edit-patterns.sql', 'edit_patterns', 'observed', 'jsonb'),
  ('1 edit-patterns.sql', 'edit_patterns', 'confidence', 'text'),
  ('1 edit-patterns.sql', 'edit_patterns', 'limitations', 'text[]'),
  ('1 edit-patterns.sql', 'edit_patterns', 'results', 'jsonb'),
  ('1 edit-patterns.sql', 'edit_patterns', 'verified_at', 'timestamp with time zone'),
  ('1 edit-patterns.sql', 'edit_patterns', 'updated_at', 'timestamp with time zone'),
  -- What editing-knowledge.sql adds to edit_patterns (updated_at above is edit-patterns.sql's own).
  ('2 editing-knowledge.sql', 'edit_patterns', 'workspace_id', 'uuid'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'contradictions', 'jsonb'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'explanation', 'text'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'explanation_basis', 'text'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'reference_ids', 'uuid[]'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'version', 'integer'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'id', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'user_id', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'workspace_id', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'category', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'name', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'value', 'jsonb'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'formats', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'platforms', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'kind', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'source', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'confidence', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'evidence', 'jsonb'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'observations', 'integer'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'project_id', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'status', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'version', 'integer'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'confirmed_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'created_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'updated_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'is_synthetic', 'boolean'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'change_kind', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'change_reason', 'text'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'change_by', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'id', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'name', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'category', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'description', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'purpose', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'use_cases', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'avoid_cases', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'industries', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'formats', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'platforms', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'objectives', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'examples', 'jsonb'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'mistakes', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'capabilities', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'related', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'conflicts', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'evaluation', 'text[]'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'hook', 'jsonb'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'style', 'jsonb'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'evidence', 'jsonb'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'evidence_class', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'confidence', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'status', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'version', 'integer'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'reviewed_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'created_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'updated_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'is_synthetic', 'boolean'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'change_kind', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'change_reason', 'text'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'change_by', 'uuid'),
  ('3 editing-knowledge-seed.sql', 'editing_techniques', 'seed_version', 'integer'),
  ('3 editing-knowledge-seed.sql', 'editing_techniques', 'reach', 'text'),
  ('3 editing-knowledge-seed.sql', 'editing_techniques', 'detail', 'jsonb'),
  ('2 editing-knowledge.sql', 'reference_videos', 'id', 'uuid'),
  ('2 editing-knowledge.sql', 'reference_videos', 'user_id', 'uuid'),
  ('2 editing-knowledge.sql', 'reference_videos', 'workspace_id', 'uuid'),
  ('2 editing-knowledge.sql', 'reference_videos', 'platform', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'account_handle', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'account_name', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'content_url', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'published_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'reference_videos', 'discovered_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'reference_videos', 'analyzed_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'reference_videos', 'industry', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'format', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'relevance', 'jsonb'),
  ('2 editing-knowledge.sql', 'reference_videos', 'metrics', 'jsonb'),
  ('2 editing-knowledge.sql', 'reference_videos', 'metrics_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'reference_videos', 'baseline', 'jsonb'),
  ('2 editing-knowledge.sql', 'reference_videos', 'performance', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'availability', 'jsonb'),
  ('2 editing-knowledge.sql', 'reference_videos', 'permissions', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'analysis_status', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'limitations', 'text[]'),
  ('2 editing-knowledge.sql', 'reference_videos', 'characteristics', 'jsonb'),
  ('2 editing-knowledge.sql', 'reference_videos', 'observations', 'jsonb'),
  ('2 editing-knowledge.sql', 'reference_videos', 'source', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'source_ref', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'is_synthetic', 'boolean'),
  ('2 editing-knowledge.sql', 'reference_videos', 'version', 'integer'),
  ('2 editing-knowledge.sql', 'reference_videos', 'created_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'reference_videos', 'updated_at', 'timestamp with time zone'),
  ('2 editing-knowledge.sql', 'reference_videos', 'change_kind', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'change_reason', 'text'),
  ('2 editing-knowledge.sql', 'reference_videos', 'change_by', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'id', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'library', 'text'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'entry_id', 'text'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'workspace_id', 'uuid'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'version', 'integer'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'snapshot', 'jsonb'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'change', 'text'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'reason', 'text'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'changed_by', 'text'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'changed_at', 'timestamp with time zone'),
  ('4 editing-knowledge-rollout.sql', 'editing_knowledge_accounts', 'user_id', 'uuid'),
  ('4 editing-knowledge-rollout.sql', 'editing_knowledge_accounts', 'note', 'text'),
  ('4 editing-knowledge-rollout.sql', 'editing_knowledge_accounts', 'added_at', 'timestamp with time zone')
),
expected_constraints(step, tbl, con) as (values
  ('1 edit-patterns.sql', 'edit_patterns', 'edit_patterns_pkey'),
  ('1 edit-patterns.sql', 'edit_patterns', 'edit_patterns_scope_key_key'),
  ('1 edit-patterns.sql', 'edit_patterns', 'edit_patterns_source_check'),
  ('1 edit-patterns.sql', 'edit_patterns', 'edit_patterns_confidence_check'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'edit_patterns_workspace_id_fkey'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'edit_patterns_explanation_basis_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_pkey'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_user_id_fkey'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_workspace_id_fkey'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_category_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_kind_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_confidence_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_confirmed_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_status_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_project_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_formats_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_platforms_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_observations_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_value_check'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_change_check'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_pkey'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_category_check'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_evidence_class_check'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_confidence_check'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_status_check'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_id_check'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_change_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_pkey'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_user_id_fkey'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_workspace_id_fkey'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_platform_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_format_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_performance_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_status_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_source_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_shape_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_metadata_only_check'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_change_check'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'editing_knowledge_history_pkey'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'editing_knowledge_history_workspace_id_fkey'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'editing_knowledge_history_library_check'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'editing_knowledge_history_change_check'),
  ('4 editing-knowledge-rollout.sql', 'editing_knowledge_accounts', 'editing_knowledge_accounts_pkey'),
  ('4 editing-knowledge-rollout.sql', 'editing_knowledge_accounts', 'editing_knowledge_accounts_user_id_fkey'),
  ('4 editing-knowledge-rollout.sql', 'editing_knowledge_accounts', 'editing_knowledge_accounts_note_check')
),
expected_indexes(step, tbl, idx) as (values
  ('1 edit-patterns.sql', 'edit_patterns', 'edit_patterns_scope_idx'),
  ('2 editing-knowledge.sql', 'edit_patterns', 'edit_patterns_workspace_idx'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences_brand_idx'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'editing_techniques_category_idx'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_brand_url_idx'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos_brand_idx'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'editing_knowledge_history_entry_idx'),
  ('2 editing-knowledge.sql', 'editing_knowledge_history', 'editing_knowledge_history_brand_idx')
),
expected_functions(step, sig) as (values
  ('2 editing-knowledge.sql', 'public.socia_ek_no_downgrade()'),
  ('2 editing-knowledge.sql', 'public.socia_ek_pattern_workspace(text)'),
  ('2 editing-knowledge.sql', 'public.socia_ek_history_write(text,jsonb,text,text,text)'),
  ('2 editing-knowledge.sql', 'public.socia_ek_before_update()'),
  ('2 editing-knowledge.sql', 'public.socia_ek_before_insert()'),
  ('2 editing-knowledge.sql', 'public.socia_ek_after_insert()'),
  ('2 editing-knowledge.sql', 'public.socia_ek_after_delete()'),
  ('2 editing-knowledge.sql', 'public.socia_ek_remove_reference(uuid,uuid,uuid,uuid)')
),
expected_triggers(step, tbl, trg) as (values
  ('2 editing-knowledge.sql', 'edit_patterns', 'ek_b_version'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'ek_a_no_downgrade'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'ek_b_version'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'ek_0_actor'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'ek_c_created'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'ek_d_deleted'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'socia_guard_workspace_fk'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'ek_b_version'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'ek_0_actor'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'ek_c_created'),
  ('2 editing-knowledge.sql', 'editing_techniques', 'ek_d_deleted'),
  ('2 editing-knowledge.sql', 'reference_videos', 'ek_b_version'),
  ('2 editing-knowledge.sql', 'reference_videos', 'ek_0_actor'),
  ('2 editing-knowledge.sql', 'reference_videos', 'ek_c_created'),
  ('2 editing-knowledge.sql', 'reference_videos', 'ek_d_deleted'),
  ('2 editing-knowledge.sql', 'reference_videos', 'socia_guard_workspace_fk')
),
expected_policies(step, tbl, pol) as (values
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences owner select'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences owner insert'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences owner update'),
  ('2 editing-knowledge.sql', 'editing_preferences', 'editing_preferences owner delete'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos owner select'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos owner insert'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos owner update'),
  ('2 editing-knowledge.sql', 'reference_videos', 'reference_videos owner delete')
),
-- The seed's techniques and the seed version each one carries in editing-knowledge-seed.sql.
seed_ids(id, v) as (values
  ('clean-default-text', 1), ('ending-follows-brand', 1), ('structured-font-matching', 1), ('no-automatic-opening-headline', 1),
  ('caption-style-independent', 1), ('captions-vs-onscreen-text', 1), ('change-one-element', 1), ('sentence-whole-picture-over-voice', 1),
  ('shot-needs-a-reason', 1), ('text-clear-of-captions', 1), ('per-line-text-box', 1), ('hero-shot-first', 2),
  ('sound-of-the-action', 2), ('strongest-line-first', 2), ('question-hook', 2), ('pov-premise-line', 2),
  ('matched-before-after', 2), ('niche-repeated-opening-lines', 1), ('product-reveal', 1), ('process-bookends', 1),
  ('one-action-shown-whole', 1), ('burst-then-hold', 1), ('hard-cuts-by-default', 1), ('caption-pages-mid-frame', 1),
  ('selective-word-emphasis', 1), ('one-take-skit', 1), ('food-reel-two-second-beat', 1), ('food-reel-text-led', 1),
  ('product-a-or-b', 1), ('talking-head-one-take', 1), ('two-act-story', 1), ('screen-demo-zoom-fade', 1),
  ('demo-steps-held', 1), ('two-text-moments-at-most', 1),
  ('sports-montage-build', 1), ('fewer-segments-hold-longer', 1), ('ask-in-post-caption', 1), ('end-on-the-payoff', 1),
  ('one-hero-hold', 1), ('cut-on-action', 1), ('hook-inside-three-seconds', 1), ('short-text-lines', 1),
  ('opener-on-the-action', 1), ('no-shot-drags', 1), ('ending-room-to-land', 1), ('text-time-to-read', 1),
  ('short-form-average-cut', 1), ('energetic-quick-cuts', 1), ('calm-premium-long-shots', 1), ('dissolve-only-without-speech', 1),
  ('speech-pauses-tightened', 1), ('clean-cut-no-glitches', 1),
  ('voice-first-quiet-b-roll', 1), ('action-sound-leads', 1), ('punch-in-for-variety', 1), ('text-starts-and-ends-with-its-shot', 1),
  ('one-take-per-line', 1), ('safe-zone-for-text', 1), ('hero-shot-with-action-sound', 1), ('hero-shot-with-premise-line', 1),
  ('no-setup-opening', 1), ('slow-push-or-hold', 1), ('one-hue-one-accent', 1)
),
-- (end of the lists shared word for word by the precheck, baseline and postcheck)
objects(step, kind, name, tbl, obj, present) as (
  select step, 'table', 'public.' || tbl, tbl, null::text, to_regclass('public.' || tbl) is not null from expected_tables
  union all
  select e.step, 'column', e.tbl || '.' || e.col, e.tbl, e.col,
    exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || e.tbl) and a.attname = e.col and not a.attisdropped and a.attnum > 0)
  from expected_columns e
  union all
  select e.step, 'constraint', e.tbl || '.' || e.con, e.tbl, e.con,
    exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.' || e.tbl) and c.conname = e.con)
  from expected_constraints e
  union all
  -- An index name is taken in the whole schema: whatever table it is on, it was there.
  select step, 'index', tbl || '.' || idx, tbl, idx, to_regclass('public.' || idx) is not null from expected_indexes
  union all
  select step, 'function', sig, null, sig, to_regprocedure(sig) is not null from expected_functions
  union all
  select e.step, 'trigger', e.tbl || '.' || e.trg, e.tbl, e.trg,
    exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.' || e.tbl) and t.tgname = e.trg and not t.tgisinternal)
  from expected_triggers e
  union all
  select e.step, 'policy', e.tbl || '.' || e.pol, e.tbl, e.pol,
    exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = e.tbl and p.policyname = e.pol)
  from expected_policies e
),
-- Row counts of the tables the pack creates or alters (only those that exist).
row_counts(tbl, n) as (
  select t, substring(query_to_xml(format('select count(*) as v from public.%I', t), false, true, '')::text from '<v>([^<]*)</v>')
  from unnest(array['edit_patterns', 'editing_preferences', 'reference_videos', 'editing_techniques', 'editing_knowledge_history', 'editing_knowledge_accounts']) as t
  where to_regclass('public.' || t) is not null
),
fingerprint(v) as (
  select case when to_regclass('public.edit_patterns') is not null then substring(query_to_xml(
    'select md5(coalesce(string_agg((to_jsonb(e) - array[''workspace_id'',''contradictions'',''explanation'',''explanation_basis'',''reference_ids'',''version''])::text, ''|'' order by e.id::text), '''')) as v from public.edit_patterns e',
    false, true, '')::text from '<v>([^<]*)</v>') end
),
-- The techniques already stored, by id, so the rollback can tell the ones the seed adds
-- later from the ones that were there. (Hex, so any id survives the trip through XML.)
techniques_before(id) as (
  select convert_from(decode(h, 'hex'), 'UTF8')
  from unnest(string_to_array(case when to_regclass('public.editing_techniques') is not null then substring(query_to_xml(
    'select string_agg(encode(convert_to(id, ''UTF8''), ''hex''), '','') as v from public.editing_techniques',
    false, true, '')::text from '<v>([^<]*)</v>') end, ',')) as h
),
recorded as (
  select step, kind, name, tbl, obj, present as existed, null::text as detail from objects
  union all
  select '0 rows', 'rows', 'public.' || tbl, tbl, null, true, n from row_counts
  union all
  select '1 edit-patterns.sql', 'fingerprint', 'public.edit_patterns', 'edit_patterns', null, true, v from fingerprint where v is not null
  union all
  select '3 editing-knowledge-seed.sql', 'technique', id, 'editing_techniques', id, true, null from techniques_before
  union all
  select '0 baseline', 'baseline', 'recorded', null, null, true,
    (select count(*) filter (where present) from objects) || ' of the pack''s ' || (select count(*) from objects) || ' objects were already there; '
      || (select count(*) from techniques_before) || ' techniques were stored'
)
select kind, name, step, tbl, obj, existed, detail from recorded
-- Once only: a starting point already recorded is never replaced.
where not exists (select 1 from public.editing_knowledge_rollout_baseline where kind = 'baseline');

-- What is recorded: the first row says when; then every object already there.
select kind, name, step,
  case when kind in ('baseline', 'rows', 'fingerprint') then 'recorded' when existed then 'already there: the rollback keeps it' else 'not there: the rollback may remove it' end as rollback,
  detail, recorded_at
from public.editing_knowledge_rollout_baseline
where kind in ('baseline', 'rows', 'fingerprint') or (existed and kind <> 'technique')
order by case kind when 'baseline' then 0 when 'rows' then 1 when 'fingerprint' then 2 else 3 end, step, kind, name;
