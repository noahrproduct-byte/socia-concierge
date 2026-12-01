-- Editing knowledge, OPTIONAL and LATER: test preferences for ONE test brand.
-- Guide: docs/editing-knowledge/PRODUCTION-ROLLOUT.md ("Later, optional: test
-- preferences").
--
-- DO NOT RUN until Noah has confirmed which account and brand to test with,
-- and that they may be used. It is not part of the rollout. It turns nothing
-- on: EDITING_KNOWLEDGE and the account list (editing-knowledge-rollout.sql)
-- decide whether the editor reads these at all.
--
-- What it does: stores a small set of Personal Editing DNA preferences for one
-- brand, marked as test data (is_synthetic = true, and the source below), so
-- an end-to-end test can show that two contrasting brands get different
-- editing decisions in substance (pacing, the place of speech, the sound
-- balance, the joins), not only a different look. Every property used is one
-- the capability map (lib/editingKnowledge/capabilities.ts) marks fully
-- supported, and every value is one the store accepts (a test checks both).
--
-- Two sets, pick ONE per brand:
--   SET A  a founder-led storytelling brand: talking-head videos and software
--          demonstrations. Speech carries the video.
--   SET B  a restaurant brand: food preparation and cinematic product content.
--          The picture and the music carry the video.
--
-- How to use one set:
--   1. Copy only that set's statement (from "SET A, store" to the line before
--      "SET A, remove", say) into a new query.
--   2. Replace BOTH placeholders: OWNER-ID with the brand owner's account id
--      (auth.users id) and BRAND-ID with the brand's workspace id. Left as
--      they are, the statement stops with an error and stores nothing.
--   3. Run. The result lists the rows stored. A brand id that its owner does
--      not own stores nothing (zero rows).
-- Safe to run again: a preference of the set already stored for that brand is
-- not stored twice. It only ever inserts rows for that one brand; it changes
-- no other row.
--
-- To remove the set again: the matching "remove" statement, with the same two
-- ids. It deletes only this file's rows for that brand (is_synthetic and this
-- file's source), nothing else. Each removal is recorded in
-- editing_knowledge_history, like every change.
--
-- Note for a later rollback: once a set has been stored, the rollback
-- refuses (it never deletes a brand's data), and
-- removing them does not make the rollback run:
-- the store and the removal each leave rows in editing_knowledge_history
-- about that brand, and the rollback refuses on those too. So run a set only
-- once a rollback of the pack is no longer wanted, or ask Noah first; do not
-- delete the history to make the rollback run.

-- Run as a whole, the file stops here and changes nothing: copy one set only.
do $$ begin
  raise exception 'Copy one set''s statement only (see the top of the file). Nothing was stored.';
end $$;

-- ---------------------------------------------------------------------------
-- SET A, store: founder-led storytelling, talking head and software demos
-- ---------------------------------------------------------------------------
with brand as (
  select w.id as workspace_id, w.owner_id as user_id
  from public.workspaces w
  where w.id = 'BRAND-ID'::uuid and w.owner_id = 'OWNER-ID'::uuid
),
prefs(category, name, value) as (values
  ('pacing', 'TEST A: shots held long enough to finish a thought',
    '{"pacing": {"avgShotSec": {"min": 2.5, "max": 6}, "openingShotSec": {"min": 1.5, "max": 3}}}'::jsonb),
  ('transitions', 'TEST A: hard cuts between thoughts, almost no effects',
    '{"transitions": {"preferred": ["cut"], "frequency": "minimal"}}'::jsonb),
  ('audio', 'TEST A: music far under the voice',
    '{"audio": {"musicVolume": 0.12}}'::jsonb),
  ('captions', 'TEST A: captions on the speech, mid frame, no box',
    '{"captions": {"style": "classic", "placement": {"slot": "middle"}, "background": {"kind": "none"}}}'::jsonb),
  ('typography', 'TEST A: demo labels at the top, clear of the captions',
    '{"typography": {"slot": "top", "background": {"kind": "none"}}}'::jsonb)
)
insert into public.editing_preferences (user_id, workspace_id, category, name, value, formats, platforms, kind, source, confidence, confirmed_at, is_synthetic, change_reason)
select b.user_id, b.workspace_id, p.category, p.name, p.value, array['talking_head', 'product_demo']::text[], '{}'::text[],
  'explicit', 'TEST preference set by hand for end-to-end testing (supabase/editing-knowledge-test-preferences.sql)', 'confirmed', now(), true,
  'Test preference for end-to-end testing, set by hand'
from brand b cross join prefs p
where not exists (
  select 1 from public.editing_preferences e
  where e.workspace_id = b.workspace_id and e.user_id = b.user_id and e.name = p.name and e.is_synthetic
    and e.source = 'TEST preference set by hand for end-to-end testing (supabase/editing-knowledge-test-preferences.sql)')
returning id, workspace_id, category, name;

-- ---------------------------------------------------------------------------
-- SET A, remove (same two ids)
-- ---------------------------------------------------------------------------
delete from public.editing_preferences
where workspace_id = 'BRAND-ID'::uuid and user_id = 'OWNER-ID'::uuid and is_synthetic
  and source = 'TEST preference set by hand for end-to-end testing (supabase/editing-knowledge-test-preferences.sql)'
  and name like 'TEST A: %'
returning id, category, name;

-- ---------------------------------------------------------------------------
-- SET B, store: restaurant, food preparation and cinematic product content
-- ---------------------------------------------------------------------------
with brand as (
  select w.id as workspace_id, w.owner_id as user_id
  from public.workspaces w
  where w.id = 'BRAND-ID'::uuid and w.owner_id = 'OWNER-ID'::uuid
),
prefs(category, name, value) as (values
  ('pacing', 'TEST B: quick cuts through the preparation',
    '{"pacing": {"avgShotSec": {"min": 0.8, "max": 1.6}, "openingShotSec": {"min": 0.8, "max": 1.5}, "cutsPerMin": {"min": 35, "max": 70}}}'::jsonb),
  ('transitions', 'TEST B: cuts, with a push in on the finished dish',
    '{"transitions": {"preferred": ["cut", "pushin"], "frequency": "moderate"}}'::jsonb),
  ('audio', 'TEST B: the music carries the video',
    '{"audio": {"musicVolume": 0.7}}'::jsonb),
  ('typography', 'TEST B: one serif line low in the frame, no box',
    '{"typography": {"font": {"category": "serif", "match": "unknown", "supportedFontId": "playfair"}, "slot": "bottom", "background": {"kind": "none"}}}'::jsonb)
)
insert into public.editing_preferences (user_id, workspace_id, category, name, value, formats, platforms, kind, source, confidence, confirmed_at, is_synthetic, change_reason)
select b.user_id, b.workspace_id, p.category, p.name, p.value, array['restaurant', 'cinematic']::text[], '{}'::text[],
  'explicit', 'TEST preference set by hand for end-to-end testing (supabase/editing-knowledge-test-preferences.sql)', 'confirmed', now(), true,
  'Test preference for end-to-end testing, set by hand'
from brand b cross join prefs p
where not exists (
  select 1 from public.editing_preferences e
  where e.workspace_id = b.workspace_id and e.user_id = b.user_id and e.name = p.name and e.is_synthetic
    and e.source = 'TEST preference set by hand for end-to-end testing (supabase/editing-knowledge-test-preferences.sql)')
returning id, workspace_id, category, name;

-- ---------------------------------------------------------------------------
-- SET B, remove (same two ids)
-- ---------------------------------------------------------------------------
delete from public.editing_preferences
where workspace_id = 'BRAND-ID'::uuid and user_id = 'OWNER-ID'::uuid and is_synthetic
  and source = 'TEST preference set by hand for end-to-end testing (supabase/editing-knowledge-test-preferences.sql)'
  and name like 'TEST B: %'
returning id, category, name;
