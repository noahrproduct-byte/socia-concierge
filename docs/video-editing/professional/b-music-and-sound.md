This chapter is internal documentation only; no prompt loads it and no cut reads it.
The library entries it names are staged (`reach: "staged"`): in the library, not released to cuts.

# Music and sound: what a professional editor decides

> Brought up to date 2026-12-07 at the integration step with the second audio pass (`research/research-B2.md`).

Phase 4, workstream B, 2026-12-07. Built from `docs/video-editing/professional/research/research-B.md`. The entries are in
`lib/editingKnowledge/seed/research/b.ts`; the checks a cut's data can decide are in
`lib/editingKnowledge/research/checks-b.ts`. Categories: music, audio_editing, sound_design, beat_sync, audio_hooks.

How to read the evidence notes below: "sourced" means a page the researcher opened, or Murch's book cited for its
well-known principle (marked as a book). "Unsourced" means the research found no page it could open that says so;
such a decision is described here but carries no library entry.

## 1. Sound is half the edit

What is heard decides whether the speech is understood and whether the cuts feel invisible. A viewer forgives a
rough picture sooner than a click, a gap of dead air or a voice buried under music. Short-form video is heard on a
phone speaker, on headphones, or not at all (muted), and a professional checks all three. The order of importance
for most business videos is: the voice, then the action's own sound, then the music, then effects and ambience.
This framing is practitioner consensus; the research found no single opened page that states it, so treat it as a
working order, not a law.

## 2. Music

### Decisions an editor makes

1. Whether the video needs music at all, or the voice, the place's sound or silence alone.
2. The mood and energy of the track against the message and the brand.
3. The tempo against the cut rate and the pace of speech.
4. Lyrics or instrumental, given whether anyone speaks.
5. Which part of the track to use and how it ends.
6. How the track's energy moves across the video, and where it rises, drops or stops.
7. Fitting the track to the video's length: phrases, loops, fades.
8. Whether this account may use this music on this platform.
9. A platform's trending sound against a quiet bed or nothing.

### Concepts

**Rights come first.** Before taste, the track has to be one the account may use. TikTok is explicit: a business
account that taps Add Sound sees only the Commercial Music Library, and those sounds may be used for organic or paid
posts; general-library songs used to promote a business risk infringement. On Instagram and Facebook the royalty-free
Sound Collection is the library for ads and for replacing copyrighted music in a Reel before it runs as an ad (Meta's
developer page; Instagram's 2020 announcement adds that recorded music has licence limits). Whether business accounts
get fewer tracks for organic posts is not confirmed: the help page would not load and only a search snippet says so,
so a person must confirm it. A trending sound is used only where the account may use it. Music SOCIA mixes into an
exported file is not the platform's in-app library: its licence has to cover social use on its own. Entry:
`music-rights-by-platform` (merged at integration from the first and second passes and two other workstreams).

**Lyrics compete with speech.** In a meta-analysis of 65 reading studies, background music slightly lowered
comprehension, and music with lyrics did so about as much as someone talking nearby, while instrumental music was
not reliably worse than noise. Watching a speaker is not reading, so carrying this over to video is an
extrapolation; it is recorded as a hypothesis. When someone speaks, prefer an instrumental track or place the vocal
part where nobody talks. When nobody speaks, lyrics are free. Entry: `music-no-lyrics-under-speech` (hypothesis,
low confidence).

**No music is a choice.** Where the action has a satisfying sound or the speaker carries the point, try the cut
without a track, or with the place's own ambience, and compare. Ambient sound makes a setting feel real (sourced).
Taking sound away moves attention to what remains (Frame.io Insider's silence article, opened in the second pass:
see silence below). Never leave a video with no sound at all: that reads as broken. Entry:
`music-or-no-music` (creative preference, low confidence).

**Mood, tempo, the track's sections, length and ending (second pass).** Choose a track by the feeling first, then
by tempo and energy: in listening studies tempo is the main cue to arousal and mode to positivity, though the studies
used no video and results vary (`music-chosen-by-mood-then-tempo`). Whether the music agrees with the picture or
plays against it is a choice, made plainly (`music-complements-or-contrasts-picture`, one practitioner). Editing
tools treat song parts, bars and beats as units; placing the reveal on a section change is practitioner convention,
recorded as a hypothesis (`music-energy-follows-song-parts`). A track is shortened by cutting between bars or song
parts and rejoining, keeping its ending, rather than stretched (`music-trimmed-at-bar-boundaries`, Apple's
documentation and two practitioners), and ends on its own final hit rather than a fade (`music-ends-on-its-own-ending`).
No BPM band and no reach lift for trending sounds is sourced; treat any such number as unsourced.

**What changes by brand and platform.** Calm and premium brands lean on sparse or no music; food and fitness lean on
energy; education and services need clear speech above all. Platform affects rights (business libraries) far more
than style.

### What the editor can and cannot do today

The editor mixes one track from the person's playlist at a level they set, with the clips' own level under it,
optional ducking under speech, and a chosen start in the track (`music_volume`, full). It can set music to nothing.
It cannot tell whether a track has vocals, where it came from, what mood it has, or arrange it to length. The
editor's own music rules (the starting levels by whether the cut talks, ducking, the best stretch of a track; held
back in `lib/editingKnowledge/seed/heldBack.ts`) stand unchanged.

## 3. Audio editing

### Decisions an editor makes

1. Which takes and which words stay; cleaning noise, hum and clicks.
2. Where to cut inside pauses and how long each pause is.
3. How each dialogue join is made: a fade or crossfade, and room tone under it.
4. Breaths and mouth noise: lower, keep or remove.
5. Split edits: whether the voice trails the picture (L cut) or leads it (J cut).
6. Evening the voice's level across shots and clips.
7. Mix priority: what is loudest at each moment and what ducks.
8. Final loudness and peaks for phones and for each platform.
9. Checking the mix on a phone speaker and on headphones.

### Concepts

**Joins in speech must not be heard.** A cut through speech or background noise can click or make the room's sound
jump. A very short fade or crossfade at each edit removes the click; make it only as long as hides the join, so it
never blurs a consonant. No opened source gives a length, and pages seen only in search disagree, so SOCIA sets no
number. SOCIA's renderer already fades every shot's sound over 2 frames at a hard cut, and across a soft transition (a
join whose pictures overlap) cross-fades the two shots' sounds over the overlap (`lib/editingKnowledge/capabilities.ts`
`edge_fade`; `lib/studioClips/timeline.ts` `EDGE_FADE_FRAMES`, read in code); that stands. Entry:
`dialogue-edit-points-crossfaded`.

**Room tone holds the background steady.** Listeners rarely notice a room's background, but they notice when it
vanishes. Cut-up dialogue leaves gaps where the noise pops in and out; a clean passage of the same room laid under
the joins hides them. Capture 30 to 60 s of it on a shoot (iZotope); a piece under about 10 frames loops audibly
(Frame.io). Entry: `dialogue-room-tone-under-joins` (two independent sources, high confidence).

**Lower breaths, do not delete them.** Speech with every breath removed sounds machine-made. Lower a loud breath and
fade it (one Sound on Sound macro lowers it about 6 dB, a starting point only); where a breath collides with a word,
take it out and cover the gap with room tone. SOCIA's speech edit (`speech-pauses-tightened`, an editor rule) stays
as it is. Entry: `breaths-reduced-not-removed`.

**Split edits follow the meaning, not the shot.** In an L cut the picture moves on while the voice finishes its
sentence, which hides the join and keeps the listener oriented. In a J cut the next shot's sound arrives first, which
builds a small question and makes the cut feel motivated. Neither has an opened source for its length; keep a tail
short in short videos so a line does not outstay its picture. Entries: `l-cut-voice-carries-over`,
`j-cut-leads-the-next-shot`.

**Loudness is measured, and the social targets are not official.** Loudness is read as integrated LUFS and true
peak by the ITU-R BS.1770 method. The figures differ by where the video plays, and each keeps its status:

| Where | Figure | Status |
|---|---|---|
| Broadcast TV (EBU R128) | -23 LUFS, +/-0.5 LU | Official, broadcast, not social |
| Spotify | -14 LUFS; true peak below -1 dB TP (-2 if louder than -14) | Official, music streaming |
| YouTube | Stable volume evens out loudness; no figure | Official, no number |
| YouTube (Frame.io guide) | About -12 to -14 LUFS | Unofficial estimate |
| Instagram, TikTok, Facebook, YouTube Shorts | None published | No official target exists |

Every social loudness figure is unofficial and contested; none is chosen. A mix louder than a platform's reference
is turned down and loses its dynamics; one far quieter can leave speech faint on a phone. Speech clarity on a phone
comes first. Entry: `loudness-for-phones-and-platforms`.

**Evening the voice.** One voice should sit at one level shot to shot. This deepens the editor's own cleanup rule
(`even-speech-level`, held back), which stays as it is; no new entry was made.

### What the editor can and cannot do today

It can cut and order takes (`cut_trim_reorder`), make L cuts with the next shot's sound kept low under the carried
voice (`l_cut`, full), fade each shot's edges by 2 frames at a hard cut and cross-fade them across a soft transition
(`edge_fade`, full). It cannot set a fade per join, lay room tone or a
background bed, lower one breath, start a shot's sound before its picture (J cut), or measure loudness in LUFS or
true peak. Its own checks stand: cleanup keeps a measured peak at or under -1 dB, and the render check wants an
average level between -30 and -8 dB (both in dB, not LUFS).

## 4. Sound design

### Decisions an editor makes

1. Whether any effect is needed, or the picture already has its sound.
2. Which kind: the action's own sound, ambience, an added effect, or a sweetened version.
3. Where a sound lands against the picture.
4. How many layers play at once.
5. Ambience under cuts so a place stays one place.
6. Silence or a drop-out as a deliberate beat.
7. When a stock effect cheapens the video.
8. How quiet B-roll and ambience sit under the voice.

### Concepts

**One lead sound at a time.** Walter Murch keeps about two and a half distinct lines of sound going at once; beyond
that, layers cancel each other and the mix gets muddy and louder than it needs to be. Rank the sounds at each moment
and bring the lower ones down. The figure is contested (a page seen only in search gives a higher count), so use it
as a heuristic. Entry: `mix-priority-one-lead-sound`.

**Effects need a reason in the picture.** A sound matched to a visible event (a tap, a pour) makes it feel real; a
whoosh on every cut or a generic stock sound reads as a template. The matching half is sourced; the cheapening half
is practitioner opinion and is labelled so. Premium brands use few and quiet; playful brands tolerate more. Entry:
`sound-effects-help-or-cheapen`.

**Ambience makes one place.** Clips of one location with different background noise make every cut audible. One
background running under the scene, changing only when the place does, holds it together. Entry:
`ambience-keeps-the-place`.

**Silence as a beat** (dropping the music just before a reveal or at the moment that matters) is sourced in the
second pass: Frame.io Insider (silence is a constructed layer of low background sound; removing sound directs focus),
a composer in The Conversation (a score that builds to a stop) and LA Film School. All are film practice, none is
about videos under a minute, and none gives a duration. Keep the room's sound under it: digital silence sounds
broken, and on a phone it is indistinguishable from muted. Used sparingly (SOCIA's caution, not a sourced figure).
Entry: `silence-at-the-feeling` (merged with the second pass's `silence-before-payoff`).

### What the editor can and cannot do today

The editor already puts the voice first (shots without words go quiet under a voice, `voice-first-quiet-b-roll`)
and lets the action's sound lead over the music when nobody talks (`action-sound-leads`); both are editor rules and
stand. It has no sound effect track, no ambience bed, and no general order of every sound in the mix.

## 5. Beat sync

### Decisions an editor makes

1. Whether a video is cut to the beat at all, or to the action or the sentence.
2. Which grid: every beat, every bar, or only marked moments.
3. Which cuts snap and which stay where they are because a word or an action would break.
4. When to time against the beat on purpose.
5. Whether text, zooms or captions move on the beat.
6. Half-time feel and tempo changes: cutting to the felt pulse, not the BPM number.
7. Tolerance: how far off a join may be before it reads as a mistake.

### Concepts

**Rhythm is one criterion among several.** Murch's Rule of Six (book, cited for its well-known principle) ranks the
reasons for a cut: emotion, story, rhythm, eye-trace, the plane of the screen, space. Rhythm is third (the order
only: no weight is used, as the book was not read), so a cut on the beat is not the first priority. Some writers weight eye-trace above rhythm in fast
cutting; the ranking is contested. In practice: where someone speaks, cut on the sentence and move a cut onto the
beat only where it breaks no word; in a montage with no speech, cut on beats or bars; where an action peaks, cut on
the action. A grid built from half or double the real tempo is a common mistake. Entry:
`cut-to-beat-vs-action-vs-sentence`.

**The grid unit, text on the beat, one break (second pass).** Cutting on bars or phrases gives a steadier feel than
every beat; tools offer all three and working editors cut on strong accents rather than metronomically
(`calm-pace-cuts-on-bars`, style, weak sources). Text can start on beat markers, never under its reading time
(`text-lands-on-beat-markers`, a method, its effect unmeasured). A deliberate off-beat cut at a chosen moment is a
practitioner idea recorded as a hypothesis (`deliberate-off-beat-moment`). No tolerance comes from an external
source.

### What the editor can and cannot do today

The editor's beat alignment (`beat_sync`, not verified) moves a join onto the beat only within half a beat and only
when the move keeps the shot long enough and off a word; how many joins land on the beat in a real cut has not been
measured. Its tolerances (`cuts-on-the-beat`, held back) stand. It has no choice of beat density and nothing that
puts text or zooms on the beat.

## 6. Audio hooks

### Decisions an editor makes

1. Whether the first second is led by sound, picture, voice or text.
2. Which sound opens: the action's sound, a voice line, an effect, a musical hit, or silence then a hit.
3. Voice first or sound first when the person speaks.
4. How loud the opening is against the rest.
5. Whether the opening works with the phone muted.
6. Where the music comes in: from the first frame, after a spoken line, or on the payoff.
7. A sound that returns at the end.

### Concepts

**A sound before its picture opens a question.** When the first frame is ordinary but the sound is strong, start the
sound on the first frame and let the picture explain it a moment later, the way a J cut works. The mechanism is
sourced (a J cut builds intrigue); using it as an opening hook is SOCIA's synthesis, so confidence is low. A spoken
first line beats a musical hit: the voice leads. Entry: `audio-led-opening`, which pairs with the seed's
`sound-of-the-action` and `hero-shot-first` in the combination `sound-led-hook`.

**The opening must also work on mute.** Captions and the first frame carry the hook as well as the sound. How much
viewing is muted is contested, by platform and year (second pass): Meta (November 2024) says over 75% of Instagram
Reels views are sound on, with no method given; TikTok (2021, promotional) that 88% of users call sound essential;
on the other side, Digiday (2016) reports publishers' data of up to 85% of Facebook feed views without sound, and a
2019 US survey reported by trade press calls sound-off mobile viewing common. No current official per-platform share
was found. Entry: `hook-works-without-sound` (merged with the second pass's `opening-must-read-without-sound`).

**Sound bookends** (a music section or a line that returns to the opening, so a loop is seamless) have one weak
practitioner source (Contra, 2025) and a visual-only one (StudioBinder). Recorded as a hypothesis inside
`loop-or-clean-end`.

### What the editor can and cannot do today

The editor can put the action's own sound up front over the music (`action_sound`, full) and open on the strongest
line. It cannot start a shot's sound before its picture.

## 7. Combinations

Each is SOCIA's synthesis of its sourced members and says so.

- `clean-speech-bed`: every voice join faded, room tone in the gaps, breaths lowered, a bed without lyrics, the
  finished loudness measured. For talking heads, tutorials and services. Keep the breath step consistent with the
  editor's pause rule.
- `split-edit-flow`: the sentence kept whole (`sentence-whole-picture-over-voice`) with the voice carried over the
  next picture (`l-cut-voice-carries-over`); for a reveal, a J cut instead.
- `sound-led-hook`: `audio-led-opening` with `sound-of-the-action` as the sound and `hero-shot-first` as the
  picture.

- Second pass: `music-fits-and-finishes` (choose, cut on bars, end on the track's ending), `grid-for-the-feel` (one
  grid unit for cuts and text, exceptions only at chosen moments, the sentence leading where someone speaks) and
  `brand-safe-trend-sound` (the rights gate first). Across workstreams: `space-around-the-payoff` and
  `build-to-the-reveal`.

The music-led montage is not in the library: its members are the editor's held-back music rules.

## 8. What a cut's data can check

Three evaluation lines are decided in software on a cut: every voice tail ends at its sentence's end or a pause;
where someone speaks, no cut falls inside a spoken word; where someone is heard over music, the music is set below the
clips' own level or ducks. Every other line needs the sound or the picture, or a person's taste, and is left for
Phase 8 with its criteria in the entry.

## 9. Sources

Opened by the researcher on 2026-12-07 unless marked.

- EBU Tech, EBU R128 publication page, https://tech.ebu.ch/publications/r128 (v5.0, Nov 2023)
- ITU, ITU-R BS.1770, https://www.itu.int/rec/R-REC-BS.1770 (BS.1770-5 (11/2023), page updated 2025-03-14)
- Spotify for Artists, Loudness normalization, https://support.spotify.com/us/artists/article/loudness-normalization/ (no date shown)
- YouTube Help, Control video volume on your device (stable volume), https://support.google.com/youtube/answer/14106294 (no date shown)
- Frame.io Workflow Guide, Loudness for YouTube, https://workflow.frame.io/guide/loudness-for-youtube (no date shown)
- Adobe, J cut and L cut, https://www.adobe.com/creativecloud/video/discover/j-cut-and-l-cut (no date shown)
- iZotope Learn, The Basics of Room Tone in Audio Editing, https://www.izotope.com/en/learn/basics-of-room-tone-audio-editing (13 Oct 2021)
- Frame.io Workflow Guide, Room tone, https://workflow.frame.io/guide/roomtone (no date shown)
- Sound on Sound, Podcast dialogue editing in Cubase, https://www.soundonsound.com/techniques/podcast-dialogue-editing-cubase (no date shown)
- filmsound.org, Walter Murch page, https://filmsound.org/murch/waltermurch.htm (no date shown)
- Vasilev, Kirkby, Angele, Auditory Distraction During Reading (Bayesian meta-analysis), Perspectives on Psychological Science 13(5), https://pmc.ncbi.nlm.nih.gov/articles/PMC6139986 (2018)
- Apple (Final Cut Pro), MultiMeter Level and Loudness controls, https://support.apple.com/guide/final-cut-pro-logic-effects/lgex1d0722a3/mac (no date shown)
- TikTok Business Help, How to Use the Commercial Music Library, https://ads.tiktok.com/resources/help/article/how-to-use-the-commercial-music-library (updated July 2026)
- Meta for Creators, Reels best practices, Tip 8, https://creators.facebook.com/reels-best-practices-tips-tricks (no date shown)
- StudioBinder, Film sound effect techniques, https://www.studiobinder.com/blog/film-sound-effect-techniques/ (no date shown)
- Book: Walter Murch, In the Blink of an Eye (the Rule of Six), Silman-James Press, 1995 (2nd ed. 2001). Cited for its
  well-known stated principle; not read in full.

Not cited (search-only, failed or empty): Adobe Premiere Elements Music Remix; Adobe Premiere Pro Auto Ducking;
Frame.io Insider on silence; the tempo and emotion studies as cited secondhand; the TikTok Kantar report; the
Instagram help page on business-account music.
