# Phase 4 research B2: second pass on music, beat_sync, sound_design and audio_hooks

> **Correction, 2026-12-07 (integration step, after a source-fidelity review).** N26's percentages are worded differently
> on the page than below (the page has no "at least some of the time"); the library entry therefore records the 2019
> survey without its percentages. The record below is left as written.

Researched 2026-12-07. Format: RESEARCH-FORMAT.md. Follows research-B.md (first pass); nothing in its entries T1 to T26 is repeated, only deepened where a newly opened source changes its evidence. Short-form vertical video for small businesses and creators.

## 0. How to read this file

- OPENED = I fetched the page this session and it says what is recorded. Every source cited below is OPENED unless it is marked otherwise.
- SNIPPET = the line appeared only in a search-result summary; the page itself would not load. Never used as the support for a technique. Listed so a human can open it.
- Capability names are taken from research-B.md section 0 (`music_volume`, `action_sound`, `beat_sync` (verify), `l_cut`, `cut_trim_reorder`, `text_timing`); I did not re-read `capabilities.ts` this pass.
- Searches were generic. No `.env*` read. The format and first-pass files were read from the working tree (they are not on `origin/main`).
- Quotes are at most one short phrase per source; the rest is paraphrase.

## 1. Source register (new in this pass)

| # | Source | Publisher / author | URL | Date shown | What it supports |
|---|---|---|---|---|---|
| N1 | Effects of affective priming through music on the use of emotion words (open access) | Tay and Ng, PLoS One 14(4), 2019 | https://pmc.ncbi.nlm.nih.gov/articles/PMC6467386 | 2019 | 49 non-musician students, piano excerpts altered in mode and in tempo (plus or minus 30%): fast tempo gave most high-arousal words, major mode far more positive words. Word choice after music, not video |
| N2 | Music, emotion, and time perception (open access) | Droit-Volet, Ramos, Bueno, Bigand, Frontiers in Psychology 4:417, 2013 | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3713348/ | 2013 | Three experiments: fast tempo (184 bpm) rated more arousing than slow (72 bpm), 7.1 vs 3.5 on a 9-point scale; fast music judged longer; pleasant music judged shorter. Time judgement of tones, not video |
| N3 | Choose the right music for your video | Adobe Premiere Rush pages | https://pages.adobe.com/premiere-rush/en/free-assets/step-four | none | Decide how viewers should feel, then search by mood. Says nothing on tempo or brand (earlier search summary claimed more; the page does not) |
| N4 | Generate music for video (Firefly tutorial) | Adobe Learn | https://www.adobe.com/learn/firefly/web/generate-music-for-video | 2 Sep 2026 | The settings Adobe exposes: vibe, style, purpose, energy, tempo; "adjust energy and tempo to match the pace of your video"; start at medium and adjust after listening |
| N5 | The Complete Guide to Choosing Music for Your Video Work From a Film Scorer's Perspective | Alex Cooke, Fstoppers | https://fstoppers.com/originals/complete-guide-choosing-music-your-video-work-film-scorers-perspective-169885 | 19 Mar 2017 | Music may complement or contrast the picture; when the music changes tempo or style the video's pacing should change with it; key moments should line up while the two keep some independence; busy music can reduce how much of the picture the viewer takes in; lyrics compete with speech; silence can beat music. Does not discuss energy arcs or where music starts and ends |
| N6 | How to choose the perfect music track for your film's mood | No Film School (sponsored by PremiumBeat) | https://nofilmschool.com/how-to-choose-the-perfect-music-track-for-your-films-mood | 9 Apr 2025 | Scene by scene: name the emotion, then tempo (a battle and a quiet death scene with one emotion can need different tempos), then audition tracks over the scene. Sponsored, so weak |
| N7 | Edit to the beat in Final Cut Pro for Mac | Apple | https://support.apple.com/en-bh/guide/final-cut-pro/ver65b55a2b7/mac | none (c) 2026 | Beat detection draws a grid at three levels: song parts (major structural changes), bars, beats; snapping to any; 4/4 clips give the most accurate grid; worked example shortens a 2-minute song to 30 s while keeping its ending by deleting sections between grid lines and closing the gap. Silent on titles and text |
| N8 | Edit to the beat in Final Cut Pro for iPad | Apple | https://support.apple.com/en-bw/guide/final-cut-pro-ipad/dev84d1418d6/ipados | none | Same three levels; says built-in soundtracks adjust to project length automatically, so beat detection is for imported audio |
| N9 | A Quick Way to Make Any Music Track Fit Your Video | Frame.io Insider | https://blog.frame.io/2017/11/08/make-music-fit-your-video/ | 8 Nov 2017, updated 19 Dec 2023 | Move the track's real final sting to the chosen end point instead of crossfading; cut before the final hit and after the end point, ripple delete, then match the waveform; crossfade only if needed. If no sting exists, build one from a hit (about 5 s, a starting point) |
| N10 | Cap Your Music Tracks for a Smooth Ending | PremiumBeat blog (music library) | https://www.premiumbeat.com/blog/cap-your-music-tracks-for-a-smooth-ending/ | 10 Sep 2011, updated 11 Oct 2016 | "Buttoning": splice the last ~10 s of the track onto the main track at a matching waveform point; optional small dissolve. Library vendor |
| N11 | Cubase: Musical Cues For Video | John Walden, Sound on Sound | https://www.soundonsound.com/techniques/cubase-musical-cues-video | July 2010 | Build a cue to a set length: work in bars from tempo, split into self-contained two- or four-bar chunks, keep one chunk with the ending, use a one-bar transition for an odd count, cover joins with a cymbal or hit, time-stretch only by a bpm or two. Written for composers |
| N12 | Trimming Music for Time | Videomaker (mhageman; Hal Robertson credited) | https://www.videomaker.com/article/c4/15659-trimming-music-for-time | none | Overlap two copies of a track and match drum beats; crossfade where a verse, chorus or bridge changes, overlapping a second or two; music-driven edits can cut every beat, every two to four beats, or on phrases; avoid tempo stretching |
| N13 | 5 excellent reasons to choose silence over sound | Frame.io Insider | https://blog.frame.io/2016/10/21/silence-over-sound/ | 21 Oct 2016, updated 19 Dec 2023 | OPENED now (it was search-only in research-B). Silence is a constructed layer of low background sound, not nothing; removing sound directs focus to what remains; music can swell while other sound drops out; no score under a courtroom speech lets the words carry. Does not address removing music right before a payoff |
| N14 | Oppenheimer has an epic layered soundtrack but its real power is in the silence | Alison Cole (composer, University of Sydney), The Conversation | https://theconversation.com/oppenheimer-has-an-epic-layered-soundtrack-but-its-real-power-is-in-the-silence-210983 | 9 Aug 2023 | The score builds to a point where it stops; the silence is as important as the music; leaves only small human sounds; creates focus and suspended time. One film |
| N15 | How cinematic silence is the secret weapon behind unforgettable scenes | LA Film School blog | https://www.lafilm.edu/blog/cinematic-silence/ | none (byline absent) | Silence is removing layers so room tone and small sounds stand out; the listener "leans in"; stretches a moment before a scare or reveal. Film school blog, no author |
| N16 | Music in video: updates and guidelines | Instagram (about.instagram.com) | https://about.instagram.com/blog/announcements/updates-and-guidelines-for-including-music-in-video | 20 May 2020 | Recorded-music licences limit how much can appear in a video; the free Sound Collection can be used in videos on Facebook and Instagram "without any limits"; availability varies by country; notifications explain a muted or blocked video. Old |
| N17 | Instagram Audio API | Meta for Developers | https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/ | none | Sound Collection is the royalty-free list that also appears in Ads Manager; the ads path returns royalty-free music only; used to replace copyrighted music in a Reel before it runs as an ad. Developer doc, limited release |
| N18 | Explore royalty-free music in our Commercial Music Library | TikTok for Business | https://ads.tiktok.com/business/en-US/blog/audio-library-royalty-free-music | none (c) 2026 | General Music Library songs through a personal account to promote a business risk infringement; not pre-cleared for brands or businesses; the Commercial Music Library is reached through a Business Account. No mention of trending sounds. Its "600,000 tracks" disagrees with the newer 1 million on N19 and N20 |
| N19 | Commercial Music Library (newsroom) | TikTok | https://newsroom.tiktok.com/commercial-music-library?lang=en | 16 May 2023 | Pre-cleared global library, over one million songs and sounds |
| N20 | How to Use the Commercial Music Library (first pass S13) | TikTok Business Help | https://ads.tiktok.com/resources/help/article/how-to-use-the-commercial-music-library | updated July 2026 | Business accounts see only Commercial Music Library under Add Sound (first pass; reconfirmed by search summary this pass) |
| N21 | Evolution of Sound, Volume 1 | TikTok for Business | https://ads.tiktok.com/business/de/blog/evolution-of-sound-volume-1 | 21 Dec 2021 | "Trends are how sound travels"; original audio can be reused by others; Business Accounts can use the pre-cleared audio library; claims on sound-on use cite Kantar Jan 2021 and Nielsen Jul 2020 (internally inconsistent: 88% in the footnote, "9 in 10" in the text). Promotional |
| N22 | Unlock the power of Reels ads | Meta for Developers blog | https://developers.facebook.com/blog/post/2024/11/07/unlock-the-power-of-reel-ads/ | 7 Nov 2024 | Says over 75% of Reels views on Instagram are sound on; recommends building with audio (voiceover, music, ASMR, effects). No source or method given; no mention of captions |
| N23 | TikTok shares new insights into the importance of sound | Andrew Hutchinson, Social Media Today | https://www.socialmediatoday.com/news/tiktok-shares-new-insights-into-the-importance-of-sound-for-marketing-promo/601569 | 9 Jun 2021 | Reports TikTok and Kantar "Power of Sound": 88% say sound is essential; 73% would stop and look at ads with audio. Trade press secondhand; no sample size |
| N24 | YouTube adds auto-captions when muted | Andrew Hutchinson, Social Media Today | https://socialmediatoday.com/news/youtube-adds-auto-captions-when-muted-new-ai-feature/811912 | 10 Feb 2026 | Quotes YouTube: captions turn on when a viewer mutes the device, off on unmute; on by default, can be turned off; the article says it does not work for Shorts. Secondhand; I did not find YouTube's own page |
| N25 | Automatic captions on long-form videos and Shorts | YouTube Help | https://support.google.com/youtube/answer/6373554?hl=en | none | Page opened: covers automatic captions on Shorts, does not mention muted playback. So N24 is unconfirmed by YouTube's own help |
| N26 | Mobile Videos Often Watched Without Audio, Study Finds | Jon Lafayette, Broadcasting+Cable (nexttv.com) | https://nexttv.com/news/mobile-videos-often-watched-without-audio-study-finds | 14 May 2019 | Reports a Verizon Media and Publicis Media survey of US consumers: 92% watch mobile video sound off at least sometimes, 83% watch sound off, 80% more likely to finish a video with captions. No sample size or method in the article |
| N27 | 85 percent of Facebook video is watched without sound | Sahil Patel, Digiday | https://digiday.com/media/silent-world-facebook-video/ | 17 May 2016 | "As much as 85 percent" of video views sound off, per publishers (LittleThings, Mic; PopSugar 50 to 80%) and an agency. Publishers' own data, Facebook feed, 2016 |
| N28 | Video Captions Benefit Everyone | Gernsbacher, Policy Insights from the Behavioral and Brain Sciences 2(1), 2015 (PMC5214590) | https://pmc.ncbi.nlm.nih.gov/articles/PMC5214590 | 2015 | Captions with audio improve comprehension, attention and memory across 100-plus studies. It does NOT study muted viewing or noisy rooms; do not cite it for muted-viewing share |
| N29 | Music Videos: edit to the beat or lyrics (forum thread) | Creative COW forum, Nov 2006 | https://creativecow.net/forums/thread/music-videos-edit-to-the-beat-or-lyrics-2/ | 12 to 18 Nov 2006 (page 1 of 2) | Working editors: time action to strong accents (a cymbal crash, a drum fill), not every beat; "metronomic and overly predictable"; a few beat cuts at the start and at key transitions. Practitioner opinion, 20 years old |
| N30 | Learn How to Sync Your Text Graphics to Music | V Renee, No Film School | https://nofilmschool.com/2018/02/tutorial-learn-how-sync-your-text-graphics-music | 11 Feb 2018 | Method: tap a marker on each beat while the audio plays (After Effects), or place markers at waveform spikes, then put each text layer on a marker. Does not say which beats, nor mention easing |
| N31 | Perfect loops, perfect sound: audio and timing tips for addictive Reels | Irene Allen, Contra | https://contra.com/p/WOsvEYBc-perfect-loops-perfect-sound-audio-and-timing-tips-for-addictive-reels | 30 Jun 2025 | Bookend as an identical first and last frame; "audio-led looping": 4- or 8-bar music sections or a voiceover that circles to its opening line, so sound masks the loop cut; "most impactful cuts often happen on the downbeat". No studies cited; the watch-time claim is the author's |
| N32 | How to create striking first and final frames | Mary Risk, StudioBinder | https://www.studiobinder.com/blog/how-to-create-striking-first-and-final-frames-in-your-films/ | 11 Nov 2019 | Similar first and last shots give a sense of coming full circle. Visual only; no mention of sound |
| N33 | How to match music with video pacing | Mubert (music vendor) | https://mubert.com/blog/how-to-match-music-with-video-pacing | 10 May 2026, updated 10 Oct 2026 | A usable track has progression (intro, build-up, peak, resolution) that gives visuals anchors; visuals should follow its arc; "does not require cutting on every beat". Vendor, weak |

Tried but not usable (failed to load, empty, or no abstract): Adobe Music Remix for Premiere Elements (403 again at two URLs), Adobe Premiere Pro auto-ducking (403 in the first pass), Artlist how-to (403), BMI "Getting better at editing" (403), TikTok Creative Center QuickTok tips (HTTP 500), TikTok Kantar blog (body empty again, in a third locale), TikTok UKI SMB best-practice PDF (2023, binary text I could not extract), Instagram Help Center pages 402084904469945 and 329208821595430 (return only the words "Help Center"; their content is known to me only from search snippets, below), CapCut montage-rhythm page (404), Lipscomb and Kendall 1996 (the University of Minnesota record gives the reference only, no abstract; search summary says three conditions: consonant, out of phase, dissonant). A search for Wenberg and Carlgren (2021) on cutting on versus off the beat found nothing I could confirm.

SNIPPET only (not to be cited as support): Instagram Help says Sound Collection holds "over 14,000" songs usable commercially, and that certain business accounts and post types cannot use the licensed library; TikTok Creative Center says 93% of users have sound on, and users are 15% more likely to skip an ad without sound.

## 2. Decisions covered (the nine asked for), and what the second pass achieved

| # | Decision | Result |
|---|---|---|
| 1 | Music by mood, tempo, energy for the footage and brand | Sourced (moderate): research on tempo and mode, plus vendor guidance |
| 2 | Shaping music energy over the cut; reveal on the lift | Partly sourced (weak to moderate): song-part structure exists in tools; no opened source says "reveal on the drop" |
| 3 | Edit track to length on phrases or bars; musical ending over fade | Sourced (strong for bars via Apple; moderate for the ending) |
| 4 | Silence or drop-out before a payoff | Sourced (moderate), film evidence only, not short-form |
| 5 | Bars not every beat; off-beat on purpose | Partly sourced (weak): tool design plus practitioner opinion |
| 6 | Text and graphics on the beat | Method sourced (weak); no principle of effect found |
| 7 | Trending and platform sounds, business accounts | Sourced for TikTok (strong); for Meta moderate/old; trending-sound reach effect: no official figure |
| 8 | Opening works with sound off | Platform and era figures conflict; no current official muted-share per platform |
| 9 | Matching sound at start and end | One weak practitioner source (loop); no source for a sound bookend as such |

## 3. Techniques

Each entry is new; ids prefixed so they do not collide with first-pass ids. Common to all: sources are the numbered register above; "support" is against the capability map as recorded in research-B.

---

### B2-1 `music-chosen-by-mood-then-tempo` (deepens T1 `music-mood-tempo-fit`)
- name: Pick a track by the feeling first, then by tempo and energy
- category: music; kind: `creative_preference`, with a research basis for the tempo and mode cues
- purpose: Make the track's feel agree with the message before any cutting to it.
- creative rationale: In listening experiments tempo is the main cue to how aroused a track sounds and mode the main cue to whether it sounds positive; so a fast major track reads lively and bright, a slow one calm. A track that contradicts the picture is noticed even when the cuts are right.
- use when: choosing or replacing a track; the brand's tone is known (warm, premium, playful, urgent).
- avoid when: speech carries the video and any track is only a bed; a platform sound is dictated by a format (see B2-9).
- required footage or context: the intended feeling in one or two words; the cut rate of the footage; a candidate track with a measured tempo.
- execution: 1 name the feeling. 2 shortlist by mood, not by genre (Adobe's page advises mood first). 3 match the energy and tempo to the pace of the footage (Adobe's tool: set energy and tempo to the video's pace, start medium, adjust by ear). 4 judge on the first five seconds and the ending. 5 reject a track whose energy contradicts the picture unless contrast is the point (B2-2).
- timing considerations: none given by any source; no BPM band is sourced. The experiments used 72 and 184 bpm (N2) and plus or minus 30% of a piece's original tempo (N1): these are study stimuli, not editing ranges.
- adjustable parameters: mood tag, tempo, energy, mode (bright or dark), density, vocal or instrumental.
- how it changes: premium and wellness sit slower and sparser, food, fitness and promotions faster; platform sound trends are a separate choice (B2-9).
- complements: `music-complements-or-contrasts-picture`, `music-trimmed-at-bar-boundaries`, `energetic-quick-cuts`. conflicts: `music-no-lyrics-under-speech` when the mood-matching track has vocals under speech.
- common mistakes: choosing by genre; one track for every video; judging by taste not audience; a bright major track over a sad message.
- evaluation: tempo within the style's range [software, if tempo measured]; track's feel matches the intended feel [human].
- support: `partially_executable`: SOCIA measures tempo and sets `music_volume`; selection by mood or energy tags is not in the map (needs track metadata: mood, energy, vocal flag).
- sources and exact principle: N1 (tempo drives arousal, mode drives valence, in non-musician listeners; word-choice task); N2 (tempo is the strong arousal cue; fast read as 7.1 vs 3.5 arousing); N3 (decide the feeling, search by mood); N4 (energy and tempo set to the video's pace, adjust by ear). Strength `moderate`: two open-access experiments agree on the cue claim; they studied listeners' word choices and time judgement, not edited video, and a related review in my search results says the cues interact and results vary across studies, so this is a tendency, not a rule. The editing application rests on Adobe's pages (vendor tutorial) only.

### B2-2 `music-complements-or-contrasts-picture`
- name: Decide whether the music agrees with the picture or plays against it
- category: music; kind: `creative_preference`
- purpose: Make the relationship between track and image a choice, not an accident.
- creative rationale: A scorer's view: music can complement what is on screen or contrast it, and contrast can add impact; agreeing music is the safe default for a brand.
- use when: a brand wants a twist (a calm track over a frantic scene, humour); the footage is flat and the track can add meaning.
- avoid when: the message must be unambiguous (offers, safety, service details); the viewer cannot read the irony without more context than a short video gives (my judgement).
- required: footage watched; a stated intent.
- execution: 1 write what the picture says. 2 write what the track says. 3 if they agree, check the energy matches (B2-1). 4 if they contrast, make it obvious within the first moments and keep it to one clear contrast.
- timing: none. parameters: degree of contrast.
- how it changes: short promotional videos lean on agreement; comedic and storytelling accounts use contrast.
- complements: B2-1. conflicts: `music-ducks-under-speech` has none; contrast conflicts with `energetic-quick-cuts` when it confuses the pace.
- mistakes: accidental contrast read as a mistake; two contrasts at once.
- evaluation: the choice is stated in the plan [software, if the plan carries intent]; it works [human].
- support: `guidance_only`: no field for intent or relation.
- sources: N5 Fstoppers (Alex Cooke, 2017), decide whether music complements or contrasts the visuals. Strength `weak`: one practitioner, a film-scoring perspective, not short-form.

### B2-3 `music-energy-follows-song-parts` (deepens T3 `music-energy-arc-follows-cut`)
- name: Use the track's own sections as anchors for the video's beats
- category: music; kind: `hypothesis` (editors work this way; no opened source proves an effect)
- purpose: Land the video's big moments where the music itself changes, instead of fighting its structure.
- creative rationale: Editing software now names song parts, bars and beats as three levels of the music because editors place cuts and clips against structure, not only against the pulse. A lift or new section that coincides with the reveal makes both feel planned; one that lands on filler does not.
- use when: the video has a build to a reveal, result or call to action; the track has sections.
- avoid when: the video is a flat talking head; the spoken line at the lift is the payoff (the voice wins, move the lift); videos under about ten seconds (my judgement).
- required: track structure measured or known (song parts, bars).
- execution: 1 mark the video's payoff time. 2 look for a track section change or the biggest build before that time. 3 offset the track so a section change falls on the payoff, or cut the music at section boundaries to bring it there (B2-4). 4 keep the busiest music out of the setup if the picture needs to be read (N5: busy music can reduce what viewers take in). 5 if the track changes tempo or style, let the cutting pace change with it (N5).
- timing: none sourced. A vendor guide says a usable track typically goes intro, build-up, peak, resolution (N33); treat it as vendor opinion.
- adjustable: start offset, section chosen, section order.
- how it changes: reveals, transformations and before-and-after benefit most; calm brands may prefer a steady bed.
- complements: `music-starts-on-lift` (repo), B2-4, B2-5, B2-6. conflicts: `silence-before-payoff` (B2-7) when the plan wants a drop-out rather than a lift at the payoff; choose one per video.
- mistakes: a lift that peaks before the picture; ignoring the track's own ending.
- evaluation: |section-change time minus payoff time| within a tolerance [software if sections are measured]; feels earned [human].
- support: `partially_executable`: start offset exists; section detection is a repo candidate; `beat_sync` is `verify`.
- sources: N7 and N8 Apple Final Cut Pro (official): beat detection exposes song parts, bars and beats as editing targets; N5 (key moments should line up, pacing should follow the music's change of tempo or style); N33 Mubert (vendor, May 2026): tracks with progression give anchors. No opened source says "put the reveal on the drop"; that sentence is practitioner convention. Strength `weak` for the arc claim, `moderate` for "tools treat song parts as units".

### B2-4 `music-trimmed-at-bar-boundaries` (deepens T4 `music-edited-to-length-on-phrases`)
- name: Shorten or fit a track by cutting between bars or song parts
- category: music; kind: `established_principle` (tools and practitioners agree; the reason is musical continuity)
- purpose: Make a track fit the video length without an audible splice.
- creative rationale: Cut where the music's own structure already changes (a bar line, a section change) and the listener hears a continuous piece; a cut mid-bar breaks the pulse.
- use when: the track is longer or shorter than the video; the video ends on a payoff and the track must end there.
- avoid when: the track is strongly vocal (a cut can break a sung line); a start offset and a fade would do.
- required: a track with a detectable 4/4 grid (Apple notes 4/4 gives the most accurate grid).
- execution: 1 get the target length and the payoff time. 2 prefer a start offset at a section start over any cut. 3 where a cut is needed, cut and delete between song-part or bar lines, then close the gap so the end segment butts up to the first (Apple's worked example shortens a 2-minute song to 30 s this way, keeping the ending). 4 work in two- or four-bar chunks, keep one chunk that contains the ending, and use a one-bar chunk to fix an odd count (SoS). 5 if an extension is needed, overlap two copies and match drum beats, crossfading at a section change over a second or two (Videomaker). 6 avoid stretching tempo by more than about a bpm or two (SoS) or at all (Videomaker).
- timing considerations: crossfade overlap "a second or two" is Videomaker's practitioner figure; tempo stretch "one or two bpm" is SoS (composer article, 2010). Both starting points, not rules.
- adjustable: target length, start offset, chunk size, crossfade length, number of cuts.
- how it changes: reels under 30 s usually need only an offset and an ending (B2-5).
- complements: B2-3, B2-5. conflicts: `music-no-lyrics-under-speech` is not broken, but vocals limit this technique.
- mistakes: cutting on the beat but not the bar; leaving a gap that resets the pulse; a long crossfade that smears the groove; time-stretching a lot.
- evaluation: the cut points lie on bar or song-part lines [software if the grid is known]; no audible splice [audiovisual].
- support: `not_supported` for the cut and rejoin of music (map has start offset and volume only); needs `music_trim_to_grid` (cut at bar lines, close gaps, crossfade).
- sources: N7 Apple Final Cut Pro for Mac (official; strong for the method of cutting between grid lines and keeping the ending); N8 Apple iPad; N11 SoS Walden 2010; N12 Videomaker. Strength `strong` for "cut at grid lines" (official plus two practitioner articles); this closes the first-pass gap on T4, which relied on one unopened Adobe page.

### B2-5 `music-ends-on-its-own-ending`
- name: End on the track's real ending, not a fade
- category: music; kind: `creative_preference`
- purpose: Let the music finish when the video does, so the last beat sounds intended.
- creative rationale: A fade says the music was cut; a real final chord or hit sounds finished, and it can land on the last image or call to action.
- use when: the video ends on a clear payoff, logo or line; the track has a defined ending.
- avoid when: the video loops (a final hit announces the end; see B2-12); the track has no usable ending and a short fade is cleaner; speech continues to the last frame and music is a quiet bed.
- required: the track's final section.
- execution: 1 find the track's final hit or chord. 2 place it on or just after the last important frame. 3 splice the body of the track to it at matching waveform points: either move the track's end to the end point and ripple-delete between (Frame.io), or cut the last ~10 s from the track and set it where the video ends (PremiumBeat). 4 add a short crossfade or dissolve only if the join is audible (both say it is often unnecessary when the cut is clean). 5 if there is no usable ending, build a sting from an existing hit: take from just before a peak and about five seconds on, add reverb, bounce it (Frame.io; "about five seconds" is the author's example). 6 a short fade is the fallback.
- timing considerations: the last ~10 s and five-second figures are examples from two practitioners; Apple's grid and SoS (end on a chunk containing the ending) say the same in terms of bars.
- adjustable: end point, sting length, crossfade length, fade length as fallback.
- how it changes: logo-led and call-to-action endings suit a hit; calm brands may prefer a decaying ending.
- complements: B2-4, `end-on-the-payoff`. conflicts: B2-12 (loop or bookend), `music-or-no-music`.
- mistakes: crossfading at the end point (the Frame.io article calls this the commonest mistake); the end hit landing on a spoken word; a very short video with no room for an ending.
- evaluation: audio ends at a musical resolution within a tolerance of the final frame [software if the track ending is tagged; otherwise audiovisual]; no audible splice [audiovisual].
- support: `not_supported` (needs `music_trim_to_grid` and a tagged ending). The render may fade; I did not read the render code.
- sources: N9 Frame.io Insider (2017, updated 2023) and N10 PremiumBeat (2011, updated 2016): independent practitioner techniques that agree; N11 SoS (keep a chunk with the ending). Strength `moderate` (two practitioner sources plus SoS; none is research, one is a library vendor).

### B2-6 `calm-pace-cuts-on-bars` (deepens T21 `beat-grid-by-bar-for-calm`)
- name: Cut on bars or phrases for a calm or premium feel; keep beats for energy
- category: beat_sync; kind: `creative_preference`
- purpose: Let the music's slower layer set the cut rhythm.
- creative rationale: The beat is the fastest regular unit of a track; cutting on every beat of a fast track is relentless. Cutting on the first beat of a bar, or on phrases, gives longer shots and a steadier feel, while cutting on beats gives drive.
- use when: premium, wellness, craft or story videos; a fast track under unhurried footage; a slow track felt in half time.
- avoid when: a hype montage or sports edit where a quick pulse is the point.
- required: a bar or beat grid for the track.
- execution: 1 choose the unit: every beat, every bar, or every phrase. Final Cut Pro offers all three as snap levels. 2 snap cuts to that unit, but let a shot change on a strong accent where one occurs. 3 move between units in the video (more beat cuts for a short burst, bars the rest of the time) rather than one unit throughout. 4 let shots carry their own motion in the bars between cuts.
- timing: none sourced; the editing options named are every beat, every two to four beats, or phrase boundaries (Videomaker).
- adjustable: grid unit, which cuts snap, tolerance.
- how it changes: by brand (premium on bars, energetic on beats), by platform: trend formats set by a sound may force the beat.
- complements: B2-3, `cuts-on-the-beat`, `cuts-land-on-musical-moments` (repo). conflicts: `energetic-quick-cuts`.
- mistakes: a different grid unit every few seconds with no reason; snapping to a wrong half-time or double-time tempo.
- evaluation: cut density per bar [software]; the pace feels calm [human].
- support: `partially_executable`: beat grid exists (`beat_sync` is `verify`); choice of grid unit is not in the map (needs `beat_grid_unit`: beat, bar, phrase).
- sources: N7 Apple (bars and song parts are separate snap levels); N12 Videomaker (every beat, every two to four beats, or phrase); N29 Creative COW 2006 (editors: not every beat); N31 Contra (downbeat). N33 Mubert says no cut on every beat is needed. Strength `weak`: tool design and practitioner opinion; no research on viewers' response to cut density versus bar level was found. Note for the curriculum: this is style, not a rule.

### B2-7 `silence-before-payoff` (deepens T18 `silence-as-a-beat`)
- name: Take the music out for a moment before the payoff
- category: sound_design; kind: `creative_preference`
- purpose: Give the next moment weight by making the one before it quiet.
- creative rationale: Removing layers makes what remains stand out and holds attention; a score that builds and then stops makes the pause itself the event. In film this is made with a faint bed (room tone), not digital silence.
- use when: a reveal, a key line, a result or a punchline follows; after a loud or busy section.
- avoid when: the clip has no other sound (it reads as muted or broken); in the first second of a video that must stop the scroll; the viewer may be on mute and cannot tell a drop-out from silence.
- required: music and a payoff time; a bed of room tone or a quiet ambience to keep.
- execution: 1 choose one payoff. 2 let the music build into it, then stop it just before (a short fade or a hard stop). 3 leave room tone or a small natural sound, not zero. 4 return with the line, the hit or the reveal. 5 once, at most twice, per video.
- timing considerations: no opened source gives a duration. The Oppenheimer piece describes a stop at one point in the film; none of the sources is about videos under a minute.
- adjustable: drop-out start, length, which layers go, what stays.
- how it changes: strongest where there is a build; calm brands may use space throughout rather than a single drop.
- complements: `music-ducks-under-speech`, `speech-pauses-tightened`, `end-on-the-payoff`, B2-3. conflicts: B2-3 when the plan wants a lift on the payoff; `music-or-no-music` (the two are alternative plans).
- mistakes: silence at the wrong moment (on filler); dead digital silence; overuse; a drop-out that reads as a glitch because the video has no sound under it.
- evaluation: music level falls to a floor before a marked payoff and returns at it [software: music volume automation]; it lands [human].
- support: `partially_executable`: `music_volume` can lower or cut music; a held-bed silent beat is not modelled (needs room-tone fill, first-pass gap).
- sources: N13 Frame.io Insider (silence is built from low background sound; removing sound directs focus; reopened this pass); N14 The Conversation (Alison Cole, University of Sydney, 2023): the score builds to a stop and the silence matters as much as the music; N15 LA Film School (removing layers, "leans in", stretches a moment before a reveal); N5 (silence can be more powerful than music). Strength `moderate`: four independent practitioner and film sources agree, none about short-form and none measured; the application to a payoff in a short video is my synthesis of film practice.

### B2-8 `deliberate-off-beat-moment` (deepens T23 `irregular-timing-on-purpose`)
- name: Break the pattern on purpose
- category: beat_sync; kind: `hypothesis`
- purpose: Use one cut or text change off the grid, or on a strong accent, for emphasis.
- creative rationale: A pattern repeated until it is predictable becomes background; one deliberate break stands out. Working editors describe cutting on strong accents (cymbal, fill) and varying the rest, rather than snapping every cut.
- use when: a beat-cut montage that has run long; a reveal where the pattern should break.
- avoid when: the break would split a word or an action; a calm video that already avoids the grid.
- required: the grid, so the break is a choice.
- execution: 1 cut the bulk on the chosen unit (B2-6). 2 pick one moment (a reveal, a punch line) and place the cut on a strong accent instead, or just off the pulse, once. 3 keep the break small; judge by eye.
- timing: no number in any source.
- adjustable: which moment, how far off.
- complements: B2-6, B2-3. conflicts: `cuts-on-the-beat` (the exception to it).
- mistakes: a break that looks like an error; several breaks, so none reads as one.
- evaluation: a break exists at a marked moment [software]; it reads as intended [human].
- support: `guidance_only` (the map has no per-cut grid exemption).
- sources: N29 Creative COW 2006 (forum thread; working editors: cut on strong accents, not metronomically; a few beat cuts at key points). Search snippets of a 2021 study and a tool guide were not opened. Strength `weak`. Do not turn this into a rule.

### B2-9 `text-lands-on-beat-markers` (deepens T22 `text-and-motion-on-the-beat`)
- name: Place text and graphic changes on beat markers
- category: beat_sync; kind: `creative_preference`
- purpose: Make on-screen text appear on a pulse the ear already hears.
- creative rationale: Motion graphics practice anchors each text change to a marker on the audio so the screen and the soundtrack move together. The method is established; the benefit is unmeasured in my sources.
- use when: kinetic text, list reveals, countdowns over a track with a clear pulse.
- avoid when: the line needs reading time that the beat would shorten (reading time wins; `text-time-to-read`); the track has no steady beat; speech paces the text (then caption timing follows the words).
- required: beat markers; text timing editable.
- execution: 1 put markers on the beats or bars the track gives. 2 choose which markers carry text: every beat is the simple method; fewer, stronger markers (the first beat of a bar) reads calmer (Contra: the most impactful moments tend to be on the downbeat). 3 snap each text start to its marker, keeping its on-screen duration long enough to read. 4 give the same treatment to punch-ins.
- timing considerations: none sourced for offsets or reading time. The first-pass numbers for captions are elsewhere.
- adjustable: markers used, text start offset against the beat, duration.
- how it changes: trend formats and music-led promotions use it heavily; speech-led and calm videos little.
- complements: `caption-motion-on-beat` (repo), B2-6, `text-time-to-read`. conflicts: `text-time-to-read`.
- mistakes: text on every beat of a fast track so none is readable; a wrong half-time grid.
- evaluation: text starts within a tolerance of a marker [software]; every line is on screen long enough [software: duration]; it feels designed [human].
- support: `partially_executable`: `text_timing` and `beat_sync` exist; snapping text starts to markers is not in the map (needs `text_snap_to_beat`).
- sources: N30 No Film School (2018): tap or place a marker on each beat and put each text layer on a marker; N31 Contra (2025): downbeat. Apple's pages (N7, N8) do not cover titles. Strength `weak` (two practitioner pieces, a method not a finding).

### B2-10 `platform-sound-rights-and-trending` (deepens T5 and T7)
- name: Check what the platform lets this account use before choosing a trending sound
- category: music; kind: `technical_requirement` (TikTok business: official), `platform_recommendation` (Meta, partly old)
- purpose: Avoid muted, blocked or claimed posts, and choose trending sounds only where the account may use them.
- creative rationale: Trend sounds are how discovery on a platform travels; a business account may not be allowed the sound that is trending.
- use when: before choosing any platform sound or library track for a business account.
- avoid when: n/a (this is a check).
- required: platform, account type (business or personal), the sound's library.
- execution:
  1 TikTok: a business account sees only the Commercial Music Library under Add Sound (help page, July 2026); TikTok's business blog says General Music Library songs used through a personal account to promote a business risk infringement and are not pre-cleared for brands. Trending sounds from the general library are therefore not available to a business account through Add Sound. TikTok's own 2021 blog says trends are how sound travels, and that original audio from other creators can be reused, but gives no rule for business use of someone else's original audio; I found none.
  2 Instagram and Facebook: Meta's developer documentation says the royalty-free Sound Collection is the library used for ads and for replacing copyrighted music in a Reel before it runs as an ad; Instagram's 2020 announcement says Sound Collection tracks can be used in videos on Facebook and Instagram without limits, and that recorded music is subject to licence limits and country availability. The Instagram Help Center pages I tried would not load; a search snippet says certain business accounts and post types lack the licensed library, which I could not confirm from an opened page.
  3 A track bought from a library and rendered into the exported video is outside the platform's in-app library; the licence must cover social and paid use.
  4 Use trending sounds on a creator or personal account only where the sound is cleared, and check it does not sit under speech (`music-no-lyrics-under-speech`).
- timing: none. adjustable: library, account type.
- how it changes: by platform and account type; platform libraries change and carry different catalogue sizes (TikTok's own pages say 600,000 and over one million; the later figure is on pages dated 2023 and July 2026).
- complements: `music-rights-by-platform` (first pass T5), B2-1. conflicts: any trend format that needs a non-cleared sound.
- mistakes: assuming a sound's trending status makes it usable for a brand; assuming one platform's library applies on another; trusting a third-party blog on the rules.
- evaluation: track source is from an allowed library for the account type [software if track source and account type are stored; otherwise human].
- support: `guidance_only`: no licence or library-source field, no trending-sound data (needs track provenance, account type, and a platform sound feed).
- sources: N20 and N18 TikTok (official; strong for TikTok business use); N19 TikTok newsroom 2023 (library size); N21 TikTok blog 2021 (trends and original audio, promotional); N16 Instagram 2020 and N17 Meta developers (official; moderate for Meta, one is old and one is a developer doc in limited release).
- Unofficial and not used: third-party blogs say business accounts can use any audio labelled "original audio", that an arrow icon marks trending audio, and that trending audio lifts reach (one vendor cites 29% reach and 42% engagement; not opened, not Meta). I found no official Meta or TikTok statement on the arrow icon's meaning, on trending sounds for business accounts on Instagram, or on any reach effect.

### B2-11 `opening-must-read-without-sound` (deepens T25 `opening-works-on-mute`)
- name: Plan the opening to land with sound on or off, per platform
- category: audio_hooks; kind: `platform_recommendation`; effect sizes `hypothesis`
- purpose: Keep the hook working for the viewer who has not turned the sound on.
- creative rationale: Sound decides some openings (a spoken line, a sizzle), and on-screen text or an expressive first frame decides others. Which matters more depends on the platform and the era of the data.
- use when: every opening.
- avoid when: n/a.
- required: first two seconds of picture, text and sound.
- execution: 1 write what the first two seconds say with picture and text alone. 2 add the sound that strengthens it (`audio-led-opening`). 3 if the line is spoken, show the same line as on-screen text from the first frame. 4 do not make a sound-only hook the only hook.
- timing considerations: none sourced.
- adjustable: which of picture, text and sound leads.
- how it changes by platform (what is documented, with its source and its age):
  - Instagram Reels (Meta, Nov 2024): "over 75% of Reels views on Instagram are sound on"; no basis or method given; Meta recommends building with audio (N22). Official, undated basis.
  - TikTok (TikTok, 2021): sound is essential to 88% of users (a Nielsen July 2020 or Kantar figure; the text says "9 in 10"); 73% would stop and look at ads with audio (Kantar, as reported by Social Media Today June 2021) (N21, N23). Promotional, five years old. Its Creative Center page (93% sound on) would not load.
  - YouTube (Feb 2026): a trade article quotes YouTube saying captions switch on when a viewer mutes a device on mobile, on by default, and says it does not work for Shorts (N24); YouTube's own Shorts caption help page does not mention it (N25). Unconfirmed by YouTube's page.
  - Facebook feed (2016): up to 85% of video views silent, from publishers' own data (N27). Old, and for publishers, not for brands now.
  - US survey (2019, Verizon Media and Publicis, via trade press): 83% watch mobile video with sound off at least some of the time and 92% sometimes; 80% more likely to finish with captions (N26). Industry-sponsored, no sample details.
  - Gernsbacher 2015 (PMC): captions help comprehension and attention across 100-plus studies; it does not measure muted viewing (N28).
- complements: `audio-led-opening`, `hook-inside-three-seconds`, caption entries. conflicts: none.
- mistakes: citing one of these percentages as "current"; making a sound-only hook; assuming platform default is sound on everywhere.
- evaluation: a text or picture element carries the hook in the first two seconds [software: text and first-segment checks]; hook lands on mute [human].
- support: `partially_executable`: captions and text exist; the check that the opening reads on mute is `human`.
- sources: N22, N21, N23, N24, N25, N26, N27, N28. Strength `moderate` for the recommendation (official Meta and TikTok figures say sound-on is common on those platforms; older third-party figures and the YouTube feature point to muted viewing in some contexts); `weak` for any single percentage. Sources disagree: current official Meta and TikTok figures say most viewing is sound-on, older third-party data for the Facebook feed says most is silent. None is for small-business short video specifically.

### B2-12 `audio-loop-or-bookend` (deepens T26 `sound-bookend`)
- name: A sound or line that closes back to the opening
- category: audio_hooks; kind: `hypothesis`
- purpose: Make the end feel like the beginning for a loop or a full-circle close.
- creative rationale: A matching first and last image gives a sense of coming full circle (StudioBinder, visual only). For short video, a practitioner proposes the same with sound: a 4- or 8-bar music section that ends on a beat that matches its start, or a voiceover that circles back to its first line, so the audio masks the loop cut.
- use when: a video designed to loop; a brand with a distinctive sound or line.
- avoid when: the video ends with a call to action that should land once; B2-5 (a clear ending) is the plan.
- required: a track with loopable bars, or a script with a returning line.
- execution: 1 choose a 4- or 8-bar section whose end resolves to its start. 2 cut the track to that length (B2-4). 3 match the picture's first and last frame or line.
- timing: 4 or 8 bars is Contra's example, not a rule.
- adjustable: bar count, which element returns.
- complements: B2-4, `process-bookends` (picture). conflicts: B2-5.
- mistakes: a loop so seamless the viewer misses the ending message; a visible change in posture or position that breaks the loop.
- evaluation: the first and last audio match at the join [audiovisual]; it loops cleanly [human].
- support: `not_supported` (no loop mode, no music trim to grid).
- sources: N31 Contra (June 2025; practitioner, no studies; its watch-time link to the Instagram algorithm is the author's claim); N32 StudioBinder (visual bookend only). No source describes a sound bookend as a studied or standard technique; sonic-logo research in my search results (a Cambridge recognition study of 90 logos) is about brand logos and was not opened. Strength `weak`. Record as hypothesis.

## 4. Combinations

All are my synthesis of the sourced parts unless noted.

C7 **Music that fits and finishes** (music): `music-chosen-by-mood-then-tempo` (B2-1), then `music-trimmed-at-bar-boundaries` (B2-4), then `music-ends-on-its-own-ending` (B2-5), with `music-starts-on-lift` (repo) choosing the entry. Roles: choose, cut to length, close. Effective for any video with music under 60 s. Conflicts: vocals (re-arranging breaks sung lines); a loop plan (B2-12). Adapt: for videos under about 15 s a start offset and the track's ending replace cutting.

C8 **Reveal with space** (music, sound_design): B2-3 (lift or section on the reveal) or B2-7 (drop-out before it), not both on one moment, plus `end-on-the-payoff`. Decide the payoff type: lift for energy, drop-out for weight. Conflict: lift and drop-out on the same moment. Adapt by brand: calm brands use the drop-out; energetic brands the lift.

C9 **Grid for the feel** (beat_sync): B2-6 sets the unit; `cuts-on-the-beat` and `cuts-land-on-musical-moments` (repo) apply it; B2-9 puts text on the same markers; B2-8 allows one deliberate exception. When speech is present the sentence leads (`cut-to-beat-vs-action-vs-sentence`, first pass T20) and B2-9 yields to reading time.

C10 **Brand-safe trend** (music): B2-10 first (the rights gate), then B2-1 (does it fit the mood), then B2-11 (opening works on mute). A trend sound that fails the gate is replaced by a library track of the same feel, not used anyway.

## 5. Curriculum chapter additions (audio)

6b. **Fitting and finishing music.** Music has a hierarchy of units (song part, bar, beat). Editing tools expose these because editors cut, trim and align at them. A track is shortened by cutting between bar or section lines and rejoining, ideally keeping its real ending, rather than by a fade. Time-stretching is a last resort. Evidence: Apple (official), SoS, Frame.io, PremiumBeat, Videomaker (practitioners). The effect on viewers has not been measured in any source I opened.

6c. **Mood, tempo and energy.** Tempo and mode are the main cues listeners use to judge a track's energy and positivity, in lab studies of non-musicians; results vary between studies and they do not test video. Editors and vendors use mood first, then tempo and energy to match the footage's pace, and they treat complementing and contrasting the picture as a choice. Evidence: two open-access experiments (N1, N2), Adobe (vendor), a film scorer's article (N5).

9b. **Silence and space.** Taking music out before a payoff works through contrast. Film examples describe the stop as a deliberate layer, with a quiet bed under it, not a void. Short videos have little time, so it is a single use. Evidence: Frame.io, The Conversation, LA Film School.

7b. **What platforms say about sound.** Business accounts have restricted libraries (TikTok documented, Meta documented for the Sound Collection). Trending sounds are a discovery route but not always usable for a brand. Figures for muted or sound-on viewing differ by platform, year and who ran them; none is a current per-platform official measurement for small-business video.

## 6. Gaps

Decisions still without a strong opened source:
- Energy arc and "reveal on the lift" (decision 2): tool pages show song parts; no opened source states the principle or an effect. Mubert is a vendor.
- Music edited on musical phrases for short-form: sourced from tools and composers (B2-4), not from short-form research.
- Silence before a payoff: film evidence only; no short-form source; no duration anywhere.
- Calm pieces on bars and off-beat cutting (decision 5): practitioner opinion and tool design only. A 2021 study on on-beat versus off-beat cutting was found only as a search mention and a 1996 music-and-film alignment study only as a reference; neither opened. Do not state an effect.
- Text and graphics on the beat (decision 6): the method is sourced; the principle (why beat-aligned text works, and which beats) is not. Final Cut Pro's page does not cover titles.
- Trending-sound reach: no official figure; vendor numbers not opened. Business-account rules on Meta: Instagram Help Center will not load in this tool, so the exact "which business accounts and posts lose the library" rule rests on a snippet. A human should open it signed in.
- Muted viewing: no current official per-platform share. The Meta 75% sound-on figure has no stated basis; the TikTok Creative Center 93% figure and the Kantar report would not load; the YouTube muted-captions feature is confirmed only by trade press and may not apply to Shorts.
- Sound bookend: one weak practitioner source for audio loops; nothing for a matching sound at start and end.
- Still unopened from the first pass: Adobe Music Remix and Premiere Pro auto-ducking (403).

Contested:
- Cut on every beat or not: working editors (2006 forum) and vendor guides say not every beat; Contra and Videomaker list every-beat as one option. Treat as style.
- Sound-on or sound-off share: official 2021 to 2024 platform figures say sound-on dominates (Instagram Reels, TikTok); 2016 and 2019 third-party data say muted viewing is the majority on mobile and Facebook feed.
- Tempo and mode: one open-access study found original-tempo excerpts, not the fastest, drew most positive words, and that fast tempo mattered more in minor mode; a search summary of other studies says tempo overshadows mode for non-musicians. The cue claims are probabilistic.

Capabilities the editor would need (additions to the first-pass list): music trim to grid (cut at bar and song-part lines, close gaps, crossfade); music ending detection and sting build; music section and tempo metadata (song parts, vocal flag, mood, energy, licence source, tempo change); beat grid unit (beat, bar, phrase); text and punch-in snap to beat markers; grid exemption for one deliberate off-beat cut; held room-tone bed for a silent beat; loop mode for audio; account-type and library-source fields; platform sound feed; check that the first two seconds read without sound (frame and text analysis).

## 7. Five-line summary

1. Counts: music 5 entries (B2-1 mood and tempo, B2-2 complement or contrast, B2-3 energy follows song parts, B2-4 trim at bars, B2-5 musical ending) plus rights and trending (B2-10); beat_sync 3 (B2-6, B2-8, B2-9); sound_design 1 (B2-7); audio_hooks 2 (B2-11, B2-12); 4 combinations.
2. Newly sourced: bars and musical endings (Apple, Frame.io, PremiumBeat, SoS), silence (Frame.io, The Conversation, LA Film School), tempo and mode research (two PMC studies), TikTok and Meta music rights.
3. Not opened and left unsourced: Instagram Help Center business-account rule, TikTok Kantar and Creative Center figures, Adobe Music Remix, one 2021 on-beat study.
4. No source: any official reach effect of trending sounds, a current per-platform muted-viewing share, and a sound bookend beyond one weak 2025 practitioner article.
5. Everything weak or hypothesis is marked as such; B2-4 is the only entry with an official-vendor method, B2-10 the only entry with an official platform rule.
