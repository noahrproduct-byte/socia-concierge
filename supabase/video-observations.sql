-- ============================================================================
-- SOCIA: what was SEEN in a video, kept once (Phase 3, part 14b)
-- ============================================================================
-- Noah, 2026-12-05: "The same authorized video should not require repeated
-- paid analysis simply because multiple SOCIA features need to understand it.
-- Separate reusable video observations from private brand-specific preferences
-- and recommendations."
--
-- One row says what a model saw in one video, for one kind of observation at
-- one version of that kind's shape. Nothing SOCIA concluded about any brand is
-- in it: no preference, no pattern, no advice, no name of a workspace. (What
-- is on screen in a video can itself name a brand; the typography observation
-- keeps how text is styled and none of its words: every value in it is one of
-- a fixed list, a colour, a number, or the name of one of the editor's own
-- fonts.) What a brand makes of an observation stays in that brand's own
-- tables.
--
-- Two kinds are heard in a video's sound rather than seen in its frames
-- (lib/videoObservations/keys.ts HEARD_KINDS). A 'transcript' row holds the
-- words said in the video as a speech recogniser wrote them down, each with
-- its start and end in seconds and the recogniser's confidence (no speaker
-- labels, no second copy of the text; lib/videoObservations/transcript.ts),
-- and, in frames, what the try was made from (the sound's length, where the
-- sound was put, and the recogniser's job). A 'storytelling' row holds a
-- model's reading of those words: fixed lists' words, word positions and
-- seconds, no free text (lib/videoObservations/story.ts). The words said are
-- the customer's: these two kinds are held only under a customer's own file,
-- never under a public post (video_observations_heard_owned, below).
--
-- Which video a row is about (video_key):
--   ig:<short code>            a public Instagram post. Shared by everyone who
--                              meets that post: owner_id is null.
--   file:<owner>:<fingerprint> a file one customer gave SOCIA (an upload, or
--                              their own post's file). Shared by that
--                              customer's own brands and features, and by
--                              nobody else: the fingerprint samples a large
--                              file and is not a full hash, so two customers'
--                              files are never treated as one file here.
--
-- A row is claimed ('pending') BEFORE the paid call, so the same video is not
-- paid for twice by two requests; a failed try is tried again a few times at
-- most (lib/videoObservations/keys.ts). The cost written is what the calls
-- actually cost, every try of them: a try is closed by one function
-- (socia_video_observation_close, below) that adds what the try cost to the
-- row whether or not that try is still the one on record. A try that was
-- abandoned, taken over by another request and then came back late writes no
-- result, and its cost is counted all the same, because it was spent. Each
-- try's cost is counted once: the row keeps which tries have been counted
-- (costed), so a try that is closed a second time adds nothing. One case
-- loses a cost: a row that is gone when its try closes (a customer's file
-- that left their profiles while it was being looked at) has nowhere to
-- write it, and the close says so.
--
-- Run after editing-dna.sql (it reads editing_dna_videos where that table
-- exists). Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to
-- re-run: it creates what is missing and never touches a row. This file has
-- not been run on any database a customer uses.

create table if not exists public.video_observations (
  video_key text not null check (char_length(video_key) between 8 and 200),
  -- What was observed: 'typography', 'composition', 'techniques', 'color', 'transcript', 'storytelling' (lib/videoObservations/keys.ts OBSERVATION_KINDS).
  kind text not null check (kind ~ '^[a-z_]{3,40}$'),
  -- The version of that kind's shape; a new shape is a new row, never a rewrite.
  version integer not null check (version between 1 and 9999),
  -- The customer a file's row belongs to; null for a public post.
  owner_id uuid references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'ok', 'failed')),
  attempts integer not null default 1 check (attempts between 1 and 20),
  -- What the model said it saw, in that kind's own shape. Null until done.
  observations jsonb,
  -- Which frames were looked at: their times and why each was chosen.
  frames jsonb,
  model text,
  -- What the calls actually cost, in millionths of a dollar, every try together (late ones too).
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  -- The tries whose cost is already in cost_micros, by their number: a try is counted once.
  costed integer[] not null default '{}',
  error text,
  claimed_at timestamptz not null default now(),
  observed_at timestamptz,
  primary key (video_key, kind, version),
  constraint video_observations_whose check ((video_key like 'ig:%' and owner_id is null) or (video_key like 'file:%' and owner_id is not null and video_key like 'file:' || owner_id::text || ':%')),
  constraint video_observations_done check ((status = 'ok') = (observations is not null and observed_at is not null))
);
alter table public.video_observations add column if not exists costed integer[] not null default '{}';
-- A transcript, and a reading of one, are held only under a customer's own file (a row with an owner; see
-- video_observations_whose for which keys have one). Added only where it is missing, so a re-run changes nothing.
do $blk$
begin
  if not exists (select 1 from pg_constraint where conname = 'video_observations_heard_owned' and conrelid = 'public.video_observations'::regclass) then
    alter table public.video_observations add constraint video_observations_heard_owned check (kind not in ('transcript', 'storytelling') or owner_id is not null);
  end if;
end $blk$;
create index if not exists video_observations_owner_idx on public.video_observations (owner_id) where owner_id is not null;
create index if not exists video_observations_claimed_idx on public.video_observations (claimed_at desc);

-- The server's alone: no signed-in or signed-out session reads or writes a row.
alter table public.video_observations enable row level security;
revoke all on public.video_observations from public, anon, authenticated;
grant select, insert, update, delete on public.video_observations to service_role;

-- Closes one try, with the row locked for the length of the call. Its result is
-- written only if it is still the try on record (the same attempt, still
-- pending). What it cost is added whether or not it is, once for each try: a
-- try whose number is already in `costed` adds nothing, so the same try
-- closing twice is counted once, whenever the second close arrives. Returns
-- 'written' (the result is on the row), 'not_current' (it is not the try on
-- record: taken over, or closed before), or 'gone' (there is no such row, or
-- no such try on it: nothing was written and no cost was counted). Server only.
drop function if exists public.socia_video_observation_close(text, text, integer, integer, boolean, jsonb, jsonb, text, text, bigint, timestamptz);
create function public.socia_video_observation_close(
  p_key text, p_kind text, p_version integer, p_attempt integer,
  p_ok boolean, p_observations jsonb, p_frames jsonb, p_model text, p_error text, p_micros bigint, p_at timestamptz
)
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  spent bigint := greatest(coalesce(p_micros, 0), 0);
  r record;
  current boolean;
begin
  select attempts, status, costed into r from public.video_observations
  where video_key = p_key and kind = p_kind and version = p_version for update;
  -- No row, or a try the row has never had: nothing is known about it, so nothing is written or counted.
  if not found or p_attempt is null or p_attempt < 1 or p_attempt > r.attempts then return 'gone'; end if;
  current := r.attempts = p_attempt and r.status = 'pending';
  if p_attempt = any (r.costed) then spent := 0; end if;
  update public.video_observations set
    status = case when not current then status when p_ok then 'ok' else 'failed' end,
    observations = case when not current then observations when p_ok then p_observations else null end,
    frames = case when current and p_ok then p_frames else frames end,
    model = case when current then coalesce(p_model, model) else model end,
    error = case when not current then error when p_ok then null else left(coalesce(p_error, ''), 500) end,
    observed_at = case when not current then observed_at when p_ok then p_at else null end,
    cost_micros = cost_micros + spent,
    costed = case when p_attempt = any (costed) then costed else costed || p_attempt end
  where video_key = p_key and kind = p_kind and version = p_version;
  return case when current then 'written' else 'not_current' end;
end;
$$;
revoke execute on function public.socia_video_observation_close(text, text, integer, integer, boolean, jsonb, jsonb, text, text, bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.socia_video_observation_close(text, text, integer, integer, boolean, jsonb, jsonb, text, text, bigint, timestamptz) to service_role;

-- A customer's file that is no longer in any of their editing profiles takes
-- what was seen in it with it. (A public post's row stays: it is nobody's.)
create or replace function public.socia_video_observations_orphan()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- A row whose file is still the same file has lost nothing.
  if tg_op = 'UPDATE' then
    if new.fingerprint is not distinct from old.fingerprint and new.user_id = old.user_id then return null; end if;
  end if;
  if old.fingerprint is not null
     and not exists (select 1 from public.editing_dna_videos v where v.user_id = old.user_id and v.fingerprint = old.fingerprint and v.id <> old.id) then
    delete from public.video_observations where video_key = 'file:' || old.user_id::text || ':' || old.fingerprint;
  end if;
  return null;
end;
$$;
revoke execute on function public.socia_video_observations_orphan() from public, anon, authenticated;

do $blk$
begin
  if to_regclass('public.editing_dna_videos') is not null then
    drop trigger if exists dna_z_observations on public.editing_dna_videos;
    -- On delete, and when a row comes to hold another file (its fingerprint changes): the file it held before is
    -- no longer in that profile either.
    create trigger dna_z_observations after delete or update of fingerprint, user_id on public.editing_dna_videos
      for each row execute function public.socia_video_observations_orphan();
  end if;
end $blk$;
