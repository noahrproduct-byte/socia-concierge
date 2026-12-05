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
--
-- Written for a database that has never run any version of this file. Earlier
-- drafts existed only on the pull request's branch and its in-memory test
-- databases; none was applied anywhere. Running this file again over itself is
-- safe; it does not migrate from a draft.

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
  -- {retrieval, processing, transcription, vision, profile, storage,
  --  reanalysis, seconds, bytes, runs, lastRun: {...}}. Numbers that were
  -- measured, never estimated; a kind that was not measured is absent. Added
  -- to in one statement by socia_dna_add_cost, so two runs never lose a figure.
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
  -- video reached two ways is recognised (lib/studioClips/ingest.ts). Every
  -- post keeps its own row and its own fingerprint; a file held by several
  -- rows is counted once when the evidence is read (lib/editingDna/evidence.ts),
  -- not by anything stored here.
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
-- For finding the brand's other rows that hold the same file. Not unique: each post keeps its row.
create index if not exists editing_dna_videos_samefile_idx on public.editing_dna_videos (workspace_id, fingerprint) where fingerprint is not null;

-- ---------------------------------------------------------------------------
-- 3. What a video may claim, checked for every writer.
--
--    The database is a backstop for one rule: no visual fact for a video SOCIA
--    did not see, and no heard fact for one it did not hear. It checks these
--    six jsonb columns of editing_dna_videos, and in them only what is listed:
--      availability     an object of exactly five keys, each a boolean (the
--                       string "true" is not footage)
--      characteristics  an object whose keys are among the twelve style
--                       sections, each an object; with no footage only
--                       `audio`, and with no sound or transcript not that
--                       either; `audio` holds only its eight keys, each of its
--                       JSON type, and for energy, soundEffects and voiceover
--                       a word from their lists
--      measurements     an object; with no footage only durationSec;
--                       durationSec, when present, a number not below 0
--      observations     an array of objects of only the five fields; kind and
--                       basis from the fixed lists, text a string, the two
--                       times numbers, fromSec not below 0 and toSec not
--                       before it; with no footage no visual kind, with
--                       nothing heard no speech, music or sound
--      metrics          an object of only views, likes, comments, shares and
--                       saves, each a number not below 0
--      cost             an object of only the known kinds, each a number not
--                       below 0
--
--    The rule covers those columns and no others. `format` (the kind of video)
--    is NOT covered: a row with no footage may carry a kind, because a kind
--    can come from the customer or from SOCIA's earlier read of the brand's
--    Reels, and `format_basis` says which of the two it is.
--
--    Everything else is checked only by the store's schema
--    (lib/editingDna/types.ts), which every write made through
--    lib/editingDna/store.ts passes; a writer that goes round the store is not
--    held to it. That includes, and is not limited to: the range or sign of a
--    number the database only types (a tempo, a music volume, the upper bound
--    of a time or a length); that metrics are whole numbers and come with the
--    date they were collected; that an observation's text is not empty; the
--    keys and values of measurements for a video SOCIA did see; the fields
--    inside a style section other than audio; the profile's progress and
--    sampling records beyond being objects. And nobody checks free text: the
--    words of an observation, a label, a limitation or a genre's name are the
--    responsibility of the analyser that writes them.
--
--    The lists are the same as lib/editingDna/types.ts and
--    lib/editingKnowledge/style.ts (a test compares them). The constraints call
--    these functions, so a later change to a rule applies on a re-run.
-- ---------------------------------------------------------------------------
-- The numbers a platform reports for a post: a closed list, numbers only.
create or replace function public.socia_dna_metrics_ok(m jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_typeof(m) is not distinct from 'object' and not exists (
    select 1 from jsonb_each(case when jsonb_typeof(m) = 'object' then m else '{}'::jsonb end) c
    where c.key not in ('views', 'likes', 'comments', 'shares', 'saves')
       or case when jsonb_typeof(c.value) = 'number' then (c.value #>> '{}')::numeric < 0 else true end);
$$;
revoke execute on function public.socia_dna_metrics_ok(jsonb) from public, anon, authenticated;
grant execute on function public.socia_dna_metrics_ok(jsonb) to service_role;

-- The audio section, key by key and type by type (lib/editingKnowledge/style.ts
-- `audio`): eight keys, none of which can hold an object of other fields.
create or replace function public.socia_dna_audio_ok(a jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_typeof(a) is not distinct from 'object'
    and (a - 'musicGenres' - 'tempoBpm' - 'energy' - 'soundEffects' - 'voiceover' - 'musicVolume' - 'beatSync' - 'ducking' - 'loudnessLufs') = '{}'::jsonb
    and (not a ? 'musicGenres' or (jsonb_typeof(a -> 'musicGenres') = 'array'
          and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(a -> 'musicGenres') = 'array' then a -> 'musicGenres' else '[]'::jsonb end) g where jsonb_typeof(g) <> 'string')))
    and (not a ? 'tempoBpm' or (jsonb_typeof(a -> 'tempoBpm') = 'object'
          and ((a -> 'tempoBpm') - 'min' - 'max') = '{}'::jsonb
          and jsonb_typeof(a #> '{tempoBpm,min}') is not distinct from 'number'
          and jsonb_typeof(a #> '{tempoBpm,max}') is not distinct from 'number'))
    and (not a ? 'energy' or (jsonb_typeof(a -> 'energy') = 'string' and (a ->> 'energy') in ('low', 'medium', 'high')))
    and (not a ? 'soundEffects' or (jsonb_typeof(a -> 'soundEffects') = 'string' and (a ->> 'soundEffects') in ('none', 'minimal', 'moderate', 'frequent')))
    and (not a ? 'voiceover' or (jsonb_typeof(a -> 'voiceover') = 'string' and (a ->> 'voiceover') in ('none', 'own_voice', 'ai_voice', 'any')))
    and (not a ? 'musicVolume' or jsonb_typeof(a -> 'musicVolume') = 'number')
    and (not a ? 'beatSync' or jsonb_typeof(a -> 'beatSync') = 'boolean')
    and (not a ? 'ducking' or jsonb_typeof(a -> 'ducking') = 'boolean')
    and (not a ? 'loudnessLufs' or (jsonb_typeof(a -> 'loudnessLufs') = 'object'
          and ((a -> 'loudnessLufs') - 'min' - 'max') = '{}'::jsonb
          and jsonb_typeof(a #> '{loudnessLufs,min}') is not distinct from 'number'
          and jsonb_typeof(a #> '{loudnessLufs,max}') is not distinct from 'number'));
$$;
revoke execute on function public.socia_dna_audio_ok(jsonb) from public, anon, authenticated;
grant execute on function public.socia_dna_audio_ok(jsonb) to service_role;

create or replace function public.socia_dna_video_claims_ok(p_availability jsonb, p_characteristics jsonb, p_measurements jsonb, p_observations jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  with a as (
    select
      -- Five booleans, all present, nothing else.
      (jsonb_typeof(p_availability) = 'object'
        and jsonb_typeof(p_availability -> 'metadata') is not distinct from 'boolean'
        and jsonb_typeof(p_availability -> 'thumbnail') is not distinct from 'boolean'
        and jsonb_typeof(p_availability -> 'footage') is not distinct from 'boolean'
        and jsonb_typeof(p_availability -> 'audio') is not distinct from 'boolean'
        and jsonb_typeof(p_availability -> 'transcript') is not distinct from 'boolean'
        and (p_availability - 'metadata' - 'thumbnail' - 'footage' - 'audio' - 'transcript') = '{}'::jsonb) as typed,
      coalesce(p_availability -> 'footage' = 'true'::jsonb, false) as seen,
      coalesce(p_availability -> 'audio' = 'true'::jsonb or p_availability -> 'transcript' = 'true'::jsonb, false) as heard
  )
  select a.typed
    and jsonb_typeof(p_characteristics) is not distinct from 'object'
    and jsonb_typeof(p_measurements) is not distinct from 'object'
    and jsonb_typeof(p_observations) is not distinct from 'array'
    -- Characteristics: only the twelve style sections, each an object.
    and not exists (
      select 1 from jsonb_each(case when jsonb_typeof(p_characteristics) = 'object' then p_characteristics else '{}'::jsonb end) c
      where c.key not in ('typography', 'captions', 'pacing', 'shots', 'composition', 'transitions', 'audio', 'color', 'animation', 'storytelling', 'hooks', 'cta')
         or jsonb_typeof(c.value) <> 'object'
         -- Without the picture, nothing but the audio section...
         or (not a.seen and c.key <> 'audio')
         -- ...and without the sound or a transcript, not that either.
         or (not a.heard and c.key = 'audio')
         -- The audio section holds only its own eight typed fields: no field of another kind fits inside it at any depth.
         or (c.key = 'audio' and not public.socia_dna_audio_ok(c.value)))
    -- Measurements: without the picture, only the published length. The length is a number not below zero, seen or not.
    and (a.seen or (p_measurements - 'durationSec') = '{}'::jsonb)
    and (not p_measurements ? 'durationSec'
         or case when jsonb_typeof(p_measurements -> 'durationSec') = 'number' then (p_measurements ->> 'durationSec')::numeric >= 0 else false end)
    -- Observations: each an object with a known kind and basis and numeric times.
    and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(p_observations) = 'array' then p_observations else '[]'::jsonb end) o
      where jsonb_typeof(o) <> 'object'
         -- Exactly the five fields: nothing else can ride along on an observation.
         or (o - 'fromSec' - 'toSec' - 'kind' - 'text' - 'basis') <> '{}'::jsonb
         or jsonb_typeof(o -> 'kind') is distinct from 'string'
         or jsonb_typeof(o -> 'basis') is distinct from 'string'
         or jsonb_typeof(o -> 'text') is distinct from 'string'
         or jsonb_typeof(o -> 'fromSec') is distinct from 'number'
         or jsonb_typeof(o -> 'toSec') is distinct from 'number'
         -- Times in order and not before the start (compared only once both are known to be numbers).
         or case when jsonb_typeof(o -> 'fromSec') = 'number' and jsonb_typeof(o -> 'toSec') = 'number'
                 then (o ->> 'fromSec')::numeric < 0 or (o ->> 'toSec')::numeric < (o ->> 'fromSec')::numeric else false end
         or (o ->> 'basis') not in ('measured', 'described', 'interpreted')
         or (o ->> 'kind') not in ('shot', 'camera', 'framing', 'text', 'caption', 'transition', 'color', 'product', 'effect', 'speech', 'music', 'sound')
         or (not a.seen and (o ->> 'kind') not in ('speech', 'music', 'sound'))
         or (not a.heard and (o ->> 'kind') in ('speech', 'music', 'sound')))
  from a;
$$;
revoke execute on function public.socia_dna_video_claims_ok(jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.socia_dna_video_claims_ok(jsonb, jsonb, jsonb, jsonb) to service_role;

-- A measured cost holds numbers only, none below zero: the kinds, the seconds
-- and the bytes. A profile's running total also counts its runs and keeps the
-- last run, itself numbers only.
create or replace function public.socia_dna_cost_values_ok(p_cost jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_typeof(p_cost) is not distinct from 'object' and not exists (
    select 1 from jsonb_each(case when jsonb_typeof(p_cost) = 'object' then p_cost else '{}'::jsonb end) c
    where c.key not in ('retrieval', 'processing', 'transcription', 'vision', 'profile', 'storage', 'reanalysis', 'seconds', 'bytes')
       or case when jsonb_typeof(c.value) = 'number' then (c.value #>> '{}')::numeric < 0 else true end);
$$;
revoke execute on function public.socia_dna_cost_values_ok(jsonb) from public, anon, authenticated;
grant execute on function public.socia_dna_cost_values_ok(jsonb) to service_role;

create or replace function public.socia_dna_profile_cost_ok(p_cost jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_typeof(p_cost) is not distinct from 'object'
    and public.socia_dna_cost_values_ok(p_cost - 'runs' - 'lastRun')
    and (not p_cost ? 'runs' or case when jsonb_typeof(p_cost -> 'runs') = 'number'
          then (p_cost ->> 'runs')::numeric >= 0 and (p_cost ->> 'runs')::numeric <= 1000000000 and (p_cost ->> 'runs')::numeric = trunc((p_cost ->> 'runs')::numeric) else false end)
    and (not p_cost ? 'lastRun' or public.socia_dna_cost_values_ok(p_cost -> 'lastRun'));
$$;
revoke execute on function public.socia_dna_profile_cost_ok(jsonb) from public, anon, authenticated;
grant execute on function public.socia_dna_profile_cost_ok(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 3b. Allowed values (lib/editingDna/types.ts holds the same lists)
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
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_profiles_cost_check') then
    alter table public.editing_dna_profiles add constraint editing_dna_profiles_cost_check check (public.socia_dna_profile_cost_ok(cost));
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
      and (access = 'audiovisual') = coalesce(availability -> 'footage' = 'true'::jsonb, false));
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
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_metrics_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_metrics_check check (public.socia_dna_metrics_ok(metrics));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_excluded_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_excluded_check check ((excluded_at is null) = (excluded_by is null));
  end if;
  -- No footage, no visual facts; nothing heard without the sound; every
  -- observation typed and with its basis (socia_dna_video_claims_ok, above).
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_claims_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_claims_check check (
      public.socia_dna_video_claims_ok(availability, characteristics, measurements, observations));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'editing_dna_videos_cost_check') then
    alter table public.editing_dna_videos add constraint editing_dna_videos_cost_check check (public.socia_dna_cost_values_ok(cost));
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
-- 4b. Adding a run's measured cost to a profile, in one statement: the row is
--     locked while its own current total is read and added to, so two runs
--     that finish together both count. Returns the new total, or null when the
--     brand has no profile. Server only.
-- ---------------------------------------------------------------------------
create or replace function public.socia_dna_add_cost(p_workspace uuid, p_owner uuid, p_run jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  result jsonb;
begin
  if not public.socia_dna_cost_values_ok(p_run) then
    raise exception 'A run''s cost holds measured numbers by kind only.' using errcode = '22023';
  end if;
  update public.editing_dna_profiles p
  set cost = (
        select coalesce(jsonb_object_agg(k, to_jsonb(round(coalesce((p.cost ->> k)::numeric, 0) + coalesce((p_run ->> k)::numeric, 0), 6))), '{}'::jsonb)
        from unnest(array['retrieval', 'processing', 'transcription', 'vision', 'profile', 'storage', 'reanalysis', 'seconds', 'bytes']) k
        where p.cost ? k or p_run ? k)
      || jsonb_build_object('runs', coalesce((p.cost ->> 'runs')::integer, 0) + 1, 'lastRun', p_run)
  where p.workspace_id = p_workspace and p.user_id = p_owner
  returning p.cost into result;
  return result;
end;
$$;
revoke execute on function public.socia_dna_add_cost(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.socia_dna_add_cost(uuid, uuid, jsonb) to service_role;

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
