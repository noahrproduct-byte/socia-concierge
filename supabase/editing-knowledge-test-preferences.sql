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
-- editing decisions in substance (the sound balance, the joins, and pacing
-- where a set states one), not only a different look. Every property used is one
-- the capability map (lib/editingKnowledge/capabilities.ts) marks fully
-- supported, and every value is one the store accepts (a test checks both).
--
-- Two sets, pick ONE per brand. They follow Noah's descriptions of his two
-- proposed test brands (2026-12-01). These are proposed test brands, not
-- authorization to modify their production data. The ids stay placeholders;
-- which account and brand, and whether they may be used, is Noah's to confirm.
--
--   SET A  proposed for SOCIA: "Founder-led storytelling. Talking-head hooks.
--          Laptop timelapses. Voiceover-driven content. Software screen
--          recordings. Motion graphics." Speech carries the video.
--   SET B  proposed for Salvo's Pizza: "Restaurant marketing. Food preparation.
--          Cinematic product footage. Restaurant storytelling." The picture and
--          the music carry the video.
--
-- What a stored preference can express today, and what it cannot. A stored
-- preference is a brand's standing style: shot lengths, joins, the music's
-- level, where captions and lines sit, the font, the boxes. Most of Noah's
-- points are about the footage and the editing decisions for each video, which
-- come from the clips, the person's words and SOCIA's guidance, not from stored
-- style:
--   SET A
--     Founder-led storytelling   partly: shots held long enough to finish a
--                                thought (pacing). The story itself, which
--                                sentences and in what order, is a decision per
--                                video, not stored style.
--     Talking-head hooks         partly: how long the opening shot holds
--                                (pacing.openingShotSec). Which line opens is a
--                                decision per video.
--     Laptop timelapses          no: footage, and a speed-up (speed_change) is
--                                only partly supported by the editor, so it is
--                                not stored here.
--     Voiceover-driven content   yes: the music far under the voice
--                                (audio.musicVolume), captions on the speech.
--     Software screen recordings partly: labels at the top, clear of the
--                                captions (typography.slot). The recordings are
--                                footage.
--     Motion graphics            no: the editor has no style property for
--                                graphics; graphic scenes come from its graphics
--                                setting, not from a preference.
--   SET B
--     Restaurant marketing       no: a business objective, given with the
--                                request, not stored style.
--     Food preparation           no: food preparation is what the footage
--                                shows, which a stored preference cannot
--                                express. This set stores no pacing: Noah's
--                                description names none, and a pacing value
--                                here would be the set's own choice, not one
--                                of his points. Shot lengths are decided per
--                                video.
--     Cinematic product footage  partly: a push in on the finished dish
--                                (transitions), one serif line low in the frame
--                                (typography), the music carrying the video
--                                (audio). The footage itself is the brand's.
--     Restaurant storytelling    no: which shots tell the story, in what order,
--                                is a decision per video.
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
-- SET A, store: proposed for SOCIA (founder-led, talking head, voiceover,
-- screen recordings)
-- ---------------------------------------------------------------------------
with brand as (
  select w.id as workspace_id, w.owner_id as user_id
  from public.workspaces w
  where w.id = 'BRAND-ID'::uuid and w.owner_id = 'OWNER-ID'::uuid
),
prefs(category, name, value) as (values
  ('pacing', 'TEST A: shots held long enough to finish a thought, a short talking-head hook',
    '{"pacing": {"avgShotSec": {"min": 2.5, "max": 6}, "openingShotSec": {"min": 1.5, "max": 3}}}'::jsonb),
  ('transitions', 'TEST A: hard cuts between thoughts, almost no effects',
    '{"transitions": {"preferred": ["cut"], "frequency": "minimal"}}'::jsonb),
  ('audio', 'TEST A: music far under the voice and the voiceover',
    '{"audio": {"musicVolume": 0.12}}'::jsonb),
  ('captions', 'TEST A: captions on the speech, mid frame, no box',
    '{"captions": {"style": "classic", "placement": {"slot": "middle"}, "background": {"kind": "none"}}}'::jsonb),
  ('typography', 'TEST A: screen recording labels at the top, clear of the captions',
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
-- SET B, store: proposed for Salvo's Pizza (cinematic product footage; no
-- pacing, see the top of the file)
-- ---------------------------------------------------------------------------
with brand as (
  select w.id as workspace_id, w.owner_id as user_id
  from public.workspaces w
  where w.id = 'BRAND-ID'::uuid and w.owner_id = 'OWNER-ID'::uuid
),
prefs(category, name, value) as (values
  ('transitions', 'TEST B: cuts, with a cinematic push in on the finished dish',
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
