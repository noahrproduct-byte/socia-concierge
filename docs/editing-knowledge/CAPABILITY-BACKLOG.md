# Capability backlog (generated)

<!-- Generated from lib/editingKnowledge/capabilityBacklogDoc.ts. Do not edit by hand: UPDATE_BACKLOG_DOC=1 npx vitest run lib/editingKnowledge/capabilityBacklogDoc.test.ts -->

What SOCIA's editor cannot do yet, from the capability map (`lib/editingKnowledge/capabilities.ts`, every capability with status `none`), and which techniques in the library wait on each. A technique's support level is derived from the map (`deriveSupport`): a technique that needs a missing capability is `not_supported` and is never promised to a cut. The plan for building these, with the owner's ten, is `EDITOR-CAPABILITY-BACKLOG.md`; this file is the list the code reads, kept in sync by a test.

## Techniques by support level

| | fully executable | partially executable | guidance only | not supported | total |
| --- | --- | --- | --- | --- | --- |
| SOCIA's own seed entries | 53 | 7 | 0 | 3 | 63 |
| Phase 4 research entries (staged) | 50 | 26 | 43 | 88 | 207 |
| Held back (seed/heldBack.ts) | 7 | 4 | 1 | 0 | 12 |
| All | 110 | 37 | 44 | 91 | 282 |

## Missing capabilities (55; 48 with a technique waiting)

Most needed first. A capability no technique lists yet is named too, with none waiting.

| Capability | What it would do | Techniques waiting |
| --- | --- | --- |
| `frame_measure` | Measures read from each shot's frames: where the subject and faces are and how big, camera motion and shake, scopes (luma range, clipping, chroma), flashes, and the drift of picture and sound in the export. | 13: `av-sync-on-the-file`, `cut-on-the-thought`, `eye-trace-continuity`, `eyes-on-the-upper-third`, `flash-rate-limit`, `neutral-white-balance-first`, `set-exposure-and-levels-by-scope`, `skin-on-the-skin-line`, `steer-attention-with-direction`, `trim-the-shaky-parts-first`, `uncluttered-frame-for-the-point`, `vertical-composition-for-the-feed`, `visible-or-invisible-cut` |
| `footage_labels` | Labels read from the footage: which clip shows the problem, the result, the reaction, the reveal, the turn of a story, the end state, a face and its feeling. A cut can carry each shot's purpose in SOCIA's plan (hook, context, development, payoff, close), and nothing finds the rest. | 8: `emotional-face-hook`, `one-turn-anecdote`, `problem-solution-shape`, `reaction-shot-carries-the-feeling`, `result-first-transformation-hook`, `shot-before-a-face-sets-the-reading`, `story-hook`, `transformation-shape` |
| `shot_tags` | A shot size, a camera angle, the direction of movement and where people look, for each clip. | 7: `camera-angle-carries-meaning`, `hold-wide-shots-longer`, `keep-screen-direction`, `lead-room-follows-the-gaze`, `match-eyelines-and-looks`, `shot-size-matches-purpose`, `shot-size-variety-in-sequence` |
| `text_motion_timing` | An ease and a duration for each text or graphic move, entrance and exit set apart. | 4: `duration-scales-with-distance-and-size`, `ease-never-linear`, `entrance-decelerates-exit-accelerates`, `exits-shorter-than-entrances` |
| `track_metadata` | Facts about a music track: its source library and licence, whether it has vocals and where, its mood and energy, its song parts and bars, and tempo changes. | 4: `music-chosen-by-mood-then-tempo`, `music-energy-follows-song-parts`, `music-no-lyrics-under-speech`, `music-rights-by-platform` |
| `caption_word_edit` | Correct or change the words of a caption. | 3: `check-auto-captions-for-meaning-flips`, `edit-captions-by-deletion-not-rewording`, `non-speech-sound-and-speakers` |
| `clip_log` | A record per clip of what it is for, its usable stretch, its problems and why it was rejected, and its original file name and source. | 3: `log-before-cutting`, `organise-b-roll-against-the-script`, `unique-clip-identity` |
| `product_detect` | Finding the product or the brand in the footage, so its appearances can be placed, counted and timed. | 3: `brand-presence-early-but-capped`, `product-demo-in-use`, `show-product-more-than-once` |
| `room_tone_bed` | A bed of room tone or ambience, taken from the clips, laid under speech joins or a run of shots. | 3: `ambience-keeps-the-place`, `dialogue-room-tone-under-joins`, `silence-at-the-feeling` |
| `event_boundaries` | Where each action in the footage starts and ends. | 2: `break-at-event-boundaries`, `show-cause-before-effect` |
| `export_spec_check` | The export's container, codec, frame rate and colour tags recorded and checked against each platform's spec. | 2: `check-export-spec-against-platform`, `keep-delivery-in-range` |
| `hdr_tone_map` | Detecting a clip's colour space (HDR, log, wide gamut) and converting it for SDR delivery. | 2: `hdr-iphone-footage-deliberate-conversion`, `technical-transform-before-creative-look` |
| `j_cut` | A J cut: the next shot's sound starting before its picture. | 2: `audio-led-opening`, `j-cut-leads-the-next-shot` |
| `manual_color_correction` | White balance (temperature and tint), hue and saturation set per shot, and an adjustment for skin only. | 2: `neutral-white-balance-first`, `skin-on-the-skin-line` |
| `music_trim_to_grid` | Cutting a music track at bar or song-part lines, closing the gap and crossfading, to fit it to the video. | 2: `music-ends-on-its-own-ending`, `music-trimmed-at-bar-boundaries` |
| `platform_safe_zone` | A safe zone for each platform and use: a table exists (lib/safeZones.ts: the editor's zone for organic posts, Meta's official bottom 35% for Meta ads), but no cut is given a destination yet, so every cut uses the editor's zone. | 2: `one-master-checks-per-platform`, `safe-zone-by-platform-ui` |
| `reference_template` | A structure template read from a reference that the editor can fill with the brand's own footage. | 2: `keep-adapt-replace-table`, `trend-as-template-not-copy` |
| `rights_record` | The source, licence and consent of each clip, kept with it. | 2: `footage-rights-check`, `stock-footage-blends-and-is-cleared` |
| `short_shot` | A shot shorter than 0.8 s (a burst of 0.2 to 0.5 s cuts). | 2: `burst-then-hold`, `edit-rate-raises-arousal` |
| `shot_color_match` | Matching one shot's colour to a chosen reference shot. | 2: `match-shots-to-a-home-base`, `stock-footage-blends-and-is-cleared` |
| `text_follows_shot` | A text line anchored to its shot or word, so it moves when the shot is moved, trimmed or removed. | 2: `anchor-overlays-to-their-shot`, `change-one-element` |
| `watermark_detect` | Detecting another app's watermark or reused footage in a clip. | 2: `downrank-and-exclusion-map`, `no-foreign-watermark-and-originality` |
| `account_type` | The account type (business, creator, personal) on each platform, so a track or a feature can be checked against it. | 1: `music-rights-by-platform` |
| `beat_grid_unit` | The unit cuts snap to: every beat, every bar or every phrase. | 1: `calm-pace-cuts-on-bars` |
| `breath_handling` | Finding breaths in the speech and lowering one piece of a clip's sound. | 1: `breaths-reduced-not-removed` |
| `caption_page_placement` | A place for one caption page (the captions have one position for the whole track). | 1: `captions-never-block-faces-or-featured-text` |
| `caption_sound_labels` | Sound cues and speaker labels in the captions. | 1: `non-speech-sound-and-speakers` |
| `cover_frame` | Choosing and exporting a cover frame for the post. | 1: `first-frame-and-cover` |
| `cursor_highlight` | A cursor highlight and a pan to a region of a screen recording. | 1: `screen-recording-clean-then-guide` |
| `duplicate_detect` | Finding exact and near-duplicate clips in an upload. | 1: `duplicate-moments-play-once` |
| `graphic_overlay` | A graphic overlay placed by hand (an arrow, a shape, a highlight) on a moment of the picture. | 1: `callout-or-zoom-to-explain` |
| `loop_crossfade` | A loop: the last sound and picture running into the first at the loop point. | 1: `loop-or-clean-end` |
| `loudness_normalise` | Measuring the finished sound's loudness (LUFS) and true peak, and normalising it to a chosen target. | 1: `loudness-for-phones-and-platforms` |
| `mix_priority` | An order of priority over every sound in the mix (voice, action, music, effects), beyond the music's level, its ducking and the action's sound. | 1: `mix-priority-one-lead-sound` |
| `model_broll_slot` | A B-roll field the editing model can set, so a cutaway is placed on a chosen word. | 1: `organise-b-roll-against-the-script` |
| `motion_tier` | A motion tier (quiet or expressive) for each element. | 1: `quiet-or-expressive-motion-tier` |
| `music_ending` | Finding a track's own ending (its final hit or chord) and placing it at the video's end, or building a sting. | 1: `music-ends-on-its-own-ending` |
| `music_level_at_time` | The music's level set at a chosen moment of the cut (a dip or a stop), beyond one level and ducking under speech. | 1: `silence-at-the-feeling` |
| `native_stickers` | A platform's in-app elements (polls, question stickers, effects). | 1: `platform-native-elements` |
| `per_join_fade` | A fade or crossfade length that can be set for one join in the sound (the renderer's are fixed: 2 frames at a hard cut, the overlap at a soft transition). | 1: `dialogue-edit-points-crossfaded` |
| `platform_sound_feed` | The sounds trending on each platform, with whether an account may use them. | 1: `music-rights-by-platform` |
| `shot_fit` | A fit mode for a shot: the whole picture inside the frame with bars or a fill, instead of a crop. | 1: `fit-with-bars-when-the-crop-loses-the-shot` |
| `sound_effect_placement` | A sound effect placed at a chosen moment on the timeline. The one sound that exists is the graphic scenes' own landing sound (Edl.scenesSound). | 1: `sound-effects-help-or-cheapen` |
| `spoken_ask` | A spoken call to action placed by the editor. | 1: `ask-placement-by-objective` |
| `take_compare` | Comparing takes of one line by their delivery in the picture and the sound (one-take-per-line compares transcripts only). | 1: `pick-the-take-by-delivery` |
| `text_background_per_line` | A background box on one text line while the other lines stay without one. | 1: `per-line-text-box` |
| `text_line_spacing` | Line height and alignment set for a text line; the presets fix both. | 1: `open-leading-and-no-justification` |
| `text_snap_to_beat` | Text starts and punch-ins snapped to the music's beat markers. | 1: `text-lands-on-beat-markers` |
| `as_told` | Setting a cut's speech, opening, structure or call to action from what was found in the brand's own videos: how much of each is speech and how fast it is said, what a video opens with, the roles of its parts in order, and how and when a call to action comes. The editor cuts the footage it is given and has no setting that takes any of these, so none of them changes a cut. | none yet |
| `font_per_line` | A different font on one text line. | none yet |
| `layer_order` | Change which visual layer sits in front (text behind a caption, a logo over text). The one choice that exists is where the graphic scenes go: over the picture, behind the person talking (scenesBehind, the person cut out in the browser) or as a split screen (scenesSplit). Every other layer keeps a fixed order. | none yet |
| `look_as_seen` | Setting a cut's text, framing, treatment or colour from how the brand's own videos look, described in the words a look at their frames uses (bold, large, lower middle, close up, a warm film look). The editor's settings are its own fonts, presets, slots and adjustments, and nothing turns one of these descriptions into them. One exception: where a word of what was seen of the captions names one of the editor's own choices exactly (the box on or off; the top, middle or bottom; key words highlighted or not, in the answer's highlight colour where it holds one), that part can be carried into the caption setting's own place and set by its rule, on the conditions of lib/editingKnowledge/conflicts.ts carriedFrom. | none yet |
| `text_free_position` | Editable x/y coordinates for a text line, so it can sit anywhere on the canvas. | none yet |
| `text_look_per_purpose` | Setting the look of one kind of on-screen text field by field: a font, size, colour, case, background or animation that a brand names for its headlines, its labels, its calls to action or its end card. The editor has no field for any of these. A line's look can only be picked whole from the editor's locked presets (text_preset), and the end card's from its two looks (end_card_style). | none yet |
| `text_scale_rotation` | Resize or rotate one text line. | none yet |
