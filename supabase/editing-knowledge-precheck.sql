-- Editing knowledge rollout, PRECHECK. READ ONLY: it changes nothing.
-- Guide: docs/editing-knowledge/PRODUCTION-ROLLOUT.md (step 1).
--
-- Run it first, in the Supabase SQL editor: Dashboard -> SQL Editor -> New
-- query -> paste this whole file -> Run. It is ONE query, so the editor shows
-- all of it as one table (the editor shows only the last result of a file).
--
-- The FIRST ROW is the verdict, in the "result" column, one of:
--   nothing applied (fresh)   none of the pack's objects is there yet
--   fully applied             steps 1 to 3 are complete (step 4 complete, or
--                             not run yet: the row then says to run only it)
--   partly applied            anything else; the next rows name, per file,
--                             exactly which objects are present and missing
-- Its "found" column gives each file's state and its "expected" column what
-- to run next. The second row counts the STOP rows.
--
-- The files, in order:
--   1. supabase/edit-patterns.sql              (older than this pack; usually there already)
--   2. supabase/editing-knowledge.sql
--   3. supabase/editing-knowledge-seed.sql
--   4. supabase/editing-knowledge-rollout.sql  (the account list, PR #447)
-- edit_patterns being there already does not make the database "partly
-- applied": it is the pattern library's table and the app writes it.
--
-- After the verdict: every table, column, constraint, index, function,
-- trigger, policy and seed technique the files create with "expected" (after
-- the files run) beside "found" (now); the rows already in the tables the
-- files touch; whether a starting point is recorded (editing-knowledge-baseline.sql);
-- and anything that would make a file fail or change data already there.
--
-- Read the "result" column:
--   STOP ...   do not run the files; send the STOP rows and ask
--   note ...   worth knowing, not a problem
--   ok         as expected
--   present / absent   the object exists now or not
--
-- Read only: only SELECTs on the catalog and on the tables. Counts of tables
-- that may not exist yet are taken through query_to_xml, which runs a SELECT
-- only when the table exists. The tests run it inside a READ ONLY transaction
-- (supabase/tests/editingKnowledgeSqlPack.test.ts).

with
-- ---------------------------------------------------------------------------
-- What the files create. These lists are the same, word for word, in
-- editing-knowledge-baseline.sql and editing-knowledge-postcheck.sql (a test
-- checks it, and checks they cover every object the files make).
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
  ('clean-default-text', 1), ('ending-follows-brand', 1), ('structured-font-matching', 2), ('no-automatic-opening-headline', 1),
  ('caption-style-independent', 1), ('captions-vs-onscreen-text', 1), ('change-one-element', 1), ('sentence-whole-picture-over-voice', 1),
  ('shot-needs-a-reason', 1), ('text-clear-of-captions', 1), ('per-line-text-box', 1), ('hero-shot-first', 3),
  ('sound-of-the-action', 3), ('strongest-line-first', 3), ('question-hook', 3), ('pov-premise-line', 2),
  ('matched-before-after', 3), ('niche-repeated-opening-lines', 1), ('product-reveal', 2), ('process-bookends', 1),
  ('one-action-shown-whole', 2), ('burst-then-hold', 1), ('hard-cuts-by-default', 1), ('caption-pages-mid-frame', 1),
  ('selective-word-emphasis', 1), ('one-take-skit', 2), ('food-reel-two-second-beat', 1), ('food-reel-text-led', 1),
  ('product-a-or-b', 2), ('talking-head-one-take', 2), ('two-act-story', 1), ('screen-demo-zoom-fade', 1),
  ('demo-steps-held', 1), ('two-text-moments-at-most', 1), ('sports-montage-build', 1), ('fewer-segments-hold-longer', 1),
  ('ask-in-post-caption', 2), ('end-on-the-payoff', 2), ('one-hero-hold', 2), ('cut-on-action', 2),
  ('hook-inside-three-seconds', 2), ('short-text-lines', 2), ('opener-on-the-action', 1), ('no-shot-drags', 2),
  ('ending-room-to-land', 2), ('text-time-to-read', 2), ('short-form-average-cut', 2), ('energetic-quick-cuts', 2),
  ('calm-premium-long-shots', 2), ('dissolve-only-without-speech', 1), ('speech-pauses-tightened', 1), ('clean-cut-no-glitches', 1),
  ('voice-first-quiet-b-roll', 1), ('action-sound-leads', 1), ('punch-in-for-variety', 2), ('text-starts-and-ends-with-its-shot', 2),
  ('one-take-per-line', 1), ('safe-zone-for-text', 2), ('hero-shot-with-action-sound', 1), ('hero-shot-with-premise-line', 1),
  ('no-setup-opening', 1), ('slow-push-or-hold', 2), ('one-hue-one-accent', 1), ('log-before-cutting', 1),
  ('unique-clip-identity', 1), ('pick-the-take-by-delivery', 1), ('duplicate-moments-play-once', 1), ('proxies-only-when-playback-needs', 1),
  ('normalise-mixed-sources', 1), ('organise-b-roll-against-the-script', 1), ('footage-rights-check', 1), ('shot-size-matches-purpose', 1),
  ('shot-size-variety-in-sequence', 1), ('camera-angle-carries-meaning', 1), ('trim-the-shaky-parts-first', 1), ('stabilise-only-when-it-helps', 1),
  ('reframe-horizontal-for-vertical', 1), ('vertical-composition-for-the-feed', 1), ('keep-screen-direction', 1), ('cut-to-a-different-angle-or-size', 1),
  ('match-eyelines-and-looks', 1), ('screen-recording-clean-then-guide', 1), ('stock-footage-blends-and-is-cleared', 1), ('shutter-and-motion-look-awareness', 1),
  ('correct-before-grade', 1), ('set-exposure-and-levels-by-scope', 1), ('neutral-white-balance-first', 1), ('skin-on-the-skin-line', 1),
  ('match-shots-to-a-home-base', 1), ('look-serves-the-brand-mood', 1), ('technical-transform-before-creative-look', 1), ('keep-delivery-in-range', 1),
  ('hdr-iphone-footage-deliberate-conversion', 1), ('emotion-before-continuity', 1), ('cutaway-adds-information', 1), ('full-watch-of-the-export', 1),
  ('av-sync-on-the-file', 1), ('check-export-spec-against-platform', 1), ('text-on-a-phone-and-safe-zone', 1), ('check-the-export-not-the-preview', 1),
  ('clean-ingest', 1), ('choosing-between-takes', 1), ('the-vertical-frame', 1), ('moving-without-drift', 1),
  ('correct-match-look-deliver', 1), ('b-roll-that-works', 1), ('release-check', 1), ('music-no-lyrics-under-speech', 1),
  ('music-rights-by-platform', 1), ('music-or-no-music', 1), ('dialogue-edit-points-crossfaded', 1), ('dialogue-room-tone-under-joins', 1),
  ('breaths-reduced-not-removed', 1), ('l-cut-voice-carries-over', 1), ('loudness-for-phones-and-platforms', 1), ('mix-priority-one-lead-sound', 1),
  ('sound-effects-help-or-cheapen', 1), ('ambience-keeps-the-place', 1), ('cut-to-beat-vs-action-vs-sentence', 1), ('audio-led-opening', 1),
  ('clean-speech-bed', 1), ('split-edit-flow', 1), ('sound-led-hook', 1), ('music-chosen-by-mood-then-tempo', 1),
  ('music-complements-or-contrasts-picture', 1), ('music-energy-follows-song-parts', 1), ('music-trimmed-at-bar-boundaries', 1), ('music-ends-on-its-own-ending', 1),
  ('calm-pace-cuts-on-bars', 1), ('deliberate-off-beat-moment', 1), ('text-lands-on-beat-markers', 1), ('music-fits-and-finishes', 1),
  ('grid-for-the-feel', 1), ('brand-safe-trend-sound', 1), ('ease-never-linear', 1), ('entrance-decelerates-exit-accelerates', 1),
  ('duration-scales-with-distance-and-size', 1), ('exits-shorter-than-entrances', 1), ('quiet-or-expressive-motion-tier', 1), ('one-thing-moves-at-a-time', 1),
  ('motion-has-a-job', 1), ('anticipation-before-emphasis', 1), ('kinetic-type-follows-the-speech', 1), ('speed-ramp-eased-not-stepped', 1),
  ('callout-or-zoom-to-explain', 1), ('limit-large-and-sustained-motion', 1), ('flash-rate-limit', 1), ('transition-chosen-for-meaning', 1),
  ('match-cut-on-a-real-match', 1), ('smash-cut-needs-contrast-and-context', 1), ('j-cut-leads-the-next-shot', 1), ('anchor-overlays-to-their-shot', 1),
  ('keep-the-way-back', 1), ('give-the-viewer-what-they-need-before-they-ask', 1), ('cut-on-the-thought', 1), ('text-contrast-over-footage', 1),
  ('two-level-text-hierarchy', 1), ('reading-rate-budget', 1), ('size-and-weight-tested-on-the-device', 1), ('caps-for-short-text-with-letterspacing', 1),
  ('one-or-two-typefaces-by-role', 1), ('open-leading-and-no-justification', 1), ('calm-colour-pairs', 1), ('mixed-case-for-sentences', 1),
  ('captions-present-in-sync-and-complete', 1), ('non-speech-sound-and-speakers', 1), ('caption-line-breaks-by-phrase', 1), ('edit-captions-by-deletion-not-rewording', 1),
  ('caption-minimum-time-and-audio-alignment', 1), ('caption-pages-respect-the-cut', 1), ('captions-never-block-faces-or-featured-text', 1), ('check-auto-captions-for-meaning-flips', 1),
  ('numbers-consistent-in-captions', 1), ('thirds-then-break-on-purpose', 1), ('punch-in-purpose', 1), ('one-focal-point-per-moment', 1),
  ('eyes-on-the-upper-third', 1), ('lead-room-follows-the-gaze', 1), ('fit-with-bars-when-the-crop-loses-the-shot', 1), ('layers-direct-the-eye', 1),
  ('screen-demo-that-explains', 1), ('join-with-meaning', 1), ('readable-text-stack', 1), ('sound-off-caption-stack', 1),
  ('subject-and-text-share-the-frame', 1), ('motion-that-settles', 1), ('legible-type-kit', 1), ('setup-and-payoff-shape', 1),
  ('problem-solution-shape', 1), ('transformation-shape', 1), ('one-turn-anecdote', 1), ('delayed-reveal-with-clues', 1),
  ('one-idea-per-video', 1), ('ending-answers-the-opening', 1), ('show-cause-before-effect', 1), ('emotional-arc-moves', 1),
  ('reaction-shot-carries-the-feeling', 1), ('shot-before-a-face-sets-the-reading', 1), ('bigger-face-for-the-feeling', 1), ('hold-the-feeling-moment', 1),
  ('silence-at-the-feeling', 1), ('restrained-transitions-for-feeling', 1), ('eye-trace-continuity', 1), ('visible-or-invisible-cut', 1),
  ('break-at-event-boundaries', 1), ('edit-rate-raises-arousal', 1), ('uncluttered-frame-for-the-point', 1), ('steer-attention-with-direction', 1),
  ('hook-opening-promise-and-proof', 1), ('re-hook-at-the-lull', 1), ('pace-from-content', 1), ('speed-up-toward-the-climax', 1),
  ('payoff-placement', 1), ('rule-of-six-priority', 1), ('vary-shot-length', 1), ('hold-wide-shots-longer', 1),
  ('curiosity-gap-hook', 1), ('story-hook', 1), ('spoken-line-matches-picture', 1), ('result-first-transformation-hook', 1),
  ('demonstration-hook', 1), ('emotional-face-hook', 1), ('hook-works-without-sound', 1), ('text-states-the-proposition', 1),
  ('result-first-with-a-question', 1), ('open-loop-to-the-reveal', 1), ('problem-to-proof', 1), ('a-feeling-held', 1),
  ('transformation-told-result-first', 1), ('fast-then-hold', 1), ('talking-head-covered', 1), ('social-native-vs-polished', 1),
  ('native-sound-and-captions', 1), ('platform-native-elements', 1), ('trend-as-template-not-copy', 1), ('first-frame-and-cover', 1),
  ('hold-attention-after-hook', 1), ('loop-or-clean-end', 1), ('one-master-checks-per-platform', 1), ('safe-zone-by-platform-ui', 1),
  ('length-targets-by-platform', 1), ('aspect-and-resolution-floor', 1), ('downrank-and-exclusion-map', 1), ('no-foreign-watermark-and-originality', 1),
  ('first-seconds-by-platform', 1), ('measure-what-the-platform-counts', 1), ('format-choice-by-objective', 1), ('testimonial-customer-voice', 1),
  ('product-demo-in-use', 1), ('day-in-the-life-sequence', 1), ('ask-placement-by-objective', 1), ('brand-presence-early-but-capped', 1),
  ('show-product-more-than-once', 1), ('proof-placement', 1), ('offer-and-link-handoff', 1), ('dont-interrupt-the-payoff', 1),
  ('reference-shot-log', 1), ('reference-hook-anatomy', 1), ('separate-structure-from-expression', 1), ('originality-contribution-test', 1),
  ('keep-adapt-replace-table', 1), ('native-talking-head-pack', 1), ('proof-to-ask-pack', 1), ('product-in-use-pack', 1),
  ('reference-adaptation-pack', 1), ('cross-posting-pack', 1), ('emphasis-on-a-key-line', 1), ('build-to-the-reveal', 1),
  ('product-detail-moment', 1), ('space-around-the-payoff', 1)
),
-- (end of the lists shared word for word by the precheck, baseline and postcheck)
-- The constraint guards in the files look a name up across the whole database,
-- so the same name on another table would make a file skip adding it. (Step 4's
-- constraints are named by Postgres, not guarded by name.)
expected_constraint_names as (select con from expected_constraints where con like '%\_check' and step <> '4 editing-knowledge-rollout.sql'),

-- ---------------------------------------------------------------------------
-- What is there now
-- ---------------------------------------------------------------------------
has as (
  select
    to_regclass('public.edit_patterns') is not null as ep,
    to_regclass('public.editing_techniques') is not null as et,
    exists (select 1 from pg_attribute where attrelid = to_regclass('public.editing_techniques') and attname = 'seed_version' and not attisdropped) as et_seed,
    exists (select 1 from pg_attribute where attrelid = to_regclass('public.edit_patterns') and attname = 'explanation_basis' and not attisdropped) as ep_basis,
    exists (select 1 from pg_attribute where attrelid = to_regclass('public.edit_patterns') and attname = 'source' and not attisdropped)
      and exists (select 1 from pg_attribute where attrelid = to_regclass('public.edit_patterns') and attname = 'confidence' and not attisdropped) as ep_checkable,
    to_regclass('public.editing_knowledge_rollout_baseline') is not null as bl
),
-- Seed techniques stored at their seed version or higher (read only when the column exists).
seed_done as (
  select case when h.et_seed then substring(query_to_xml(format(
    'select string_agg(t.id, '','') as v from public.editing_techniques t join (values %s) as s(id, v) on s.id = t.id where t.seed_version >= s.v',
    (select string_agg(format('(%L, %s)', id, v), ', ') from seed_ids)), false, true, '')::text from '<v>([^<]*)</v>') end as ids
  from has h
),
found_objects(step, kind, name, present) as (
  select step, 'table', 'public.' || tbl, to_regclass('public.' || tbl) is not null from expected_tables
  union all
  select e.step, 'column', e.tbl || '.' || e.col, a.attname is not null
  from expected_columns e
  left join pg_attribute a on a.attrelid = to_regclass('public.' || e.tbl) and a.attname = e.col and not a.attisdropped and a.attnum > 0
  union all
  select e.step, 'constraint', e.tbl || '.' || e.con,
    exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.' || e.tbl) and c.conname = e.con)
  from expected_constraints e
  union all
  select step, 'index', tbl || '.' || idx,
    exists (select 1 from pg_index i where i.indexrelid = to_regclass('public.' || idx) and i.indrelid = to_regclass('public.' || tbl))
  from expected_indexes
  union all
  select step, 'function', sig, to_regprocedure(sig) is not null from expected_functions
  union all
  select e.step, 'trigger', e.tbl || '.' || e.trg,
    exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.' || e.tbl) and t.tgname = e.trg and not t.tgisinternal)
  from expected_triggers e
  union all
  select e.step, 'policy', e.tbl || '.' || e.pol,
    exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = e.tbl and p.policyname = e.pol)
  from expected_policies e
  union all
  select step, 'row level security', tbl,
    coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.' || tbl)), false)
  from expected_tables
  union all
  select '3 editing-knowledge-seed.sql', 'seed technique', s.id || ' (seed version ' || s.v || ')',
    coalesce(s.id = any (string_to_array(d.ids, ',')), false)
  from seed_ids s, seed_done d
),
step_state as (
  select step,
    count(*) filter (where present) as found, count(*) as expected,
    case when count(*) filter (where present) = 0 then 'not applied'
         when count(*) filter (where present) = count(*) then 'applied'
         else 'partly applied' end as state
  from found_objects group by step
),
st as (
  select
    (select state from step_state where step = '1 edit-patterns.sql') as s1,
    (select state from step_state where step = '2 editing-knowledge.sql') as s2,
    (select state from step_state where step = '3 editing-knowledge-seed.sql') as s3,
    (select state from step_state where step = '4 editing-knowledge-rollout.sql') as s4
),
-- One number or text from a table that may not exist: only run when it does.
counts as (
  select
    case when h.ep then substring(query_to_xml('select count(*) as v from public.edit_patterns', false, true, '')::text from '<v>([^<]*)</v>') end as ep_rows,
    -- A fingerprint of every edit_patterns row, without the columns editing-knowledge.sql adds,
    -- so the postcheck can show the rows did not change.
    case when h.ep then substring(query_to_xml(
      'select md5(coalesce(string_agg((to_jsonb(e) - array[''workspace_id'',''contradictions'',''explanation'',''explanation_basis'',''reference_ids'',''version''])::text, ''|'' order by e.id::text), '''')) as v from public.edit_patterns e',
      false, true, '')::text from '<v>([^<]*)</v>') end as ep_fingerprint,
    case when h.ep then substring(query_to_xml('select max(updated_at)::text as v from public.edit_patterns', false, true, '')::text from '<v>([^<]*)</v>') end as ep_latest,
    case when h.ep_checkable then substring(query_to_xml(
      'select count(*) as v from public.edit_patterns where source not in (''study'', ''scan'', ''results'') or confidence not in (''high'', ''medium'', ''low'')',
      false, true, '')::text from '<v>([^<]*)</v>') end as ep_bad_checks,
    case when h.ep_basis then substring(query_to_xml(
      'select count(*) as v from public.edit_patterns where explanation_basis is null or explanation_basis not in (''professional_principle'', ''research'', ''statistical_association'', ''inferred'', ''hypothesis'')',
      false, true, '')::text from '<v>([^<]*)</v>') end as ep_bad_basis,
    case when h.et_seed then substring(query_to_xml(format(
      'select count(*) filter (where t.seed_version is null) || '' made outside the seed (kept as they are), '' || count(*) filter (where t.seed_version < s.v) || '' at a lower seed version (will be updated), '' || count(*) filter (where t.seed_version >= s.v) || '' at the seed version (left as they are)'' as v from public.editing_techniques t join (values %s) as s(id, v) on s.id = t.id',
      (select string_agg(format('(%L, %s)', id, v), ', ') from seed_ids)), false, true, '')::text from '<v>([^<]*)</v>') end as seed_state,
    case when h.et and not h.et_seed then substring(query_to_xml(format(
      'select count(*) as v from public.editing_techniques where id in (%s)',
      (select string_agg(quote_literal(id), ', ') from seed_ids)), false, true, '')::text from '<v>([^<]*)</v>') end as seed_ids_no_column,
    case when h.bl then substring(query_to_xml(
      'select max(recorded_at)::text as v from public.editing_knowledge_rollout_baseline where kind = ''baseline''', false, true, '')::text from '<v>([^<]*)</v>') end as baseline_at
  from has h
),
-- Rows in every table the pack creates or alters, and in the two it references.
table_rows(ord, step, tbl, n, expected) as (
  select x.ord, x.step, x.tbl,
    case when to_regclass(x.tbl) is not null then
      substring(query_to_xml(format('select count(*) as v from %s', to_regclass(x.tbl)::text), false, true, '')::text from '<v>([^<]*)</v>') end,
    x.expected
  from (values
    (1, '1 edit-patterns.sql', 'public.edit_patterns', 'unchanged by the files'),
    (2, '2 editing-knowledge.sql', 'public.editing_preferences', 'unchanged by the files (only the app writes it, and not while EDITING_KNOWLEDGE is off)'),
    (3, '2 editing-knowledge.sql', 'public.reference_videos', 'unchanged by the files (only the app writes it, and not while EDITING_KNOWLEDGE is off)'),
    (4, '2 editing-knowledge.sql', 'public.editing_techniques', 'the seed adds its 34 techniques; nothing else'),
    (5, '2 editing-knowledge.sql', 'public.editing_knowledge_history', 'grows by one row per technique the seed adds or updates'),
    (6, '4 editing-knowledge-rollout.sql', 'public.editing_knowledge_accounts', 'unchanged by the files (accounts are added by hand, later)'),
    (7, '0 requirements', 'public.workspaces', 'unchanged by the files (referenced only)'),
    (8, '0 requirements', 'auth.users', 'unchanged by the files (referenced only)')
  ) as x(ord, step, tbl, expected)
),
-- Rows the files would change: editing-knowledge.sql clears a stored change_by on its three tables.
change_by_rows as (
  select coalesce(sum(substring(query_to_xml(format('select count(*) as v from public.%I where change_by is not null', t), false, true, '')::text from '<v>([^<]*)</v>')::bigint), 0) as n
  from unnest(array['editing_preferences', 'editing_techniques', 'reference_videos']) as t
  where exists (select 1 from pg_attribute where attrelid = to_regclass('public.' || t) and attname = 'change_by' and not attisdropped)
),
checks(ord, step, check_name, expected, found, result) as (
  -- Where each file stands.
  select 10, s.step, 'applied?',
    'before the rollout: 0 of ' || s.expected || '; after: ' || s.expected || ' of ' || s.expected,
    s.found || ' of ' || s.expected || ' objects present',
    s.state
  from step_state s

  -- What the files need from the database already.
  union all
  select 20, '0 requirements', 'Postgres version', '12 or newer (the files use jsonb_path_exists)',
    current_setting('server_version'),
    case when current_setting('server_version_num')::int >= 120000 then 'ok' else 'STOP: Postgres is too old for editing-knowledge.sql' end
  union all
  select 20, '0 requirements', 'auth.users and auth.uid()', 'both present',
    (case when to_regclass('auth.users') is not null then 'auth.users present' else 'auth.users missing' end) || ', ' ||
    (case when to_regprocedure('auth.uid()') is not null then 'auth.uid() present' else 'auth.uid() missing' end),
    case when to_regclass('auth.users') is not null and to_regprocedure('auth.uid()') is not null then 'ok' else 'STOP: not a Supabase database as expected' end
  union all
  select 20, '0 requirements', 'public.workspaces (id, owner_id, is_default)', 'present with all three columns',
    coalesce((select string_agg(attname, ', ' order by attname) from pg_attribute
              where attrelid = to_regclass('public.workspaces') and attname in ('id', 'owner_id', 'is_default') and not attisdropped), 'table missing'),
    case when (select count(*) from pg_attribute where attrelid = to_regclass('public.workspaces') and attname in ('id', 'owner_id', 'is_default') and not attisdropped) = 3
         then 'ok' else 'STOP: workspaces.sql has not run as expected' end
  union all
  select 20, '0 requirements', 'public.socia_guard_workspace_fk()', 'present (from security-hardening.sql)',
    case when to_regprocedure('public.socia_guard_workspace_fk()') is not null then 'present' else 'missing' end,
    case when to_regprocedure('public.socia_guard_workspace_fk()') is not null then 'ok' else 'STOP: run security-hardening.sql first; editing-knowledge.sql needs it' end
  union all
  select 20, '0 requirements', 'roles anon, authenticated, service_role', '3 present',
    (select count(*) from pg_roles where rolname in ('anon', 'authenticated', 'service_role')) || ' present',
    case when (select count(*) from pg_roles where rolname in ('anon', 'authenticated', 'service_role')) = 3 then 'ok' else 'STOP: Supabase roles missing' end
  union all
  select 20, '0 requirements', 'edit_patterns before step 2', 'present (from step 1)',
    case when h.ep then 'present' else 'absent' end,
    case when h.ep then 'ok' else 'note: run step 1 (edit-patterns.sql) first; editing-knowledge.sql alters edit_patterns and fails without it' end
  from has h
  union all
  select 20, '0 requirements', 'starting point recorded (editing-knowledge-baseline.sql)', 'recorded before any file runs, so the rollback knows what was there before',
    coalesce('recorded at ' || c.baseline_at, case when h.bl then 'table there, nothing recorded' else 'not recorded' end),
    case when c.baseline_at is not null then 'note: recorded; running the baseline file again changes nothing'
         else 'note: run editing-knowledge-baseline.sql before any other file' end
  from counts c, has h

  -- What could make a file fail or change data that is already there.
  union all
  select 30, '1 edit-patterns.sql', 'edit_patterns rows the file''s checks would refuse', '0',
    coalesce(c.ep_bad_checks, case when h.ep then 'source or confidence column missing' else 'no table' end),
    case when not h.ep then 'ok'
         when c.ep_bad_checks is null then 'STOP: edit_patterns exists with a different shape'
         when c.ep_bad_checks = '0' then 'ok'
         else 'STOP: these rows would make adding the checks fail' end
  from counts c, has h
  union all
  select 30, '2 editing-knowledge.sql', 'edit_patterns rows the explanation check would refuse', '0 (or the column is not there yet)',
    coalesce(c.ep_bad_basis, 'column not there yet'),
    case when c.ep_bad_basis is null or c.ep_bad_basis = '0' then 'ok' else 'STOP: these rows would make adding the check fail' end
  from counts c
  union all
  select 30, '2 editing-knowledge.sql', 'stored rows whose change_by the file clears', '0',
    c.n::text,
    case when c.n = 0 then 'ok' else 'note: the file sets change_by to null on these rows (no version or history is added); nothing else in them changes' end
  from change_by_rows c
  union all
  select 30, e.step, 'column type ' || e.tbl || '.' || e.col, e.typ, format_type(a.atttypid, a.atttypmod),
    'STOP: the column exists with another type'
  from expected_columns e
  join pg_attribute a on a.attrelid = to_regclass('public.' || e.tbl) and a.attname = e.col and not a.attisdropped
  where format_type(a.atttypid, a.atttypmod) <> e.typ
  union all
  -- A table the files create that is already there without a column the files do not add later.
  select 30, e.step, 'existing table missing a column', e.tbl || '.' || e.col, 'absent',
    'STOP: ' || e.tbl || ' exists with a different shape; the file would fail'
  from expected_columns e
  where to_regclass('public.' || e.tbl) is not null
    and not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || e.tbl) and a.attname = e.col and not a.attisdropped)
    and not (e.tbl = 'edit_patterns' and e.step <> '1 edit-patterns.sql')
    and not (e.tbl = 'editing_techniques' and e.col in ('seed_version', 'reach', 'detail'))
    and e.col not in ('change_kind', 'change_reason', 'change_by', 'is_synthetic')
  union all
  select 30, '2 editing-knowledge.sql', 'constraint name used on another table', n.con || ' only on its own table',
    c.conrelid::regclass::text,
    'STOP: the file would skip adding ' || n.con || ' to its own table'
  from expected_constraint_names n
  join pg_constraint c on c.conname = n.con
  where c.conrelid is distinct from to_regclass('public.' || (select tbl from expected_constraints x where x.con = n.con limit 1))
  union all
  select 30, i.step, 'index name taken by another table or object', i.idx || ' on ' || i.tbl,
    coalesce((select indrelid::regclass::text from pg_index where indexrelid = to_regclass('public.' || i.idx)), 'not an index'),
    'STOP: the file would skip creating ' || i.idx || ' (the name is taken)'
  from expected_indexes i
  where to_regclass('public.' || i.idx) is not null
    and not exists (select 1 from pg_index x where x.indexrelid = to_regclass('public.' || i.idx) and x.indrelid = to_regclass('public.' || i.tbl))
  union all
  select 30, '2 editing-knowledge.sql', 'other socia_ek functions', 'none apart from the eight the file makes',
    p.oid::regprocedure::text,
    case when p.oid::regprocedure::text = 'socia_ek_history_write(text,jsonb,text,text)'
         then 'note: an earlier version; the file drops it and the rollback does not bring it back'
         else 'STOP: a function with this name the file does not expect' end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'socia\_ek\_%'
    and not exists (select 1 from expected_functions f where to_regprocedure(f.sig) = p.oid)
  union all
  select 30, '3 editing-knowledge-seed.sql', 'seed techniques already stored', 'none before the rollout',
    coalesce(c.seed_state, coalesce(c.seed_ids_no_column, '0') || ' seed ids present'),
    case when c.seed_state is null and coalesce(c.seed_ids_no_column, '0') = '0' then 'ok'
         else 'note: the seed never overwrites a technique made outside it, and updates one only to a higher seed version (the old one is kept in the history)' end
  from counts c

  -- Rows already there. The baseline records them; the postcheck compares.
  union all
  select 40, t.step, 'rows in ' || t.tbl, t.expected, coalesce(t.n, 'no table'), 'note'
  from table_rows t
  union all
  select 40, '1 edit-patterns.sql', 'edit_patterns fingerprint now', 'the same fingerprint after the rollout', coalesce(c.ep_fingerprint, 'no table'), 'note'
  from counts c
  union all
  select 40, '1 edit-patterns.sql', 'edit_patterns latest updated_at', 'tells a change by the app apart from the rollout', coalesce(c.ep_latest, 'no rows'), 'note'
  from counts c

  -- Sessions that would block the files (see the guide: stuck sessions).
  union all
  -- Without pg_read_all_stats, another role's session shows no state ("<insufficient
  -- privilege>"), so a stuck one would not be counted: then this row cannot say ok.
  select 50, '0 requirements', 'sessions idle in a transaction for over a minute', '0',
    v.idle::text || case when v.hidden > 0 then ' seen; ' || v.hidden || ' sessions of other roles in this database whose state this role cannot see' else '' end,
    case when v.idle > 0 then 'STOP: clear them first (guide, "If a step errors")'
         when v.hidden > 0 then 'note: cannot tell; this role cannot see other roles'' sessions (guide, "Stuck sessions and locks": who can see them)'
         else 'ok' end
  from (select count(*) filter (where state like 'idle in transaction%' and xact_start < now() - interval '1 minute') as idle,
               count(*) filter (where datname = current_database() and (query = '<insufficient privilege>' or (state is null and backend_type is null))) as hidden
        from pg_stat_activity where pid <> pg_backend_pid()) v
  union all
  select 50, '0 requirements', 'locks held by other sessions on the tables the files touch', '0',
    (select count(*) from pg_locks l where l.pid <> pg_backend_pid() and l.relation in (
       select to_regclass(x) from unnest(array['public.edit_patterns', 'public.workspaces', 'auth.users']) as x where to_regclass(x) is not null)
       and l.mode not in ('AccessShareLock', 'RowShareLock', 'RowExclusiveLock'))::text,
    case when (select count(*) from pg_locks l where l.pid <> pg_backend_pid() and l.relation in (
       select to_regclass(x) from unnest(array['public.edit_patterns', 'public.workspaces', 'auth.users']) as x where to_regclass(x) is not null)
       and l.mode not in ('AccessShareLock', 'RowShareLock', 'RowExclusiveLock')) = 0
         then 'ok' else 'STOP: another session holds a strong lock; wait or clear it' end

  -- Every object, now.
  union all
  select 60, step, kind || ' ' || name, 'present after the file runs',
    case when present then 'present' else 'absent' end,
    case when present then 'present' else 'absent' end
  from found_objects
),
stop_rows as (select count(*) as n from checks where result like 'STOP%'),
verdict as (
  select
    case
      when s.s2 = 'not applied' and s.s3 = 'not applied' and s.s4 = 'not applied' and s.s1 <> 'partly applied'
        then 'nothing applied (fresh)'
      when s.s1 = 'applied' and s.s2 = 'applied' and s.s3 = 'applied' and s.s4 = 'applied'
        then 'fully applied'
      when s.s1 = 'applied' and s.s2 = 'applied' and s.s3 = 'applied' and s.s4 = 'not applied'
        then 'fully applied (steps 1 to 3); step 4 not run yet'
      else 'partly applied'
    end as v,
    '1 edit-patterns.sql: ' || s.s1 || '; 2 editing-knowledge.sql: ' || s.s2
      || '; 3 editing-knowledge-seed.sql: ' || s.s3 || '; 4 editing-knowledge-rollout.sql: ' || s.s4 as states,
    s.*
  from st s
),
next_step as (
  select
    case
      when (select n from stop_rows) > 0 then 'nothing yet: read the STOP rows, and ask'
      when v.v = 'fully applied' then 'nothing to apply: run the postcheck'
      else concat_ws(', then ',
        case when c.baseline_at is null then 'editing-knowledge-baseline.sql' end,
        case when v.s1 <> 'applied' then 'edit-patterns.sql' end,
        case when v.s2 <> 'applied' or v.s1 <> 'applied' then 'editing-knowledge.sql' end,
        case when v.s3 <> 'applied' or v.s2 <> 'applied' or v.s1 <> 'applied' then 'editing-knowledge-seed.sql' end,
        'editing-knowledge-rollout.sql',
        'the postcheck')
    end as what
  from verdict v, counts c
)
select step, check_name as "check", expected, found, result
from (
  select -2 as ord, '' as step, 'VERDICT' as check_name, 'run next: ' || n.what as expected, v.states as found, v.v as result
  from verdict v, next_step n
  union all
  select -1, '', 'STOP rows', '0', (select n from stop_rows)::text,
         case when (select n from stop_rows) = 0 then 'ok' else 'STOP: read the STOP rows below' end
  -- Partly applied files: exactly what is present and what is missing.
  union all
  select 0, f.step, 'partly applied: present (' || count(*) filter (where f.present) || ')', '',
    string_agg(f.kind || ' ' || f.name, '; ' order by f.kind, f.name) filter (where f.present), 'note'
  from found_objects f join step_state s on s.step = f.step and s.state = 'partly applied'
  group by f.step
  union all
  select 0, f.step, 'partly applied: missing (' || count(*) filter (where not f.present) || ')', '',
    string_agg(f.kind || ' ' || f.name, '; ' order by f.kind, f.name) filter (where not f.present), 'note'
  from found_objects f join step_state s on s.step = f.step and s.state = 'partly applied'
  group by f.step
  union all
  select ord, step, check_name, expected, found, result from checks
) all_rows
order by ord, step, check_name;
