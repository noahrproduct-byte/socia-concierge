This chapter is internal documentation only. No prompt loads it, and nothing in it reaches a cut.
The library entries it names are staged (`reach: "staged"`): in the library, not released to cuts.

# Social editing, platforms, formats, conversion and reference analysis

Built from `docs/video-editing/professional/research/research-D2.md` (pages read 2026-12-07). The entries are in
`lib/editingKnowledge/seed/research/d2.ts` and their checks in `lib/editingKnowledge/research/checks-d2.ts`.
Platform guidance changes often: every figure here was read on 2026-12-07 and should be read again before anyone
relies on it. Much of what the platforms publish is advertising guidance. Where a figure comes from an ads page, this
chapter says so; ads guidance is about paid performance and is not a rule for organic reach.

## 1. Social editing

### Decisions an editor makes

1. How produced the piece should feel, from native to polished.
2. Whether it must work with sound on, sound off or both, and how captions and text carry that.
3. Which of a platform's own elements (text tools, stickers, library music, Remix) to use or leave out.
4. Whether to ride a trend, and how to make it the brand's own.
5. What the first frame and the cover show.
6. How to hold attention after the hook.
7. Whether to design a loop or end cleanly.
8. What would make the edit unusable on another platform.

### Concepts

**Native or polished.** Feed video sits among people's own posts. A rough, personal look reads as a person talking
and less like an ad; a polished look reads as care and price. Neither wins in general. A craft or premium brand
whose audience expects polish should keep it; a personable or low-ticket brand chasing reach on TikTok can lean
native. TikTok's ads guidance asks for a feel that is not overly polished, which is a platform's preference for
paid work, not a measured effect on a given brand. The skill is choosing a point on the scale and keeping it for
the whole piece: a lit hero shot beside a shaky phone shot with no reason reads as a mistake.
Carried by `social-native-vs-polished`.

**Sound on and sound off.** Only Meta's page gives a viewing share: over 75% of Instagram Reels views are sound on
(November 2024 ads post, no method given). TikTok's 88% is the share of users it surveyed who call sound vital, not a
viewing share; Google's Shorts ads page says sound raises conversions by over 20%. A third-party guide stresses silent
viewing, and older third-party figures report much viewing with the sound off (Digiday 2016, publishers' Facebook feed
data; a 2019 US survey reported by trade press). The figures measure different things and are contested; the advice
does not depend on them: carry the message in the audio and in text, caption all speech, and make the first 3 s
understandable muted. Carried by `native-sound-and-captions`.

**Platform elements.** A poll or a question sticker can have a job; a sticker for decoration is noise. Brand text
set in the edit survives export, an in-app element does not. Organic and ad rules differ: Meta's Reels ads page
excludes ads with interactive stickers or camera filters. Carried by `platform-native-elements`.

**Trends.** A trend's structure lowers the viewer's effort to understand the video. The content, the idea and the
reason to watch must be the brand's own, and nothing of the source video is reused. Carried by
`trend-as-template-not-copy`.

**First frame and cover.** Autoplay shows the first frame before anything moves; the cover is the post's face on
the profile. Open on the subject or the promise, never black, a fade-in or a logo. Carried by `first-frame-and-cover`.

**After the hook.** The hook earns the first seconds; the edit has to keep earning them by bringing something new
(a shot, an angle, a line, a sound) and varying what kind of change it is. No source gives an interval; the
editor's measured pacing rules hold the numbers. Effects should support the pace rather than call attention to
themselves. Carried by `hold-attention-after-hook`.

**Loops.** YouTube counts replays as views, so a loop may add views; it can also blunt an ask or an ending that
needs to land. No platform page read recommends looping: this is a hypothesis. Carried by `loop-or-clean-end`.

**Cross-posting.** One clean master, then a pass per platform: no other app's watermark, length within the
ceiling, music the platform allows, text clear of the interface, a caption written for that platform. Carried by
`one-master-checks-per-platform`.

### What the editor can and cannot do today

It can set the grade (partly: the preview shows an approximation), the caption style and place, the text presets,
the music level and ducking, and trim and reorder shots. It has no production-feel setting, no stickers or in-app
elements, no cover selection, no audio crossfade at a loop point, and no clean-master export step in its
capability map. Two lines are checked in software today (captions on when someone speaks; music under speech).

## 2. Platform

### Decisions

1. Length, per platform and objective.
2. Aspect ratio and resolution floor.
3. Where text and key content sit against each platform's interface.
4. What each platform says it holds back, and how the edit avoids it.
5. Where the music comes from.
6. Each platform's stated opening window.
7. Which metric defines success.

### Concepts

**Length.** Instagram recommends a Reel only at 3 minutes or less; YouTube allows a Short up to 3 minutes for
square or vertical video (from 2024-10-15). Ads have their own figures (Reels reused as ads under 90 s, TikTok
in-feed ads up to 10 minutes, Shorts ads with only the first 60 s playing in the feed and 10 to 30 s suggested
for action ads). No official organic best length was found. The aim is the shortest length that tells the idea;
stretching to a ceiling adds nothing. Carried by `length-targets-by-platform`, checked in software against 180 s.

**Frame.** Vertical 9:16, sharp, no borders or blurred bars. Instagram asks for high-resolution 9:16 without
borders and holds back blurry or recycled content; TikTok's ads pages ask for at least 720p and 540x960. Carried by
`aspect-and-resolution-floor`, checked in software from the cut's width and height. The capability map lists no
canvas capability, so the editor's export size is not claimed.

**Interface and safe zones.** Buttons, captions and the account name cover parts of the frame. Meta's Reels ads
page asks for the bottom 35% to be kept free. TikTok publishes no single figure: its safe area depends on the
dimension, the caption length and extra formats, and it supplies templates. Google's Shorts ads page names the
buttons and gives no dimensions. A phone check in each app is the final test. Carried by `safe-zone-by-platform-ui`;
the editor's own fixed zone is `safe-zone-for-text` and stands.

How the editor's zone compares with Meta's figure, at 1080 by 1920 (`lib/textPresets.ts` `SAFE_INSETS_REF`):

| Inset | Editor (px) | Share of frame | Meta official |
|---|---|---|---|
| Top | 250 | 250 / 1920 = 13.0% | none published on the pages read |
| Bottom | 480 | 480 / 1920 = 25.0% | 35% (672 px), Reels ads |
| Left | 60 | 60 / 1080 = 5.6% | none published |
| Right | 140 | 140 / 1080 = 13.0% | none published |

They do not agree at the bottom: the editor's text zone ends at 1440 px from the top, and Meta's ads figure asks
for everything below 1248 px to be kept clear, so the editor's zone reaches 192 px (10% of the height) into the
area Meta's ads guidance names. Meta's figure is for Reels ads, whose interface adds a call-to-action button;
the organic Reels interface was not documented on the pages read. Nothing is changed here; a person decides.

**What platforms hold back.** Instagram documents it: watermarks, visibly recycled or blurry content, reposts of
Reels already on Instagram, unoriginal or aggregated content, and an account whose recent output is mostly
unoriginal may not be recommended to new audiences, judged over a rolling 30 days. Crediting the creator does
not make content original. Borders, speed changes or a watermark are not a contribution; text beyond
description, narration that recasts it, humour or commentary are. YouTube blocks Shorts over one minute with an
active copyright claim. For TikTok and YouTube's reuse rules the research found no page it could read, and none
is assumed. Carried by `downrank-and-exclusion-map` and `no-foreign-watermark-and-originality`.

**Opening windows.** Instagram: within 3 s. TikTok ads: proposition within 3 s, hook within 6 s, with ad recall
weighted to the first 6 s in a TikTok-commissioned study. A news report of Meta and Toluna research: brand and
main message within 5 s. These measure different things and are recorded as unresolved, not as one number. The
editor's 3 s hook rule (`hook-inside-three-seconds`) stands. Carried by `first-seconds-by-platform`.

**Music rights.** On Shorts most Audio Library songs may play up to 90 s in a 3-minute Short, some only 60 or
30 s. Meta's Reels ads must not use third-party copyrighted music. TikTok points brands to its Commercial Music
Library. No official page on business-account music limits was found. Carried by `music-rights-by-platform`.

**Metrics.** On YouTube a view counts from the first frame, on a start or a replay, and the engaged view counts
after some seconds and underlies retention analytics and monetisation eligibility. The opening frame serves the
view; what follows serves the engaged view. A hypothesis for editing, carried by `measure-what-the-platform-counts`.

### What the editor can and cannot do today

It can trim to a length, keep text in its one fixed safe zone, and set music levels. It has no safe zone per
platform, no watermark or reuse detector, no licence data on tracks, and no canvas capability in its map.

## 3. Formats

### Decisions

1. Which format fits the objective, the footage and the brand.
2. The format's structure and what its first beat shows.
3. How much speech against picture carries the idea.
4. The coverage the format needs.
5. How the format ends.

### Concepts

The platforms do not publish format structures; what follows is practitioner convention and SOCIA's synthesis,
marked as such.

**Choosing the format.** List the footage, name the objective, pick the format whose needs the footage meets, and
say what is missing. Awareness suits behind the scenes and day in the life; consideration suits a demo or a
before and after; a testimonial is proof. Carried by `format-choice-by-objective` (a hypothesis).

**Testimonial.** The customer's own words carry the proof: a talking head with B-roll of the product in their
life, a conversation rather than a script, short answers, the strongest line first. Smoothing every pause makes it
sound scripted. The editor's speech edit tightens pauses and stands; looser timing is a preference a brand can
state. Carried by `testimonial-customer-voice`.

**Product demo.** The product working in a person's hands, the benefit early, detail close-ups, the result. TikTok's
ads guidance asks for the product on screen in the body. Carried by `product-demo-in-use`.

**Day in the life.** A real day in order with the brand at its centre. Only the slice-of-life part has a source,
and no source gives a number of beats. Carried by `day-in-the-life-sequence`.

**Existing formats deepened, not repeated.** Before and after (`matched-before-after`), talking head
(`talking-head-one-take`) and behind the scenes (`process-bookends`) already exist. The research adds a practitioner
source for matched framing in before and after and a platform source for featuring people; those are for the
integration step to fold in.

### Unsourced and dropped

A listicle structure and a screen walkthrough had no opened source and are not in the library. No source gives a
runtime for a testimonial or a beat count for a day in the life.

### What the editor can and cannot do today

It trims, orders, punches in and times text. B-roll is placed only by the talking-head themes. It cannot find the
product in the footage, so product appearances cannot be placed or counted.

## 4. Conversion

### Decisions

1. Where the ask goes.
2. How the ask is said and shown.
3. When the brand appears and for how long.
4. How often and how the product is shown.
5. What proof is used and where.
6. How the offer is stated.
7. How the caption and link finish what the video started.
8. What must not be interrupted.

### Concepts

All official guidance found here is advertising guidance, and several figures come second-hand from a news report
(Social Media Today, 2025-12-02) of research it attributes to Meta and Toluna; Meta's own page was not found, so
those figures are never cited as Meta's. They are associations in ads, not causes. For organic posts every entry in
this category is a hypothesis to test.

**The ask.** Ads guidance: close with a clear ask saying what to think, feel or do, inside the safe zone, carried by
the platform's own button or card rather than interrupting the content. Google's CTA button appears at 3 s or 10 s
depending on the campaign. For SOCIA's organic cuts the editor's rule stands: the ask goes in the post caption
(`ask-in-post-caption`); an on-screen ask is a preference a brand can state. Carried by `ask-placement-by-objective`.

**Do not interrupt the payoff.** No ask before the payoff. TikTok links CTA cards to a recall lift in its own 2020
analysis. Carried by `dont-interrupt-the-payoff`, checked in software where a shot is marked as the payoff.

**Brand presence.** In the reported research: brand and main message within 5 s, shown more than once, and for
direct response no more than about a quarter of the runtime. The editor's rule against a closing logo card
(`end-on-the-payoff`) stands. Carried by `brand-presence-early-but-capped`.

**Product repetition and proof.** Show the product more than once (`show-product-more-than-once`); put real proof
just before the ask (`proof-placement`). Every number shown must be real.

**Offer and hand-off.** One short offer line, one ask, the link or next step in the caption. Instagram says keywords
in captions, bio and hashtags help search. Carried by `offer-and-link-handoff`, with a software check that at most
one ask is on screen.

### What the editor can and cannot do today

It can time and place text lines and the brand colour. It moves an on-screen ask into the post caption unless
asked. It has no voice capability in its map for a spoken ask, and cannot find the brand or product in the picture.

## 5. Reference analysis

### Decisions

1. What to log from a reference.
2. What is the reference's idea and what is its expression.
3. What to keep, adapt and replace.
4. Whether its success would transfer.
5. Whether the brand's footage can support the structure.
6. When to stop.
7. How to record what was done.

### Concepts

**Log it.** Film analysis studies sound, cinematography, lighting and editing, with editing setting rhythm and
pace. A shot log (times, framing, text, sound, joins, grouped into hook, body and close) makes those visible. This
is a general method applied to short-form. The reference file is not kept. Carried by `reference-shot-log`.

**Take the opening apart.** Time the first word, first text, first cut and first sound, and write down the
promise. Carried by `reference-hook-anatomy`.

**Structure, not expression.** US copyright protects expression, not ideas, systems or methods (US law only, not
legal advice), and Instagram asks for an original contribution. Keep the order and pacing; replace the footage,
words, music and graphics. Carried by `separate-structure-from-expression`.

**Decide element by element.** Record keep, adapt or replace with a reason, and name the brand footage for each
replaced element or mark it missing. Carried by `keep-adapt-replace-table` (SOCIA's synthesis).

**Test before delivery.** Instagram's own test: remove the brand's contribution; if what is left is virtually the
same, add more. Carried by `originality-contribution-test`.

### Unsourced and dropped

Whether a reference's success transfers (its account size, timing, trend) and whether the brand's footage can
support its structure had no source and are not in the library. The keep, adapt or replace table's missing-footage
rows carry the second in part.

### What the editor can and cannot do today

All of this is guidance. There is no reference analyser that writes the log in the capability map, and no
structure template the editor can fill.

## Combinations

SOCIA's synthesis of sourced members, each staged with its members:
`native-talking-head-pack`, `proof-to-ask-pack`, `product-in-use-pack`, `reference-adaptation-pack`,
`cross-posting-pack`. Editor rules are never members, because retrieval does not offer a group with an editor rule
in it; where one matters (the ask in the caption, the fixed safe zone) the combination names it in its advice.

## Contested and unresolved

- Bottom safe zone: 35% on Meta's Reels ads page; third-party guides the research did not open give 35% and some
  40%. The editor uses 25%. Not chosen.
- Opening window: 3 s (Instagram), 3 and 6 s (TikTok ads), 5 s (Meta research as reported). Different measures.
- Shorts view counting: YouTube's blog page gives Aug 24 2026; coverage the research did not open gives 2025-03-31
  for Shorts. Unresolved.
- Sound on against sound off: the platforms stress sound; a third-party guide stresses silent viewing.
- Instagram's profile grid crop (claimed 3:4 by third-party guides): unverified, not recorded.

## Sources

All read 2026-12-07.

- Instagram for Creators, Original content guidelines, https://creators.instagram.com/original-content-guidelines/ (no date shown).
- Instagram for Creators, What Creators Need To Know About Instagram Recommendations, https://creators.instagram.com/blog/instagram-recommendations-eligibility-tips-creators (2022-08-30, updated 2023-04-25).
- Meta for Creators, Reels Best Practices: Tips & tricks, https://creators.facebook.com/reels-best-practices-tips-tricks (2022-06-17).
- Instagram for Creators, Tips for Improving Your Reach, https://creators.instagram.com/blog/tips-for-improving-your-reach (2023-05-31).
- Meta for Developers, Reels ads, https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads (no date shown; ads).
- Meta for Developers blog, Unlock the power of Reels ads, https://developers.facebook.com/blog/post/2024/11/07/unlock-the-power-of-reel-ads/ (2024-11-07; ads).
- Social Media Today, Meta shares Reels tips for marketers, https://www.socialmediatoday.com/news/meta-shares-reels-tips-for-marketers/806808/ (2025-12-02; a third-party report of Meta and Toluna research).
- TikTok for Business Help, Creative best practices for performance ads, https://ads.tiktok.com/resources/help/article/creative-best-practices?lang=en (updated June 2025; ads).
- TikTok for Business Help, Auction in-feed ad specifications, https://ads.tiktok.com/help/article/video-ads-specifications?lang=en (updated June 2026; ads).
- TikTok for Business, Creative best practices for top performing ads, https://ads.tiktok.com/business/en-US/blog/creative-best-practices-top-performing-ads (no date shown; ads; cites TikTok-commissioned studies of 2020 to 2022).
- YouTube Help, Understand three-minute YouTube Shorts, https://support.google.com/youtube/answer/15424877?hl=en (no date shown).
- Google Ads Help, Your guide to YouTube Shorts ads, https://support.google.com/google-ads/answer/16041697?hl=en (no date shown; ads).
- YouTube Official Blog, Engaged views explained, https://blog.youtube/inside-youtube/engaged-views-youtube-explained/ (no date shown; the text gives Aug 24 2026).
- Orbit Media (Sarah Ramler), Customer Testimonial Videos: 6 Steps, https://www.orbitmedia.com/blog/customer-testimonial-videos/ (2017-05-20, modified 2024-01-23; practitioner).
- SUNY Corning course text on Lumen Learning, How to Analyze a Film, https://courses.lumenlearning.com/sunycorning1020elec201819/chapter/how-to-analyze-a-film/ (no date shown).
- U.S. Copyright Office FAQ, What does copyright protect?, https://www.copyright.gov/help/faq/faq-protect.html (no date shown; US law, not legal advice).
- Adobe Express, 2025 Guide to Instagram Reels, https://www.adobe.com/express/learn/blog/guide-instagram-reels (2025-01-01; third party).
- Adobe blog, How LeTwins edit viral videos in Premiere, https://blog.adobe.com/en/publish/2026/08/07/how-letwins-italy-s-top-tiktok-creators-edit-viral-videos-in-adobe-premiere (2026-08-07; vendor, practitioner).
