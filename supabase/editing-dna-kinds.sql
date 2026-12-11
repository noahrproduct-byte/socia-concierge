-- ============================================================================
-- SOCIA: Personal Editing DNA, a preference for one kind of video
-- (Phase 3, slice "kinds", step 1B)
-- ============================================================================
-- What it changes: one check on editing_preferences, and nothing else. Today
-- editing_preferences_formats_check (editing-knowledge.sql) lets a
-- preference's formats hold only the ten fixed content formats. After this
-- file it lets them hold those, OR exactly one entry "kind:<key>" for one of
-- the brand's own kinds of video: never two kinds, never a kind beside a fixed
-- format, never "kind:" alone, and a key of at most 160 characters (165 with
-- the prefix). The code checks the key more strictly before it writes
-- (lib/editingKnowledge/types.ts, lib/editingKnowledge/kindScope.ts).
--
-- The check is written inline on purpose: an owner inserts preferences with
-- their own session, so a check function with its execute right taken away
-- would refuse their inserts.
--
-- It touches no row. Every row that exists passes the new check, because
-- every row passes the old one and the new check accepts everything the old
-- one did (its first half is the old check, unchanged). The constraint keeps
-- its name, so editing-knowledge-precheck.sql and editing-knowledge-postcheck.sql
-- still find it, and re-running editing-knowledge.sql afterwards leaves it as
-- this file made it (that file adds the check only where none of that name
-- exists).
--
-- With EDITING_DNA_KINDS off nothing in the product writes a kind entry and
-- no cut names a kind, so running it changes no video by itself. Code older than the change that brought this
-- file reads a kind entry as a format no request names: it decides no style
-- on any cut, but a kind-scoped "no" would be told to the editing model as
-- "avoid, if the video is for kind:<key>" on a cut that names no format. So
-- go back to such code only while no kind entry exists.
--
-- DO NOT RUN YET. Until this runs, the check below is the only thing that
-- stops an owner's own session from writing a kind entry straight to the
-- table (the table's rules let an owner write their own rows). Run it, and set
-- EDITING_DNA_KINDS=1, only when everything under "Before the owner runs the
-- file and sets the switch" in docs/editing-knowledge/PERSONAL-DNA.md
-- ("Patterns by kind of video") is true: steps 2 and 3 merged and reviewed,
-- the privacy additions for Personal Editing DNA naming that a kind's name is
-- stored on preferences, their history and the cut, and the owner's decision.
--
-- Run AFTER editing-knowledge.sql. Only the owner runs it: Dashboard -> SQL
-- Editor -> New query -> paste -> Run. Safe to re-run: it drops the check and
-- adds it again, in one transaction (the table is locked for the moment the
-- existing rows are checked).

begin;

alter table public.editing_preferences drop constraint if exists editing_preferences_formats_check;
alter table public.editing_preferences add constraint editing_preferences_formats_check check (
  formats <@ array['talking_head', 'cinematic', 'educational', 'product_demo', 'restaurant', 'behind_the_scenes', 'pov', 'ugc', 'documentary', 'promotional']::text[]
  or (
    cardinality(formats) = 1
    and formats[array_lower(formats, 1)] like 'kind:_%'
    and char_length(formats[array_lower(formats, 1)]) <= 165
  )
);

commit;
