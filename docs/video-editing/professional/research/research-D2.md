# Phase 4 research D2: social editing, platform, formats, conversion, reference analysis

> **Correction, 2026-12-07 (integration step, after a source-fidelity review).** Three places below (the
> `native-sound-and-captions` rationale and sources, and Combinations item 2) say platforms report most viewing is
> sound-on and that three official platforms agree. Only Meta's page (S6) gives a viewing share (over 75% of Instagram
> Reels views sound on); TikTok's figure (S10) is 88% of surveyed users calling sound vital, not a viewing share;
> Google's (S12) is over 20% more conversions with sound. The other side (sound-off viewing in older third-party data)
> is recorded in research-B2.md. The record below is left as written; the library entry and chapter carry the
> correction.

Read 2026-12-07 by Scout. Every page below was opened by me on that date unless marked "not opened". Platform guidance changes; re-read before relying on a figure. "Official" = the platform's own page. Capability names are from `lib/editingKnowledge/capabilities.ts` on `ws-rules` (names read; limits not re-audited). Existing seed entries not duplicated: ending-follows-brand, ask-in-post-caption, one-take-skit, food-reel-two-second-beat, food-reel-text-led, product-a-or-b, talking-head-one-take, screen-demo-zoom-fade, sports-montage-build, matched-before-after, product-reveal, process-bookends, niche-repeated-opening-lines, structured-font-matching, hook-inside-three-seconds, short-text-lines, text-clear-of-captions. The repo candidates named in the brief (safe-zone-for-text, platform-limits, native-text-voice) are deepened, not repeated: where I give platform numbers they extend those.

## Sources (S-codes used below)

| Code | Title, publisher, URL | Date shown | Status |
|---|---|---|---|
| S1 | Original content guidelines, Instagram for Creators, https://creators.instagram.com/original-content-guidelines/ | no date; footer 2026 | official |
| S2 | What Creators Need To Know About Instagram Recommendations, Instagram for Creators, https://creators.instagram.com/blog/instagram-recommendations-eligibility-tips-creators | 2022-08-30, updated 2023-04-25 | official, old |
| S3 | Reels Best Practices: Tips & tricks, Meta for Creators, https://creators.facebook.com/reels-best-practices-tips-tricks | 2022-06-17 | official, old |
| S4 | Tips for Improving Your Reach, Instagram for Creators, https://creators.instagram.com/blog/tips-for-improving-your-reach | 2023-05-31 | official |
| S5 | Reels ads, Meta for Developers, https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads | no date | official (ads) |
| S6 | Unlock the power of Reels ads, Meta for Developers blog, https://developers.facebook.com/blog/post/2024/11/07/unlock-the-power-of-reel-ads/ | 2024-11-07 | official (ads) |
| S7 | Meta shares Reels tips for marketers, Social Media Today, https://www.socialmediatoday.com/news/meta-shares-reels-tips-for-marketers/806808/ | 2025-12-02 | third-party report of Meta/Toluna research; I did not find Meta's own page |
| S8 | Creative best practices for performance ads, TikTok for Business Help, https://ads.tiktok.com/resources/help/article/creative-best-practices?lang=en | updated June 2025 | official (ads) |
| S9 | Auction in-feed ad specifications, TikTok for Business Help, https://ads.tiktok.com/help/article/video-ads-specifications?lang=en | updated June 2026 | official (ads) |
| S10 | Creative best practices for top performing ads, TikTok for Business, https://ads.tiktok.com/business/en-US/blog/creative-best-practices-top-performing-ads | no date; footer 2026; cites 2020 to 2022 TikTok studies | official, TikTok-commissioned studies, no independent check |
| S11 | Understand three-minute YouTube Shorts, YouTube Help, https://support.google.com/youtube/answer/15424877?hl=en | no date; footer 2026 | official |
| S12 | Your guide to YouTube Shorts ads, Google Ads Help, https://support.google.com/google-ads/answer/16041697?hl=en | no date | official (ads) |
| S13 | Engaged views explained, YouTube Official Blog, https://blog.youtube/inside-youtube/engaged-views-youtube-explained/ | no date; page text gives Aug 24 2026 | official; see conflicts |
| S14 | Customer Testimonial Videos: 6 Steps, Orbit Media (Sarah Ramler), https://www.orbitmedia.com/blog/customer-testimonial-videos/ | 2017-05-20, modified 2024-01-23 | third-party practitioner |
| S15 | How to Analyze a Film, SUNY Corning course text on Lumen Learning, https://courses.lumenlearning.com/sunycorning1020elec201819/chapter/how-to-analyze-a-film/ | no date | academic course text |
| S16 | What does copyright protect?, U.S. Copyright Office FAQ, https://www.copyright.gov/help/faq/faq-protect.html | no date | official (US law; not legal advice) |
| S17 | 2025 Guide to Instagram Reels, Adobe Express, https://www.adobe.com/express/learn/blog/guide-instagram-reels | 2025-01-01 | third-party; its specs are attributed to Instagram but I could not verify them there |
| S18 | How LeTwins edit viral videos in Premiere, Adobe blog, https://blog.adobe.com/en/publish/2026/08/07/how-letwins-italy-s-top-tiktok-creators-edit-viral-videos-in-adobe-premiere | 2026-08-07 | vendor, practitioner |
| S19 | Before and after video guides: Filmora, Runway, Ulanzi (found by search, summary read, pages not individually opened) | various | weak, vendor |
| S21 | Making video tutorials: recording, Pratt Institute library guide, https://libguides.pratt.edu/making-video-tutorials/recording | no date | weak; seen only in a search summary, not opened |
| S20 | Safe zone guides (Evolveamz, Coinis, Sirency, Adsuploader, Billo) found by search, not opened | various | third-party, disagree |

Not opened, not cited as fact: TikTok Creative Codes PDF (search snippet only), TikTok Kantar sound report, YouTube "reused content" Help pages (search snippet only), Instagram help.instagram.com/313829416281232 (loaded as an empty "Help Center" shell), copyright.gov Circular 33 (PDF would not parse), UNC Writing Center film analysis (403), StudioBinder (no useful page came back).

## Disagreements and uncertainties found (read these first)

1. Reels length. S2 and S4: a Reel must be 3 minutes or less to be recommended. S17 says 15 to 90 seconds (older). S5: organic Reels reused as ads under 90 seconds. Use S2/S4 (official) for eligibility, S5 for ads.
2. Hook window. S2: pull viewers in within 3 seconds. S8: content proposition within 3 s, hook within 6 s. S7: show brand and main message within 5 s. S10: 90% of ad recall impact within first 6 s (TikTok study, 2020). These are different things (hook, proposition, branding, recall); not a contradiction but not one number.
3. Bottom safe zone. S5 (official, ads): keep bottom 35% free. S20 (third party, several): 14% top, 35% bottom, 6% sides; some say 40% bottom with disclaimers. TikTok official (S9): size depends on dimension, caption length and formats; use TikTok's downloadable templates; no single percentage published on the page I read. YouTube: no official safe area on the page I read (S12). I have no official top or side figure for Meta.
4. Shorts view counting. S13 as I read it says that from Aug 24 2026 a view counts from the first frame, and the old definition is renamed "engaged view". Search coverage (TechCrunch, Yahoo, Search Engine Journal, not opened) dates the Shorts change to 2025-03-31. The two may be one change for Shorts (2025) and one for all videos (2026). Unresolved: re-read before shipping.
5. TikTok captions figure. The S8 extraction said "5 to 10 words per second" of text; that rate is implausible for reading. I am not recording a number from it.
6. Grid crop for covers. Third-party guides say the Instagram profile grid moved to 3:4 (dates 2025, disagree); I found no Instagram page stating it. Treated as unverified.
7. Meta's original-content eligibility for ads vs organic: S1 to S4 are organic; S5, S6, S7 and S8 to S10 are advertising guidance. Where I use ads guidance for organic editing, I say so. Ads guidance is about paid performance, not organic reach.

---

# Category 1: social_editing

## Decisions a professional editor makes here
1. Native-looking versus polished: how produced should this feel for this brand and platform.
2. Whether the piece must work with sound off, sound on, or both, and how captions and text carry that.
3. Which platform-native elements (text tools, stickers, trending audio, remix) to use or deliberately leave out.
4. Whether to ride a trend or format, and how to make it the brand's own.
5. What the first frame and cover show (including how it looks as a grid thumbnail).
6. How to hold attention after the hook (pace, change every few seconds).
7. Whether and how to design a loop or replay.
8. What leaves the edit unusable on another platform (foreign watermarks, UI mimicry, third-party fonts).

### social-native-vs-polished
- kind: creative_preference. category: social_editing.
- purpose: Pick the production feel (phone-shot, rough and personal, versus lit, graded and designed) that fits the brand and platform.
- creative rationale: Feed video is watched among friends' posts; a rough personal look signals "a person made this" and reduces ad-feel, while a polished look signals care and price. Neither is better in general.
- use when: native for TikTok-first reach, personable or low-ticket brands, UGC and testimonial feel, trend riding. Polished for premium or design-led brands, hero product films, and where the brand's other content already is polished.
- avoid when: native when the brand sells trust through craft (jewellery, architecture, fine dining) and the audience expects it; polished when the platform audience reads it as an ad and scrolls.
- required footage or context: brand's existing look (Phase 3 DNA), platform, objective.
- execution: (1) read brand look and platform; (2) choose a point on the scale, not an extreme; (3) native: single take or few cuts, natural light, speech-led, plain captions, no heavy grade, minimal motion graphics; (4) polished: deliberate shot variety, consistent grade, designed type, music-led pacing; (5) keep one end of the scale for the whole piece.
- timing considerations: none found.
- adjustable parameters: grade strength, caption box on or off, cut density, music-led vs speech-led, text preset.
- changes by brand/audience/objective/platform: TikTok's official ad guidance explicitly asks for a "DIY or not overly polished" feel (S8); Meta says design for the full-screen environment and avoid third-party fonts and watermarks (S3, S6); YouTube's ads page only asks for "social-first" (S12). Awareness of a polished brand may tolerate polish; direct response on TikTok leans native.
- complements: no-foreign-watermark-and-originality, native-sound-and-captions, hold-attention-after-hook. conflicts: calm-premium-long-shots (existing) when native is chosen for a premium brand: pick one feel; energetic-quick-cuts if the brand is calm.
- common mistakes: polished brand film pasted into a native feed; faux-rough that is obviously staged; mixing a lit hero shot with a shaky phone shot unmotivated.
- evaluation: grade strength and cut density are software-decidable (`software`); whether it reads native is `human`.
- support: partially_executable (color_grade, caption_style, text_preset, cut_trim_reorder; the choice is guidance). Needs: a "production feel" style leaf.
- sources: S8 (official, TikTok ads: DIY not overly polished; vertical, at least 720P), S6 (official, Meta ads: full-screen environment), S3 (official 2022: avoid third-party fonts). Evidence: moderate. Note S8 is advertising guidance, and it is a platform's preference, not a measured effect on a specific brand.

### native-sound-and-captions
- kind: platform_recommendation. category: social_editing.
- purpose: Make the video work for people with sound on and for people with sound off.
- rationale: Platforms report most viewing is sound-on but a minority is silent; speech and music carry emotion, text carries the message when silent.
- use when: always as a pair. avoid when: a piece whose point is silence (ASMR-free quiet product shot) still needs one text line stating the point.
- context: speech or music track; transcript if speech.
- execution: (1) put the key message in audio (speech, music or sound) and in text (captions or a text line); (2) check the first 3 seconds understandable muted; (3) captions for all speech; (4) do not depend on a sound-only joke or only-visual reveal without a text anchor.
- timing: none found beyond platform hook windows (see first-seconds-by-platform).
- parameters: caption style/page size/position, music level, text slot.
- by platform: Meta states over 75% of Instagram Reels views are sound-on (S6, official, Nov 2024, ads post); TikTok says 88% of users call sound vital (S10, TikTok survey 2022); Google says sound-on assets raise conversions by over 20% (S12, official). Adobe (third party) says many watch sound off (S17). Sources disagree in emphasis: platform advertising pages favour sound-on; the practical answer is both.
- complements: captions-vs-onscreen-text, text-clear-of-captions, sentence-whole-picture-over-voice (existing). conflicts: none.
- mistakes: captions covering the speaker, music bed so loud speech fails, no text for a silent opener.
- evaluation: captions present for every speech span (`software`); music level under speech (`software`); readability muted (`audiovisual`).
- support: fully_executable (caption_style, caption_placement, music_volume, text_timing).
- sources: S6, S10, S12 (official, ads), S17 (third-party). Evidence: strong for "both" (three official platforms agree on sound being central), the 75%/88%/20% figures are platform-reported.

### platform-native-elements
- kind: creative_preference. category: social_editing.
- purpose: Decide which native tools (platform text styles, stickers, trending audio, Remix) the edit uses versus the brand's own.
- rationale: Native tools signal belonging; brand-styled elements signal identity and survive cross-posting.
- use when: native elements on a single-platform piece where in-app finishing is planned; brand elements when one master is posted to several platforms.
- avoid when: native stickers as decoration with no job; trending audio unrelated to the message.
- context: where the piece will be finished or posted.
- execution: (1) list elements the platform offers (text, stickers, effects, library music); (2) keep the ones that carry a job (a poll prompt, a question sticker answering the video); (3) put brand text in the edit so it survives export; (4) record which in-app steps remain for a human.
- timing: none found.
- parameters: which elements; text preset; audio source.
- by platform: Meta advises using in-app text, filters and effects but avoiding third-party fonts and watermarks (S3 2022, official); TikTok ads guidance lists transitions, stickers and graphics to retain engagement (S8). Meta's own ads page excludes ads that use interactive stickers or camera filters (S5); organic and ad rules differ.
- complements: social-native-vs-polished. conflicts: one-master-for-all-platforms when native stickers are used.
- mistakes: relying on a sticker that does not export; unlicensed trending audio on a business account (see platform-audio-rights).
- evaluation: which elements are in the EDL (`software`); whether they earn a place (`human`).
- support: guidance_only for stickers and effects (needs: native sticker or in-app element support); fully_executable for text and music. 
- sources: S3, S5, S8. Evidence: moderate.

### trend-as-template-not-copy
- kind: creative_preference. category: social_editing.
- purpose: Use a trending structure, sound or meme as a template while the content is the brand's own.
- rationale: A known format lowers the viewer's effort to understand; originality still decides eligibility and brand value.
- use when: the trend's structure fits the brand's real content. avoid when: forcing a product into an unrelated trend; reposting the original.
- context: reference trend, brand footage.
- execution: (1) extract the trend's structure (see reference_analysis); (2) cast brand's real content into it; (3) change what is the viewer's reason to watch (the brand's idea); (4) do not reuse the source video or its watermark.
- timing: trends age quickly; no source gives a number.
- parameters: how many structure elements are kept.
- by platform: TikTok says trends, memes and challenges can serve as storytelling templates and that 77% of surveyed users like brands using them (S10, TikTok survey); Instagram says to use Remix rather than repost to riff on a reel (S4).
- complements: separate-structure-from-expression, originality-contribution-test. conflicts: no-foreign-watermark-and-originality if source clips are reused.
- mistakes: copying frames of someone else's video; trend with no connection to the offer.
- evaluation: structure matched and content new (`human`); no reused source (`audiovisual`).
- support: guidance_only (needs: reference structure ingestion to an EDL template).
- sources: S10, S4, S1. Evidence: moderate.

### first-frame-and-cover
- kind: creative_preference. category: social_editing.
- purpose: Choose the first frame and cover so the video earns a stop in the feed and reads on the profile.
- rationale: The first frame is what autoplay shows before any motion; the cover is the post's face on a profile and in search.
- use when: every post. avoid when: text in the cover edges that crops out.
- context: candidate frames; platform cover options.
- execution: (1) choose an opening frame that already shows the subject or the promise, not a black or logo frame; (2) pick the cover from a frame with a clear subject and at most a few words; (3) keep cover content central; (4) check the cover in the platform's grid preview.
- timing: none found.
- parameters: cover frame time, cover text.
- by platform: Meta suggests adding a cover before sharing (S3); Adobe says the cover is chosen at the share step (S17, third party). The 3:4 grid crop is claimed by third-party guides only; I did not find an Instagram page stating it. YouTube counts a Short view from the first frame (S13, date conflict above), so the opening frame carries more weight there.
- complements: hook-inside-three-seconds (existing), opener-on-the-action (existing). conflicts: none.
- mistakes: logo or fade-in as first frame; cover text near the top or bottom edge.
- evaluation: first frame shows action or subject (`audiovisual`); cover text inside central area (`audiovisual`).
- support: not_supported for covers (needs: cover_frame selection and export; none listed in the capability map). Opening frame choice is fully_executable (cut_trim_reorder).
- sources: S3, S13, S17. Evidence: weak to moderate.

### hold-attention-after-hook
- kind: platform_recommendation. category: social_editing.
- purpose: Keep viewers after the opening by changing something at a steady rate.
- rationale: A hook earns the first seconds; the edit must keep giving a reason to stay.
- use when: videos over about 10 s. avoid when: a single-take piece whose interest is the continuous action (see one-take-skit).
- context: shot inventory, text, sound.
- execution: (1) after the hook plan a new element (shot, angle, text, sound) before attention drops; (2) vary kind of change; (3) end on the payoff.
- timing: TikTok says to use editing techniques to keep attention after the hook (S10, no number). No source gives a seconds-per-change figure; the repo's measured numbers are in existing entries (short-form-average-cut).
- parameters: cut density, text changes, B-roll.
- by platform: TikTok guidance names stimulation and faster scene changes (S10); Meta says storytelling with a clear beginning, middle and end or a strong payoff (S3).
- complements: short-form-average-cut, energetic-quick-cuts. conflicts: calm-premium-long-shots.
- mistakes: change for its own sake; effects that draw attention (S18 practitioners say effects should support pacing).
- evaluation: change intervals (`software`); felt momentum (`human`).
- support: fully_executable (cut_trim_reorder, broll_over_voice, punch_in, text_timing).
- sources: S10, S3, S18. Evidence: moderate.

### loop-or-clean-end
- kind: hypothesis. category: social_editing.
- purpose: Decide whether the last frame returns to the first so a replay feels seamless.
- rationale: Where replays count as views, a loop can add views; but it may blunt a call to action or a clear ending.
- use when: a visual or phrase can end where it begins. avoid when: the video ends on an ask or a necessary payoff.
- context: opening and ending frames.
- execution: (1) find a matching state in first and last frames; (2) trim ending so the last sound or action leads to the first; (3) otherwise end on the payoff.
- timing: none found.
- by platform: Shorts count a view when a Short starts or replays (reported 2025-03-31 by search coverage; S13 states first-frame counting; date conflict). No official page I read recommends looping.
- complements: end-on-the-payoff. conflicts: ask-in-post-caption only if the ask is spoken at end; ending-room-to-land.
- mistakes: loop that hides the payoff.
- evaluation: first and last frame similarity (`audiovisual`).
- support: partially_executable (cut_trim_reorder). Needs: audio crossfade loop point.
- sources: S13. Evidence: weak (no source recommends it; view counting is the only official fact).

### one-master-checks-per-platform
- kind: established_principle. category: social_editing.
- purpose: Before reusing one edit on another platform, check what the other platform treats as a problem.
- rationale: Each platform's recommendation rules differ (watermarks, length, music rights, safe zones).
- use when: cross-posting. avoid when: n/a.
- execution: (1) export without any platform's watermark (use a clean master); (2) check length against each platform; (3) check music rights per platform; (4) check text against the strictest safe zone; (5) change the caption per platform.
- sources: S2, S4 (watermarks less likely recommended), S11 (Shorts music limits), S5 (ads: no third-party music), S9. Evidence: strong (several official pages agree on watermark and rights points).
- complements: safe-zone-by-platform-ui, platform-audio-rights. conflicts: none.
- mistakes: posting the TikTok-watermarked file to Reels.
- evaluation: platform checklist (`software` for length, text zone; `audiovisual` for watermark).
- support: partially_executable (text_slot, music_volume; export without watermark is a pipeline matter). Fields otherwise as the parent entries.
- timing: none. parameters: platform target. by brand: none. use/avoid as above. required footage: clean master.

---

# Category 2: platform

## Decisions
1. Length target per platform and objective.
2. Aspect ratio and resolution floor.
3. Text and key content placement against each platform's interface (safe zones).
4. What each platform says it down-ranks or excludes, and how the edit avoids it.
5. Audio source: platform library, licensed, original.
6. Hook window each platform states.
7. Sound-on or sound-off assumption.
8. Which platform's metric defines success (and what the edit can do about it).
9. Not mimicking the platform interface or relying on elements that cause problems (white backgrounds, UI lookalikes).

### safe-zone-by-platform-ui
- kind: platform_recommendation. category: platform. (Deepens repo candidate safe-zone-for-text with official numbers.)
- purpose: Keep text, faces and logos out of areas covered by each platform's interface.
- rationale: Buttons, caption text and account name cover parts of the frame, hiding text.
- use when: every export with text. avoid when: none.
- execution: (1) use the strictest zone across target platforms as one text region; (2) bottom 35% free for Meta Reels ads (official); (3) for TikTok use TikTok's template (size depends on dimension, caption length and extra formats; longer captions shrink it); (4) for Shorts the right-side button column covers the right edge (S12 names the buttons but gives no dimensions); (5) check on a phone.
- timing: n/a. parameters: top, bottom, side insets.
- by platform: Official numbers: Meta bottom 35% (S5). TikTok: template-based (S9). Google: none (S12). Third-party: 14/35/6 and 40% bottom with disclaimers (S20, not opened, disagree).
- complements: text-clear-of-captions (existing), captions-vs-onscreen-text. conflicts: none.
- mistakes: relying on an editor guide layer instead of the real app; centring captions low.
- evaluation: text slot inside the inset (`software`); real overlap (`audiovisual`).
- support: fully_executable (text_slot, caption_placement; SAFE_INSETS_REF) but the repo's inset values should be compared with the official 35%: I did not read them.
- sources: S5, S9, S12 as above; S20 third-party. Evidence: strong for Meta 35% bottom (ads page), moderate otherwise.
- required footage: none. use/avoid: above.

### length-targets-by-platform
- kind: platform_recommendation. category: platform.
- purpose: Choose length from platform limits and from the objective, not from habit.
- rationale: Platforms set eligibility ceilings; effective length comes from the story.
- execution: (1) ceiling: Instagram Reel recommended only if 3 minutes or less (S2, S4); YouTube Short up to 3 minutes for square or vertical from 2024-10-15 (S11); TikTok in-feed ads up to 10 minutes (S9); Reels ads page says organic reels reused as ads under 90 seconds (S5); Shorts ads: 3 min allowed but only first 60 s play in feed; Google suggests 10 to 30 s for action ads and under 60 s (S12); (2) pick the shortest length that tells the idea; (3) shorter loops of one idea over padded length (my judgement).
- timing: numbers above are official ceilings or ad suggestions, not organic optimum. No official organic "best length" found.
- by platform: as above. Third-party "ideal length" claims exist but I cite none.
- complements: short-form-average-cut, fewer-segments-hold-longer. conflicts: none.
- mistakes: stretching to a ceiling; citing ad lengths as organic rules.
- evaluation: duration vs ceiling (`software`).
- support: fully_executable (cut_trim_reorder).
- sources: S2, S4, S5, S9, S11, S12. Evidence: strong for ceilings; no source for organic optimum.
- use/avoid, params, required: duration, platform.

### aspect-and-resolution-floor
- kind: technical_requirement. category: platform.
- purpose: Deliver 9:16 at adequate resolution without borders.
- execution: export 9:16 vertical; TikTok asks at least 720P (S8) and for ads at least 540x960 (S9); Instagram: high-resolution 9:16 with no borders (S2); YouTube: square or vertical, up to 3 min for Shorts (S11). Adobe says Instagram recommends aspect between 1.9:1 and 9:16, 30 fps, 720 px minimum (S17, third-party attribution, unverified).
- avoid: letterboxed horizontal footage; blurred pillar bars read as repurposed (S2: blurry or recycled content is down-ranked).
- by platform: all three accept vertical; square is a Short on YouTube per S11 but not the preferred ratio.
- common mistakes: low-res upscales; borders.
- evaluation: canvas size (`software`); sharpness (`audiovisual`).
- support: fully_executable for canvas; the editor's export size not re-checked.
- sources: S2, S8, S9, S11, S17. Evidence: strong.
- conflicts/complements: none; use/avoid etc. as above.

### downrank-and-exclusion-map
- kind: platform_recommendation. category: platform.
- purpose: Know what each platform says it reduces, so the edit does not trigger it.
- by platform:
  - Instagram (official): watermarks, visibly recycled or blurry content, reposts of reels already on Instagram, unoriginal or aggregated content (S2, S4); accounts whose recent output is mostly unoriginal may not be recommended to new audiences, assessed over a rolling 30 days (S1); recommendation applies to non-followers only.
  - YouTube (official, partial): reused content policy is about monetisation, applies to the channel and is separate from copyright (search snippet of YouTube Help, not opened; do not rely until read). S11 only: Shorts over one minute with an active copyright claim are blocked globally.
  - TikTok: ads must not mimic the TikTok interface and should avoid white or transparent backgrounds (search snippet of ad spec pages, not opened by me). Official unoriginal-content wording for For You eligibility: not found (the community guidelines URL I opened was unrelated).
- evaluation: watermark and reuse checks are `audiovisual`.
- support: guidance_only. needs: a reuse detector.
- sources: S1, S2, S4, S11. Evidence: strong for Instagram, weak for TikTok and YouTube (unread).
- other fields: use when every export; avoid n/a; complements no-foreign-watermark-and-originality; conflicts none; mistakes: assuming only copyright matters (S1 says crediting the creator does not make it original).
- timing: 30-day rolling window (S1).

### no-foreign-watermark-and-originality
- kind: platform_recommendation. category: platform.
- purpose: Never ship a clip with another app's watermark; make third-party material materially transformed or omit it.
- execution: (1) use the original file; (2) if third-party clips are used, add contribution beyond borders, speed changes, watermark or credit (S1 lists these as insufficient); (3) meaningful additions per S1: overlaid text that does more than describe, narration or storyline that re-contextualises, humour, commentary; (4) to share another's reel use share, Collabs or Remix (S2, S4).
- evaluation: S1's test: remove your contribution; if it is virtually the same, add more (`human`).
- support: partially_executable (text, voice, cut). 
- sources: S1, S2, S4. Evidence: strong.
- by brand: affects any brand using customer clips: get the file, then add commentary. use when: any third-party material; avoid: n/a; conflicts: trend-as-template-not-copy if source reused.
- timing: 30-day rolling account window (S1). mistakes: crediting as the only change.

### first-seconds-by-platform
- kind: platform_recommendation. category: platform.
- purpose: Respect each platform's stated opening window.
- rationale/numbers: Instagram: within the first 3 s (S2); TikTok: proposition within 3 s, hook within 6 s (S8); Meta ads research: brand and main message within 5 s (S7, third-party report of Meta research, 1.7x more likely in top purchase-intent group); Google Shorts ads: no hook guidance (S12).
- execution: apply the strictest (3 s) for the proposition; put the brand by 5 s only when the objective is direct response or awareness (see brand-presence-early-but-capped).
- complements: hook-inside-three-seconds (existing; this adds the sources). conflicts: none.
- evaluation: first meaningful element time (`software`).
- support: fully_executable (cut_trim_reorder, text_timing).
- sources: S2, S7, S8, S12. Evidence: moderate (the figures are different measures).
- use/avoid/params: as in existing entry.

### platform-audio-rights
- kind: technical_requirement. category: platform.
- purpose: Choose music the platform will allow.
- rationale: Rights limit where a track may be used or for how long.
- execution: Shorts: for most songs the Audio Library allows up to 90 s in a 3-minute Short; some tracks 60 or 30 s; Shorts over one minute with an active copyright claim are blocked (S11). Meta Reels ads must not use third-party copyrighted music (S5). TikTok ads: Commercial Music Library for brand-ready tracks (S10). Business accounts commonly have restricted libraries on some platforms: I did not find an official page and record none.
- evaluation: track source and duration against limit (`software` if track metadata exists).
- support: partially_executable (music_volume; track source metadata not verified).
- sources: S5, S10, S11. Evidence: strong.
- other: avoid unlicensed pop tracks in business uploads; conflicts: reference-music matching.

### measure-what-the-platform-counts
- kind: hypothesis. category: platform.
- purpose: Tie edit choices to the metric the platform actually exposes.
- facts: Shorts: a view counts at start or replay; "engaged view" counts after some seconds and drives monetisation eligibility; analytics like retention are based on engaged views (S13). Viewed-versus-swiped-away is shown in YouTube Studio (third-party sources only; not opened).
- use: the first frame and first seconds matter for the first-frame view; later edit for the engaged view.
- evaluation: `human`.
- support: guidance_only. sources: S13. Evidence: moderate (official but with unresolved date).

---

# Category 3: formats

Honest note: the official platforms do not publish format structures. The structures below are practitioner conventions; evidence is weak or moderate and marked. Each states what the format needs and its usual structure. All use the short-form frame (vertical).

## Decisions
1. Which format fits the objective, footage and brand (choose, not default).
2. The structure of that format and what its first beat must show.
3. How much speech versus visuals carries the idea.
4. Coverage the format needs (b-roll, coverage angles, matched framing).
5. Pacing and length for that format.
6. How the format ends (payoff, ask).
7. Which formats not to mix in one video.

### format-choice-by-objective
- kind: creative_preference. category: formats.
- purpose: Match the format to the job (awareness: BTS, day-in-the-life; consideration: demo, tutorial, before-after; proof: testimonial).
- rationale: A format sets what the viewer expects and what footage is needed.
- use when: planning or recutting; avoid when: forcing footage into a format it cannot support.
- execution: (1) list the footage; (2) list the objective; (3) choose the format whose needs the footage meets; (4) say what footage is missing.
- by platform: TikTok's SMB study cited by TikTok recommends showing the product on screen in the body (S10); Meta suggests slice of life for brand advertisers and product repeated for direct response (S7).
- complements: all format entries. conflicts: none.
- mistakes: testimonial format with no person; before-after without matched framing.
- evaluation: `human`.
- support: guidance_only.
- sources: S7, S10. Evidence: weak to moderate; my synthesis.

### testimonial-customer-voice
- kind: creative_preference. category: formats.
- purpose: Let the customer's own words carry the proof.
- needs: a customer on camera or voice, quiet audio, a few seconds of b-roll of the product in their life.
- structure (S14): talking head with B-roll to break up the story; conversation not a script; customer's experience over company promotion; short answers.
- edit: (1) pick the strongest line first (see strongest-line-first existing); (2) keep the customer's voice continuous; (3) cover cuts with B-roll of the customer's environment or product use; (4) caption; (5) end on the best result line.
- timing: S14 gives no runtime; none found.
- avoid when: speech is unintelligible; the customer has not agreed to be published (consent: a legal point I did not research).
- complements: broll-over-voice (capability), speech-pauses-tightened. conflicts: scripted polish.
- mistakes: b-roll about the company, not the customer; smoothing every pause until it sounds scripted.
- evaluation: speech continuity (`software` if transcript timing is known); authenticity (`human`).
- support: partially_executable (broll_over_voice, caption_style, l_cut). 
- sources: S14 (third-party practitioner, updated 2024-01-23), S10 (platform suggests featuring customers). Evidence: weak to moderate.
- by platform/brand: TikTok suggests featuring creators, employees or customers (S8).

### behind-the-scenes-process
- kind: creative_preference. category: formats.
- purpose: Show how the thing is made or done.
- needs: process footage with visible hands or steps; ambient sound.
- structure: (my synthesis; existing process-bookends and one-action-shown-whole cover part) start on the process midpoint or finished result glimpse, show steps with time, end on the result. Source for BTS-specific structure: none found. Only S7 supports "feature people in everyday activities" (slice of life, Meta ads research, 1.5x purchase intent for brand ads).
- support: fully_executable. evidence: weak. Mark as extension of process-bookends rather than new if the owner prefers.
- other fields: use when human craft is the selling point; avoid when process is unattractive; complements process-bookends, sound-of-the-action; conflicts text-led speed (food-reel-text-led) for a calm process; evaluation `human`; mistakes: no ending result.
- sources: S7. Evidence: weak.

### before-after-matched-reveal (deepens matched-before-after)
- kind: creative_preference. category: formats.
- purpose: The change is believable because only the thing changed.
- needs: before and after footage from the same camera position, angle, distance, lighting (vendor guides, S19: weak but in agreement); a reference frame saved from the before shot.
- execution: (1) align framing; (2) hold the before long enough to read; (3) cut or wipe once; (4) hold the after longer than the before; (5) match grade between the two or say a difference.
- timing: none found. 
- support: partially_executable (cut_trim_reorder, color_grade; frame alignment is not supported: needs a frame-match check).
- avoid when: framing differs: viewer distrusts it. conflicts: heavy grade on after only; claims about results need to be honest (regulatory advertising rules not researched).
- evaluation: framing match `audiovisual`.
- sources: S19 (vendor, summary only), S18 (practitioners keep focal length, distance and framing consistent for matches). Evidence: weak to moderate (sources agree).

### product-demo-in-use
- kind: platform_recommendation. category: formats.
- purpose: Show the product working, in a person's hands, with the main benefit visible early.
- needs: product in use footage, close detail shots, a clear benefit.
- structure: hook (the problem or the payoff), product in use, detail close-ups, result, ask in caption. Source support: TikTok ads (show product on screen in the body, S10); Meta direct response: product shown more than once (2.7x purchase-intent in the research Meta reported, S7), context such as unique features (5.3x), a call to action (1.9x); these are ads, correlational and reported second-hand.
- timing: brand mention at most about a quarter of duration (S7, 4.8x).
- avoid when: product not visually demonstrable (use tutorial or testimonial).
- complements: product-reveal (existing), brand-presence-early-but-capped, ask-placement-by-objective. conflicts: product-a-or-b if two products.
- mistakes: product on a shelf, not in use; logo longer than product.
- evaluation: product on screen count (`audiovisual`); text mentions (`software`).
- support: partially_executable (punch_in, text_timing; product detection absent).
- sources: S7, S10. Evidence: moderate (ads guidance; second-hand for S7).

### listicle-numbered-beats
- kind: creative_preference. category: formats.
- purpose: Deliver N items in a way the viewer can follow and wait through.
- needs: N distinct visual items; a consistent beat length; a number marker.
- structure (my synthesis): promise with the number in the hook, equal-length beats each with its marker, strongest item either first or last (a judgement), end on a clear final item.
- timing: equal beat length by design; no source gives numbers.
- avoid when: items are not visually distinct; too many items for the length.
- complements: text-time-to-read, short-text-lines. conflicts: calm-premium-long-shots.
- evaluation: beat durations equal within tolerance (`software`).
- support: fully_executable (cut_trim_reorder, text_timing).
- sources: none found for the structure. Evidence: weak (my synthesis; no official or textbook source located).

### day-in-the-life-sequence
- kind: creative_preference. category: formats.
- purpose: Take the viewer through a real day with the brand at its centre.
- needs: time-stamped clips across a day; a person or place; ambient sound.
- structure: opening moment, 4 to 8 time-labelled beats (morning to evening), closing moment. Source: Meta ad research says featuring people in everyday activities lifted purchase-intent ranking 1.5x (S7). No source for the beat count.
- avoid when: the day contains nothing interesting; sensitive private areas.
- evaluation: time labels ordered (`software`).
- support: fully_executable. evidence: weak.
- complements: cut-on-action, format-choice-by-objective; conflicts: one-take-skit.

### screen-walkthrough-voice-first
- kind: creative_preference. category: formats.
- purpose: Teach or show software or a web flow.
- needs: screen recording at legible resolution; a voice track.
- structure: state the outcome, record steps, zoom to the active area, end on the result. Pratt library guide (Adobe Express based) suggests recording the voice track first and then capturing screen actions (S21, weak); no source found for zoom conventions beyond the repo's screen-demo-zoom-fade.
- avoid when: UI text unreadable at phone size.
- support: partially_executable (punch_in, text_timing, speed_change).
- evaluation: zoom timing `software`; legibility `audiovisual`.
- sources: S21 (not opened). Evidence: weak.
- complements: screen-demo-zoom-fade, demo-steps-held. conflicts: none.

### talking-head-direct-address (deepens talking-head-one-take)
- kind: creative_preference. category: formats.
- purpose: A person speaks straight to camera.
- needs: clean speech, face in a safe region, captions.
- structure: strongest line first; one idea; tighten pauses; punch-ins for variety; cover with b-roll over speech.
- sources: S2/S8 on talent (TikTok: feature creators or employees, S8). Technique details exist in repo entries (speech-pauses-tightened, punch-in); no extra official source.
- evidence: weak beyond repo. support: partially_executable.

---

# Category 4: conversion

Caveat for the whole category: official guidance is advertising guidance (Meta, TikTok, Google). Organic guidance on conversion is thin; none found. Apply to organic posts as hypotheses, not rules.

## Decisions
1. Where the ask goes (end, middle, caption, button).
2. How the ask is phrased and shown (spoken, text, both).
3. When the brand appears and how long.
4. How many times and how the product is shown, and in use.
5. What proof (customer, result, demo) and where.
6. How the offer is stated (what, price, limit) and whether it belongs on screen.
7. How the caption and link complete what the video started.
8. What not to interrupt (the payoff).

### ask-placement-by-objective
- kind: platform_recommendation. category: conversion.
- purpose: Put the call to action where it completes the story and where the platform shows it.
- rationale: Platform CTA elements appear on their own timers; an on-video ask should support, not interrupt.
- execution: (1) end the piece with a clear call to action stating what to think, feel or do (S8); (2) land it inside the safe zone (S6); (3) use CTA cards or buttons rather than interrupting content (S10); (4) Google CTA button appears at 3 s for Performance Max, App and Demand Gen, at 10 s for Video View and Reach (S12); (5) include the CTA visually and/or in audio (S7: 1.9x purchase-intent in reported research).
- timing: figures above are platform-defined or from reported research; all ad-specific.
- by objective: awareness: soft ask or follow; consideration: "see how it works"; conversion: concrete action and where.
- complements: ask-in-post-caption (existing: the house rule keeps the ask out of the frame) and ending-follows-brand. conflicts: ask-in-post-caption if the ask is on screen: owner's decision; house style wins for organic.
- mistakes: ask before value; asks that sit under platform buttons.
- evaluation: ask timing and slot (`software`); clarity (`human`).
- support: fully_executable for text; partially for spoken ask (no TTS evidence checked).
- sources: S6, S7, S8, S10, S12. Evidence: moderate; ads only.

### brand-presence-early-but-capped
- kind: hypothesis. category: conversion.
- purpose: Show the brand early without letting it dominate.
- numbers: brand and main message within first 5 s (1.7x top-20% purchase intent); brand shown more than once (1.8x); direct-response brand presence no more than 25% of duration (4.8x) (S7, reported from Meta/Toluna research; second-hand; association not causation).
- execution: name or show brand within first 5 s; repeat in a different scene; keep the logo/brand shots short.
- avoid: logo card ending when the house style says no (existing).
- complements: first-seconds-by-platform. conflicts: end-on-the-payoff (existing) if a logo card is added; in-frame brand can be a product, not a card.
- evaluation: brand text/logo time share (`software`).
- support: partially_executable (text_timing, brand_accent).
- sources: S7. Evidence: weak to moderate (second-hand).

### show-product-more-than-once
- kind: hypothesis. category: conversion.
- purpose: Make the product memorable and understood.
- source: S7 (product shown more than once 2.7x); S10 (show product on screen in the body). 
- execution: first appearance early; a second in use; a third as result or close.
- avoid when: abstract service with no product; then show the result or person.
- complements: product-demo-in-use. conflicts: none.
- evaluation: count of product shots (`audiovisual`).
- support: guidance_only (needs: product detection in footage).
- evidence: moderate (two sources, both ads, both platform-reported).

### proof-placement
- kind: creative_preference. category: conversion.
- purpose: Place evidence (a customer line, a result, a number) where it supports the ask.
- guidance: TikTok recommends featuring customers (S8); Meta research suggests adding context such as unique selling points or features (5.3x purchase intent, S7). No official guidance on exact position.
- execution: proof just before the ask; customer voice (testimonial-customer-voice); any number shown must be real (house rule: no invented metrics).
- avoid: unverified claims; star ratings invented.
- evaluation: text numbers have a source (`human`).
- support: partially_executable (text_slot, broll_over_voice). evidence: weak.
- complements: testimonial-customer-voice. conflicts: end-on-the-payoff if proof is placed after the payoff.

### offer-and-link-handoff
- kind: creative_preference. category: conversion.
- purpose: Make the offer clear in the video and finish the hand-off in the caption or link.
- guidance: On Instagram, keywords in captions, bio and hashtags help search (S4). Meta CTA button/placement guidance only in ads (S6). No official organic guidance on link in bio or offers found.
- execution: state the offer in one short line (price or deadline if real); one ask; the caption carries the link or next step (existing ask-in-post-caption); keep address or drop date as a label if relevant.
- avoid: multiple asks; offers with unclear terms (legal advertising rules not researched).
- evaluation: one ask only (`software`).
- support: partially_executable. needs: caption writer support (outside editor).
- evidence: weak.
- complements: ask-in-post-caption. conflicts: stacking asks.

### dont-interrupt-the-payoff
- kind: platform_recommendation. category: conversion.
- purpose: Keep sales material from cutting into the moment the viewer came for.
- source: S10 recommends CTA cards over interrupting the content (links them to a 45% recall lift and 19% likeability, 2020 TikTok analysis, TikTok-commissioned). 
- complements: end-on-the-payoff. conflicts: ask-placement-by-objective if the ask is placed mid-video.
- evaluation: ask after payoff time (`software`).
- support: fully_executable. evidence: moderate (one platform; ads).

---

# Category 5: reference_analysis

## Decisions
1. What to log from a reference (structure, timing, text, sound, shots, pace).
2. What is the reference's idea versus its expression (protected).
3. Which parts to keep (structure), adapt (pacing, format), replace (content, words, footage).
4. Whether the reference's success transfers (context: audience, account size, trend).
5. Whether the brand's footage can support the structure.
6. When to stop and not adapt (too close; would be a copy).
7. How to record what was done.

### reference-shot-log
- kind: established_principle. category: reference_analysis.
- purpose: Turn a video into a table an editor can reason about.
- execution: for each shot: start/end time, duration, shot distance and angle, subject, camera movement, text, caption, sound (speech, music, effects), transition; then group into hook, body, close.
- timing: durations measured; pace is cut-length distribution (S15: editing sets rhythm and pace; study cinematography, sound, editing).
- support: guidance_only (needs: a reference analyser; the repo has look and map code under editingKnowledge/references: not audited). Describing structure is allowed; keeping the file is not.
- evaluation: log completeness (`software`).
- sources: S15 (academic course text: elements to examine are sound, cinematography, lighting, editing, plus structure). Evidence: moderate (generic method, applied by me to short-form).
- complements: reference-hook-anatomy. conflicts: none.
- mistakes: storing the source video; logging only visuals.

### reference-hook-anatomy
- kind: creative_preference. category: reference_analysis.
- purpose: Take the first 3 to 6 seconds apart: opening footage, spoken line, text, sound, camera, what is promised, when it pays off.
- rationale: Platform guidance places the proposition at 3 s and the hook at 6 s (S8) and recall in the first 6 s (S10).
- execution: time the first spoken word, first text, first cut, first sound event; note the promise.
- support: guidance_only. sources: S8, S10, S15. Evidence: moderate.
- complements: hook-inside-three-seconds. conflicts: niche-repeated-opening-lines if every competitor opens the same way.

### separate-structure-from-expression
- kind: established_principle. category: reference_analysis.
- purpose: Adopt structure (order, pacing, role of each part) and replace expression (footage, words, music, graphics).
- rationale: Copyright law in the US protects expression, not ideas or methods (S16: ideas, systems and methods are not protected, but their expression may be); platforms ask for original contribution (S1).
- execution: (1) label each element idea or expression; (2) keep ideas; (3) re-create expression from the brand's own footage and words; (4) never reuse the reference's footage, voice, music or distinctive graphics.
- avoid when: the reference's value is its specific expression (a joke's wording).
- support: guidance_only. sources: S16 (US only; not legal advice), S1. Evidence: strong for the principle; I did not research other jurisdictions.
- common mistakes: remaking shot for shot with the same words.
- complements: originality-contribution-test, trend-as-template-not-copy.

### originality-contribution-test
- kind: platform_recommendation. category: reference_analysis.
- purpose: A check before delivering an adaptation.
- method: S1's own test: if someone could remove your contribution and the content would be virtually the same, add more; meaningful additions: overlaid text beyond description, narration or storyline re-contextualising, humour or relatable take.
- evaluation: share of footage/words/sound that is the brand's (`audiovisual`).
- support: guidance_only. source: S1. Evidence: strong (official).
- complements: separate-structure-from-expression.

### keep-adapt-replace-table
- kind: creative_preference. category: reference_analysis.
- purpose: Record, per element, the decision keep, adapt or replace and why.
- execution: elements: order, length, hook type, cut rhythm, text style, caption style, music energy, ending. Keep: order, hook type. Adapt: length, cut rhythm to brand pace. Replace: footage, words, music track, brand colours. Each row names the brand footage that fills it or marks "missing footage".
- support: partially_executable (style leaves; needs structure template). evidence: weak (my synthesis of S16, S1, S15).
- complements: reference-shot-log. conflicts: structured-font-matching (existing) if fonts are copied exactly: adapt to brand.

### transfer-check
- kind: hypothesis. category: reference_analysis.
- purpose: Ask whether the reference worked because of its structure or because of its account, timing or trend.
- execution: note account size, date, topic trend, sound trending; sample more than one reference; prefer structures recurring across several (the repo's niche-repeated-opening-lines does this).
- sources: none found official. Evidence: weak.
- complements: niche-repeated-opening-lines.

### footage-feasibility-check
- kind: creative_preference. category: reference_analysis.
- purpose: Decide whether the brand's footage can support the reference structure before editing.
- execution: map each structural beat to available clips (see footage analysis in repo); mark gaps; propose a simpler structure if more than a set share is missing.
- support: partially_executable (footage analysis in SOCIA exists: not read in this task). evidence: weak.
- complements: format-choice-by-objective.

---

# Combinations (my synthesis of the sourced parts above)

1. Native talking-head pack: social-native-vs-polished (native end), native-sound-and-captions, hold-attention-after-hook, talking-head-direct-address, safe-zone-by-platform-ui. Order: choose feel, plan text inside zone, cut speech, add captions, check zone. Effective: personable, low-ticket brands on TikTok and Reels. Conflicts: calm-premium-long-shots. Adapt: premium brand uses polished end with same captions and zones.
2. Proof-to-ask pack: testimonial-customer-voice, proof-placement, dont-interrupt-the-payoff, ask-placement-by-objective, ask-in-post-caption. Order: customer line, result, payoff, ask in caption. Conflicts: stacking an on-screen ask against the house caption rule.
3. Product-in-use pack: product-demo-in-use, show-product-more-than-once, brand-presence-early-but-capped, first-seconds-by-platform. Order: benefit hook, product in use, second appearance, result, brand within about 5 s and under about a quarter of length.
4. Adaptation pack: reference-shot-log, reference-hook-anatomy, separate-structure-from-expression, keep-adapt-replace-table, footage-feasibility-check, originality-contribution-test, no-foreign-watermark-and-originality. Order as listed; a "stop" if footage-feasibility fails or the originality test fails.
5. Cross-posting pack: one-master-checks-per-platform, length-targets-by-platform, safe-zone-by-platform-ui, platform-audio-rights, downrank-and-exclusion-map. Check list, not creative.

# Curriculum chapter outline

1. Native versus polished. An editor decides how produced a piece should feel before any cut. Platforms (TikTok especially) say they favour a user-generated feel; brand context can override. The skill is choosing a point on the scale and keeping it consistent. (S8, S6, S3.)
2. Sound-on, sound-off and captions. Platforms report most viewing is sound-on, but a silent minority exists; a good edit works both ways. Speech and music carry feeling; text carries the message when muted. (S6, S10, S12, S17.)
3. Platform specifications and interface. Length ceilings, vertical 9:16, resolution floors, safe zones and what interface covers. Official numbers are often advertising-specific; third-party safe-zone numbers disagree, so a phone check is the final test. (S2, S5, S9, S11, S12, S20.)
4. Originality and what is down-ranked. Instagram's rules for originality, watermarks and reuse; account-level 30-day window; transformation versus minor edits. Other platforms are less clearly documented. (S1, S2, S4.)
5. Formats. Each format has needs (footage, voice, coverage) and a usual structure, mostly practitioner convention; the editor chooses the format from footage and objective. (S14, S19, S7.)
6. Conversion. Where the ask sits, how many times the product appears, how much brand is shown, and proof. Evidence is ads-only and often second-hand, so treat as hypotheses for organic posts. (S6, S7, S8, S10, S12.)
7. Analysing a reference. Log what happens, separate idea from expression, decide what to keep, adapt and replace, and check originality. Never store the video. (S15, S16, S1.)

# Gaps
- No official source found for: format structures (listicle, day-in-the-life, BTS, screen walkthrough zoom conventions), organic conversion, link-in-bio guidance, offer wording, TikTok For You unoriginal-content rules (page opened was unrelated), YouTube reused-content text (not opened), TikTok official safe zone percentages (templates only), Meta official top/side safe zone figures, Instagram cover/grid crop, loop effect, official organic "best length".
- Capabilities the editor lacks for the backlog: cover_frame selection; native stickers and in-app elements; watermark and reuse detection; product detection in footage; frame-match check for before-after; audio loop point; reference-structure template ingestion; platform-specific export profiles with per-platform safe zones (the repo's inset should be compared against the 35% official figure; I did not read it).
- Contested: hook window (3, 5 or 6 s depending on measure), Shorts view counting date, bottom safe zone (35% official ads vs 40% third party with disclaimers), sound-on emphasis (platform pages vs Adobe's sound-off advice).
- Evidence caveat: S7, S8, S10, S12 figures are platform-reported ad research, not independent studies. Legal points (copyright, ad claims, consent) are not legal advice and not researched beyond S16.

# Counts
social_editing 7 (plus one cross-post entry counted under it: 8), platform 8, formats 8 (including two deepenings and one choice entry), conversion 6, reference_analysis 7. Total 37 entries; 5 combinations; 7 chapters.

Note on form: entries in the later categories and the shorter platform entries list their fields compactly; where a field is absent from an entry it was not sourced (read as "none found"). Entries for the owner's decision on overlap: before-after-matched-reveal and talking-head-direct-address deepen existing seeds and may be merged into them; behind-the-scenes-process may be merged into process-bookends.
