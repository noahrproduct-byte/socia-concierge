# Reel research report, 2026-12-13

PR: see the pull request for branch `reel-research-1213` (link in the session's final message).

## The numbers

| | |
| --- | --- |
| Research time | 16:21 to 17:19 CST browsing and inspecting (58 min), then synthesis to about 17:25: about 1 h 5 min in all. The two-hour budget was not used up: the count target was reached and the extra time went into fine-step deep dives |
| Unique Reels watched | 94 (94 distinct URLs in `reels.jsonl`) |
| Motion inspected | 92 fully, 1 partly (51: frames went stale after 11.6 s), 1 opening only (70: two passes disagreed after 3 s) |
| Audio heard | 0. Web Audio on the playing element read zero amplitude, so every sound and music field says "not observed" |
| Frames read | about 1,850 (18 per Reel on contact sheets, plus extra sheets and eight fine-step deep dives) |
| Pixel cut scans | 62 of 94 (scans fail on constant-motion POV footage; those are marked) |
| Sources | Reels feed (15), Explore (1) and 26 niche searches: restaurant, real estate tour, mini documentary, product demo ad, coffee shop, founder story, podcast clip, motion graphics, fitness tips, car detailing, cinematic travel, easy recipe, UGC skincare ad, SaaS demo, comedy skit, wedding videographer, packing orders, dentist, skincare routine, barber, tech unboxing, day in the life, clothing drop, bakery, boutique hotel |
| Engagement visible | likes on 62 of 94; 27 at 100K or more; 6 at 1M or more |
| New techniques | 10 of the 26 proposals are NEW against the seed (2, 4, 5, 12, 19, 20, 21, 23, 25, 26); 10 extend a seed entry, 4 confirm one and 2 suggest narrowing one. A table of measured timings is new for every move it lists |
| Research cost | $0. No paid API calls; viewing only in the signed-in browser pane (no likes, follows or comments) |

## Files

- `reels.jsonl`: one record per Reel (URL, account, frames, cut scan, hook, captions, transitions, layout, motion,
  story, ending, and decisions with when, why, effect, who benefits, when to avoid and how SOCIA could reproduce it).
- `patterns.md`: 38 running patterns with checkpoints every 10 Reels.
- `deep-dives.md`: fine-step timing (0.1 and 0.25 s) on Reels 7, 10, 41, 42, 57, 74, 81 and 94.
- `proposals.md`: 26 technique proposals in the Phase 4 shape, each marked against the seed, plus the capability
  comparison and a timing table for the renderer.

## What was observed and what was guessed

Observed: everything in the frames (text, its size and place, layout, cuts, entrances, story order). Guessed, and
labelled as such: every reason a Reel performed. Likes are a small, search-ranked sample with no reach, watch time or
follower counts, so any link between a technique and performance is an association at best. Track names shown on
posts are recorded as visual evidence of the song chosen; none was heard.

## The most valuable insights

1. **Faces are kept clear by layout, not by detection.** Professionals reserve a text band the subject never enters:
   headroom above the head, a seam between a graphic panel and the face, a page around a framed video, or the lap of a
   seated wide. SOCIA detects heads and picks a fixed band; it has no layout that creates the band.
2. **Frame-in-frame beats cropping.** A shot shrunk into a window on a page (10, 41), a player mock-up (74), or a
   landscape film on a cinema screen (81, 4.5M likes) all show footage whole inside a designed 9:16 scene. Bare
   landscape posts did poorly in this sample (135 to 430 likes). The seed's "no borders" rule should allow designed
   frames.
3. **Zero text is a real, frequent choice.** 16 of 94 carried no text; 8 of the 13 with a visible count are above 70K
   (coffee routines, ASMR unboxing, packing orders, travel). SOCIA always writes a hook line.
4. **Process content keeps its takes.** 68 holds about 60 s without a cut (611K likes); 83 has 3 cuts in 150 s (371K).
   SOCIA trims pauses and paces scenes at 2.5 to 4 s.
5. **Caption rate follows the talk.** Measured: a fast conversation runs one word at a time at about 4 words a second
   and clears in pauses (57, 1.4M likes); a teaching clip holds 2 or 3 words for 0.75 to 1.5 s with one red keyword
   (10). Speaker colours (57) and a typeface per keyword (42) appear on two of the strongest talking Reels.
6. **Local businesses go furthest with an in-joke about their own job, edited plainly.** A dentist on a dental stool on
   the highway (90, 3.1M likes), a cafe's counter skit (92, 1.2M), a premise line held for the whole video. The idea
   carries it; the edit is a held caption and hard cuts.
7. **Hooks state a result or a number first.** Plated result first (64, 231K), a nutrition block (66, 930K), a money
   result (58), the runtime promise '6 hour deep clean in 1:51' (60, new).
8. **Pacing is a curve.** Cuts tighten at the end (69), arrive only at the payoff (68), or burst then hold (80). SOCIA's
   scenes are evenly paced.
9. **Faceless, fully animated explainers did worse than face-led ones with graphics beside the face** (0.8K to 2.5K
   likes against 16K to 37K in the first set). Graphic density in the animated pieces is far above SOCIA's caps, but
   this sample does not argue for copying it everywhere.

## Best sound patterns

Nothing about sound was heard or measured, so there are no sound findings. What the frames show:

- Track labels on high performers: licensed pop and hip-hop on viral real estate tours (24, 28, 29), jazz on a hotel
  evening (93, 175K), soft indie on a train-car hotel (94) and a wedding (81, 'Dark Paradise', 4.5M). Labels only.
- Fixed cut grids (28: every 1.0 to 1.3 s; 88: exactly 1.32 s apart) are consistent with cutting to a beat; not
  confirmed.
- Several high performers call themselves ASMR (67, 68, 83): the sound is presumably the point, which this study could
  not check.
- Recommendation: run a separate audio study on footage SOCIA may legally analyse (its own customers' uploads or
  licensed references), with real loudness and onset measurement.

## Best animation patterns (measured)

| Move | Figure | Reel |
| --- | --- | --- |
| Card shrink onto a page | about 0.4 s, ease-out, to 55 to 60% with rounded corners | 41 |
| Scene push | about 0.2 s | 41 |
| Stamp landing | 130% to 100% in 0.1 to 0.2 s, then 0.3 to 0.4 s of shake and particles, then a 0.5 s hold | 7 |
| Scramble title | 0.4 s to resolve, italic serif keyword 0.3 s later | 42 |
| Word swap in a pill | 0.1 s empty, resize, new word; holds from 0.9 s down to 0.4 s | 74 |
| Pictogram build | a part every 0.25 to 0.5 s | 10 |
| Word exit | a 0.2 s blur, not a fade | 41 |

Also observed: graphics act out the exact noun (a swarm for 'millions', a car pictogram on 'his car'); a persistent
progress layer on explainers (1, 2, 10, 16, 34, 74); depth and UI puns (title behind the house, a call banner).

## Best storytelling patterns

- Result or number first, then the making (64, 66, 58, 60).
- Behind the scenes first, then the result, with a stutter switch that previews the result for 0.2 s (81).
- The clock as the spine: one time stamp per shot (69) or shots in evening order with no text (93).
- A premise line that stays; the punchline is acted, never written (78, 79, 88, 90).
- A cold open mid-action for long skits (77, 8.2M likes).
- Feature tours by hand, one feature a second (87, 104K).
- An acted metaphor for the problem in frame 0 (73: hands pushing products from every side).

## SOCIA's gaps

| SOCIA today | Techniques (numbers from `proposals.md`) |
| --- | --- |
| Executes | number cards (13), stamp (16), insert cuts (22), caption size (24) |
| Knows but executes poorly | face-safe bands by detection only (1), caption rate and pauses (6), even pacing (10), picture caps of 4 (15) |
| Needs better creative decisions | no-text choice (8), keep the take (9), clock order (11), runtime promise (12), labels by content type (14), held premise (17), BTS then result (18), hook variants (20), walk-in openings (21), set dressing (23), stutter switch (26) |
| Needs renderer work | persistent progress layer (2), frame-in-frame (3), split layouts (4), picture-in-picture (5), a reserved picture zone (15) |
| Needs new audio or animation capability | speaker separation for caption colours (7), particles (16), word swap (19), text scramble (25) |

## Recommendations, ranked by expected impact

The ranking is judgement, based on how many niches each touches and how much it would cost. It is not measured.

1. **Creative decisions that need no renderer work**: a "no text" choice and a "keep the take" mode for process and
   ASMR footage, a held premise caption for skits, clock ordering for day-in-the-life, BTS-then-result for service
   businesses, and the runtime promise hook only when the customer gives the real duration. These touch the most
   niches in this sample (food, retail, services, events) and are decisions for the story-first editor, not new
   drawing.
2. **One frame-in-frame layout** (shot shrunk into a window on a page, with the text and pictures on the page). A
   single renderer feature that makes face-safe text certain, shows landscape footage whole and gives pictures a zone.
3. **Caption rate by format**: one word at a time for fast talk, short held pages for teaching, captions cleared in
   pauses. Speaker colours after that, which need speaker separation.
4. **Variable scene lengths**: a pacing curve (burst then hold, tighten into the payoff) instead of even 2.5 to 4 s
   scenes. The seed already holds the rules.
5. **A persistent progress layer** for explainers with named parts.
6. **A higher picture cap only inside a reserved zone** (seated wide, page layout), tested against the current cap
   before release, because the faceless dense pieces did worse in this sample.
7. **Animation details**: check SOCIA's stamp against the measured timing; add word swap and scramble; particles last.
8. **An audio study**, because sound is the largest blind spot of this one.

## Notes for the lead session

- The seed files and `lib/studioClips/visualsModel.ts` were not touched; only this folder is committed.
- `docs/log.md` was not updated, because only the research folder may be committed. The lead session may want to add
  an entry.
- Noah to decide: whether proposals 3 (designed frames) and 14 (labels by content type) should narrow the seed rules
  "Vertical 9:16, sharp, no borders" and "At most two text moments in a food or process video".
