-- ============================================================================
-- SOCIA: what was SEEN in a video, kept once (Phase 3, part 14b)
-- ============================================================================
-- Noah, 2026-12-05: "The same authorized video should not require repeated
-- paid analysis simply because multiple SOCIA features need to understand it.
-- Separate reusable video observations from private brand-specific preferences
-- and recommendations."
--
-- One row says what a model saw in one video, for one kind of observation at
-- one version of that kind's shape. Nothing about any brand is in it: no
-- preference, no pattern, no advice, no name of a workspace. What a brand
-- makes of an observation stays in that brand's own tables.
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
-- actually cost, every try of them.
--
-- Run after editing-dna.sql (it reads editing_dna_videos where that table
-- exists). Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to
-- re-run: it creates what is missing and never touches a row. This file has
-- not been run on any database a customer uses.

create table if not exists public.video_observations (
  video_key text not null check (char_length(video_key) between 8 and 200),
  -- What was observed: 'typography' (lib/videoObservations/keys.ts OBSERVATION_KINDS).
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
  -- What the calls actually cost, in millionths of a dollar, every try together.
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  error text,
  claimed_at timestamptz not null default now(),
  observed_at timestamptz,
  primary key (video_key, kind, version),
  constraint video_observations_whose check ((video_key like 'ig:%' and owner_id is null) or (video_key like 'file:%' and owner_id is not null and video_key like 'file:' || owner_id::text || ':%')),
  constraint video_observations_done check ((status = 'ok') = (observations is not null and observed_at is not null))
);
create index if not exists video_observations_owner_idx on public.video_observations (owner_id) where owner_id is not null;
create index if not exists video_observations_claimed_idx on public.video_observations (claimed_at desc);

-- The server's alone: no signed-in or signed-out session reads or writes a row.
alter table public.video_observations enable row level security;
revoke all on public.video_observations from public, anon, authenticated;
grant select, insert, update, delete on public.video_observations to service_role;

-- A customer's file that is no longer in any of their editing profiles takes
-- what was seen in it with it. (A public post's row stays: it is nobody's.)
create or replace function public.socia_video_observations_orphan()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.fingerprint is not null
     and not exists (select 1 from public.editing_dna_videos v where v.user_id = old.user_id and v.fingerprint = old.fingerprint and v.id <> old.id) then
    delete from public.video_observations where video_key = 'file:' || old.user_id::text || ':' || old.fingerprint;
  end if;
  return old;
end;
$$;
revoke execute on function public.socia_video_observations_orphan() from public, anon, authenticated;

do $blk$
begin
  if to_regclass('public.editing_dna_videos') is not null then
    drop trigger if exists dna_z_observations on public.editing_dna_videos;
    create trigger dna_z_observations after delete on public.editing_dna_videos
      for each row execute function public.socia_video_observations_orphan();
  end if;
end $blk$;
