-- Personal Editing DNA, Phase 3, data foundation (lib/editingDna,
-- docs/editing-knowledge/PERSONAL-DNA.md).
--
-- Two tables, both per brand:
--   editing_dna_profiles   one row per brand: where the brand's editing profile
--                          stands (the analysis run and its real progress, the
--                          sample it chose, what it cost, and whether the
--                          customer has confirmed the profile)
--   editing_dna_videos     one row per video SOCIA studied for a brand: the
--                          per-video evidence the profile is built from
--
-- The preferences themselves stay where Phase 2 put them: editing_preferences
-- (supabase/editing-knowledge.sql), with their kind, confidence, evidence,
-- formats and history. Nothing here changes that table or any row in it.
--
-- Why a table of its own for the videos, and not reference_videos: retrieval
-- reads every row of reference_videos as a COMPETITIVE reference
-- (lib/editingKnowledge/retrieve.ts). A brand's own videos are its identity,
-- not a competitor's, and must never be ranked as one. The shapes are shared
-- (availability, observations, the "no footage, no visual facts" rule).
--
-- Brand key, as everywhere else: workspace_id (not null) plus user_id = the
-- workspace OWNER (lib/context.ts ownerId).
--
-- Server only: row level security on, no policy, and no privilege for anon or
-- authenticated. A customer's browser session can therefore not mark its own
-- profile confirmed, write evidence or change a cost. SOCIA's server checks
-- who is asking (lib/context.ts resolveContext and can) and writes with the
-- service role.
--
-- Run AFTER editing-knowledge.sql (and so after workspaces.sql). Dashboard ->
-- SQL Editor -> New query -> paste -> Run. Safe to re-run: it creates what is
-- missing and never touches a row. Nothing existing changes.

-- ---------------------------------------------------------------------------
-- 1. editing_dna_profiles: one per brand
-- ---------------------------------------------------------------------------
create table if not exists public.editing_dna_profiles (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- idle | queued | running | partial | completed | failed
  analysis_status text not null default 'idle',
  -- What the running analysis has really finished: {step, done, total,
  -- startedAt, updatedAt, steps: {<step>: {state, done, total, note}}}.
  -- Written by the job as each step starts and ends; null when none is running.
  progress jsonb,
  analysis_started_at timestamptz,
  analysis_finished_at timestamptz,
  -- In words a person can read; null unless the last run failed or was partial.
  analysis_error text,
  -- The sampling strategy and what it chose: {strategy, considered, chosen:
  -- [{videoId, reasons}], skipped: [{ref, reason}]}.
  sampling jsonb not null default '{}'::jsonb,
  -- Measured cost of every run so far, in US dollars by kind:
  -- {retrieval, processing, transcription, vision, profile, storage, total,
  --  runs, lastRun: {...}}. Numbers that were measured, never estimated.
  cost jsonb not null default '{}'::jsonb,
  -- The customer confirmed the profile. Until then the brand's cuts are made
  -- exactly as before Phase 3 (lib/editingDna/authority.ts).
  confirmed_at timestamptz,
  confirmed_by uuid,
  -- When the brand's already saved styles were read into the profile as
  -- observed preferences (docs/editing-knowledge/PERSONAL-DNA.md, "Migration").
  legacy_read_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.editing_dna_profiles is
  'Personal Editing DNA: one row per brand with the analysis run, its real progress, its measured cost and whether the customer confirmed the profile. Server only. lib/editingDna';

-- ---------------------------------------------------------------------------
-- 2. editing_dna_videos: the per-video evidence
-- ---------------------------------------------------------------------------
create table if not exists public.editing_dna_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- connected           fetched from the brand's own connected account
  -- own_upload          the customer uploaded a video the brand published
  -- selected_reference  a video the customer picked as an example of the style
  --                     they want; never counted as "what the brand does"
  origin text not null,
  -- instagram | tiktok | youtube | facebook; null for an upload with no post.
  platform text,
  -- The platform's own id of the post, or "upload:<fingerprint>". With the
  -- brand and the origin it identifies the video, so it is never studied twice.
  source_ref text not null,
  -- A fingerprint of the file's content when SOCIA had the file, so the same
  -- video reached two ways is recognised (lib/studioClips/ingest.ts).
  fingerprint text,
  permalink text,
  published_at timestamptz,
  -- A short label the person recognises the video by. Not the caption.
  label text,
  -- audiovisual: SOCIA had the picture. metadata_only: it had only what the
  -- platform publishes about the post, and says so.
  access text not null default 'metadata_only',
  -- {metadata, thumbnail, footage, audio, transcript}
  availability jsonb not null default '{"metadata": true, "thumbnail": false, "footage": false, "audio": false, "transcript": false}'::jsonb,
  -- Why the sample took it: recent | high_performing | typical |
  -- format_variety | style_variety | customer_favorite | customer_added.
  sample_reasons text[] not null default '{}',
  -- Only the metrics really available; an absent key is "not available", never 0.
  metrics jsonb not null default '{}'::jsonb,
  metrics_at timestamptz,
  -- outperformer | typical | underperformer | unknown, against the brand's own usual.
  performance text not null default 'unknown',
  -- The kind of video, when known, and who said so: customer | observed | unknown.
  format text,
  format_basis text not null default 'unknown',
  -- pending | processing | partial | completed | failed | unavailable | outdated
  analysis_status text not null default 'pending',
  -- The version of the analysis that wrote this row; a newer analyser marks
  -- older rows outdated instead of silently mixing them.
  analysis_version integer not null default 0,
  analyzed_at timestamptz,
  -- Numbers measured from the file: {durationSec, aspect, width, height, fps,
  -- cutTimes, cuts, avgShotSec, medianShotSec, openingShotSec, hasAudio,
  -- speechShare, silenceShare, musicPresent, ...}. Without the file only
  -- durationSec may be present (the platform publishes it).
  measurements jsonb not null default '{}'::jsonb,
  -- A StyleSpec of what was measured or described (lib/editingKnowledge/style.ts).
  characteristics jsonb not null default '{}'::jsonb,
  -- Timestamped: [{fromSec, toSec, kind, text, basis}]. basis is measured,
  -- described (what is visible or audible, said in words) or interpreted (a
  -- reading of why; never treated as equally certain).
  observations jsonb not null default '[]'::jsonb,
  limitations text[] not null default '{}',
  -- Measured cost of studying this video, in US dollars by kind.
  cost jsonb not null default '{}'::jsonb,
  -- The customer took this video out of their profile's evidence.
  excluded_at timestamptz,
  excluded_by uuid,
  is_synthetic boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.editing_dna_videos is
  'Personal Editing DNA: one row per video studied for a brand, with what SOCIA could reach, what it measured and what it described. Server only. lib/editingDna';

create unique index if not exists editing_dna_videos_brand_ref_idx on public.editing_dna_videos (workspace_id, origin, source_ref);
create index if not exists editing_dna_videos_brand_idx on public.editing_dna_videos (user_id, workspace_id, analysis_status);
create index if not exists editing_dna_videos_fingerprint_idx on public.editing_dna_videos (workspace_id, fingerprint) where fingerprint is not null;

-- ---------------------------------------------------------------------------
-- 3. Allowed values (lib/editingDna/types.ts holds the same lists)
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_profiles_status_check') then
    alter table public.editing_dna_profiles add constraint editing_dna_profiles_status_check check (analysis_status in
      ('idle', 'queued', 'running', 'partial', 'completed', 'failed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_profiles_shape_check') then
    alter table public.editing_dna_profiles add constraint editing_dna_profiles_shape_check check (
      (progress is null or jsonb_typeof(progress) = 'object')
      and jsonb_typeof(sampling) = 'object' and jsonb_typeof(cost) = 'object'
      and (analysis_error is null or char_length(analysis_error) <= 500));
  end if;
  -- A confirmation names the person, and a profile is never confirmed by nobody.
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_profiles_confirmed_check') then
    alter table public.editing_dna_profiles add constraint editing_dna_profiles_confirmed_check check ((confirmed_at is null) = (confirmed_by is null));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_origin_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_origin_check check (origin in ('connected', 'own_upload', 'selected_reference'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_platform_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_platform_check check (platform is null or platform in ('instagram', 'tiktok', 'youtube', 'facebook'));
  end if;
  -- A video fetched from a connected account always names its platform.
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_connected_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_connected_check check (origin <> 'connected' or platform is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_access_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_access_check check (
      access in ('audiovisual', 'metadata_only')
      and (access = 'audiovisual') = (coalesce(availability ->> 'footage', 'false') = 'true'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_performance_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_performance_check check (performance in ('outperformer', 'typical', 'underperformer', 'unknown'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_format_basis_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_format_basis_check check (
      format_basis in ('customer', 'observed', 'unknown')
      and (format is null) = (format_basis = 'unknown')
      and (format is null or char_length(format) between 1 and 80));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_status_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_status_check check (analysis_status in
      ('pending', 'processing', 'partial', 'completed', 'failed', 'unavailable', 'outdated'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_reasons_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_reasons_check check (sample_reasons <@ array
      ['recent', 'high_performing', 'typical', 'format_variety', 'style_variety', 'customer_favorite', 'customer_added']::text[]);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_shape_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_shape_check check (
      jsonb_typeof(availability) = 'object' and jsonb_typeof(metrics) = 'object' and jsonb_typeof(measurements) = 'object'
      and jsonb_typeof(characteristics) = 'object' and jsonb_typeof(observations) = 'array' and jsonb_typeof(cost) = 'object'
      and char_length(source_ref) between 1 and 500
      and (label is null or char_length(label) <= 200)
      and (fingerprint is null or char_length(fingerprint) between 8 and 128)
      and (permalink is null or char_length(permalink) <= 1000));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_excluded_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_excluded_check check ((excluded_at is null) = (excluded_by is null));
  end if;
  -- No footage, no visual facts (the same rule as reference_videos): without
  -- the picture a video holds no visual characteristics, no visual
  -- observations and no measurement of the file, only its published length.
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_metadata_only_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_metadata_only_check check (
      coalesce(availability ->> 'footage', 'false') = 'true'
      or ((characteristics - 'audio') = '{}'::jsonb
          and (measurements - 'durationSec') = '{}'::jsonb
          and not jsonb_path_exists(observations, '$[*] ? (!(@.kind == "speech" || @.kind == "music" || @.kind == "sound"))')));
  end if;
  -- Nothing heard without the sound or a transcript.
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_unheard_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_unheard_check check (
      coalesce(availability ->> 'audio', 'false') = 'true' or coalesce(availability ->> 'transcript', 'false') = 'true'
      or (not (characteristics ? 'audio')
          and not jsonb_path_exists(observations, '$[*] ? (@.kind == "speech" || @.kind == "music" || @.kind == "sound")')));
  end if;
  -- Every observation says how it is known; an interpretation is never stored as a measurement.
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_basis_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_basis_check check (
      not jsonb_path_exists(observations, '$[*] ? (!(@.basis == "measured" || @.basis == "described" || @.basis == "interpreted"))'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. A row belongs to the brand's owner and never moves; every change counts
--    a version. The server writes with the service role, which the workspace
--    guard of security-hardening.sql lets through, so the owner is checked here
--    for every writer: user_id must be the owner of workspace_id.
-- ---------------------------------------------------------------------------
create or replace function public.socia_dna_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.workspace_id is distinct from old.workspace_id then
      raise exception 'A Personal Editing DNA row cannot move to another owner or brand.' using errcode = '42501';
    end if;
    if to_jsonb(new) is distinct from to_jsonb(old) then
      new.version := coalesce(old.version, 1) + 1;
      new.updated_at := now();
    end if;
    return new;
  end if;
  if not exists (select 1 from public.workspaces w where w.id = new.workspace_id and w.owner_id = new.user_id) then
    raise exception 'A Personal Editing DNA row names a brand and the owner of that brand.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.socia_dna_guard() from public, anon, authenticated;

do $blk$
declare t text;
begin
  foreach t in array array['editing_dna_profiles', 'editing_dna_videos'] loop
    execute format('drop trigger if exists dna_a_guard on public.%I', t);
    execute format('create trigger dna_a_guard before insert or update on public.%I for each row execute function public.socia_dna_guard()', t);
  end loop;
end $blk$;

-- ---------------------------------------------------------------------------
-- 5. Server only
-- ---------------------------------------------------------------------------
alter table public.editing_dna_profiles enable row level security;
alter table public.editing_dna_videos enable row level security;

-- Supabase grants every new table in public to anon and authenticated by default; take that back.
revoke all on public.editing_dna_profiles from public, anon, authenticated;
revoke all on public.editing_dna_videos from public, anon, authenticated;
grant select, insert, update, delete on public.editing_dna_profiles to service_role;
grant select, insert, update, delete on public.editing_dna_videos to service_role;
