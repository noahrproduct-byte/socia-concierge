# Phase 4 research A: media management, cinematography, colour, shot selection, quality control

Researched 2026-12-07. Every URL below was fetched and read by me on that date unless marked "not fetched". Quotes are under 15 words. Short-form vertical video for small businesses and creators is the frame throughout. Nothing here is legal advice.

Read first in the repository (ws-rules, read-only): `lib/editingKnowledge/types.ts` (TECHNIQUE_CATEGORIES), `lib/editingKnowledge/capabilities.ts` (the capability map), `seed/techniques.ts` and `seed/heldBack.ts` (existing ids), and the Phase 4 fill brief. Existing ids I did not duplicate: `shot-needs-a-reason`, `one-action-shown-whole` (shot_selection), `clean-cut-no-glitches` (quality_control), plus `cut-on-action`, `screen-demo-zoom-fade`, `demo-steps-held`, `no-shot-drags`, `hard-cuts-by-default`, `hero-shot-first` (other categories, used as complements). Repo candidates already queued for my categories and not repeated: `one-take-per-line`, `slow-push-or-hold`, `punch-in-for-variety`, `filming-direction-names-spot-and-camera`, `grade-only-to-fix`, `one-hue-one-accent`, `inspect-the-render`. I use them only as complements or conflicts.

## Capability map: what applies to my categories

From `capabilities.ts`: `cut_trim_reorder` full; `punch_in` full; `transitions` full; `l_cut` full; `text_slot`, `text_timing`, `caption_placement` full; `broll_over_voice` partial (muted B-roll only, placed by themes); `speed_change` partial; `speed_ramp` and `beat_sync` verify; `color_grade` partial (theme grade, measured correction `lookAuto`; the preview drops the grade and shows a CSS approximation, the export draws it in WebGL); `short_shot` none (nothing under 0.8 s).
The map has NO entry for: stabilisation, per-shot crop or reposition (reframe), white balance or exposure controls the person or SOCIA can set, scopes or measured luma/legal range, HDR detection or tone mapping, clip logging or metadata, duplicate detection, proxies, rights records, export spec checks. I name the missing capability in each entry (proposed names are mine, not in the map): `stabilize`, `reframe_position`, `color_correct_manual`, `shot_match_color`, `frame_measure` (luma, chroma, range, black/flash frames), `hdr_detect_tone_map`, `clip_log`, `duplicate_take_detect`, `rights_record`, `export_spec_check`, `cursor_highlight`.

## Sources used (id, then fields)

- S1 "50+ Types of Camera Shots, Angles, and Techniques", StudioBinder, 2025-01-13. https://www.studiobinder.com/blog/ultimate-guide-to-camera-shots/ . Sections: Shot Size, Camera Angles, Camera Movements.
- S2 "What is the 180-degree rule", StudioBinder, 2025-03-05. https://www.studiobinder.com/blog/what-is-the-180-degree-rule/ . Sections: Why it matters; Breaking the rule; Bending the rule.
- S3 "What is Screen Direction in Film", StudioBinder, 2023-12-31. https://www.studiobinder.com/blog/what-is-screen-direction-in-film/
- S4 "Screen Direction", Videomaker, no date shown. https://www.videomaker.com/article/12986-screen-direction . Sections: Continuity; Neutral shots.
- S5 "What is Continuity Editing in Film", StudioBinder, 2021-03-21. https://www.studiobinder.com/blog/what-is-continuity-editing-in-film/ . Sections: Match on action; Eyeline match; 30-degree rule; When continuity matters.
- S6 "Jump cut", Adobe, no date shown. https://www.adobe.com/creativecloud/video/discover/jump-cut.html . Sections: When jump cuts are appropriate; How to avoid unwanted jump cuts.
- S7 "What is a Jump Cut", StudioBinder, 2021-12-26. https://www.studiobinder.com/blog/what-is-a-jump-cut/
- S8 "Correct shaky video", Apple Final Cut Pro User Guide (guide version 13.0), no date shown. https://support.apple.com/guide/final-cut-pro/correct-shaky-video-verbacf92b/mac . Sections: stabilisation methods; Rolling Shutter; black bars and cropping.
- S9 "Auto Reframe for social platforms", Adobe Premiere Pro learn, 2026-01-06. https://www.adobe.com/learn/premiere-pro/web/auto-reframe-for-socials
- S10 "The Complete Guide to Premiere Pro Proxies and Proxy Workflows" (updated), Frame.io Insider, 2024-07-29. https://blog.frame.io/2024/07/29/updated-guide-premiere-pro-proxies-and-proxy-workflows/
- S11 "8 Pitfalls to Avoid in an Offline-Online Video Workflow", Frame.io Insider (Seth Goldin), 2018-12-10, updated 2023-12-19. https://blog.frame.io/2018/12/10/offline-online-workflow-pitfalls/
- S12 "Color Grading vs. Color Correction Process", StudioBinder, 2020-03-22. https://www.studiobinder.com/blog/color-grading-vs-color-correction-process/
- S13 "Color correction vs. color grading: know the difference", Videomaker, no date shown. https://www.videomaker.com/how-to/editing/color-correction/color-correction-vs-color-grading-know-the-difference/
- S14 "Learn how to read video scopes", Larry Jordan, 2024-05-25. https://larryjordan.com/articles/learn-how-to-read-video-scopes/ . Sections: Waveform, Vectorscope, Skin tone line, White balance.
- S15 "Building your own LUTs: how and why", Frame.io Insider (Cullen Kelly), 2020-07-27, updated 2023-12-18. https://blog.frame.io/2020/07/27/building-your-own-luts-how-and-why/
- S16 "Upload High Dynamic Range (HDR) videos", YouTube Help, no date shown. https://support.google.com/youtube/answer/7126552
- S17 "Recommended upload encoding settings", YouTube Help, no date shown. https://support.google.com/youtube/answer/1722171
- S18 "Edit HDR video recorded on an iPhone or iPad", Apple Support, 2025-03-20. https://support.apple.com/102241
- S19 "HDR video in Reels", Meta Engineering, 2023-07-17. https://engineering.fb.com/2023/07/17/video-engineering/hdr-video-reels-meta/
- S20 "Enhancing HDR on Instagram for iOS with Dolby Vision", Meta Engineering, 2025-11-17. https://engineering.fb.com/2025/11/17/ios/enhancing-hdr-on-instagram-for-ios-with-dolby-vision/
- S21 "Music Guidelines", Meta, effective 2024-03-26. https://www.facebook.com/legal/music_guidelines
- S22 "How to use the Commercial Music Library", TikTok for Business help, last updated July 2026. https://ads.tiktok.com/resources/help/article/how-to-use-the-commercial-music-library
- S23 "Use music and sound effects from the Audio Library", YouTube Help, no date shown. https://support.google.com/youtube/answer/3376882 . Sections: Give attribution; Monetize your video.
- S24 Smith, T. J. and Henderson, J. M., "Edit Blindness", Journal of Eye Movement Research 2(2), 2008. https://bop.unibe.ch/JEMR/article/view/2264 (abstract only read).
- S25 "The Rule of Six: Walter Murch's Six Criteria", StudioBinder, 2024-05-28 (secondhand). https://www.studiobinder.com/blog/walter-murch-rule-of-six/ . The book itself, Murch, In the Blink of an Eye (2nd ed., 2001), chapter "Six Criteria" in the Rule of Six passage: NOT read by me; I use only the well-known stated principle (priority order) as relayed by S25 and by search results from several outlets (No Film School, UT Austin RTF 318 wiki, PremiumBeat; not fetched).
- S26 "What's the fastest way to edit a product demo recording?", TechSmith, 2026-07-07. https://www.techsmith.com/blog/edit-demo-recording/
- S27 "The 180 shutter angle rule is broken", ProVideo Coalition (Iain Anderson), 2025-03-31. https://provideocoalition.com/the-180-shutter-angle-rule-is-broken
- S28 "Quality control checklists for transactional TV", Apple iTunes Partner, no date shown. https://itunespartner.apple.com/tv-movies/support/5452-quality-control-checklists-transactional-tv . Section: Asset pre-check; Video; Audio; Sync.
- S29 "Instagram and Facebook Reels ads", Meta for Business, no date shown. https://www.facebook.com/business/ads/facebook-instagram-reels-ads
- S30 "What is the 180-degree rule", Adobe, no date shown. https://www.adobe.com/creativecloud/video/discover/what-is-the-180-degree-rule.html
- S31 "Pexels license", Pexels, no revision date. https://www.pexels.com/license/
- S32 "Post Workflow", RTF 318 course wiki, University of Texas, last updated 2012-05-09. https://cloud.wikis.utexas.edu/wiki/spaces/rtf318/pages/80022730 . Weak: course page.
- R1 Repo: `lib/editingKnowledge/capabilities.ts` (color_grade, broll_over_voice, punch_in limits), read at ws-rules.

Could not load or not confirmed (not cited as support): Adobe Premiere help pages (Warp Stabilizer, proxy workflow, Lumetri) returned 403; Instagram help page on business music returned empty; Meta aspect-ratio help returned only an outline; Pexels help-centre page 403; EBU R103 PDF unreadable by the fetcher; Netflix QC page redirects to an empty hub; Avid ScriptSync 403; Macmillan Filmmaking chapter host not found. Numbers for Reels safe-zone margins (14% top, 35% bottom, 6% sides) appear in secondary sources only; the Meta page I read links a checker and gives no figures, so I do not cite them.

---

# 1. The decisions (the coverage measure)

**media_management** (ingest and selection decisions)
1. What to log about each clip before cutting, and what to reject at ingest.
2. How to name and place files so every clip stays uniquely identifiable.
3. Which take of a repeated line or action to use.
4. What to do with duplicates and near-duplicates (same moment uploaded twice, same line three times).
5. Whether proxies, transcodes or conforming matter, only where they change an editing decision (frame rate, variable frame rate, analysis effects).
6. How to bring mixed-source footage (phones, screen recordings, stock) to one frame rate, orientation and size.
7. How to organise B-roll against the script or voice line.
8. Whether the footage (own, customer-supplied, stock, people, logos) may be used as intended.
9. Whether the music may be used on this account type and platform.

**cinematography as an editor reads it**
1. Which shot size serves this moment (establish, show, detail, reaction).
2. How sizes and angles vary across a sequence so cuts do not read as jumps.
3. What a camera angle suggests, and when to trust or override it.
4. Which camera movement to keep, trim or avoid; what to do with shake.
5. Whether to stabilise, and what it costs.
6. How to turn horizontal footage into a vertical frame and where the crop goes.
7. How to compose for a phone feed (subject, text, interface overlays).
8. How to keep screen direction and eyelines coherent across cuts.
9. When a cut needs a new angle or size (30-degree idea, jump cuts) and what to do instead.
10. How to handle screen recordings and stock footage as picture.
11. How shutter and motion blur show up in the cut (an editor cannot fix them, only choose around them).

**color_grading**
1. Correct first or grade first (correction before grade).
2. Exposure and levels: where blacks and whites sit.
3. White balance and colour cast.
4. Skin tones.
5. Matching shots to each other.
6. Whether to apply a look at all, and how far.
7. Technical conversion versus creative look (log, LUTs).
8. Legal range and clipping for delivery.
9. HDR phone footage in an SDR cut, and what each platform does with it.
10. Display and viewing conditions on a phone.

**shot_selection**
1. Which shot does the job at this moment (existing: `shot-needs-a-reason`).
2. Priority when criteria conflict (emotion, story, rhythm, eye, planes, space).
3. Performance versus continuity.
4. Which cutaway adds information rather than decoration.
5. Where the eye is when the cut lands.
6. Whether an action is shown whole (existing: `one-action-shown-whole`).
7. Whether to drop a strong-looking shot that does not serve the cut.

**quality_control**
1. Watch the whole export, not the preview or samples.
2. Glitch check (existing: `clean-cut-no-glitches`).
3. Picture and sound in sync on the file.
4. Text readable and clear of interface areas on a phone.
5. Levels, colour and range final look.
6. Export matches the platform's technical spec.
7. Export matches the preview (what the person approved).
8. Rights, credit and claims check before publishing.
9. Sound-on and sound-off watch.

---

# 2. Techniques

Format per entry: bullets with the required fields. "Evaluation" tags: `software` (decidable from an edit decision list), `audiovisual` (needs frames or sound), `human` (taste). Support is judged against the capability map above.

## media_management

### log-before-cutting
- name: Log every clip before cutting; reject the unusable at the door
- category: media_management; kind: established_principle
- purpose: A one-line record of what each clip holds so selection later is a lookup, not a hunt.
- rationale: Editors choose from what they know exists; a logged clip gets used where it fits, an unlogged one is forgotten or reused wrongly.
- use when: Any cut built from more than a few clips, or clips from several sessions. Avoid when: one continuous take (nothing to select).
- required footage: the uploaded clips and, where present, a transcript.
- execution: (1) For each clip note what it shows, who speaks, usable ranges (start after the camera settles, end before it drops), problems (out of focus, shake, wrong orientation, accidental recording), and whether it has speech. (2) Mark clips with no usable range as rejected, with the reason. (3) Mark standout moments (the satisfying action, the reaction). (4) Keep the log with the clip, not in memory.
- timing: none found. parameters: fields kept per clip; strictness of rejection.
- varies: a creator with a hundred phone clips needs a tighter log than a restaurant with six; brand footage priorities (product shots, place shots) set what counts as a standout.
- complements: `one-take-per-line` (repo candidate), `pick-the-take-by-delivery`, `organise-b-roll-against-the-script`, `shot-needs-a-reason`. conflicts: none.
- common mistakes: logging only the best moment and losing context; discarding clips that cover a later gap.
- evaluation: every clip has a purpose or a rejection reason (`software`, if SOCIA keeps a clip analysis); the reason is true to the frames (`audiovisual`).
- support: guidance_only. SOCIA's own clip analysis is outside the capability map; needs `clip_log`.
- sources: S32 "Post Workflow": log and capture selects, "do not overlook importance of logging" (course wiki, 2012). S11 pitfall 6: proxies should carry clip name, timecode, date, card number (burn-ins as a logging aid). Strength: weak (one course page and an indirect workflow point; the principle is universal practice but I found no authoritative primary page to cite).

### unique-clip-identity
- name: Every clip keeps a unique name; folders mirror
- category: media_management; kind: technical_requirement
- purpose: Two clips never share an identity, so relinking and references stay correct.
- rationale: Cameras restart numbering per card, and phones reuse names; a duplicate name silently attaches the wrong media.
- use when: Always when clips come from several cards, phones, folders or people. avoid when: a single-source project.
- required context: file names, camera or card identity, dates.
- execution: (1) Give each card or source a unique prefix. (2) Rename or key by an internal id, never by the camera name alone. (3) Mirror folder structures between originals and any derived copies. (4) Add a suffix such as `_Proxy` to derived copies.
- timing: none. parameters: prefix scheme; date format (ISO 8601 per S11).
- varies: matters most for multi-person teams and recurring brands; platform: none.
- complements: `proxies-only-when-playback-needs`, `log-before-cutting`. conflicts: none.
- mistakes: relying on the camera's filename; reusing a name for an edited copy.
- evaluation: no two clips share an id (`software`).
- support: partially_executable. SOCIA keys clips by its own ids (clipId in the EDL, `segments[].clipId`); no check of the original filename collision; capability `clip_log`.
- sources: S11 pitfall 4 (clips without unique file names) and "Matching names"; S10 pitfalls "Same filenames" (proxies need a suffix, shared names cause wrong attachment). Strength: moderate (one publisher, two articles that agree).

### pick-the-take-by-delivery
- name: Choose among repeated takes by delivery first, polish second
- category: media_management; kind: creative_preference
- purpose: When the same line or action was shot more than once, use the one that serves the viewer best.
- rationale: A take with a slightly rougher image but the better delivery carries more than a clean flat one; viewers forgive small technical slips more than a dead performance (see `emotion-before-continuity`).
- use when: two or more takes of one line or beat. avoid when: the person marked a take as final.
- required footage: the competing takes; a transcript helps match them.
- execution: (1) Group takes by line. (2) Compare delivery: energy, clarity, conviction, eye contact, pace. (3) Check clean start and clean end (no stumble, breath, look-away). (4) Check technical usability (focus, exposure, audio). (5) Keep one take; keep a second as a cutaway only if it adds a different angle or size. (6) Note the choice in the log.
- timing: none. parameters: weight of delivery versus technical quality.
- varies: for a personal brand voice, personality weighs more than polish; for product demos, clarity of the product weighs more; for platforms: none.
- complements: `one-take-per-line` (repo candidate; this adds how to compare), `emotion-before-continuity`, `log-before-cutting`, `duplicate-moments-play-once`. conflicts: none.
- mistakes: picking the last take because it is last; using two takes of one line back to back.
- evaluation: one take per line in the cut (`software`); the chosen take has the better delivery (`human`); no stumble at either end (`audiovisual`).
- support: partially_executable. `cut_trim_reorder` can pick any range; judging delivery needs audio and picture reading (not in map); capability needed `take_compare`.
- sources: S25 (Murch's priority order puts emotion first; secondhand). S5 "When continuity matters": some respected editors prioritise performance over strict continuity. Strength: moderate for the principle; the comparison steps are my synthesis of practice and are marked as synthesis.

### duplicate-moments-play-once
- name: Duplicate and near-duplicate footage is resolved before the cut
- category: media_management; kind: hypothesis
- purpose: The same moment, uploaded twice or shot in two near-identical clips, appears once.
- rationale: A viewer who sees the same shot twice reads it as a mistake.
- use when: the batch contains re-uploads, burst clips, or the same action filmed again. avoid when: the repeat is deliberate (a replay, a loop).
- required context: clip hashes or visual similarity; the log.
- execution: (1) Detect exact duplicates (same file) and near duplicates (same content, different trim). (2) Keep the best; mark the rest as alternates. (3) Where two similar clips must both appear, change size or angle between them (`cut-to-a-different-angle-or-size`).
- timing: none. parameters: similarity threshold.
- varies: more common with phone dumps than shot lists.
- complements: `clean-cut-no-glitches` (existing editor rule, which catches repeats inside a cut), `pick-the-take-by-delivery`. conflicts: none.
- mistakes: dropping a clip that only looks similar (different product, different step).
- evaluation: no source range appears twice in the cut (`software`); alternates that look identical are really identical (`audiovisual`).
- support: partially_executable for the in-cut part (the editor already blocks the same moment twice at 0.3 s overlap per the `clean-cut-no-glitches` source); not_supported for finding duplicates in the upload; capability needed `duplicate_take_detect`.
- sources: S11 pitfall 4 covers duplicate file NAMES only; S28 Video section says dropped or duplicate frames are rejected (frame level, not take level). I found no public editing source on near-duplicate clip handling. Strength: weak. Kind is therefore `hypothesis`: a reasoned practice, not a sourced rule.

### proxies-only-when-playback-needs
- name: Use proxies only when playback demands it, and know what they break
- category: media_management; kind: established_principle
- purpose: Decide whether to cut on lighter copies without changing what the finished picture is.
- rationale: Proxies speed up editing but the final export must come from the originals; some effects and variable frame rates misbehave with proxies.
- use when: heavy source files (high-bitrate 4K or 8K, long-GOP) stutter in the editor. avoid when: short clips from phones play fine; proxies add risk for little gain.
- required context: source codec, resolution, frame rate type (constant or variable).
- execution: (1) Create proxies only for clips that need them. (2) Keep proxy frame size an even division of the original (S10 gives 1920x1080 to 960x540). (3) Match frame rate and audio channels; ProRes proxies for almost all uses. (4) Know that stabilisation and rolling-shutter repair switch playback back to originals. (5) Export from originals; never treat a proxy as an original.
- timing: none. parameters: proxy codec and size.
- varies: a Reel for a small business is rarely heavy enough; relevant for drone or long stream clips.
- complements: `unique-clip-identity`, `normalise-mixed-sources`. conflicts: none.
- mistakes: variable-frame-rate phone clips proxied to a constant-rate QuickTime file and played sluggishly; attaching a proxy as the camera original.
- evaluation: final render sourced from originals (`software`, if render logs source paths).
- support: not_supported. The editor cuts uploaded media directly; proxy handling is outside the map. Capability needed: none unless heavy sources become common.
- sources: S10 sections "When to Use Proxies", "Format and Resolution", "Pitfalls" (VFR; analysis effects; proxies as originals); S11 pitfall 5 (low data rate, intraframe, ProRes 422 Proxy or DNxHR LB). Strength: strong (two Frame.io articles; official Adobe pages 403, not cited).

### normalise-mixed-sources
- name: Bring mixed sources to one frame rate, orientation and size on purpose
- category: media_management; kind: established_principle
- purpose: A cut built from phone clips, screen recordings and stock plays at one rate, orientation and size with no surprise crops or judder.
- rationale: Mismatched frame rates judder or force retiming; wrong orientation forces a crop; variable frame rate drifts sound and picture.
- use when: sources differ. avoid when: all sources already match.
- required context: per-clip frame rate (and whether variable), orientation, resolution, HDR or SDR.
- execution: (1) Choose the delivery frame rate and size first (YouTube accepts vertical, asks to encode at the recorded frame rate, per S17). (2) Prefer the dominant source's rate. (3) Convert variable frame rate to constant before editing. (4) Decide per clip: scale to fill, or crop (see `reframe-horizontal-for-vertical`). (5) Note HDR clips for `hdr-iphone-footage-deliberate-conversion`.
- timing: none. parameters: target rate, scaling mode (fill or fit).
- varies: vertical delivery for all four feed platforms; platforms: S17 lists frame rates 24 to 60 as common.
- complements: `proxies-only-when-playback-needs`, `reframe-horizontal-for-vertical`. conflicts: none.
- mistakes: stretching a 16:9 clip to fill; mixing 30 and 24 fps clips then speed-changing them.
- evaluation: one frame rate in the export (`software`); no stretched aspect (`audiovisual`).
- support: partially_executable. `speed_change` and fill/fit handling exist; no frame-rate conform in the map.
- sources: S10 "Format and Resolution" (frame rate, fields, duration and audio channels must match; VFR pitfall); S17 "Frame rate" (encode at recorded rate; 9:16 accepted). Strength: moderate.

### organise-b-roll-against-the-script
- name: Tie each B-roll clip to the line it illustrates
- category: media_management; kind: established_principle
- purpose: B-roll is chosen and placed by what is said, not by what is left.
- rationale: B-roll that shows the word being spoken adds meaning; B-roll that merely fills adds noise.
- use when: a voice or transcript carries the video and extra footage exists. avoid when: the video is silent or the visuals are the content.
- required footage: voice line list with timestamps; B-roll log.
- execution: (1) Split the voice into lines. (2) For each line list candidate B-roll that shows its noun or action. (3) Mark lulls, stumbles and removed passages as places where B-roll must cover the cut (S6). (4) Assign one B-roll per line at most; leave lines that need the face uncovered. (5) Keep B-roll muted under voice unless it has its own sound worth hearing (`voice-first-quiet-b-roll`, repo candidate).
- timing: none found. parameters: coverage share; clip length per line.
- varies: restaurants and shops have plenty of place B-roll; service brands may have little (then use text or screen shots).
- complements: `log-before-cutting`, `cutaway-adds-information`, `cut-to-a-different-angle-or-size`, `voice-first-quiet-b-roll`. conflicts: `one-take-skit` and calm single-take styles (no cutaways).
- mistakes: B-roll that contradicts the line; the same B-roll twice; covering the one moment the viewer needs the speaker's face.
- evaluation: each B-roll placement overlaps the line it was tagged to (`software`); the picture shows what the line says (`audiovisual`).
- support: partially_executable. `broll_over_voice` is partial (muted only, placed by themes; the model has no B-roll field per R1); needs a model-driven B-roll slot and `clip_log`.
- sources: S6 "How to Avoid Unwanted Jump Cuts" (cover lulls with related B-roll); S30 (editors organise footage into folders and metadata search bins). Strength: moderate. The line-by-line assignment procedure is my synthesis.

### footage-rights-check
- name: Know where every clip came from and what its licence allows
- category: media_management; kind: technical_requirement
- purpose: Nothing is published that the account has no right to use.
- rationale: Stock and found footage carry licence terms; people and logos in the picture add limits.
- use when: any clip that the account did not shoot itself. avoid when: all footage is the brand's own (still check people who appear).
- required context: clip source, licence name, who appears, brands visible.
- execution: (1) Record the source and licence for each non-own clip. (2) Check the licence for the intended use (organic, ads, trademark use). (3) Do not imply that a person or brand in stock footage endorses the product. (4) Do not show identifiable people in a bad light. (5) Do not use stock imagery as part of a brand mark. (6) Ask the customer about people's consent for their own footage.
- timing: none. parameters: licence list per clip.
- varies: ads and commercial use are stricter than organic posts; political use is separately barred by some licences (reported in search results for Pexels; not confirmed on the page I read).
- complements: `stock-footage-blends-and-is-cleared`, `music-rights-by-account-type`. conflicts: none.
- mistakes: assuming "free" means any use; ignoring identifiable people.
- evaluation: every non-own clip has a recorded source and licence (`software`, if SOCIA keeps source metadata); the use fits the licence (`human`).
- support: not_supported. Needs `rights_record`.
- sources: S31 Pexels license: identifiable people may not be shown in a bad light; do not imply endorsement; not usable as a trademark; the page does not mention model or property releases. Strength: moderate (one stock provider; others differ, so the entry tells the editor to read the licence of the actual provider). Gap: releases.

### music-rights-by-account-type
- name: Use only music that the account type may use commercially
- category: media_management; kind: platform_recommendation
- purpose: Soundtracks are cleared for how the account will use them, so a post is not muted, blocked or removed.
- rationale: Platforms treat business and commercial accounts differently from personal ones.
- use when: choosing or checking music for any business account. avoid when: no music.
- required context: platform, account type (business or personal), music source and licence.
- execution: (1) Prefer the platform's cleared library for business use (TikTok's Commercial Music Library; YouTube's Audio Library; for Meta, music licensed by the account itself, since the guidelines page I read names no cleared library; Meta's Sound Collection appears in search results only and is unconfirmed). (2) Do not assume a track cleared on one platform is cleared on another. (3) If a Creative Commons track needs credit, put the credit in the description. (4) Record the track source.
- timing: Meta says the greater the density of music in content, the more likely it is limited; shorter clips and a visual focus are recommended (S21). No number given.
- parameters: source library; credit line.
- varies: by platform and account type as above.
- complements: `footage-rights-check`, `music-ducks-under-speech` (repo candidate). conflicts: the creative wish to use a trending track.
- mistakes: using a trending track on a business account; skipping the credit for Creative Commons audio.
- evaluation: the soundtrack's source library matches the account's platform and type (`software`, if soundtrack metadata holds the source); the credit is present when required (`software`).
- support: partially_executable. `music_volume` handles levels; library source is in SOCIA's music picks but the check is not a capability; needs `rights_record`.
- sources: S21 "Music Guidelines": commercial or non-personal use is prohibited without licences; unlicensed music can be "blocked, muted or removed"; density point. S22 TikTok CML: business accounts see Commercial Sounds; songs usable for organic or paid content; last updated July 2026. S23 YouTube Audio Library: Creative Commons tracks need credit in the description; only Audio Library music is known to YouTube to be copyright-safe. Strength: strong (three official platform pages agree on the principle).

## cinematography as an editor reads it

### shot-size-matches-purpose
- name: Pick the shot size for what the moment must do
- category: cinematography; kind: established_principle
- purpose: A wide shows where, a medium shows who or what, a close-up shows the detail or feeling.
- rationale: Size controls what the viewer can read; a close-up on a product detail sells it, a wide shows the place and context.
- use when: choosing which clip or range to show at each moment. avoid when: the available footage has only one size.
- required footage: clips of different sizes.
- execution: (1) Establish place or context with a wide (S1 establishing shot). (2) Show the subject at medium. (3) Use a close or extreme close-up for the detail, texture or reaction (S1: close-ups reveal emotions and reactions; extreme close-ups emphasise details). (4) Do not open on a tight shot the viewer cannot place unless the hook is the mystery.
- timing: none given. parameters: size per moment.
- varies: product and food content leans on close-ups; place-led brands (cafes, shops) need one wide for context; vertical frames make wide shots small, so a wide may read as medium.
- complements: `hero-shot-first`, `one-action-shown-whole`, `shot-size-variety-in-sequence`. conflicts: `hero-shot-first` when it asks for a close hero first and the place needs establishing; resolve per objective.
- mistakes: all mediums; a wide held so long that nothing is readable on a phone.
- evaluation: each moment's size can be named and justified (`human`); shot sizes of source clips can be read (`audiovisual`).
- support: guidance_only. `cut_trim_reorder` chooses clips but SOCIA has no shot-size tag in the map; needs `shot_tags`.
- sources: S1 "Shot Size": definitions and uses for extreme wide through extreme close-up; establishing shot. Strength: moderate (one reputable source; the table is standard film grammar).

### shot-size-variety-in-sequence
- name: Change size or angle between consecutive shots
- category: cinematography; kind: established_principle
- purpose: Consecutive shots of one subject differ enough that the cut reads as a new view, not a glitch.
- rationale: Two near-identical shots of one subject jump; a changed size or angle reads as progression.
- use when: cutting several shots of one subject or place. avoid when: a deliberate jump-cut talking head style.
- required footage: coverage in several sizes or angles.
- execution: (1) Check consecutive shots for size and angle difference. (2) Where they are alike, reorder, change the cut point, choose another clip, or punch in (`punch-in-for-variety`, repo candidate). (3) Use the 30-degree idea (`cut-to-a-different-angle-or-size`).
- timing: none. parameters: size step per cut.
- varies: product demos can deliberately repeat a size for rhythm.
- complements: `cut-on-action`, `punch-in-for-variety`, `cut-to-a-different-angle-or-size`. conflicts: `one-action-shown-whole` (same action should not be chopped).
- mistakes: a cut that only changes where the cut lands.
- evaluation: adjacent segments are not the same clip range and size (`software` for same-clip adjacency; `audiovisual` for size).
- support: partially_executable. `cut_trim_reorder` and `punch_in` full; no size tag.
- sources: S5 "30-degree rule" (change angle or shot size enough to avoid a jarring jump cut); S1 shot sizes. Strength: moderate.

### camera-angle-carries-meaning
- name: Read a camera angle's meaning, and do not trust it blindly
- category: cinematography; kind: creative_preference
- purpose: Choose angles whose usual reading supports the message.
- rationale: A low angle often reads as power, a high angle as smallness, eye level as neutral; overhead suits process and flat-lays.
- use when: choosing between coverage of the same subject. avoid when: the meaning is accidental (a phone held low by chance).
- required footage: more than one angle.
- execution: (1) Name the angle of each candidate. (2) Pick the one whose usual reading matches the brand's message. (3) For process or food, overhead is a common practice (`process-bookends`, existing). (4) Do not mix a dutch tilt in a calm brand.
- timing: none. parameters: angle per shot.
- varies: authority content leans eye level or slightly low; playful content tolerates tilt.
- complements: `shot-size-matches-purpose`. conflicts: none.
- mistakes: treating the convention as a law (the source says "often").
- evaluation: the angle matches the intended reading (`human`).
- support: guidance_only; needs `shot_tags`.
- sources: S1 "Camera Angles" (eye level neutral; low angle often power; high angle often inferiority; bird's eye for scale). Strength: weak to moderate (single source; the page itself words these as tendencies). Kind is creative_preference for that reason.

### trim-the-shaky-parts-first
- name: Cut away the shaky or settling parts before anything else
- category: cinematography; kind: established_principle
- purpose: Remove the worst camera movement by choosing ranges, before reaching for stabilisation.
- rationale: Trimming costs no image; stabilising crops the frame and can warp.
- use when: handheld clips with a wobbly start or end. avoid when: the shake is the style (found-footage energy).
- required footage: the clip and a measure of motion.
- execution: (1) Find the steadiest range. (2) Start after the camera settles; end before it moves to stop recording. (3) Only if no steady range gives enough length, consider `stabilise-only-when-it-helps`.
- timing: none. parameters: motion threshold.
- varies: UGC and vlog styles tolerate more; premium and product content less.
- complements: `no-shot-drags`, `stabilise-only-when-it-helps`. conflicts: `energetic-quick-cuts` (shake may suit).
- mistakes: cutting into the middle of a needed action to avoid shake.
- evaluation: segment ranges avoid measured motion peaks (`software`, if motion is measured per clip); no visible wobble at cut ends (`audiovisual`).
- support: partially_executable. `cut_trim_reorder` full; motion measurement not in the map; needs `frame_measure`.
- sources: S8 "Black bars and cropping": fixes include lowering smoothing and cutting or trimming the shakiest sections. Strength: moderate (one official vendor guide; the reasoning is sound).

### stabilise-only-when-it-helps
- name: Stabilise only when shake distracts, and accept the crop
- category: cinematography; kind: established_principle
- purpose: Make a shaky shot watchable without damaging the picture more than the shake did.
- rationale: Stabilisation analyses motion, crops or warps the frame, and can leave edge bars or a wobbly look.
- use when: the shot is valuable, the shake distracts, and no steady range exists. avoid when: the shake is intentional, the move is a deliberate pan or zoom, or the clip is already steady.
- required footage: shaky clip with room to crop.
- execution: (1) Pick a method: automatic, or the one for camera moves (pans, zooms) versus one that targets translation, rotation and scale separately (S8). (2) Where the camera was meant to be still, a tripod-like mode can hold it. (3) If black edges appear, lower smoothing, trim, or crop. (4) Turn on rolling-shutter repair for jelly wobble from fast motion. (5) Review the whole shot; stop if it warps.
- timing: none. parameters: smoothing strength; method; crop amount.
- varies: vertical delivery already crops from horizontal sources, so extra crop compounds; high-energy handheld content may want less.
- complements: `trim-the-shaky-parts-first`, `reframe-horizontal-for-vertical`. conflicts: `slow-push-or-hold` (repo candidate: a smoothed push-in must be real, not stabiliser drift).
- mistakes: over-smoothing so the horizon drifts; stabilising a shot already moving on purpose.
- evaluation: no black edges (`audiovisual`); shot still reads as the same scene (`audiovisual`).
- support: not_supported; needs `stabilize`.
- sources: S8 "Stabilization Methods", "Rolling Shutter", "Side Effects: Black Bars and Cropping". Strength: moderate (Apple's official guide; Adobe's Warp Stabilizer help would be the second source but returned 403, so unconfirmed).

### reframe-horizontal-for-vertical
- name: Reframe horizontal footage by tracking the subject
- category: cinematography; kind: platform_recommendation
- purpose: Turn 16:9 footage into 9:16 without losing the subject.
- rationale: A static centre crop loses off-centre subjects; tracking keeps them.
- use when: the only footage is horizontal. avoid when: the subject is spread across the width (the crop loses it; consider a fit with the full width and a blurred or branded fill).
- required footage: horizontal clip; subject location over time.
- execution: (1) Pick the target ratio (9:16). (2) Let an analysis reframe the sequence, or set position keyframes. (3) Adjust position, scale and rotation to keep the subject and any key element in frame. (4) Check the whole shot, not samples, because automatic framing may not keep the subject centred (S9). (5) Check resolution loss after the crop.
- timing: none. parameters: crop position over time; scale.
- varies: platform: Meta says to lead with 9:16 for Reels (S29); YouTube accepts vertical and adapts (S17).
- complements: `vertical-composition-for-the-feed`, `normalise-mixed-sources`. conflicts: `shot-size-matches-purpose` (a crop changes the apparent size).
- mistakes: cutting the subject's head or product label; unnoticed drift.
- evaluation: subject inside the crop for the whole shot (`audiovisual`).
- support: not_supported; `punch_in` scales but there is no position keyframe or subject tracking; needs `reframe_position`.
- sources: S9 workflow and "What to Check Afterward"; S29 (9:16 recommended for Reels); S17 "Resolution and aspect ratio". Strength: moderate (Adobe plus two platform pages for the 9:16 target).

### vertical-composition-for-the-feed
- name: Frame for a phone feed, not a monitor
- category: cinematography; kind: platform_recommendation
- purpose: The subject and the text stay clear of areas the interface covers.
- rationale: On Reels the profile, caption and buttons overlay the picture, so key content under them is lost.
- use when: choosing or cropping a shot that carries text or a key subject. avoid when: no text or key detail near the edges.
- required footage: shot with room around the subject.
- execution: (1) Keep the subject and any text within the platform's safe zone. (2) Leave headroom and a lower band clear of the subject where a caption will sit. (3) Use Meta's safe-zone checker for ads. (4) Re-check each crop.
- timing: none. parameters: margins (platform category owns the numbers).
- varies: Meta's page refers to a safe-zone checker and says key messages should sit in the safe zone for ads (S29); numeric margins appear in secondary sources only (unconfirmed).
- complements: `safe-zone-for-text` (repo candidate), `text-clear-of-the-face` (repo candidate), `reframe-horizontal-for-vertical`. conflicts: none.
- mistakes: centring the subject at the very bottom; text under the interface.
- evaluation: text slots lie in the safe zone (`software`, from `text_slot` and the presets' safe insets); the subject is not covered (`audiovisual`).
- support: partially_executable. `text_slot` and `caption_placement` full for text; subject placement checking needs `frame_measure`.
- sources: S29 (9:16 with key messages in the safe zone performs better in Meta's own tests: a vendor claim, ads only); S17. Strength: moderate; margins unsourced.

### keep-screen-direction
- name: Keep screen direction consistent across cuts
- category: cinematography; kind: established_principle
- purpose: Motion left to right stays left to right unless a change is signalled.
- rationale: Reversed direction between shots reads as the subject turning back.
- use when: successive shots show movement (walking, a delivery, a car, a hand). avoid when: shots are unrelated or the reverse is the point; cutaways reset it.
- required footage: clips with known direction of motion.
- execution: (1) Note the direction each shot moves across the frame. (2) Keep it the same through a sequence. (3) To reverse: cut to a neutral shot (head-on, directly toward or away, or direct-to-camera), cut on a camera move across the line, or cut away. (4) Prefer diagonal movement over pure side-to-side for depth (S4).
- timing: none. parameters: direction per shot.
- varies: matters most for people moving through a place; in product close-ups it matters less.
- complements: `cut-on-action`, `match-eyelines-and-looks`. conflicts: none; the 180-degree rule can be broken for unease (S2).
- mistakes: flipping a clip to fix direction without noticing text in the frame; neutral shot overused.
- evaluation: direction of consecutive moving shots agrees (`audiovisual`).
- support: guidance_only; needs `shot_tags` or `frame_measure`.
- sources: S3 definition and the left-to-right then right-to-left example; S2 "Bending the Rule" (neutral shot, camera movement, cutaway); S4 "Neutral Shots". Strength: strong (three sources). Research context: S24 found edits that follow continuity rules are noticed less often than ones that break them (film excerpts; not short-form).

### cut-to-a-different-angle-or-size
- name: Jump cuts: change the view enough, or make the jump deliberate
- category: cinematography; kind: established_principle
- purpose: Cuts within one subject feel intentional.
- rationale: Two similar views of one subject read as a skip; a clearly different angle or size reads as a new shot.
- use when: cutting to the same subject twice. avoid when: a talking-head style where visible jump cuts are expected by the audience.
- required footage: coverage of the same subject from different positions, or a single take where a punch-in can create the change.
- execution: (1) If adjacent shots show the same subject, change the camera position by at least about 30 degrees, or change size. (2) If only one angle exists, punch in or cover with B-roll. (3) If the jump is the style (talking head), keep it consistent and purposeful (S6: "Make sure jump cuts serve a purpose").
- timing: the 30-degree figure is the source's number (S5). parameters: angle or size step; punch-in scale.
- varies: vloggers and YouTubers have trained audiences to read jump cuts as normal (S7); short-form talking heads rely on it (see `talking-head-one-take`, `speech-pauses-tightened`).
- complements: `punch-in-for-variety` (repo candidate), `cut-on-action`, `organise-b-roll-against-the-script`. conflicts: `hard-cuts-by-default` (no conflict) and `one-action-shown-whole`.
- mistakes: stacking identical jump cuts every second without a reason; using a flash or dissolve to hide a jump.
- evaluation: adjacent shots of one subject differ in size or angle, or a punch-in or cutaway sits between (`software` for punches and B-roll; `audiovisual` for the angle).
- support: partially_executable. `punch_in` full, `cut_trim_reorder` full, `broll_over_voice` partial.
- sources: S5 "30-Degree Rule"; S6 "When Jump Cuts Are Appropriate" and "How to Avoid Unwanted Jump Cuts"; S7 "Jump Cuts in Vlogs and Social Video" (viewers do not often notice them). Strength: strong (three sources, two vendors and one studio).

### match-eyelines-and-looks
- name: Match where the person looks to what they look at
- category: cinematography; kind: established_principle
- purpose: A glance off-frame is followed by what was seen, from a consistent side.
- rationale: Viewers expect to see what a person looks at; a mismatched look breaks the link.
- use when: cutting from a person looking off-screen to the object or person they see. avoid when: the person looks at the camera.
- required footage: a look shot and a seen shot.
- execution: (1) Note the look direction and height. (2) Cut to the seen shot with a matching side and height. (3) In two-person scenes, keep each person facing the other's side (S5 eyeline match).
- timing: none. parameters: side; height.
- varies: UGC with two speakers; product reaction clips.
- complements: `keep-screen-direction`. conflicts: none.
- mistakes: both people looking the same way; object placed on the wrong side.
- evaluation: look and seen shots agree on side (`audiovisual`).
- support: guidance_only; needs `shot_tags`.
- sources: S5 "Eyeline Match". Strength: moderate (one source; widely stated).

### screen-recording-clean-then-guide
- name: Clean the screen recording first, then guide attention with zoom
- category: cinematography; kind: established_principle
- purpose: A demo shows only what the viewer needs, and the eye goes to the right place.
- rationale: Raw recordings carry restarts, mouse slips and silences; effects used to add motion rather than to reduce search time make things worse.
- use when: product or software demos. avoid when: the recording is already short and clean.
- required footage: the recording; the voice line.
- execution: (1) Remove restarts, slips, filler, long silences before adding anything (S26). (2) Add zoom, cursor highlight, annotations or crop only where they make the picture easier to follow; the test is whether the effect reduces search time. (3) Make callouts stand out from the screen. (4) Pace for the audience: concise and outcome-led for prospects.
- timing: none given. parameters: zoom amount; callout use.
- varies: prospects want short outcome-led clips; training wants full workflow.
- complements: `screen-demo-zoom-fade` (existing), `demo-steps-held` (existing), `speech-pauses-tightened`. conflicts: none.
- mistakes: adding transitions and music before cleaning; zooming so far that text blurs (secondary claim, not sourced here).
- evaluation: each zoom or callout is paired with a step or a spoken target (`software`); the viewer can find the point at once (`human`).
- support: partially_executable. `cut_trim_reorder`, `punch_in`, `speed_change` partial, `text_slot` full; no cursor highlight or region pan; needs `cursor_highlight`.
- sources: S26 sections "Cutting Dead Time", "Zoom, Cursor, and Callouts", "Pacing". Strength: moderate (one reputable vendor; July 2026).

### stock-footage-blends-and-is-cleared
- name: Stock footage must match the brand's footage and be cleared
- category: cinematography; kind: established_principle
- purpose: Stock supports a cut without breaking its look or breaking licence terms.
- rationale: Stock with a different colour, light or aspect jars next to the brand's own clips; stock with identifiable people can imply endorsement.
- use when: the brand lacks footage for a needed beat. avoid when: the beat is the brand's own place or product (stock cannot show it).
- required context: stock source and licence; the brand's own footage for matching.
- execution: (1) Check licence (`footage-rights-check`). (2) Match exposure, white balance and look to a brand clip (`match-shots-to-a-home-base`). (3) Match orientation and shot size language. (4) Use stock for generic beats, never for the product or the proof.
- timing: none. parameters: grade match amount.
- varies: restaurants and shops: use own footage for the place; services: stock is more acceptable.
- complements: `footage-rights-check`, `match-shots-to-a-home-base`. conflicts: none.
- mistakes: stock showing a different place presented as the business's own (misleading; also an honesty issue).
- evaluation: source and licence recorded (`software`); stock visually matches (`audiovisual`).
- support: guidance_only; needs `rights_record`, `shot_match_color`.
- sources: S31 (people, brands, endorsement); S12 (matching shots to a home base). Strength: moderate.

### shutter-and-motion-look-awareness
- name: Read choppy or smeared motion as a shoot property, and choose around it
- category: cinematography; kind: established_principle
- purpose: Understand why a clip looks strobing or smeared and do not over-promise to fix it.
- rationale: Motion blur depends on exposure time; phone footage in bright light often uses fast shutters and looks choppy; rolling shutter makes fast motion skew.
- use when: slow-motion or fast pans are planned from phone footage. avoid when: nothing in the cut depends on smooth motion.
- required footage: clip metadata (frame rate, exposure) where available.
- execution: (1) Prefer slower, steadier movement ranges where choppiness shows. (2) Do not slow footage shot at 24 to 30 fps below what holds (source rate). (3) Rolling-shutter repair exists but changes the frame (S8).
- timing: the "180 degree" shutter figure (shutter speed about 1 over twice the frame rate) is a common starting point, not a rule (S27).
- parameters: none for the editor.
- varies: S27 disagrees with the strong form of the rule; I mark it contested.
- complements: `trim-the-shaky-parts-first`, `stabilise-only-when-it-helps`. conflicts: none.
- mistakes: slowing 30 fps footage to 0.25x and expecting smooth motion.
- evaluation: speed changes stay within the source's supported range (`software`); motion reads smooth (`audiovisual`).
- support: partially_executable. `speed_change` partial (0.25x to 2x per R1) and the limit is not checked against source frame rate.
- sources: S27 (the rule works at normal rates; phones' choppy look attributed to fast shutters; flicker exception); S8 (rolling shutter). Strength: weak to moderate; contested between practitioners. The slowing guidance is my inference and not sourced.

## color_grading

### correct-before-grade
- name: Correct first, then grade
- category: color_grading; kind: established_principle
- purpose: A neutral, consistent base, then the creative look on top.
- rationale: Correcting first makes the grade predictable and consistent across shots.
- use when: any cut that will get a look. avoid when: no grade is wanted (still correct).
- required footage: the shots.
- execution: (1) Fix levels and exposure. (2) Fix white balance. (3) Fix contrast and midtones. (4) Match shots. (5) Only then add the look.
- timing: none. parameters: order.
- varies: brand look is decided up front (S12 says the grade's starting point should be considered in pre-production).
- complements: `set-exposure-and-levels-by-scope`, `neutral-white-balance-first`, `match-shots-to-a-home-base`, `look-serves-the-brand-mood`. conflicts: none.
- mistakes: grading over an uncorrected cast.
- evaluation: correction steps precede the look in the pipeline (`software`).
- support: partially_executable. `color_grade` partial: a theme grade and measured correction (`lookAuto`); the preview shows only a CSS approximation (R1).
- sources: S12 "Order of Operations"; S13 "Order". Strength: strong (two independent sources agree).

### set-exposure-and-levels-by-scope
- name: Set exposure and black and white points with the waveform
- category: color_grading; kind: established_principle
- purpose: True blacks and whites without clipped highlights.
- rationale: A waveform shows luma across the frame so levels can be set by measurement.
- use when: any shot with weak contrast or clipped areas. avoid when: the look deliberately lifts blacks (then it is a grade).
- required footage: shots plus a luma measure.
- execution: (1) View the waveform (0 to 100). (2) Place blacks near 0 and whites near 100 unless the look says otherwise. (3) Check for values above 100 or below 0; many cameras record up to 120 (S14). (4) Re-check after any look.
- timing: S14: values above 100% or below 0% are safe for the web but illegal for broadcast. parameters: black point, white point.
- varies: delivery to a phone feed is web-like; broadcast limits are irrelevant but clipped whites still lose detail.
- complements: `correct-before-grade`, `keep-delivery-in-range`. conflicts: `look-serves-the-brand-mood`.
- mistakes: pushing whites into clipping to look bright.
- evaluation: measured luma range inside the target (`software` if frames are measured; the editor's `lookAuto` measures correction per R1); the picture holds highlight detail (`audiovisual`).
- support: partially_executable. `color_grade` partial; scopes not in the map; needs `frame_measure`.
- sources: S14 "Waveform Monitor: Luma and Legal Range"; S12 "What Correction Covers" (true whites and blacks checked with scopes). Strength: strong.

### neutral-white-balance-first
- name: Neutralise the colour cast before anything else
- category: color_grading; kind: established_principle
- purpose: Greys are grey, so every other colour is trustworthy.
- rationale: A cast shifts skin and product colour.
- use when: mixed light, phone auto white balance shifts, or clips from different sessions. avoid when: warm light is the look (then keep the warmth deliberately).
- required footage: something that should be neutral (white wall, paper).
- execution: (1) Find a neutral object. (2) On the vectorscope an object meant to be grey should sit at the centre dot (S14). (3) Move the colour until it does. (4) Avoid heavy tint at this stage (S12).
- timing: none. parameters: temperature, tint.
- varies: food and warm interiors often keep warmth on purpose.
- complements: `correct-before-grade`, `skin-on-the-skin-line`. conflicts: warm lighting looks.
- mistakes: correcting the whole frame to a coloured object; killing a deliberate sunset tone.
- evaluation: neutral areas have equal channels (`audiovisual` or `software` with frame measures).
- support: not_supported for manual control; `color_grade` measured correction may partly do this; needs `color_correct_manual`.
- sources: S14 "Using Scopes for White Balance"; S12 "What Correction Covers". Strength: moderate to strong.

### skin-on-the-skin-line
- name: Keep skin tones believable
- category: color_grading; kind: established_principle
- purpose: People look healthy and consistent across shots.
- rationale: Viewers read skin first; a cast on skin looks wrong sooner than anywhere else.
- use when: any shot with a person. avoid when: a stylised look (a deliberate colour wash), stated by the brand.
- required footage: shots with visible skin.
- execution: (1) Check the vectorscope: skin falls on a diagonal line near the "10:30" position (S14). (2) Adjust hue until skin sits near it. (3) Skin differs mainly in brightness, not hue, so do not brighten darker skin to match a lighter one; compare within the person across shots. (4) For a secondary isolate skin only if the global fix harms other colours (S12).
- timing: none. parameters: hue shift; saturation.
- varies: mixed lighting on faces; the brand's look.
- complements: `neutral-white-balance-first`, `match-shots-to-a-home-base`. conflicts: stylised looks.
- mistakes: grading a face orange or green for mood and then forgetting it.
- evaluation: skin hue near the line (`software` with a chroma measure; `audiovisual`).
- support: not_supported; needs `frame_measure`, `color_correct_manual`.
- sources: S14 "The Skin Tone Line"; S12 "Secondary work". Strength: moderate (two sources; one of the two is a secondary mention). Note: Pixflow's 65 to 75 IRE ballpark for lighter skin was found in search results only and is not used.

### match-shots-to-a-home-base
- name: Match every shot to one reference shot
- category: color_grading; kind: established_principle
- purpose: A cut from several clips looks like one session.
- rationale: A jump in exposure or tint between cuts is noticed more than a mild look.
- use when: clips from different times or cameras. avoid when: the contrast between scenes is a story device.
- required footage: a representative clip.
- execution: (1) Choose a clip with average exposure as the home base (S12). (2) Match exposure, then white balance, then saturation of the others to it. (3) Keep skin on the same line across shots (S14). (4) Re-check side by side.
- timing: none. parameters: reference clip; strength.
- varies: stock vs own footage, indoor vs outdoor.
- complements: `correct-before-grade`, `stock-footage-blends-and-is-cleared`. conflicts: none.
- mistakes: matching to the worst clip.
- evaluation: measured exposure and white balance of adjacent shots are close (`software` with frame measures).
- support: partially_executable. `lookAuto` measured correction exists per R1; matching across shots is not stated; needs `shot_match_color`.
- sources: S12 "Matching shots"; S14 "Matching Shots" (no procedure; skin-line consistency). Strength: moderate.

### look-serves-the-brand-mood
- name: Apply a look only for a reason, and keep it light
- category: color_grading; kind: creative_preference
- purpose: A grade serves the brand's mood; none is a valid choice.
- rationale: Grading evokes emotion and can be extreme or subtle (S12); some colourists use little or none to keep footage realistic (S13).
- use when: the brand has a stated mood, or the footage looks flat after correction. avoid when: the footage is already pleasing, the brand wants realism (food, product accuracy), or correction has not been done.
- required footage: corrected shots.
- execution: (1) Correct. (2) Decide whether a look is wanted. (3) Apply one look to the whole video; keep strength low. (4) Check skin and product colour after the look (product colour accuracy matters for sales). (5) Keep the look consistent across the brand's videos.
- timing: none. parameters: look strength; hue direction.
- varies: restaurants and product sellers need true colour; lifestyle and creators may want a stylised look.
- complements: `correct-before-grade`, `one-hue-one-accent` (repo candidate). conflicts: `grade-only-to-fix` (repo candidate, a house rule saying grade only to fix; this entry is the creative counterpart and they disagree about stylised looks; the owner decides).
- mistakes: a heavy look hiding poor footage; a look that makes the product the wrong colour.
- evaluation: look strength inside a set range (`software`); the mood fits (`human`).
- support: partially_executable. `color_grade` partial (theme grade); the preview is not the export (R1).
- sources: S12 "When Grading Comes"; S13 (grading is the creative step; some use little). Strength: moderate. The "product colour must stay true" point is my inference and is marked so.

### technical-transform-before-creative-look
- name: Convert log or wide-gamut footage correctly before choosing a look
- category: color_grading; kind: established_principle
- purpose: Footage in a flat or wide format is converted first, so the look sits on a correct base.
- rationale: A creative LUT is not a conversion; used as one it leaves exposure and colour space wrong.
- use when: log, HLG, or Apple Log phone footage. avoid when: standard SDR phone footage.
- required footage: clip colour space metadata.
- execution: (1) Identify the colour space. (2) Apply a technical transform to the working or delivery space (S15). (3) Correct. (4) Then the creative look. (5) A LUT handles one input and one output space.
- timing: none. parameters: input space; output space.
- varies: rare for small-business phone footage; common for creators with mirrorless cameras.
- complements: `correct-before-grade`, `hdr-iphone-footage-deliberate-conversion`. conflicts: none.
- mistakes: one LUT for every camera; judging a LUT on one shot.
- evaluation: colour space of each clip recorded and converted (`software`).
- support: not_supported; needs `hdr_detect_tone_map`.
- sources: S15 "Technical vs. creative LUTs", "Where each belongs", "Common mistakes". Strength: moderate (one expert source; search results from other outlets agree but were not fetched).

### keep-delivery-in-range
- name: Deliver SDR, BT.709 and inside range
- category: color_grading; kind: technical_requirement
- purpose: The export's colour and range are what the platforms expect.
- rationale: YouTube's recommended SDR encode uses BT.709, converts full range to limited, and converts wide-gamut content without an HDR transfer function to 8-bit BT.709, which can shift colour.
- use when: every export. avoid when: a deliberate HDR delivery (see the next entry).
- required context: export colour tags.
- execution: (1) Tag BT.709 for SDR. (2) Do not use an RGB colour matrix. (3) Do not ship wide-gamut without an HDR transfer (it will be converted). (4) Check super-white and super-black values.
- timing: none. parameters: colour tags.
- varies: YouTube is the only platform whose page I could read; other platforms' specs belong to the platform category.
- complements: `set-exposure-and-levels-by-scope`, `check-export-spec-against-platform`. conflicts: none.
- mistakes: tagging P3 footage as Rec. 2020 (S16: oversaturation and hue shifts).
- evaluation: export tags match (`software`, if export settings are recorded).
- support: partially_executable. The export tags are not in the map; needs `export_spec_check`.
- sources: S17 "Color space (SDR)"; S14 (super-white and super-black); S16 "Warnings". Strength: strong for YouTube; other platforms unconfirmed.

### hdr-iphone-footage-deliberate-conversion
- name: Handle iPhone HDR clips on purpose
- category: color_grading; kind: platform_recommendation
- purpose: A cut with HDR phone clips looks right on HDR and non-HDR phones.
- rationale: recent iPhones can record HDR (Dolby Vision) video (S18, S20); apps tone-map it for SDR screens, with differences; text and SDR clips can look dimmer or greyer beside HDR.
- use when: any clip from a recent iPhone. avoid when: all clips are known SDR.
- required context: per-clip HDR tag; the delivery choice.
- execution: (1) Detect HDR clips. (2) Decide: deliver SDR (convert and tone-map, most predictable) or HDR (only if the editor and export can keep it). (3) Do not mix HDR and SDR clips without conversion. (4) Preview on an SDR screen; HDR-to-SDR conversion can look dark or flat (YouTube's own page says it can be imperfect and that a wrongly tagged video distorts). (5) Check overlay text brightness next to HDR picture (Meta renders overlays with a brightness multiplier because white text looked grey).
- timing: none. parameters: HDR on or off for delivery; tone-map curve.
- varies: S19: Instagram creates both HDR and SDR encodes and sends SDR to non-HDR devices; S20: iOS Instagram keeps Dolby Vision metadata only for iPhone-made HDR, Android has no equivalent; S18: iMovie on Mac shares SDR, turn HDR off for SDR sharing on iPhone; S16: YouTube HDR needs Rec. 2020 PQ or HLG and may convert imperfectly.
- complements: `normalise-mixed-sources`, `technical-transform-before-creative-look`, `keep-delivery-in-range`. conflicts: none.
- mistakes: a pale or dark Reel because HDR was flattened; tagging P3 as Rec. 2020.
- evaluation: every clip's HDR tag known and delivery stated (`software`); the SDR render looks like the preview (`audiovisual`).
- support: not_supported; needs `hdr_detect_tone_map`.
- sources: S16 "SDR Conversion", "Warnings"; S18 "SDR conversion"; S19 "SDR tone mapping", "Brightness mismatch"; S20 "Metadata" and "Creator-relevant caveats". Strength: strong (YouTube, Apple, Meta engineering agree HDR is converted for SDR viewers and can mismatch).

Display and viewing conditions on a phone: I found Meta's observation that more watch time with Dolby Vision was attributed by Meta to people watching HDR in dim conditions at lower screen brightness (S20). I found no source with numeric guidance for phone grading. Left as a gap.

## shot_selection

### six-criteria-priority
- name: When cut choices conflict, give up the lower criteria first
- category: shot_selection; kind: established_principle
- purpose: A tie-break order for choosing a shot or a cut point.
- rationale: Murch's order: emotion, story, rhythm, eye trace, planarity (screen as a flat plane), three-dimensional space; emotion matters most and spatial continuity least.
- use when: two good shots or cut points compete. avoid when: treated as a rule; Murch offers it as criteria and says the rules can be broken.
- required footage: the options.
- execution: (1) Ask which option feels right (emotion). (2) Which advances the story. (3) Which fits the rhythm. (4) Which keeps the eye where it is. (5) Only then planes and space.
- timing: none. parameters: criterion weights.
- varies: for conversion content, story and clarity of the offer may outrank mood.
- complements: `emotion-before-continuity`, `keep-the-eye-where-it-is`, `shot-needs-a-reason`. conflicts: none.
- mistakes: treating the order as numbers (some outlets relay weights such as 51 percent for emotion; S25 gives only that emotion is over 50 percent, and I could not check the book).
- evaluation: the choice's reason can be stated in these terms (`human`).
- support: guidance_only.
- sources: S25 "Rule of Six"; Murch, In the Blink of an Eye (the source of the order; not read by me). Strength: moderate; sources disagree on the names and numbers of criteria 5 and 6 (S25 calls 5 "recreating reality" and 6 "physical space"; other relays call them "two-dimensional plane" and "three-dimensional space").

### emotion-before-continuity
- name: Keep the better moment even if continuity slips a little
- category: shot_selection; kind: creative_preference
- purpose: Do not sacrifice a performance for a perfect match.
- rationale: Viewers follow story and feeling; small continuity slips often pass unnoticed.
- use when: the best take has a small mismatch (a prop, a hand position). avoid when: the mismatch is visible and confusing (object appears and vanishes in a product demo).
- required footage: the take options.
- execution: (1) Judge whether the slip is noticeable on a phone. (2) If not, keep the better delivery. (3) If so, cut away or use another angle at that point.
- timing: none. parameters: tolerance.
- varies: product claims need accurate state (bottle full or empty); personality content is more forgiving.
- complements: `pick-the-take-by-delivery`, `six-criteria-priority`. conflicts: `keep-screen-direction` (minor).
- mistakes: keeping a take whose slip changes the meaning.
- evaluation: the slip is not a factual change (`human`).
- support: guidance_only.
- sources: S5 "When Continuity Matters" (some respected editors prioritise performance); S24 (about a quarter of edits between viewpoints in feature-film excerpts went undetected, about a third when a sudden motion coincided; most misses were attention, not blinks; film excerpts, not short-form); S25. Strength: moderate. S24 is lab research on feature films; do not generalise the numbers to phone Reels.

### cutaway-adds-information
- name: A cutaway earns its place by adding something
- category: shot_selection; kind: established_principle
- purpose: B-roll or insert shots show what the line says, cover a cut, or give proof.
- rationale: A cutaway that repeats the face adds nothing; one that shows the item discussed adds meaning and hides a jump.
- use when: voice-led videos. avoid when: the face is the point.
- required footage: relevant inserts.
- execution: (1) For each cutaway ask what it shows that the viewer would not otherwise see. (2) Prefer product, place, process or proof. (3) Cover edits (stumbles, removed passages) first (S6). (4) Return to the speaker when the line turns personal.
- timing: none. parameters: cutaway length.
- varies: restaurants and shops have strong inserts.
- complements: `organise-b-roll-against-the-script`, `shot-needs-a-reason`. conflicts: `talking-head-one-take`.
- mistakes: stock cutaways that mean nothing; cutaway longer than the line.
- evaluation: each cutaway has a stated reason (`human`); it overlaps the line it illustrates (`software`).
- support: partially_executable. `broll_over_voice` partial.
- sources: S6 "How to Avoid Unwanted Jump Cuts" (cover lulls and mistakes with related B-roll). Strength: moderate.

### keep-the-eye-where-it-is
- name: Keep the point of interest near where the eye already is
- category: shot_selection; kind: established_principle
- purpose: The viewer does not search for the subject after a cut.
- rationale: Murch's fourth criterion, eye trace; a cut that lands the subject in the same screen region reads smoothly.
- use when: cutting between shots with a clear subject. avoid when: the cut is meant to surprise.
- required footage: shots with known subject position.
- execution: (1) Note the subject's screen position at the cut. (2) Choose the in-point or crop so the subject appears in a similar region. (3) For vertical, centre-weighted subjects cut well.
- timing: none. parameters: tolerance; region.
- varies: faster cuts need more consistency.
- complements: `six-criteria-priority`, `reframe-horizontal-for-vertical`, `cut-on-action`. conflicts: none.
- mistakes: alternating left and right placements every cut.
- evaluation: subject region at both sides of a cut agree (`audiovisual`).
- support: guidance_only; needs `frame_measure`.
- sources: S25 (eye trace as the fourth criterion; secondhand). Strength: weak to moderate (one secondhand page; principle commonly stated; the book is unread by me).

## quality_control

### full-watch-of-the-export
- name: Watch the finished file start to end, with sampled frame checks
- category: quality_control; kind: established_principle
- purpose: Catch what only the exported file shows.
- rationale: Sample views miss late problems; delivery checks look at the beginning, middle and end of the file.
- use when: before any publish. avoid when: none.
- required footage: the exported file.
- execution: (1) Watch the whole file. (2) Check the beginning, middle and end for digital hits, ghosting, dropped or duplicate frames (S28). (3) Check the first and last frames. (4) Listen for crackle, pops and distortion (S28). (5) Fix, re-export, re-watch.
- timing: none. parameters: sample points.
- varies: strictness grows with ad spend.
- complements: `inspect-the-render` (repo candidate, an automated check), `clean-cut-no-glitches`. conflicts: none.
- mistakes: approving from the editor preview.
- evaluation: a human or a render inspection ran on the final file (`software` for a recorded check; `audiovisual` for the defects).
- support: partially_executable. Render inspection is the repo candidate; a full human watch is not in the map.
- sources: S28 "Asset pre-check", "Video", "Audio"; S9 "Full playback" (watch the entire sequence, not just samples). Strength: moderate (two vendors; one is a delivery spec for TV, applied by analogy).

### av-sync-on-the-file
- name: Check that picture and sound agree on the exported file
- category: quality_control; kind: technical_requirement
- purpose: Speech and action line up.
- rationale: Drift appears at export, especially with variable frame rate sources.
- use when: always. avoid when: no sync-critical sound.
- required footage: the export.
- execution: (1) Check a clap, a word or an action near the start, middle and end. (2) If drift appears, check frame rate handling (see `normalise-mixed-sources`) and re-export.
- timing: none given. parameters: tolerance.
- varies: lip-sync speech is stricter than music.
- complements: `normalise-mixed-sources`, `full-watch-of-the-export`. conflicts: none.
- mistakes: checking only the first seconds.
- evaluation: not checkable from a cut (`audiovisual`).
- support: not_supported; needs `frame_measure` plus audio analysis.
- sources: S28 "Sync" (dialogue and effects must be in sync with the action); S10 "Variable or non-standard frame rates". Strength: moderate.

### check-export-spec-against-platform
- name: Export to the platform's technical spec
- category: quality_control; kind: technical_requirement
- purpose: The file plays and is processed as intended.
- rationale: Wrong container, codec, frame rate or colour tags cause re-encodes, errors or colour shifts.
- use when: every export. avoid when: none.
- required context: platform and its current spec.
- execution: (1) For YouTube: MP4, no edit lists, moov atom at the front; AAC-LC audio at 48 kHz; H.264 High profile, 4:2:0, progressive; encode at the recorded frame rate; BT.709 for SDR (S17). (2) Other platforms: read their current page (the platform category owns these numbers). (3) Deinterlace interlaced footage first.
- timing: S17's bitrates (for example 8 Mbps for 1080p at 24 to 30 fps) are YouTube's recommendation. parameters: codec, bitrate, rate.
- varies: platform.
- complements: `keep-delivery-in-range`, `platform-limits` (repo candidate). conflicts: none.
- mistakes: relying on one platform's spec for another.
- evaluation: container, codec, frame rate and tags match the table (`software` if export settings are recorded).
- support: partially_executable. The map has no export-spec capability; needs `export_spec_check`.
- sources: S17 "Container", "Audio", "Video codec", "Frame rate", "Color space (SDR)". Strength: strong for YouTube; unconfirmed for others.

### text-on-a-phone-and-safe-zone
- name: Check text on a phone-sized view and in the safe zone
- category: quality_control; kind: platform_recommendation
- purpose: Text is readable and not under the interface.
- rationale: Overlays and interface elements cover parts of the frame; text near HDR video can look dim.
- use when: any video with text or captions. avoid when: no text.
- required footage: the export on a phone or a safe-zone preview.
- execution: (1) Preview with the platform's safe-zone overlay where available (Meta's checker, S29). (2) Check that text is not covered by interface. (3) Check white text next to HDR clips (S19). (4) Read the text for typos.
- timing: text timing belongs to `text-time-to-read` (existing). parameters: margins.
- varies: platform.
- complements: `safe-zone-for-text` (repo candidate), `vertical-composition-for-the-feed`, `text-time-to-read`. conflicts: none.
- mistakes: checking on a large screen.
- evaluation: text slots lie in the safe zone (`software`); typos and legibility (`audiovisual`).
- support: partially_executable. `text_slot` and presets give positions; the actual rendered legibility is not checked.
- sources: S29 (key messages in the safe zone; checker); S19 "Brightness mismatch". Strength: moderate. Proofreading: none found.

### check-the-export-not-the-preview
- name: Approve the export, because the preview can differ
- category: quality_control; kind: technical_requirement
- purpose: The person approves what will be published.
- rationale: In SOCIA's editor the colour grade shows as a CSS approximation in preview and is drawn in WebGL in export (R1).
- use when: any cut with a grade or effects. avoid when: none.
- required context: the editor's known preview limits.
- execution: (1) Render. (2) Compare with the preview, especially colour. (3) Tell the person where the preview differs.
- timing: none. parameters: none.
- varies: none.
- complements: `full-watch-of-the-export`, `look-serves-the-brand-mood`. conflicts: none.
- mistakes: showing the preview as final.
- evaluation: not checkable from a cut (`audiovisual`).
- support: guidance_only.
- sources: R1 `lib/editingKnowledge/capabilities.ts` color_grade limits, quoted from the audit. Strength: moderate (one repository source: it is a fact about this editor, not about the craft).

---

# 3. Combinations

**C-ingest: clean ingest** (my synthesis of S10, S11, S31, S21 to S23). Order: `log-before-cutting` (what exists) then `unique-clip-identity` then `normalise-mixed-sources` then `footage-rights-check` and `music-rights-by-account-type`. Effective when many clips from several sources. Conflicts: none; skip `proxies-only-when-playback-needs` unless heavy sources. Adapt: small shoots need a one-line log only.

**C-takes: choosing between takes** (synthesis of S25, S5). Members: `pick-the-take-by-delivery` (choose), `emotion-before-continuity` (priority), `duplicate-moments-play-once` (clean), `one-take-per-line` (repo candidate, rule). Effective for talking heads and UGC. Conflicts: continuity-critical product demos where state matters. Adapt: demos weight accuracy over delivery.

**C-vertical: the vertical frame** (S9, S29, S17, S1). Members: `shot-size-matches-purpose`, `reframe-horizontal-for-vertical`, `vertical-composition-for-the-feed`, `keep-the-eye-where-it-is`, then `text-on-a-phone-and-safe-zone`. Effective when horizontal footage must serve a vertical post. Conflicts: crop vs shot size. Adapt: fill-and-fit when the subject spans the width.

**C-motion: moving without drift** (S8, S3, S4, S5). Members in order: `trim-the-shaky-parts-first`, `stabilise-only-when-it-helps`, `keep-screen-direction`, `cut-on-action` (existing), `cut-to-a-different-angle-or-size`, `punch-in-for-variety` (repo). Effective for handheld process or walking footage. Conflicts: energetic styles that want shake.

**C-colour: correct, match, look, deliver** (S12, S13, S14, S15, S17). Order: `technical-transform-before-creative-look` then `correct-before-grade`, `set-exposure-and-levels-by-scope`, `neutral-white-balance-first`, `skin-on-the-skin-line`, `match-shots-to-a-home-base`, then `look-serves-the-brand-mood`, then `keep-delivery-in-range` and `hdr-iphone-footage-deliberate-conversion` as the delivery gate. Effective for any multi-source cut. Conflicts: `grade-only-to-fix` (repo) versus the look step; resolve by brand setting.

**C-b-roll: B-roll that works** (S6). Members: `log-before-cutting`, `organise-b-roll-against-the-script`, `cutaway-adds-information`, `cut-to-a-different-angle-or-size`, `voice-first-quiet-b-roll` (repo). Conflicts: single-take styles.

**C-demo: screen demo** (S26). Members: `screen-recording-clean-then-guide` then `screen-demo-zoom-fade` and `demo-steps-held` (existing) then `text-on-a-phone-and-safe-zone`.

**C-release: release check** (S28, S29, S17). Order: `check-the-export-not-the-preview`, `full-watch-of-the-export`, `av-sync-on-the-file`, `check-export-spec-against-platform`, `text-on-a-phone-and-safe-zone`, then the rights checks from C-ingest. Adapt: strictness by spend and platform.

---

# 4. Curriculum chapter outline (internal documentation)

**Ch. A: Media management is selection before editing.** An editor's first act is knowing what exists: log clips, reject the unusable, give each clip a unique identity, and pick a delivery frame rate and size before cutting. Proxies matter only where they change playback or an effect; mixed sources must be conformed on purpose. Rights are an editor's check: own footage, stock licences, people and logos, and music for the account type. Sources: S10, S11, S31, S21 to S23, S32 (weak).

**Ch. B: Choosing among takes and clips.** The cut is built from the best available moment per line. Compare takes by delivery first, then technical quality; remove duplicates; keep a priority order (emotion, story, rhythm, eye, planes, space) when options conflict, and treat it as criteria, not law. Research shows many edits go unnoticed when attention is on the story, which is not licence to be sloppy. Sources: S25 (secondhand), S5, S24.

**Ch. C: Shot size, angle and movement as an editor reads them.** Sizes have jobs (place, subject, detail, reaction); angles tend to carry readings; movement should be kept, trimmed or stabilised for a reason, and stabilisation costs frame. Consecutive shots of one subject need a real change of size or angle, or a deliberate jump-cut style. Sources: S1, S5, S6, S7, S8.

**Ch. D: Vertical framing and the feed.** Horizontal footage must be reframed by tracking the subject; vertical frames must leave room for interface and text. Safe-zone numbers belong to the platform chapter. Screen recordings are cleaned before they are decorated; stock must match and be cleared. Sources: S9, S17, S26, S29, S31.

**Ch. E: Continuity: direction, eyelines, action.** Screen direction and eyelines hold across cuts unless a change is signalled by a neutral shot, a camera move or a cutaway. Continuity rules help edits go unnoticed (research on feature-film excerpts) but are guidelines that can be broken for effect. Sources: S2 to S5, S24.

**Ch. F: Colour: correct, match, then look.** Correction fixes levels, white balance and skin; matching makes clips one session; a look is optional and brand-led. Scopes make exposure and cast measurable. Delivery is SDR BT.709 inside range unless HDR is deliberate; iPhone HDR clips need a decision. Sources: S12 to S20.

**Ch. G: The editor's quality-control pass.** QC means checking the exported file, not the preview: watch it all, sample the start, middle and end, check sync, text in the safe zone, the platform's spec and the rights. Sources: S28, S17, S29, S9.

---

# 5. Gaps

**Decisions I could not source**
- Reject-at-ingest criteria for source clips (focus, exposure thresholds): only search-snippet hints (Netflix QC examples; not fetched). None cited.
- Near-duplicate detection in editing practice: no public source (`duplicate-moments-play-once` is a hypothesis).
- Numeric guidance for grading phone viewing (brightness, dim rooms, OLED): none found; only Meta's observation in S20.
- Proofreading text and claims in a cut as a QC step: no source.
- Sound-on and sound-off watch: S29 says Reels default to sound on; no QC guidance found.
- Pick of cover frame or first frame: not researched (belongs to hooks or platform).
- Model and property releases for footage: Pexels page is silent (S31).
- Instagram business music page (empty fetch), Meta aspect-ratio help (outline only), Adobe Warp Stabilizer and Lumetri help (403), EBU R103 (unreadable): the second sources I wanted for stabilisation, legal range and 9:16 are missing.
- Murch's book not read; priority order is secondhand. Percentages and criteria names 5 and 6 differ between relays.

**Capabilities the editor lacks (backlog)**: `stabilize`; `reframe_position` (position keyframes and subject tracking); `color_correct_manual` (white balance, exposure, saturation per shot); `shot_match_color`; `frame_measure` (luma, chroma, range, black or flash frames, subject position, motion); `hdr_detect_tone_map`; `clip_log` and `take_compare`; `duplicate_take_detect`; `rights_record` (source and licence per clip and track); `export_spec_check`; `cursor_highlight` and region pan; `shot_tags` (size, angle, direction); model-driven B-roll slots (the map says B-roll is placed by themes). Also the preview does not show the exported grade (R1).

**Contested**: the 180-degree shutter rule (S27 argues against the strong form); Murch's criteria numbering and weights (S25 versus other relays); whether continuity rules matter in short-form (S24 is feature-film research); `look-serves-the-brand-mood` versus the repo's `grade-only-to-fix` house rule.

**Evidence honesty**: Many entries rest on one reputable source (marked moderate) because a second primary page was blocked or unreadable. Three entries are weak or weak-to-moderate (`log-before-cutting`, `camera-angle-carries-meaning`, `keep-the-eye-where-it-is`), one is a hypothesis (`duplicate-moments-play-once`), and the numbers in S17 and S28 are platform or delivery specs read for their own context.

# Counts

media_management 9; cinematography 13; color_grading 9; shot_selection 4 new (2 existing: `shot-needs-a-reason`, `one-action-shown-whole`); quality_control 5 new (1 existing: `clean-cut-no-glitches`). Total 40 new technique entries, 7 combinations, 7 chapters.

# Five-line summary
1. 40 new entries across five categories, each citing a page I fetched and read; second sources missing where Adobe, Meta and EBU pages were blocked.
2. Strongest: continuity and jump cuts, correct-before-grade, HDR to SDR, music rights; weakest: logging, angles, eye trace.
3. One hypothesis (duplicate takes) and one contested rule (shutter angle) are flagged; `look-serves-the-brand-mood` conflicts with the repo's `grade-only-to-fix`.
4. The editor lacks stabilise, reframe position, manual colour correction, frame measurement, HDR handling, clip logging and rights records; most entries are guidance_only or partial.
5. Not sourced: reject-at-ingest criteria, phone-grading numbers, proofreading, sound-off watch, and any numeric safe-zone margins.
