# Phase 4 research B: music, audio_editing, sound_design, beat_sync, audio_hooks

Researched 2026-12-07. Format: RESEARCH-FORMAT.md. Short-form vertical video for small businesses and creators.

## 0. How to read this file

Source status, stated per source, never implied:
- OPENED = I fetched the page and it says what is recorded.
- SEARCH-ONLY = the page appeared in a search result with a summary; I did not open it (it returned 403/404/empty, or I did not try). Evidence strength is capped at `weak` for these unless a second OPENED source agrees.
- BOOK = a well-known stated principle of a book I did not read in full; marked as such.
Search queries were generic. No `.env*` read. Repo files read via `git show ws-rules:`.

Existing library entries not duplicated: `sound-of-the-action` (audio_hooks), `speech-pauses-tightened` (audio_editing), `cuts-on-the-beat` (beat_sync, held back). Repo candidates being added elsewhere (not repeated; used as `complements`): `music-ducks-under-speech`, `music-levels-by-speech`, `music-starts-on-lift`, `cuts-land-on-musical-moments`, `caption-motion-on-beat`, `voice-first-quiet-b-roll`, `action-sound-leads`, `even-speech-level`.

Capability map names used (lib/editingKnowledge/capabilities.ts): `music_volume` (full: music level, clips' level under it, duck), `action_sound` (full), `beat_sync` (verify), `l_cut` (full: `segments[].voiceTail`), `cut_trim_reorder` (full), `speed_ramp` (verify), `speed_change` (partial), `text_timing` (full). Map has NO entry for: loudness measurement or normalisation, noise reduction, room tone, crossfade length, sound-effect placement, music trimming/looping/arrangement, uploaded voiceover, per-clip EQ, silence/gap control. Those are the capability gaps in section 5.

## 1. Sources register (what each opened source supports)

| # | Source | Publisher | URL | Status | Date shown | Supports |
|---|---|---|---|---|---|---|
| S1 | EBU R128 publication page | EBU Tech | https://tech.ebu.ch/publications/r128 | OPENED | v5.0, Nov 2023 | Programme loudness target -23 LUFS, tolerance +/-0.5 LU (v3.0, 2014). Page names true-peak and loudness-range descriptors without values. Broadcast standard, not a social-platform one |
| S2 | ITU-R BS.1770 | ITU | https://www.itu.int/rec/R-REC-BS.1770 | OPENED | BS.1770-5 (11/2023), page updated 2025-03-14 | The measurement algorithm for programme loudness and true-peak level (the basis of LUFS). Page gives no method detail |
| S3 | Loudness normalization | Spotify for Artists | https://support.spotify.com/us/artists/article/loudness-normalization/ | OPENED | none shown | Spotify normalises to -14 LUFS (ITU 1770); keep true peak below -1 dB TP (-2 if louder than -14). Music streaming, not short video; useful as a documented reference point only |
| S4 | Control video volume on your device (stable volume) | YouTube Help | https://support.google.com/youtube/answer/14106294 | OPENED | none shown | Stable volume on by default, reduces swings between quiet and loud, not available for every video, off for music |
| S5 | Loudness for YouTube | Frame.io Workflow Guide | https://workflow.frame.io/guide/loudness-for-youtube | OPENED | none (c) 2021 | YouTube applies loudness equalisation; the guide says YouTube "tends to shoot for -12 to -14 LUFS" and that YouTube publishes no exact value. Not official |
| S6 | J cut and L cut | Adobe | https://www.adobe.com/creativecloud/video/discover/j-cut-and-l-cut | OPENED | none shown | Definitions; used to smooth cuts, keep the viewer oriented, instead of fades; L cuts for reactions in dialogue; needs footage with its own audio |
| S7 | The Basics of Room Tone in Audio Editing | iZotope Learn | https://www.izotope.com/en/learn/basics-of-room-tone-audio-editing | OPENED | 13 Oct 2021 | Room tone: listeners notice when it disappears; lay it under a replaced line; capture 30 to 60 s per location; no crossfade lengths given |
| S8 | Room tone | Frame.io Workflow Guide | https://workflow.frame.io/guide/roomtone | OPENED | none shown | Dialogue cuts leave gaps where noise pops in and out; room tone fills them; clips under about 10 frames loop audibly; use it to cover breaths and rustles; fade noisy recordings |
| S9 | Podcast dialogue editing in Cubase | Sound on Sound | https://www.soundonsound.com/techniques/podcast-dialogue-editing-cubase | OPENED | none shown | Reduce breaths (about 6 dB in its macro) rather than delete; short fades at edit points reduce clicks; gives no fade length |
| S10 | Walter Murch page (filmsound.org) | filmsound.org | https://filmsound.org/murch/waltermurch.htm | OPENED | none shown | Murch keeps about two and a half conceptual sound lines at once; more and layers cancel; audiences tolerate higher level when they understand the sound. Mirror of Murch's thinking, not Transom Review itself |
| S11 | Auditory Distraction During Reading (Bayesian meta-analysis) | Vasilev, Kirkby, Angele; Perspectives on Psychological Science 13(5), 2018 | https://pmc.ncbi.nlm.nih.gov/articles/PMC6139986 | OPENED (first 100,000 chars) | 2018 | 65 studies; background music small negative effect on reading comprehension (g -0.19); lyrical music worse than instrumental, about as bad as intelligible speech. Task is reading, not watching video: an extrapolation to speech-led video is mine |
| S12 | MultiMeter Level and Loudness controls | Apple (Final Cut Pro) | https://support.apple.com/guide/final-cut-pro-logic-effects/lgex1d0722a3/mac | OPENED | none shown | Loudness meter reads in LUFS (1 LU = 1 dB), with integrated (whole programme) and short-term (last 3 s) readouts; true peak is on the Level meter |
| S13 | How to Use the Commercial Music Library | TikTok Business Help | https://ads.tiktok.com/resources/help/article/how-to-use-the-commercial-music-library | OPENED | updated July 2026 | A business account that taps Add Sound sees only the Commercial Music Library; commercial sounds usable for organic or paid content |
| S14 | Reels best practices | Meta for Creators | https://creators.facebook.com/reels-best-practices-tips-tricks | OPENED | none shown | Tip 8: browse the music library by artist, genre, mood, theme; voiceover or original audio are the alternatives. No audio numbers |
| S15 | Film sound effect techniques | StudioBinder | https://www.studiobinder.com/blog/film-sound-effect-techniques/ | OPENED | none shown | Ambient sound makes a setting feel real; layering builds mood; small precise sounds matter; no guidance on restraint or silence |
| S16 | Music Remix | Adobe Premiere Elements Help | https://helpx.adobe.com/premiere-elements/using/music-remix.html | SEARCH-ONLY | none | Remix re-arranges a music track to a target length; drag remix handles; a Shorter/Longer setting; works better with instrumental tracks. Premiere Elements, not Pro |
| S17 | Automatic audio ducking / Auto Ducking in Premiere Pro | Adobe | https://helpx.adobe.com/premiere-pro/using/video/auto-ducking-video.html | SEARCH-ONLY (page returned 403 to me) | none | Ducking tags clips Dialogue/Music; parameters sensitivity, reduce-by amount, fade time in ms; generated keyframes can be hand-tuned |
| S18 | 5 excellent reasons to choose silence over sound | Frame.io Insider | https://blog.frame.io/2016/10/21/silence-over-sound/ | SEARCH-ONLY | 21 Oct 2016 | Removing sound pushes attention to what remains; contrast gives elements prominence |
| S19 | In the Blink of an Eye (the Rule of Six) | Walter Murch, Silman-James Press, 1995 (2nd ed. 2001) | n/a | BOOK; weights confirmed in several search summaries, book not read | 1995 | Cut criteria ranked: emotion, story, rhythm, eye-trace, plane of screen, space. Rhythm is third, so a cut on the beat is not first priority. Contested by some writers who weight eye-trace higher for fast cuts |
| S20 | Music, tempo and emotion: Juslin and Laukka (2003) and Eerola et al. (2013), as cited by Corrigall and Schellenberg, Hunter et al. | peer-reviewed | https://pmc.ncbi.nlm.nih.gov/articles/PMC3726864 (one of the citing papers) | SEARCH-ONLY, secondary citation | 2003/2013 | Fast tempo cues high arousal, slow tempo low arousal; major mode positive valence; cues are probabilistic |
| S21 | Kantar report on sound on TikTok | TikTok for Business | https://ads.tiktok.com/business/en-US/blog/kantar-report-how-brands-are-making-noise-and-driving-impact-with-sound-on-tiktok | page opened but body empty; only the title confirmed | n/a | NOT usable. Search summary claimed 73% would stop and look at ads with audio; unverified. Not cited by any technique |
| S22 | Instagram Help, music for business accounts | Instagram | https://help.instagram.com/ipad-app/402084904469945 | FAILED (returned only "Help Center") | n/a | NOT usable. Business-account music limits are known to me only from secondary sites; marked unconfirmed below |

Not found at all: any official Instagram, TikTok or YouTube Shorts loudness target in LUFS. Third-party blogs give -14, -16 and "-10 to -12" and disagree; none cites an official document. See `loudness-for-phones-and-platforms`.

## 2. Decisions, by category

### music (decisions)
1. Whether the video needs music at all, or voice, ambience or silence alone.
2. Mood and energy of the track against the message and brand.
3. Tempo, against the cut rate and the speech rate.
4. Lyrics or instrumental, given whether anyone speaks.
5. Which part of the track to use (the opening seconds, a build, a lift) and how it ends.
6. How the track's energy moves across the video (arc) and where it should rise, drop, or stop.
7. Fitting a track to the length of the video: cutting on phrases, looping, fading.
8. Whether the music may be used by this account on this platform (rights; platform sounds against licensed library).
9. Trending or platform sound against a quiet bed or none.

### audio_editing (decisions)
1. Which takes and which words stay; cleaning noise, hum and clicks.
2. Cutting inside pauses; how long each pause is (existing: `speech-pauses-tightened`).
3. Joining dialogue: fade or crossfade at each edit; room tone under the join.
4. Breaths and mouth noise: reduce, keep or remove.
5. Split edits: J cut and L cut, when the voice leads or trails the picture.
6. Evening the level of the voice across shots and clips.
7. Mix priorities: what is the loudest thing at any moment, and what ducks.
8. Final loudness for phones and per platform; peaks.
9. Checking the mix on a phone speaker and with headphones.

### sound_design (decisions)
1. Whether any sound effect is needed or the picture already has its sound.
2. Which kind: the action's own sound, ambience, added effect, or a sweetened version.
3. Where a sound lands against the picture (on the frame, slightly before).
4. How many layers at once.
5. Ambience under cuts so a place stays one place.
6. Silence or a drop-out as a deliberate beat.
7. When a stock effect cheapens the video (whooshes on everything, mismatched sounds).
8. How quiet B-roll or ambience sits under voice.

### beat_sync (decisions)
1. Whether the video should be cut to a beat at all, or to the action or the sentence.
2. Which beat grid: every beat, every bar, or only on marked moments.
3. Which cuts snap and which are left, when a word or action would be broken.
4. When to use irregular timing against the beat on purpose.
5. Whether on-screen text, zooms or captions move on the beat.
6. Tempo changes and half-time feel: syncing to the felt pulse, not the BPM number.
7. Tolerance: how far off a join may be before it reads as an error.

### audio_hooks (decisions)
1. Whether the first second is led by sound, picture, voice or text.
2. Which sound opens: the action's sound, a voice line, an effect, a musical hit, a silence then a hit.
3. Voice first or sound first when the person speaks.
4. How loud the opening is relative to the rest (the first-frames level jump).
5. Whether the opening works with the phone muted (and what carries it then).
6. Where the music enters: from frame 1, after a spoken line, or on a payoff.
7. A sound that returns at the end (a bookend).

## 3. Techniques

Common field conventions: "Evaluation" tags are [software], [audiovisual], [human]. "Support" judged against the capability map. Every technique below is an `id` new to the library.

---

### music

#### T1. `music-mood-tempo-fit`
- name: Music mood and tempo chosen for the message
- category: music; kind: `creative_preference`
- purpose: Make the track's feel agree with what the video is saying.
- rationale: Tempo and mode are among the strongest cues a listener uses to read a track's emotion, so a fast bright track reads energetic and a slow one calm or tender; a mismatch makes a video feel off even when the picture is right.
- use when: choosing or checking a track; a brand voice (warm, premium, playful) is known.
- avoid when: speech carries the video (then choose a bed, see T2); the brand's own sound is fixed.
- required footage/context: the video's intent and brand tone; a track with a known tempo or a human to judge.
- execution: 1 name the feeling the video should leave (energy, calm, warmth, urgency). 2 pick tempo range to match: faster for energetic cuts, slower for calm and premium. 3 prefer major or bright for positive, minor for reflective. 4 audition against the first 5 s and the ending. 5 reject a track whose energy contradicts the picture.
- timing considerations: no numbers given by the source; do not invent BPM bands.
- adjustable parameters: tempo, mode, brightness, density, how prominent the track is.
- varies by brand/audience/objective/platform: premium and wellness brands lean slow and sparse; food and fitness lean up-tempo; sales urgency favours drive; platform trend sounds are a separate decision (T7).
- complements: `music-levels-by-speech`, `music-energy-arc-follows-cut`, `cuts-on-the-beat`. conflicts: `energetic-quick-cuts` when a slow track sits under rapid cuts, because the feels disagree.
- common mistakes: choosing by taste for the editor not the audience; a high-energy track under a calm product; a sad-sounding mode under a happy offer.
- evaluation: tempo known and in the range the style set [software, where the tempo is measured]; the track's feel matches the intended feel [human].
- support: `partially_executable`: SOCIA measures tempo and can set `music_volume`; choosing a track by mood is not in the map (needs a music-selection-by-mood capability).
- sources: S20 (Juslin and Laukka 2003, as cited; Eerola, Friberg, Bresin 2013 as cited): fast tempo cues high-arousal emotion, major mode positive valence; cues are probabilistic. Strength: `moderate` for the cue claim (peer-reviewed, but I saw only secondary citations); `weak` for the editing application, which is practitioner synthesis. I did not find an editing publisher that states a mood-to-tempo rule.

#### T2. `music-no-lyrics-under-speech`
- name: No sung lyrics under speech
- category: music; kind: `established_principle` for the research effect, `creative_preference` for applying it to video
- purpose: Keep the viewer able to follow the spoken words.
- rationale: Sung words compete with spoken words for the same attention; research on reading finds lyrical music about as distracting as intelligible speech and instrumental music not reliably worse than noise.
- use when: someone speaks or a voiceover plays for more than a few seconds; the message is in the words.
- avoid when: no one speaks (a lyrical track can carry a montage); the lyric is the message and is licensed for the use; a single short line over a wordless moment.
- required footage/context: knowledge of where speech is (transcript) and whether the track has vocals.
- execution: 1 flag where speech is present. 2 if the track has vocals, prefer an instrumental version, another track, or place the vocal section only where there is no speech. 3 where vocals must stay, drop music under speech (see `music-ducks-under-speech`).
- timing: none given.
- parameters: vocal on/off per section; instrumental alternative.
- by brand/audience/platform: educational and service videos need clear speech; mood montages with no speech can use lyrics, rights permitting.
- complements: `music-ducks-under-speech`, `music-levels-by-speech`. conflicts: `music-matches-lyrics-to-moment` (not written) where the lyric is the content.
- mistakes: relying on ducking alone with a loud vocal track; using a trending sound with vocals under a talking head without checking.
- evaluation: music has vocals and speech overlaps it [audiovisual: needs the audio; software only if the track is tagged vocal]; speech intelligible on a phone [human].
- support: `guidance_only`: no field says whether a track has vocals (needs vocal detection or track metadata).
- sources: S11 Vasilev, Kirkby, Angele 2018: lyrical music g about -0.35, about as distracting as intelligible speech; instrumental not reliably different from noise. Strength: `moderate`. Caveat: tested on reading, so application to listening to a speaker is an extrapolation.

#### T3. `music-energy-arc-follows-cut`
- name: Music energy that moves with the video
- category: music; kind: `hypothesis`
- purpose: Let the track's intensity rise, hold and release with the video's structure.
- rationale: Editors commonly pick a section of a track whose build and release match the edit's beginning, middle and end, so the lift lands on the reveal rather than before it.
- use when: the video has a build to a payoff (reveal, result, call to action); the track has sections.
- avoid when: a flat bed under a talking head; very short videos (under about 10 s) where there is no room for an arc (my judgement, not a sourced number).
- required: track structure (intro, build, drop, outro) known or measured.
- execution: 1 mark the video's payoff time. 2 find a track section whose lift is just before it. 3 start the track so the lift falls on the payoff. 4 end the track with its natural end or a fade, not mid-phrase.
- timing: none sourced. adjustable: start offset, section choice, fade length.
- by platform/brand: reveal-style videos and transformations benefit most; calm brands may prefer a steady bed.
- complements: `music-starts-on-lift`, `music-edited-to-length-on-phrases`, `end-on-the-payoff`. conflicts: `music-ducks-under-speech` when the lift lands on a spoken line (the duck wins, move the lift).
- mistakes: the drop landing on filler; music peaking before the picture does.
- evaluation: time of the track's lift minus the payoff time within a tolerance [software if the lift time is measured]; whether it feels earned [human].
- support: `partially_executable`: start offset exists; section/lift detection is in repo candidate `music-starts-on-lift`; beat_sync is `verify`.
- sources: none found that states this as a rule. `weak`: practitioner convention; synthesis. Record as hypothesis; do not make it a rule.

#### T4. `music-edited-to-length-on-phrases`
- name: Music cut to the video's length on phrase boundaries
- category: music; kind: `established_principle` (tools exist for it) with `creative_preference` for choices
- purpose: Make the track end when the video ends without an audible hack.
- rationale: A cut mid-phrase sounds like an error; editing at phrase ends, or letting software rearrange sections, keeps the track musical. Music-editing tools do this by re-arranging segments to a target length, and note it works better on instrumental tracks.
- use when: track length differs from video length; a track must end on the payoff.
- avoid when: the track can simply be started later or faded; strongly vocal tracks (re-arranging breaks sung lines).
- required: track with detectable bars or beats.
- execution: 1 get target length. 2 prefer starting at a section start instead of a cut. 3 where a trim is needed cut at a bar or phrase boundary, never mid-word on vocals. 4 end with the track's own ending or a short fade (a hard stop only if intended as a punch). 5 if re-arranging, use fewer, longer segments on steady tracks and more on tracks that change.
- timing: none given.
- parameters: target length, start offset, fade length, segment count.
- by platform: reels are short enough that most tracks need only a start offset and a fade.
- complements: `music-energy-arc-follows-cut`, `music-starts-on-lift`. conflicts: `music-no-lyrics-under-speech` is not violated, but re-arranging vocals is avoided.
- mistakes: a fade so long it drops the energy before the payoff; a loop point audible as a repeat; cutting off a vocal word.
- evaluation: track ends at or within a bar of the video's end [software if the grid is known]; no audible splice [audiovisual].
- support: `partially_executable`: music start offset and volume exist (`music_volume`); arranging to length and phrase-end cuts are not in the map (needs a music-trim-to-phrase capability).
- sources: S16 Adobe Premiere Elements Music Remix (SEARCH-ONLY; Elements, not Pro). Strength `weak`: one vendor help page I did not open; the principle "cut on phrases" itself I found no opened source for. Gap.

#### T5. `music-rights-by-platform`
- name: Use music the account is allowed to use
- category: music; kind: `technical_requirement` (TikTok business) / `platform_recommendation` (Meta)
- purpose: Avoid a muted, blocked or claimed video and keep brand accounts safe.
- rationale: Platforms licence general libraries for personal use; business accounts are limited to commercial libraries; an unlicensed track on a business post can be muted or cause a claim.
- use when: choosing any track for a business or brand account; before publishing.
- avoid when: n/a (this is a check, not a style).
- required: account type (business or personal), platform, track source.
- execution: 1 TikTok business account: pick from the Commercial Music Library (the picker shows only these). 2 Instagram/Facebook: use the platform's library tracks marked for the account type; business accounts may have fewer tracks (secondary sources; the Instagram help page failed to load for me). 3 A licensed track bought elsewhere only if its licence covers social and paid use; outside the platform's in-app library, an exported file carries the track with it, so the licence must cover that. 4 Original audio from another creator: do not assume reuse is permitted for business content; ask the owner or use a licensed alternative.
- timing: none. parameters: library source per platform.
- by platform: TikTok: confirmed by S13. Meta: S14 only says a music library exists; the business-account limit is unconfirmed by an opened official page.
- complements: `music-mood-tempo-fit`. conflicts: platform trend sounds when the account is a business account.
- mistakes: assuming a trending sound is allowed for brand posts; assuming the same library applies on every platform.
- evaluation: track source is from an allowed library for the account type [software if track metadata carries licence source; otherwise human]. 
- support: `guidance_only`: SOCIA mixes music into the render but has no licence field or library-source check (needs track provenance and account-type fields). Note the rights point also matters for SOCIA's own render: music exported inside the video is not controlled by the platform's in-app library.
- sources: S13 TikTok Business Help (updated July 2026): business accounts see only Commercial Music Library; `strong` for TikTok (official). Meta: S14 (library exists by genre/mood), S22 failed; `weak` for the business-account restriction. Recommend a human check Meta's current help pages.

#### T6. `music-or-no-music`
- name: Choosing no music, or ambience only
- category: music; kind: `creative_preference`
- purpose: Decide whether the video is better without a track.
- rationale: When the action has its own appealing sound, or speech carries the meaning, a track can compete; removing sound elements pushes attention to what remains.
- use when: a satisfying action sound (see `sound-of-the-action`), a first-person talk, a quiet product moment.
- avoid when: the video has no other audio (silence from frame 1 to the end reads as broken).
- execution: 1 list the audio that already exists. 2 if it is strong and clear, try with no music. 3 if there is dead air, add a bed or ambience, not silence. 4 compare both.
- by brand: calm and premium accept space; promotions usually want energy.
- complements: `sound-of-the-action`, `silence-as-a-beat`. conflicts: `music-energy-arc-follows-cut`.
- mistakes: music added by habit; no music and no room tone so cuts show.
- evaluation: speech and action sound clearly audible without music [audiovisual]; the choice feels intended [human].
- support: `fully_executable`: music volume can be zero (`music_volume`).
- sources: S18 Frame.io Insider (SEARCH-ONLY): removing sound shifts attention to the remaining sounds. S15 StudioBinder: ambient sound makes a setting real. Strength `weak` (one unopened page, one opened page for ambience only).

#### T7. `platform-trending-sound-check`
- name: Trending sound as an optional lift, not a default
- category: music; kind: `hypothesis`
- purpose: Decide whether to ride a platform's popular sound.
- rationale: Platforms surface videos under a sound's page, so a popular sound can bring extra discovery; but it constrains the edit and the rights.
- use when: the account is personal or creator and the sound is cleared; the video is a trend format.
- avoid when: a business account without the track in its allowed library; speech-led videos where the sound would sit under speech.
- execution: check rights (`music-rights-by-platform`), check the sound is not vocal under speech (`music-no-lyrics-under-speech`), then check the edit can hit the sound's moments.
- evidence on effect: no official figure found. A vendor article cites a 29% reach and 42% engagement lift for trending audio on Instagram; I did not open it and it is not from Meta. Do not use the number.
- support: `guidance_only`: no trending-sound data inside the editor.
- sources: S13 and S14 for rights/library only. Strength `weak` for any effect claim.

---

### audio_editing

#### T8. `dialogue-edit-points-crossfaded`
- name: Dialogue edits joined with a fade, not a bare splice
- category: audio_editing; kind: `established_principle`
- purpose: Make each join in speech inaudible.
- rationale: A cut through speech or noise can leave a click or a jump in background sound; a very short fade or crossfade at each edit removes the click and blends the noise.
- use when: any cut inside a voice track or between takes of one speaker.
- avoid when: a deliberate hard stop for effect.
- required: voice with continuous background; handles (extra audio) either side of the cut.
- execution: 1 cut in a pause or at a low-level point. 2 apply a short fade or crossfade at each edit. 3 lengthen the crossfade until the edit is inaudible, no longer. 4 where the background changes between the two takes, use room tone (T9).
- timing: sources differ. Sound on Sound (S9) says auto fades remove clicks and gives no length. A search summary of other pages gives 2 to 10 ms, one says about 10 ms; unopened. SOCIA must not hard-code a number from one practitioner source.
- adjustable: fade length, curve, position relative to the cut.
- by platform: phone speakers and headphones both expose clicks; short-form with many cuts needs the join at every cut.
- complements: `speech-pauses-tightened`, `dialogue-room-tone-under-joins`, `l-cut-voice-carries-over`. conflicts: none.
- mistakes: cutting mid-syllable; fades long enough to blur a consonant; fades in the wrong direction.
- evaluation: every voice edit has a fade at both sides [software if the EDL carries per-edit fades]; no audible click [audiovisual].
- support: `not_supported`/`partially_executable`: the map has no per-edit fade or crossfade capability (needs `audio_edit_fade`). The render may apply fades silently; I did not read the render code.
- sources: S9 Sound on Sound (OPENED): fades at edit points reduce clicks and pops. `moderate` for the principle; lengths are `weak` and contested between sources.

#### T9. `dialogue-room-tone-under-joins`
- name: Room tone under dialogue joins
- category: audio_editing; kind: `established_principle`
- purpose: Keep the background steady across cuts.
- rationale: Listeners rarely notice room tone but do notice when it disappears; cutting dialogue leaves gaps where noise pops in and out, which room tone covers.
- use when: lines are cut out, rearranged or joined from different takes; pauses are removed.
- avoid when: the recording has no steady background (a clean studio voiceover can be left alone).
- required: a clean passage of the room's background, from a pause in the same recording or a clip handle.
- execution: 1 find or record 10 to 60 s of background (the iZotope guide suggests 30 to 60 s on a shoot). 2 lay it under the voice across the gaps. 3 fade the tone into and out of noisy takes. 4 avoid looping a very short clip (Frame.io: under about 10 frames loops audibly).
- timing: S7: 30 to 60 s captured on location; S8: clips under about 10 frames are problematic.
- adjustable: tone level, source passage, loop length, fades.
- by platform: matters most for talking-head and on-location videos with background noise; less for voiceover.
- complements: `dialogue-edit-points-crossfaded`, `speech-pauses-tightened`, `ambience-keeps-the-place`.
- mistakes: leaving gaps in digital silence; using different-room tone; audible loop.
- evaluation: no dead-silent gap inside a spoken passage [audiovisual; software only if the track is analysed for level]. 
- support: `not_supported`: no room tone or ambience bed in the map (needs `room_tone_fill`).
- sources: S7 iZotope Learn (OPENED, 2021), S8 Frame.io (OPENED), plus a StudioBinder-type explainer seen in search only. Strength `strong` (two opened, independent).

#### T10. `breaths-reduced-not-removed`
- name: Breaths reduced, not deleted
- category: audio_editing; kind: `creative_preference` with a `technical` basis
- purpose: Keep speech natural while tightening it.
- rationale: Removing breaths completely often sounds unnatural; lowering them (and fading) keeps the rhythm of a person speaking.
- use when: breaths are loud enough to distract, or sit on a join.
- avoid when: a breath is part of the performance (a gasp, a sigh before a line).
- execution: 1 isolate the breath as its own piece. 2 lower its level (Sound on Sound's macro lowers it about 6 dB in steps) and add fades. 3 where it collides with a word, remove it and cover with room tone.
- timing: S9 gives about 6 dB total; this is one DAW macro, a starting point, not a rule.
- complements: `speech-pauses-tightened`, `dialogue-room-tone-under-joins`. conflicts: none.
- mistakes: gating all breaths to silence; trimming pauses so tight that no breath is left and speech sounds machine-made.
- evaluation: no breath fully silent between words of one sentence [audiovisual]; the speech sounds human [human].
- support: `not_supported`: needs breath detection and a level automation per piece.
- sources: S9 (OPENED): reduce rather than delete; S8 (OPENED): room tone can replace breaths and rustles. `moderate`; Sweetwater (403) not used.

#### T11. `l-cut-voice-carries-over`
- name: L cut: the voice carries over the next picture
- category: audio_editing; kind: `established_principle`
- purpose: Smooth the join between shots and keep the listener oriented.
- rationale: The sound continuing across the picture cut hides the join and keeps attention on what is being said; it also lets the viewer see something else (a reaction, the product) while the line finishes.
- use when: a speaker's sentence continues while the picture moves to the thing being discussed; talking-head to B-roll.
- avoid when: the next shot is another speaker's line with its own sound that would collide; the cut is meant to be abrupt.
- required: audio longer than its picture (handles).
- execution: 1 find where the sentence ends. 2 cut the picture before it ends. 3 keep the voice running under the new picture. 4 fade ambience if the new shot's sound would conflict.
- timing: one guide I saw only in a search summary suggests 6 to 12 frames at 30 fps for a quick line; not opened. No opened source gives a length.
- adjustable: tail length.
- by platform: short-form: use a short tail so the line does not outstay the picture.
- complements: `voice-first-quiet-b-roll`, `sentence-whole-picture-over-voice`. conflicts: `hard-cuts-by-default` only where the tail muddies a deliberate hard cut.
- mistakes: tail running into the next speaker; no ambience change so the join is audible.
- evaluation: a shot that is followed by B-roll carries a voice tail; the tail ends at a sentence or clause end [software: `voiceTail` vs transcript].
- support: `fully_executable` (`l_cut`: `segments[].voiceTail`).
- sources: S6 Adobe (OPENED): definitions, uses; "needs footage with its own audio". `strong` for the concept (Adobe plus the Frame.io Insider piece on J/L cuts in search results); durations `weak`.

#### T12. `j-cut-audio-leads-picture`
- name: J cut: the sound arrives before the picture
- category: audio_editing; kind: `creative_preference`
- purpose: Pull the viewer into the next scene.
- rationale: When the next shot's sound starts under the previous picture, it sets up curiosity or urgency and makes the cut feel motivated. It is also the audio-led opening mechanism (see T24).
- use when: moving to a new place or a reveal; the next shot's sound is distinct (a sizzle, a voice line).
- avoid when: the upcoming sound is generic or confusing with no picture to explain it soon.
- execution: 1 move the next shot's audio start earlier than its picture. 2 keep the lead short so the picture arrives while the sound is still fresh. 3 fade the previous ambience under it.
- support: `partially_executable`: the map has `l_cut` (voice trailing) but no field for a shot's sound arriving early (needs `j_cut`, i.e. an audio lead).
- sources: S6 Adobe: J cuts build suspense, add intrigue or urgency. `moderate`.

#### T13. `loudness-for-phones-and-platforms`
- name: Final loudness and peaks checked for phone playback and platform
- category: audio_editing; kind: `technical_requirement` for measurement; `platform_recommendation` for any target (each marked)
- purpose: Make the voice clear on a phone without clipping and without being turned down.
- rationale: Platforms normalise playback. Mixing louder than a platform's reference gains nothing because it is turned down; mixing far lower can leave speech faint on a small speaker.
- use when: finishing any video with sound.
- avoid when: n/a.
- required: a loudness reading (integrated LUFS) and a true-peak reading of the final mix.
- execution: 1 measure integrated loudness in LUFS and true peak (ITU-R BS.1770 method). 2 keep true peak under the ceiling (Spotify: below -1 dB TP; -2 if louder than -14). 3 keep speech consistent (T14). 4 listen on a phone speaker.
- numbers and their status:
  - EBU R128: -23 LUFS, +/-0.5 LU (v3, 2014): official, broadcast TV, NOT a social target (S1).
  - ITU-R BS.1770-5 (2023): the measurement method (S2): official.
  - Spotify: -14 LUFS; -1 dB TP ceiling: official, for music streaming (S3).
  - YouTube: official page says stable volume exists and evens out loudness, no LUFS figure (S4). Frame.io says YouTube "tends to shoot for -12 to -14 LUFS" and that the platform publishes no exact value (S5): practitioner, not official.
  - Instagram, TikTok, Facebook, Shorts: no official figure found. Third-party blogs say -14 (most common), -16, or "-10 to -12 for mobile"; they disagree and cite no official document. NOT official.
- timing: n/a. adjustable: target LUFS, ceiling.
- by platform: treat -14 LUFS integrated and -1 dBTP as a defensible working target for social (weak, practitioner consensus), keep the speech clear first.
- complements: `even-speech-level`, `music-ducks-under-speech`, `music-levels-by-speech`.
- mistakes: mastering to a broadcast -23 and finding the video quiet on a phone; chasing loudness with a limiter and losing dynamics; a track louder than the voice; clipping.
- evaluation: integrated LUFS and true peak measured and within the working window [software only if SOCIA measures the render; today `audiovisual`]; voice intelligible on phone speaker [human].
- support: `not_supported`: the map has no loudness measurement or normalisation (needs `loudness_measure` and `loudness_normalise`).
- sources: S1, S2, S3, S4, S5, S12 (Final Cut's meter reads LUFS, integrated and short-term). Strength: `strong` for the measurement standard and Spotify's figure; `weak` for any social-platform target (unofficial).

#### T14. `speech-level-consistency` (deepens `even-speech-level`; do not duplicate the repo entry)
Note: the repo candidate `even-speech-level` (sound.ts, renderCheck.ts) is the SOCIA rule. This note adds the professional basis only.
- sources: S4 YouTube Help (platform evens out variation, not for every video); S12 Apple's short-term (3 s) and integrated meters let an editor see swings. Final Cut's Loudness enhancement offers Amount and Uniformity sliders (SEARCH-ONLY). Strength `moderate`.
- principle: one voice should sit at one level shot to shot; mismatched clips are the commonest audible flaw in phone-shot footage.

---

### sound_design

#### T15. `mix-priority-one-lead-sound`
- name: One lead sound at a time
- category: audio_editing / sound_design (filed under sound_design); kind: `established_principle`
- purpose: Keep every moment clear by deciding what the viewer should hear first.
- rationale: Murch's practice is to keep about two and a half distinct lines of sound at any moment; beyond that, layers cancel and the mix gets muddy and louder than it needs to be.
- use when: mixing voice, music, ambience and effects together.
- avoid when: a deliberate dense moment (a montage hit) that lasts a beat.
- execution: 1 rank sounds in each moment: voice, then the action's sound, then music, then effects. 2 duck the lower ones under the first. 3 count simultaneous layers; drop to about two to three. 4 let a sound that matters have the space.
- timing: "two and a half" is Murch's figure per the filmsound.org page; another page gives "up to five" (slide deck seen in search only). Contested; use as a heuristic only.
- complements: `music-ducks-under-speech`, `voice-first-quiet-b-roll`, `action-sound-leads`. conflicts: a layered "sound-effects-everywhere" style (T19).
- mistakes: ducking music for a sound effect then not restoring it; adding a layer without removing another.
- evaluation: voice level above music at every speech moment [software with levels per moment]; layer count in a moment [audiovisual].
- support: `partially_executable`: voice-versus-music ducking exists (`music_volume.duck`), action sound over music exists (`action_sound`); a general priority engine is not in the map.
- sources: S10 filmsound.org Murch page (OPENED). `moderate` (one opened source; Murch's essay itself I could not open; a second source disagrees on the number).

#### T16. `sound-effects-help-or-cheapen`
- name: Sound effects only where the picture gives them a reason
- category: sound_design; kind: `creative_preference`
- purpose: Add effects that sharpen the moment without making it look cheap.
- rationale: An effect that matches an on-screen event (a click, a pour, a tap) makes it feel real; effects pasted over everything, or ones that do not match the source, read as clutter or as a template.
- use when: an event on screen is silent or weak (a text pop, a product tap, a transition) and a matching sound would sharpen it.
- avoid when: the real sound already exists and is good; an effect adds nothing the picture does not show; one effect per transition across the whole video.
- required: an effect library licensed for use (see T5).
- execution: 1 list the moments that have no sound but a visible event. 2 choose a sound that matches the object and material. 3 place it on, or a few frames before, the picture event. 4 keep its level under the voice. 5 limit the count; vary or drop repeats.
- timing: no number in an opened source.
- adjustable: effect, level, offset, count.
- by brand: premium and calm brands use few and quiet; playful and fast brands tolerate more.
- complements: `action-sound-leads`, `caption-motion-on-beat`. conflicts: `sound-of-the-action` when an effect covers a real sound; `silence-as-a-beat`.
- mistakes: whooshes on every cut; generic stock sounds that do not fit; effect louder than the voice.
- evaluation: effect count and spacing [software if effects are in the EDL]; fit to the picture [human].
- support: `not_supported`: no sound-effect placement in the map (needs `sfx_track`).
- sources: S15 StudioBinder (OPENED): effects establish realism, small precise sounds matter, fit precisely rather than generic; it gives no rule on overuse. The "cheapens" half is practitioner opinion: `weak`. Say so.

#### T17. `ambience-keeps-the-place`
- name: Ambience under cuts so a place stays one place
- category: sound_design; kind: `established_principle`
- purpose: Make a series of cuts in one location sound continuous.
- rationale: Ambient sound makes a setting feel real; cutting between clips with different background noise makes each cut audible.
- use when: several clips of one place; speech edits; B-roll over voice.
- avoid when: a deliberate change of place.
- execution: 1 pick one ambience (the main take's room tone or a location sound). 2 run it under the whole scene. 3 cross-fade ambience when the place changes, not at each cut. 4 keep it quiet.
- complements: `dialogue-room-tone-under-joins`, `voice-first-quiet-b-roll`. conflicts: music loud enough to hide it (acceptable).
- mistakes: a different background on each clip; an ambience loop audible as a loop.
- evaluation: one continuous bed per scene [software if modelled; audiovisual otherwise].
- support: `not_supported` (needs an ambience bed field).
- sources: S15 StudioBinder (ambient sound); S7 and S8 (room tone continuity). `moderate`.

#### T18. `silence-as-a-beat`
- name: A beat of silence or drop-out on purpose
- category: sound_design; kind: `creative_preference`
- purpose: Give a moment weight by taking sound away.
- rationale: A sudden absence of music or effects draws attention and makes what follows (a line, a hit) land harder; contrast gives sounds prominence. Silence in film usually still carries room tone, not digital silence.
- use when: right before a reveal, a key line or a punchline; after a loud section.
- avoid when: a short video with no other sound (reads as broken); first second of a video that needs to catch attention.
- execution: 1 pick one moment. 2 drop music (a quick fade or a hard cut) and effects, keep room tone. 3 return with the line or hit. 4 use once or twice per video.
- timing: none in a source; practitioners use a fraction of a second to a second or two (not sourced).
- by platform: scroll-first platforms have a short window; use it after the hook, not in it.
- complements: `music-or-no-music`, `speech-pauses-tightened` (the setup pause). conflicts: `music-energy-arc-follows-cut` where a continuous build is wanted.
- mistakes: dead digital silence; overuse; silence over a phone viewer who may have muted (viewer cannot tell it from muted).
- evaluation: a drop-out exists where the plan says so [software: music volume automation]; it lands [human].
- support: `partially_executable`: music can be ducked or lowered (`music_volume`), no dedicated silent beat with room tone.
- sources: S18 Frame.io Insider (SEARCH-ONLY): removing sound shifts attention; other film-school and blog pages in search results agree but I opened none. `weak` for the application to short video.

#### T19. `sound-effect-restraint-consistency`
Merged into T16 (restraint, count, brand fit). Not a separate entry.

---

### beat_sync

#### T20. `cut-to-beat-vs-action-vs-sentence`
- name: Choose what a cut follows: beat, action or sentence
- category: beat_sync; kind: `creative_preference`
- purpose: Decide, per cut, whether the music, the movement or the words set the timing.
- rationale: Murch ranks rhythm below emotion and story when judging a cut; a cut forced onto the beat that breaks a word or an action usually feels worse than one slightly off the beat. In speech-led video the sentence leads; in a music-led montage the beat leads.
- use when: music and speech or action are both present.
- avoid when: n/a.
- execution: 1 if someone speaks, cut on the sentence or clause, and nudge only where it does not break a word (matches `cuts-on-the-beat`'s existing guard). 2 if the video is a montage with no speech, snap cuts to beats or bars. 3 if an action has a peak (a pour, a hit), cut on the action. 4 keep a small tolerance; a join off by a little reads as drift only on a steady beat.
- timing: tolerances from the repo (0.1 s, a quarter beat) belong to `cuts-on-the-beat`; I found no external number.
- by platform/brand: music-led trend formats and sports montages are beat-led; talking and service videos are sentence-led.
- complements: `cuts-on-the-beat`, `cuts-land-on-musical-moments`, `cut-on-action`, `sentence-whole-picture-over-voice`. conflicts: beat snapping that breaks a sentence.
- mistakes: moving every cut to the grid; a beat grid built from the wrong tempo (half or double).
- evaluation: cuts within tolerance of the grid, none inside a word [software where tempo known].
- support: `partially_executable`: `beat_sync` is `verify` (alignToBeats moves a join only inside half a beat and off a word; real hit rate not measured).
- sources: S19 Murch, In the Blink of an Eye (BOOK; weights seen in search summaries; not read): rhythm 10%, below emotion and story. `moderate`; contested: one critique says eye-trace matters more in fast cuts.

#### T21. `beat-grid-by-bar-for-calm`
- name: Cut on bars or every other beat for calmer pacing
- category: beat_sync; kind: `creative_preference`
- purpose: Match the felt pulse, not every beat.
- rationale: Cutting on every beat of a fast track makes frantic edits; editing tools offer fewer, normal or more markers for this reason (Premiere on iPhone: Fewer, More, All).
- use when: fast track, calm video; or a slow track felt in half time.
- execution: choose the marker density first; then snap.
- by brand: premium and calm use bars; energetic use beats.
- support: `partially_executable` (beat grid present, density choice not in the map).
- sources: Adobe Premiere on iPhone beat-detection page (search summary; the page returned 403): Fewer/More/All options. `weak`.

#### T22. `text-and-motion-on-the-beat`
- name: Text and zoom moments placed on musical moments
- category: beat_sync; kind: `creative_preference`
- purpose: Give on-screen change a rhythm the ear already feels.
- rationale: When a caption, text pop or punch-in lands on a beat, picture and sound feel designed together. Repo candidate `caption-motion-on-beat` covers captions; this adds text lines and zooms.
- execution: snap text start times (`text_timing`) and punch-ins to the nearest beat when the beat is known and it does not shorten the reading time.
- conflicts: `text-time-to-read` (reading time wins).
- support: `partially_executable`: text start times and punch-ins exist; alignment to beat for those is not in the map.
- sources: none found beyond repo-sourced candidates. `weak`.

#### T23. `irregular-timing-on-purpose`
- name: Off-beat or irregular timing for contrast
- category: beat_sync; kind: `hypothesis`
- purpose: Break the grid at one point for surprise or emphasis.
- source: none found. Listed as a decision with no source; do not turn it into a rule.

---

### audio_hooks

#### T24. `audio-led-opening`
- name: Open on a sound the viewer must resolve
- category: audio_hooks; kind: `creative_preference`
- purpose: Catch the viewer in the first second with sound when the picture alone is not enough.
- rationale: A distinct sound (a voice line, the action's sound, a musical hit) arriving at frame 1, with the picture explaining it a beat later (a J-cut opening), creates a small question the viewer stays to answer. It complements, and does not replace, a strong first frame.
- use when: the first frame is ordinary but the sound is strong; a voice line is the hook.
- avoid when: the audio is noisy or confusing; viewers on mute are the main audience (the opening must then also work in captions and picture).
- execution: 1 find the strongest sound in the clip. 2 start it at frame 1 (or just before the picture is explained). 3 keep music out or under it. 4 show the source within about a second.
- timing: within the first 1 to 2 s is the repo's own number for the existing audio hook; no external source gives a window.
- complements: `sound-of-the-action`, `strongest-line-first`, `j-cut-audio-leads-picture`, `hook-inside-three-seconds`. conflicts: `music-ducks-under-speech` has no conflict; an opening music hit conflicts with a spoken first line (voice wins).
- mistakes: a loud first frame the viewer cannot place; sound that does not match the picture.
- evaluation: audio starts at 0 s and speech or action sound is above music [software for the soundtrack part; audiovisual for the content].
- support: `partially_executable`: action sound up front exists (`action_sound`); audio-leading cut (J) not in the map.
- sources: S6 Adobe (J cut builds intrigue); TikTok Creative Center pages came up in search but I opened none. Strength `weak`; synthesis of a sourced mechanism with a hook purpose.

#### T25. `opening-works-on-mute`
- name: The opening must work with the phone muted
- category: audio_hooks; kind: `platform_recommendation`
- purpose: Not lose the viewers who watch without sound.
- rationale: Many feeds start muted or are watched in public, so the hook cannot depend on sound alone; captions and an expressive first frame carry it, and sound adds to it.
- evidence status: no opened official figure. I did not find a Meta or TikTok page stating a muted-viewing percentage; a search summary mentioned TikTok-sourced "sound on" claims (93% of users, 73% would stop at ads with audio), but the Kantar page I opened was empty, so none is cited. Do not use any percentage.
- execution: confirm the first 2 s reads without sound (caption or on-screen cue); then add sound.
- complements: `audio-led-opening`, captions entries. conflicts: none.
- support: `partially_executable`: captions exist; whether the opening reads on mute is `human`.
- sources: S14 Meta (OPENED): suggests adding text and effects in Reels tools (does not mention mute). Strength `weak`.

#### T26. `sound-bookend`
- name: A sound that returns at the end
- category: audio_hooks; kind: `hypothesis`
- purpose: Close the loop with the opening sound.
- source: none found; connects to existing `process-bookends` (picture). Listed as a decision with no source.

## 4. Combinations

All are my synthesis of the sourced parts unless noted.

C1 **Clean speech bed** (audio_editing + music): `dialogue-edit-points-crossfaded` (first, every voice cut) then `dialogue-room-tone-under-joins` (fills gaps) then `breaths-reduced-not-removed` (polish) then `music-no-lyrics-under-speech` (choose bed) then `music-ducks-under-speech` and `music-levels-by-speech` (repo) then `loudness-for-phones-and-platforms` (check). Effective for talking-head, tutorials, services. Conflicts: over-tightened pauses (`speech-pauses-tightened`) leave no breath room; keep the pause rules and the breath rule consistent. Adapt: voiceover-only videos can skip room tone.

C2 **Split-edit flow** (audio_editing + cutting): `l-cut-voice-carries-over` with `voice-first-quiet-b-roll` (repo) and `sentence-whole-picture-over-voice`; swap to `j-cut-audio-leads-picture` for reveals. Effective when talking head alternates with B-roll. Conflict: tails crossing into another speaker.

C3 **Sound-led hook**: `audio-led-opening` + `sound-of-the-action` (existing) + `hero-shot-first` (existing) + `opening-works-on-mute`. Roles: the picture shows the hero, the sound is the action's own, captions cover mute. Effective for food, craft, product. Avoid when the first sound is speech (then `strongest-line-first` leads and music waits).

C4 **Music-led montage**: `music-mood-tempo-fit` then `music-edited-to-length-on-phrases` then `music-starts-on-lift` (repo) then `cut-to-beat-vs-action-vs-sentence` (beat-led branch) with `cuts-on-the-beat` and `cuts-land-on-musical-moments` (repo) then `text-and-motion-on-the-beat`. Effective for product montages and sports, speech-free. Conflicts: any speech turns this into the sentence-led branch of the same decision, and `music-no-lyrics-under-speech` applies.

C5 **Space around a payoff**: `mix-priority-one-lead-sound` + `silence-as-a-beat` + `music-energy-arc-follows-cut` + `end-on-the-payoff`. A drop-out before the reveal, the lift on it. Conflict: a continuous build.

C6 **Rights-safe release**: `music-rights-by-platform` as the gate in front of every music choice; applies before C1 and C4.

## 5. Curriculum chapter outline (audio)

1. **Sound is half the edit.** The viewer forgives rough picture sooner than bad sound; what is heard decides whether speech is understood and whether cuts feel invisible. Short-form is often heard on a phone speaker or muted, so both must work. (S14 gives only that music tools exist; the rest is practitioner consensus, mark `weak`.)
2. **Hierarchy of sounds.** Voice, the action's own sound, music, effects, ambience, in that order of importance for most business videos. Murch's heuristic of about two and a half simultaneous lines teaches that more layers reduce clarity. (S10)
3. **Cleaning and joining dialogue.** Cuts leave clicks and gaps; short fades at joins, room tone in gaps, and reduced rather than deleted breaths keep speech natural. Fade lengths are material-dependent: sources differ and none is a rule. (S7, S8, S9)
4. **Split edits.** L and J cuts decouple sound from picture so the edit follows the meaning rather than the shot boundary. (S6)
5. **Choosing music.** Mood and tempo are the main cues to a track's feeling; lyrics compete with speech; the account's rights decide which tracks are allowed at all. (S11, S13, S20)
6. **Fitting music to a video.** Phrases, bars and sections are the units; cut and fade at their edges; start where the track lifts if the video builds. Evidence here is thin: one vendor help page seen only in search (S16).
7. **Cutting to beat, action or sentence.** Rhythm is one criterion among several; speech-led edits follow the sentence, montages the beat; tolerance and half-time feel matter more than raw BPM. (S19, contested)
8. **Loudness.** LUFS and true peak are measured by the ITU method; broadcast, music-streaming and social targets differ; social platforms publish no official numbers I could find, and normalisation turns loud mixes down. Keep speech clear first. (S1 to S5, S12)
9. **Effects, ambience and silence.** Effects sharpen a visible event when matched and cheapen a video when generic or constant; ambience holds a place together; silence is a contrast, not a blank. (S15, S18)
10. **Audio-led openings.** A sound that arrives before its picture, or the action's own sound up front, can hook; the opening must still read when muted. (S6, repo seed)

## 6. Gaps

Sourcing gaps (decisions with no usable source):
- Music: arc/energy matching (T3), phrase-aware trimming principle (T4: only a vendor help page via search), trending-sound effect size (T7: no official number), brand-and-genre fit (folded into T1; no editing source).
- Meta/Instagram business-account music limits: the Instagram help page returned nothing; only secondary sites. Needs a human to confirm from a signed-in help page.
- Loudness: no official Instagram, TikTok or Shorts target. YouTube states no number. Every social target here is unofficial and contested (-14, -16, -10 to -12).
- Fade and crossfade lengths at dialogue joins: sources conflict (2 to 10 ms, about 10 ms, "until inaudible"); the opened Sound on Sound page gives none.
- J and L cut tail lengths: one unopened guide says 6 to 12 frames at 30 fps; no opened source.
- Sound effects: restraint ("cheapens") is practitioner opinion; no opened source. Whoosh/riser conventions, impact sounds, stingers: not researched to a source.
- Irregular beat timing (T23), sound bookends (T26): no source.
- Muted-viewing share: the Kantar page was empty; no official figure.
- Murch: the original essay (Transom Review, "Dense Clarity - Clear Density") could not be opened; the "two and a half" figure is from filmsound.org and one other page gives a different number. The Rule of Six weights are from search summaries of the book, not read.
- Not researched: voice-over recording and microphone technique, compression and EQ of voice, de-essing, noise-reduction settings, Foley recording, accessibility (captions for sound effects), hearing-safe levels.
- emotion category: outside this scope.

Capability gaps for the implementation backlog (not in the capability map): loudness measurement and normalisation; true-peak limiting; per-edit fade and crossfade control; room tone or ambience bed; breath handling; noise reduction; sound-effect track and placement; J cut (audio lead); music trimming to phrase, looping, arrangement; music vocal detection and track metadata (mood, vocals, licence source); beat density (bars versus beats); silent beat with room tone; uploaded voiceover (already in backlog #2); verification of `beat_sync` and `speed_ramp` (status `verify`).

Contested between sources: YouTube loudness (official page gives no number; Frame.io says -12 to -14; blogs say -14); Murch's layer limit (two and a half versus five); eye-trace versus rhythm weights in fast cutting; lyrics versus instrumental distraction (Vasilev et al. found lyrics worse; one review cited found no difference).
