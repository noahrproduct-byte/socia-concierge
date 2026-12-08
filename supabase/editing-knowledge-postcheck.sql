-- Editing knowledge rollout, POSTCHECK. READ ONLY: it changes nothing.
-- Guide: docs/editing-knowledge/PRODUCTION-ROLLOUT.md.
--
-- Run it after the files, in the Supabase SQL editor: Dashboard -> SQL
-- Editor -> New query -> paste this whole file -> Run. It is ONE query, so
-- the editor shows all of it as one table. The first row is the summary:
-- "0 FAIL rows" is a pass.
--
-- It stands alone: it also works on a database where the files were run
-- earlier by hand, with no precheck or baseline before them.
--
-- It checks every table, column, constraint, index, function, trigger and
-- policy the four files create; row level security on every table, each
-- policy listed with its rule, and the brand isolation facts the catalog can
-- show (who may read which table, which functions run with whose rights and
-- who may call them, the brand key and the workspace guard); the 34 seeded
-- techniques (each present once, at its seed version, with one "create" in
-- the history, no duplicate ids or names).
--
-- Existing rows. editing-knowledge-baseline.sql recorded, before the files
-- ran, the row count of each table the pack touches and a fingerprint (md5)
-- of every edit_patterns row without the columns editing-knowledge.sql adds.
-- This file compares: the files never write edit_patterns, editing_preferences,
-- reference_videos or editing_knowledge_accounts, so their counts must equal
-- the recorded ones (a FAIL if not; for edit_patterns a note, because the
-- niche scan writes it while the app runs: the latest updated_at row tells
-- the two apart). With no starting point recorded, the rows show the current
-- values to compare by eye with the precheck.
--
-- Read the "result" column: ok, FAIL ... (something is wrong: see the guide),
-- or note ... (worth knowing, not a failure).

with
-- ---------------------------------------------------------------------------
-- What the files create. These lists are the same, word for word, in
-- editing-knowledge-precheck.sql and editing-knowledge-baseline.sql.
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
    exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.' || e.tbl) and t.tgname = e.trg and not t.tgisinternal and t.tgenabled = 'O')
  from expected_triggers e
  union all
  select e.step, 'policy', e.tbl || '.' || e.pol,
    exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = e.tbl and p.policyname = e.pol)
  from expected_policies e
),
has as (
  select
    to_regclass('public.edit_patterns') is not null as ep,
    to_regclass('public.editing_techniques') is not null as et,
    to_regclass('public.editing_techniques') is not null
      and exists (select 1 from pg_attribute where attrelid = to_regclass('public.editing_techniques') and attname = 'seed_version' and not attisdropped) as et_seed,
    to_regclass('public.editing_knowledge_history') is not null as hist,
    to_regclass('public.editing_knowledge_rollout_baseline') is not null as bl
),
counts as (
  select
    case when h.ep then substring(query_to_xml('select count(*) as v from public.edit_patterns', false, true, '')::text from '<v>([^<]*)</v>') end as ep_rows,
    case when h.ep then substring(query_to_xml(
      'select md5(coalesce(string_agg((to_jsonb(e) - array[''workspace_id'',''contradictions'',''explanation'',''explanation_basis'',''reference_ids'',''version''])::text, ''|'' order by e.id::text), '''')) as v from public.edit_patterns e',
      false, true, '')::text from '<v>([^<]*)</v>') end as ep_fingerprint,
    case when h.ep then substring(query_to_xml('select max(updated_at)::text as v from public.edit_patterns', false, true, '')::text from '<v>([^<]*)</v>') end as ep_latest,
    case when h.et then substring(query_to_xml('select count(*) as v from public.editing_techniques', false, true, '')::text from '<v>([^<]*)</v>') end as tech_rows,
    case when h.bl then substring(query_to_xml(
      'select max(recorded_at)::text as v from public.editing_knowledge_rollout_baseline where kind = ''baseline''', false, true, '')::text from '<v>([^<]*)</v>') end as baseline_at,
    case when h.bl then substring(query_to_xml(
      'select detail as v from public.editing_knowledge_rollout_baseline where kind = ''fingerprint'' and name = ''public.edit_patterns''', false, true, '')::text from '<v>([^<]*)</v>') end as fingerprint_before,
    case when h.et then substring(query_to_xml('select (count(*) - count(distinct id)) || '' duplicate ids, '' || (count(*) - count(distinct lower(name))) || '' duplicate names'' as v from public.editing_techniques', false, true, '')::text from '<v>([^<]*)</v>') end as tech_dupes
  from has h
),
-- One row per seed technique: what is stored, read only when the table and its seed column exist.
seed_found as (
  select s.id, s.v,
    case when h.et_seed then substring(query_to_xml(format(
      'select coalesce(seed_version::text, ''none'') || ''|'' || version || ''|'' || status as v from public.editing_techniques where id = %L', s.id),
      false, true, '')::text from '<v>([^<]*)</v>') end as stored,
    case when h.et_seed and h.hist then substring(query_to_xml(format(
      'select count(*) as v from public.editing_knowledge_history where library = ''techniques'' and entry_id = %L and change = ''create''', s.id),
      false, true, '')::text from '<v>([^<]*)</v>') end as creates
  from seed_ids s, has h
),
fn as (
  select f.sig, p.oid, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') as config
  from expected_functions f left join pg_proc p on p.oid = to_regprocedure(f.sig)
),
per_brand(tbl) as (values ('editing_preferences'), ('reference_videos')),
server_only(tbl) as (values ('editing_techniques'), ('editing_knowledge_history'), ('edit_patterns'), ('editing_knowledge_accounts')),
-- Tables the files never write to: their row count must not change. Compared with the
-- count the baseline recorded (0 for a table that did not exist then).
unchanged(ord, tbl) as (values (1, 'edit_patterns'), (2, 'editing_preferences'), (3, 'reference_videos'), (4, 'editing_knowledge_accounts')),
row_compare as (
  select u.ord, u.tbl,
    case when to_regclass('public.' || u.tbl) is not null then
      substring(query_to_xml(format('select count(*) as v from public.%I', u.tbl), false, true, '')::text from '<v>([^<]*)</v>') end as now_n,
    case when h.bl and c.baseline_at is not null then coalesce(substring(query_to_xml(format(
      'select detail as v from public.editing_knowledge_rollout_baseline where kind = ''rows'' and name = %L', 'public.' || u.tbl), false, true, '')::text from '<v>([^<]*)</v>'), '0') end as before_n
  from unchanged u, has h, counts c
),
checks(ord, step, check_name, expected, found, result) as (
  -- Every object.
  select 10, step, kind || ' ' || name, 'present', case when present then 'present' else 'absent' end,
    case when present then 'ok' else 'FAIL: missing' end
  from found_objects
  union all
  select 10, e.step, 'column type ' || e.tbl || '.' || e.col, e.typ, coalesce(format_type(a.atttypid, a.atttypmod), 'absent'),
    case when format_type(a.atttypid, a.atttypmod) = e.typ then 'ok' else 'FAIL: wrong type' end
  from expected_columns e
  left join pg_attribute a on a.attrelid = to_regclass('public.' || e.tbl) and a.attname = e.col and not a.attisdropped and a.attnum > 0

  -- Row level security and brand isolation, as far as the catalog shows it.
  union all
  select 20, t.step, 'row level security on ' || t.tbl, 'enabled',
    case when c.relrowsecurity then 'enabled' else 'off' end,
    case when c.relrowsecurity then 'ok' else 'FAIL: row level security is off' end
  from expected_tables t left join pg_class c on c.oid = to_regclass('public.' || t.tbl)
  union all
  select 20, e.step, 'policy ' || p.policyname, 'owner only: ' || lower(p.cmd) || ' where auth.uid() = user_id',
    coalesce('using ' || p.qual, '') || coalesce(' check ' || p.with_check, ''),
    case when coalesce(p.qual, '(auth.uid() = user_id)') = '(auth.uid() = user_id)'
          and coalesce(p.with_check, '(auth.uid() = user_id)') = '(auth.uid() = user_id)'
          and (p.qual is not null or p.with_check is not null)
          and p.permissive = 'PERMISSIVE'
         then 'ok' else 'FAIL: not the owner-only rule' end
  from pg_policies p join per_brand b on b.tbl = p.tablename join expected_tables e on e.tbl = p.tablename
  where p.schemaname = 'public'
  union all
  select 20, t.step, 'number of policies on ' || t.tbl,
    case when t.tbl in (select tbl from per_brand) then '4' else '0 (server only)' end,
    (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.tbl)::text,
    case when (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.tbl)
              = case when t.tbl in (select tbl from per_brand) then 4 else 0 end
         then 'ok' else 'FAIL: unexpected policies' end
  from expected_tables t
  union all
  select 20, t.step, 'signed-out visitors (anon) on ' || t.tbl, 'no select, insert, update or delete',
    case when to_regclass('public.' || t.tbl) is null then 'no table'
         when has_table_privilege('anon', 'public.' || t.tbl, 'select,insert,update,delete') then 'has access'
         else 'no access' end,
    case when to_regclass('public.' || t.tbl) is not null and not has_table_privilege('anon', 'public.' || t.tbl, 'select,insert,update,delete')
         then 'ok' else 'FAIL: signed-out visitors can reach it' end
  from expected_tables t
  union all
  select 20, e.step, 'signed-in sessions (authenticated) on ' || t.tbl, 'no access (server only)',
    case when to_regclass('public.' || t.tbl) is null then 'no table'
         when has_table_privilege('authenticated', 'public.' || t.tbl, 'select,insert,update,delete') then 'has access'
         else 'no access' end,
    case when to_regclass('public.' || t.tbl) is not null and not has_table_privilege('authenticated', 'public.' || t.tbl, 'select,insert,update,delete')
         then 'ok' else 'FAIL: signed-in sessions can reach a server-only table' end
  from server_only t join expected_tables e on e.tbl = t.tbl
  union all
  select 20, e.step, 'signed-in sessions (authenticated) on ' || t.tbl, 'select, insert, update, delete (rows limited to the owner by the policies)',
    case when to_regclass('public.' || t.tbl) is null then 'no table'
         when has_table_privilege('authenticated', 'public.' || t.tbl, 'select') and has_table_privilege('authenticated', 'public.' || t.tbl, 'insert')
          and has_table_privilege('authenticated', 'public.' || t.tbl, 'update') and has_table_privilege('authenticated', 'public.' || t.tbl, 'delete')
         then 'all four' else 'not all four' end,
    case when to_regclass('public.' || t.tbl) is not null
          and has_table_privilege('authenticated', 'public.' || t.tbl, 'select') and has_table_privilege('authenticated', 'public.' || t.tbl, 'insert')
          and has_table_privilege('authenticated', 'public.' || t.tbl, 'update') and has_table_privilege('authenticated', 'public.' || t.tbl, 'delete')
         then 'ok' else 'FAIL: the owner''s own session could not use its rows' end
  from per_brand t join expected_tables e on e.tbl = t.tbl
  union all
  select 20, t.step, 'SOCIA''s server (service_role) on ' || t.tbl, 'select, insert, update, delete',
    case when to_regclass('public.' || t.tbl) is null then 'no table'
         when has_table_privilege('service_role', 'public.' || t.tbl, 'select') and has_table_privilege('service_role', 'public.' || t.tbl, 'insert')
          and has_table_privilege('service_role', 'public.' || t.tbl, 'update') and has_table_privilege('service_role', 'public.' || t.tbl, 'delete')
         then 'all four' else 'not all four' end,
    case when to_regclass('public.' || t.tbl) is not null
          and has_table_privilege('service_role', 'public.' || t.tbl, 'select') and has_table_privilege('service_role', 'public.' || t.tbl, 'insert')
          and has_table_privilege('service_role', 'public.' || t.tbl, 'update') and has_table_privilege('service_role', 'public.' || t.tbl, 'delete')
         then 'ok' else 'FAIL: the server cannot use the table' end
  from expected_tables t
  union all
  select 20, e.step, 'brand key on ' || t.tbl, 'workspace_id not null, references workspaces',
    coalesce((select case when a.attnotnull then 'not null' else 'nullable' end from pg_attribute a
              where a.attrelid = to_regclass('public.' || t.tbl) and a.attname = 'workspace_id' and not a.attisdropped), 'no column') || ', ' ||
    case when exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.' || t.tbl) and c.contype = 'f'
                      and c.confrelid = to_regclass('public.workspaces')) then 'references workspaces' else 'no reference' end,
    case when exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || t.tbl) and a.attname = 'workspace_id' and a.attnotnull and not a.attisdropped)
          and exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.' || t.tbl) and c.contype = 'f' and c.confrelid = to_regclass('public.workspaces'))
         then 'ok' else 'FAIL: the brand key is not enforced' end
  from per_brand t join expected_tables e on e.tbl = t.tbl
  union all
  select 20, '2 editing-knowledge.sql', 'function ' || f.sig || ' runs as', case when f.sig like '%remove_reference%' then 'the caller (invoker)' else 'its owner (definer)' end,
    case when f.oid is null then 'absent' when f.prosecdef then 'its owner (definer)' else 'the caller (invoker)' end,
    case when f.oid is not null and f.prosecdef = (f.sig not like '%remove_reference%') then 'ok' else 'FAIL: wrong security mode' end
  from fn f
  union all
  select 20, '2 editing-knowledge.sql', 'function ' || f.sig || ' search_path', 'search_path=public, pg_temp', f.config,
    case when f.config = 'search_path=public, pg_temp' then 'ok' else 'FAIL: search_path not fixed' end
  from fn f
  union all
  select 20, '2 editing-knowledge.sql', 'function ' || f.sig || ' callable by',
    case when f.sig like '%remove_reference%' then 'signed-in sessions and the server, not signed-out visitors' else 'nobody through the API (triggers only)' end,
    case when f.oid is null then 'absent' else
      concat_ws(', ',
        case when has_function_privilege('anon', f.oid, 'execute') then 'anon' end,
        case when has_function_privilege('authenticated', f.oid, 'execute') then 'authenticated' end,
        case when has_function_privilege('service_role', f.oid, 'execute') then 'service_role' end) end,
    case when f.oid is null then 'FAIL: missing'
         when has_function_privilege('anon', f.oid, 'execute') then 'FAIL: signed-out visitors can call it'
         when f.sig like '%remove_reference%' and has_function_privilege('authenticated', f.oid, 'execute') and has_function_privilege('service_role', f.oid, 'execute') then 'ok'
         when f.sig not like '%remove_reference%' and not has_function_privilege('authenticated', f.oid, 'execute') then 'ok'
         else 'FAIL: wrong callers' end
  from fn f
  union all
  select 20, 'all steps', 'policies that let everyone in (using true)', '0',
    (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename in (select tbl from expected_tables)
       and (p.qual = 'true' or p.with_check = 'true'))::text,
    case when (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename in (select tbl from expected_tables)
       and (p.qual = 'true' or p.with_check = 'true')) = 0 then 'ok' else 'FAIL: an open policy' end

  -- The seed.
  union all
  select 30, '3 editing-knowledge-seed.sql', 'technique ' || s.id, 'present once, seed version ' || s.v || ', one "create" in the history',
    coalesce('seed version ' || split_part(s.stored, '|', 1) || ', version ' || split_part(s.stored, '|', 2) || ', ' || split_part(s.stored, '|', 3), 'absent')
      || ', ' || coalesce(s.creates, '0') || ' create',
    case when s.stored is null then 'FAIL: missing'
         when split_part(s.stored, '|', 1) <> s.v::text then 'FAIL: not at the seed version'
         when coalesce(s.creates, '0') <> '1' then 'FAIL: history does not hold exactly one create'
         else 'ok' end
  from seed_found s
  union all
  select 30, '3 editing-knowledge-seed.sql', 'seed techniques stored', (select count(*) from seed_ids)::text,
    (select count(*) from seed_found where stored is not null)::text,
    case when (select count(*) from seed_found where stored is not null) = (select count(*) from seed_ids) then 'ok' else 'FAIL: seed incomplete' end
  union all
  select 30, '3 editing-knowledge-seed.sql', 'duplicates among techniques', '0 duplicate ids, 0 duplicate names', coalesce(c.tech_dupes, 'no table'),
    case when c.tech_dupes = '0 duplicate ids, 0 duplicate names' then 'ok' else 'FAIL: duplicates' end
  from counts c
  union all
  select 30, '3 editing-knowledge-seed.sql', 'all techniques stored', (select count(*) from seed_ids) || ' (more if an admin has added some)', coalesce(c.tech_rows, 'no table'),
    case when c.tech_rows is null then 'FAIL: no table'
         when c.tech_rows::int = (select count(*) from seed_ids) then 'ok'
         else 'note: techniques beyond the seed exist' end
  from counts c

  -- Existing rows: unchanged, compared with the starting point editing-knowledge-baseline.sql recorded.
  union all
  select 40, case when r.tbl = 'edit_patterns' then '1 edit-patterns.sql' when r.tbl = 'editing_knowledge_accounts' then '4 editing-knowledge-rollout.sql' else '2 editing-knowledge.sql' end,
    'rows in ' || r.tbl,
    coalesce(r.before_n || ' (recorded at the starting point)', 'the same number as in the precheck')
      || case when r.tbl = 'editing_knowledge_accounts' then ', until an account is enabled' else '' end,
    coalesce(r.now_n, 'no table'),
    case when r.before_n is null then 'note: no starting point recorded; compare by eye with the precheck'
         when r.before_n = r.now_n then 'ok'
         when r.tbl = 'edit_patterns' then 'note: changed since the starting point; see the latest updated_at row (the niche scan writes this table)'
         when r.tbl = 'editing_knowledge_accounts' then 'FAIL: the number of rows changed; expected once an account has been enabled since the starting point (not part of this pack), otherwise stop and report'
         else 'FAIL: the number of rows changed; the files never write this table' end
  from row_compare r
  union all
  select 40, '1 edit-patterns.sql', 'edit_patterns fingerprint',
    coalesce(c.fingerprint_before || ' (recorded at the starting point)', 'the precheck''s "edit_patterns fingerprint now"'),
    coalesce(c.ep_fingerprint, 'no table'),
    case when c.fingerprint_before is null then 'note: no starting point recorded; compare by eye with the precheck'
         when c.fingerprint_before = c.ep_fingerprint then 'ok'
         else 'note: rows changed since the starting point; if the latest updated_at is after it, the niche scan wrote them (normal); otherwise stop and report' end
  from counts c
  union all
  select 40, '1 edit-patterns.sql', 'edit_patterns latest updated_at', 'a time before the starting point, unless the app wrote since', coalesce(c.ep_latest, 'no rows'), 'note'
  from counts c
  union all
  select 40, '0 baseline', 'starting point recorded (editing-knowledge-baseline.sql)', 'recorded before the files ran',
    coalesce('recorded at ' || c.baseline_at, 'not recorded'),
    case when c.baseline_at is null then 'note: without it the rollback removes nothing, and the rows above are compared by eye' else 'ok' end
  from counts c
)
select step, check_name as "check", expected, found, result
from (
  select 0 as ord, '' as step, 'summary' as check_name, '0 FAIL rows' as expected,
         (select count(*) from checks where result like 'FAIL%') || ' FAIL rows of ' || (select count(*) from checks) as found,
         case when (select count(*) from checks where result like 'FAIL%') = 0 then 'ok' else 'FAIL: read the FAIL rows below' end as result
  union all
  select ord, step, check_name, expected, found, result from checks
) all_rows
order by ord, (result like 'FAIL%') desc, step, check_name;
