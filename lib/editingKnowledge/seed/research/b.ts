// Phase 4 research B (2026-12-07): music, audio editing, sound design, beat sync and audio hooks. Pure.
//
// Written from docs/video-editing/professional/research/research-B.md (researched 2026-12-07). Only the sources that file marks
// OPENED, and the one book it cites for its well-known stated principle (marked as a book), are cited; a technique
// whose only sources were search-only, failed or missing is not here (the integration report lists them). Every
// URL, title, publisher, section and date is copied from the research file's sources register; each `note` is the
// principle that source supports, in SOCIA's words.
//
// Every technique is `reach: "staged"`: in the library, not released to cuts (../../types.ts TECHNIQUE_REACHES,
// ../../stagedFlag.ts). A combination carries no reach of its own and follows its members.
//
// The rules SOCIA's editor already applies to sound stand as they are (the speech edit, the voice-first and
// action-sound rules, the 2-frame fade at each shot's edge, the held-back music and cleanup rules). Where a technique
// here meets one of them, the entry says the editor's current behaviour stands and records the technique as a
// preference a brand can state; no entry claims the editor does it. No official loudness target exists for
// Instagram, TikTok or YouTube Shorts: every social loudness figure here is marked unofficial.
//
// Held-back entries (../heldBack.ts) are not in the seed, so no entry here names one in `related`, `conflicts` or a
// combination; the links wanted are in the integration report.

import type { Evidence } from "../../evidence";
import type { TechniqueInput } from "../../types";
import type { SeedTechnique } from "../techniques";

// No person has reviewed these entries: `reviewedAt` is null on every research entry (./index.ts RESEARCH_REVIEWED_AT).
const staged = (seedVersion: number, technique: TechniqueInput): SeedTechnique => ({ seedVersion, technique: { reviewedAt: null, reach: "staged", ...technique } });
const combination = (seedVersion: number, technique: TechniqueInput): SeedTechnique => ({ seedVersion, technique: { reviewedAt: null, ...technique } });

/** The prefix that marks a book cited for its well-known stated principle, not read in full. */
export const BOOK = "Book, cited for its well-known stated principle (not read in full)";
/** The source line of a combination that is SOCIA's own synthesis of its sourced members. */
export const SYNTHESIS = "SOCIA's synthesis of its sourced members";

type Source = Omit<Evidence, "note">;
// `ref` is the page's address, or for the book its citation (the seed's test needs a reference on every source).
const src = (s: Source) => (note: string, kind: Evidence["kind"] = s.kind): Evidence => ({ ...s, ref: s.ref ?? s.url ?? `${s.title}, ${s.publisher}`, kind, note });

// The research file's sources register (section 1), OPENED rows and the one book.
const S1 = src({ kind: "technical_fact", source: "EBU Tech, EBU R128", title: "EBU R128 publication page", publisher: "EBU Tech", url: "https://tech.ebu.ch/publications/r128", date: "v5.0, Nov 2023" });
// The register's date for S2, "BS.1770-5 (11/2023), page updated 2025-03-14", is over the 40 characters a source date
// may hold (../../evidence.ts); "page" is the one word left out.
const S2 = src({ kind: "technical_fact", source: "ITU, ITU-R BS.1770", title: "ITU-R BS.1770", publisher: "ITU", url: "https://www.itu.int/rec/R-REC-BS.1770", date: "BS.1770-5 (11/2023), updated 2025-03-14" });
const S3 = src({ kind: "technical_fact", source: "Spotify for Artists, Loudness normalization", title: "Loudness normalization", publisher: "Spotify for Artists", url: "https://support.spotify.com/us/artists/article/loudness-normalization/" });
const S4 = src({ kind: "technical_fact", source: "YouTube Help, stable volume", title: "Control video volume on your device (stable volume)", publisher: "YouTube Help", url: "https://support.google.com/youtube/answer/14106294" });
const S5 = src({ kind: "professional_principle", source: "Frame.io Workflow Guide, Loudness for YouTube", title: "Loudness for YouTube", publisher: "Frame.io Workflow Guide", url: "https://workflow.frame.io/guide/loudness-for-youtube" });
const S6 = src({ kind: "professional_principle", source: "Adobe, J cut and L cut", title: "J cut and L cut", publisher: "Adobe", url: "https://www.adobe.com/creativecloud/video/discover/j-cut-and-l-cut" });
const S7 = src({ kind: "professional_principle", source: "iZotope Learn, room tone", title: "The Basics of Room Tone in Audio Editing", publisher: "iZotope Learn", url: "https://www.izotope.com/en/learn/basics-of-room-tone-audio-editing", date: "13 Oct 2021" });
const S8 = src({ kind: "professional_principle", source: "Frame.io Workflow Guide, Room tone", title: "Room tone", publisher: "Frame.io Workflow Guide", url: "https://workflow.frame.io/guide/roomtone" });
const S9 = src({ kind: "professional_principle", source: "Sound on Sound, podcast dialogue editing", title: "Podcast dialogue editing in Cubase", publisher: "Sound on Sound", url: "https://www.soundonsound.com/techniques/podcast-dialogue-editing-cubase" });
const S10 = src({ kind: "professional_principle", source: "filmsound.org, Walter Murch page", title: "Walter Murch page (filmsound.org)", publisher: "filmsound.org", url: "https://filmsound.org/murch/waltermurch.htm" });
const S11 = src({ kind: "research", source: "Vasilev, Kirkby, Angele 2018, meta-analysis", title: "Auditory Distraction During Reading (Bayesian meta-analysis)", publisher: "Vasilev, Kirkby, Angele; Perspectives on Psychological Science 13(5), 2018", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6139986", date: "2018" });
const S12 = src({ kind: "technical_fact", source: "Apple, Final Cut Pro MultiMeter", title: "MultiMeter Level and Loudness controls", publisher: "Apple (Final Cut Pro)", url: "https://support.apple.com/guide/final-cut-pro-logic-effects/lgex1d0722a3/mac" });
const S13 = src({ kind: "technical_fact", source: "TikTok Business Help, Commercial Music Library", title: "How to Use the Commercial Music Library", publisher: "TikTok Business Help", url: "https://ads.tiktok.com/resources/help/article/how-to-use-the-commercial-music-library", date: "updated July 2026" });
const S14 = src({ kind: "technical_fact", source: "Meta for Creators, Reels best practices", title: "Reels best practices", publisher: "Meta for Creators", url: "https://creators.facebook.com/reels-best-practices-tips-tricks", section: "Tip 8" });
const S15 = src({ kind: "professional_principle", source: "StudioBinder, film sound effect techniques", title: "Film sound effect techniques", publisher: "StudioBinder", url: "https://www.studiobinder.com/blog/film-sound-effect-techniques/" });
const S19 = src({ kind: "professional_principle", source: `${BOOK}: Walter Murch, In the Blink of an Eye`, title: "In the Blink of an Eye (the Rule of Six)", publisher: "Walter Murch, Silman-James Press, 1995 (2nd ed. 2001)", date: "1995" });

/** Two opened sources the held-back even-speech-level cites as added sources (../heldBack.ts). */
export const B_SOURCES = { S4, S12 } as const;

export const RESEARCH_B: SeedTechnique[] = [
  // -------------------------------------------------------------------------
  // music
  // -------------------------------------------------------------------------
  staged(1, {
    id: "music-no-lyrics-under-speech",
    name: "No sung lyrics under speech",
    category: "music",
    description: "Where someone speaks or a voiceover plays, the music under them has no sung words: an instrumental version, another track, or the vocal part placed only where nobody speaks. Research on reading finds lyrical music about as distracting as intelligible speech; applying that to a viewer listening to a speaker is an extrapolation, so this is a hypothesis for short video, not a rule. SOCIA's editor has no way to tell whether a track has vocals; its own music levels under speech stand as they are.",
    purpose: "Keep the viewer able to follow the spoken words.",
    rationale: "Sung words compete with spoken words for the same attention. In a meta-analysis of reading studies, music with lyrics hurt comprehension clearly more than instrumental music, which was not reliably worse than noise. A viewer who loses the words loses the point of a speech-led video.",
    useCases: ["Someone speaks or a voiceover plays for more than a few seconds", "The message is in the words: tutorials, services, explainers"],
    avoidCases: ["No one speaks: a lyrical track can carry a montage", "The lyric is the message and is licensed for the use", "A single short line over an otherwise wordless moment"],
    formats: ["talking_head", "educational", "product_demo", "ugc"],
    objectives: ["clarity"],
    requires: ["Where speech is in the cut (the transcript)", "Whether the track has vocals, and where (track data or a person listening)"],
    steps: [
      "Mark where speech is present",
      "If the track has vocals, prefer an instrumental version or another track, or place the vocal part only where no one speaks",
      "Where a vocal part must stay under speech, bring the music well down under the words",
    ],
    timingNotes: ["The meta-analysis gives effect sizes for reading, not times: background music overall about g -0.19, lyrical music about g -0.35 (Vasilev, Kirkby, Angele 2018)"],
    parameters: [{ name: "Vocals per section", note: "On or off, by where speech is" }, { name: "Instrumental alternative", note: "The same track without its vocal, where one exists" }],
    adapts: {
      brand: "Educational and service brands need clear speech most; mood brands making wordless montages can use lyrics, rights permitting.",
      objective: "Where the goal is understanding (a how-to, an offer explained), no lyrics under speech; where the goal is feeling with no speech, lyrics are free.",
      platform: "A platform's trending sound often has vocals: check it before putting it under a talking head.",
    },
    mistakes: ["Relying on lowering the music alone under a loud vocal track", "A trending sound with vocals under a talking head, unchecked"],
    capabilities: [],
    related: ["voice-first-quiet-b-roll", "music-or-no-music", "mix-priority-one-lead-sound"],
    conflicts: [],
    evaluation: [
      "Where speech is heard, the music under it has no sung words",
      "The speech can be followed on a phone speaker",
    ],
    evaluationBasis: ["audiovisual", "human"],
    support: { level: "guidance_only", needs: ["Track data that says whether a track has vocals, and where (vocal detection or track metadata)"] },
    evidence: [
      S11("Across 65 studies, background music slightly lowered reading comprehension; music with lyrics did so more and about as much as intelligible speech, while instrumental music was not reliably different from noise. The task was reading: the step to a viewer listening to a speaker is SOCIA's extrapolation. The research file notes a review that found no difference between lyrics and instrumental; the two positions are both recorded."),
    ],
    evidenceClass: "research",
    kind: "hypothesis",
    confidence: "low",
  }),
  staged(1, {
    id: "music-rights-by-platform",
    name: "Music the account is allowed to use",
    category: "music",
    description: "Before a track goes on a business or brand post, check it comes from a library that account may use on that platform. On TikTok a business account that taps Add Sound sees only the Commercial Music Library, whose sounds may be used for organic or paid content. On Instagram and Facebook a music library exists; whether business accounts get fewer tracks is said only by secondary sites, because the official help page did not load, so that part is unconfirmed. Music SOCIA mixes into the exported file is not the platform's in-app library, so its licence must cover social use itself.",
    purpose: "Avoid a muted, blocked or claimed video and keep brand accounts safe.",
    rationale: "A business post with a track it may not use can be muted or claimed, which costs the post its sound or its reach. The rule is the platform's, not a taste.",
    useCases: ["Choosing any track for a business or brand account", "Before publishing a video with music"],
    avoidCases: ["None for a business account: it is a check on every track, not a style", "A personal account still follows its own platform's terms, which this entry does not record"],
    platforms: ["tiktok", "instagram", "facebook"],
    objectives: ["safety", "reach"],
    requires: ["The account type (business or personal)", "The platform", "Where the track came from"],
    steps: [
      "On TikTok with a business account, pick from the Commercial Music Library (the in-app picker shows only these)",
      "On Instagram or Facebook, use the platform's library tracks for the account type; a person checks Meta's current help pages for the business limit",
      "A track bought elsewhere only if its licence covers social and paid use: an exported file carries the track with it",
      "Another creator's original audio is not assumed free for business content: ask the owner or use a licensed track",
    ],
    parameters: [{ name: "Library source", note: "Per platform and account type" }],
    adapts: {
      brand: "Every business and brand account; a personal creator account has the general library on most platforms.",
      platform: "TikTok's business rule is confirmed by its own help page; Meta's business limit is unconfirmed and needs a person to check.",
    },
    mistakes: ["Assuming a trending sound is allowed for brand posts", "Assuming one platform's library applies on another", "Exporting a track inside the video without a licence that covers it"],
    capabilities: [],
    related: ["music-no-lyrics-under-speech", "music-or-no-music"],
    conflicts: [],
    evaluation: ["The track comes from a library the account type may use on the platform it is posted to"],
    evaluationBasis: ["human"],
    support: { level: "guidance_only", needs: ["Track provenance (which library or licence a track came from)", "The account type per platform"] },
    evidence: [
      S13("A business account that taps Add Sound sees only the Commercial Music Library; its sounds can be used for organic or paid content. Official, for TikTok."),
      S14("Reels has a music library to browse by artist, genre, mood and theme, with voiceover or original audio as alternatives. It says nothing about business-account limits; the Instagram help page on that failed to load, so the limit is unconfirmed."),
    ],
    evidenceClass: "technical_fact",
    kind: "technical_requirement",
    confidence: "medium",
  }),
  staged(1, {
    id: "music-or-no-music",
    name: "Choosing no music, or ambience only",
    category: "music",
    description: "Decide whether the video is better without a track. Where the action has a satisfying sound of its own or speech carries the meaning, try it with no music, or with the place's ambience only, and compare. The opened source supports only the ambience half (ambient sound makes a setting feel real); the claim that taking a track away moves attention to what remains has no opened source, so this is a preference, not a rule.",
    purpose: "Decide whether the video is better without a track.",
    rationale: "Ambient sound makes a setting feel real. A track added by habit can compete with an action's sound or a speaker; with the music gone, what is left is what the viewer hears.",
    useCases: ["A satisfying action sound (sound-of-the-action)", "A first-person talk", "A quiet product moment"],
    avoidCases: ["The video has no other sound: silence from the first frame to the last reads as broken"],
    objectives: ["clarity", "sensory appeal"],
    requires: ["The clips' own sound, heard"],
    steps: [
      "List the sound that already exists (speech, the action, the place)",
      "If it is strong and clear, try the cut with no music",
      "Where there is dead air, add a quiet bed or the ambience, not silence",
      "Compare both versions and keep the better",
    ],
    parameters: [{ name: "Music level", note: "From the person's level down to none" }],
    adapts: {
      brand: "Calm and premium brands accept space; promotions usually want the energy of a track.",
      objective: "Sensory appeal (food, craft) favours the real sound; energy and urgency favour a track.",
    },
    mistakes: ["Music added by habit", "No music and no room sound, so every cut is heard"],
    capabilities: ["music_volume"],
    related: ["sound-of-the-action", "action-sound-leads", "ambience-keeps-the-place"],
    conflicts: [],
    evaluation: ["Without music, the speech and the action's sound are clearly heard", "The choice of music or none sounds intended"],
    evaluationBasis: ["audiovisual", "human"],
    evidence: [
      S15("Ambient sound makes a setting feel real; small, precise sounds matter. It does not discuss leaving music out; that half is the researcher's synthesis."),
    ],
    evidenceClass: "professional_principle",
    kind: "creative_preference",
    confidence: "low",
  }),

  // -------------------------------------------------------------------------
  // audio_editing
  // -------------------------------------------------------------------------
  staged(2, {
    id: "dialogue-edit-points-crossfaded",
    name: "Dialogue joins faded, never a bare splice",
    category: "audio_editing",
    description: "Every join inside a voice track, or between takes of one speaker, gets a very short fade or crossfade, lengthened only until the join cannot be heard, and placed in a pause or a quiet point. SOCIA's renderer already fades each shot's sound in and out over 2 frames at a hard cut so the cut never clicks, and across a soft transition (a join whose pictures overlap) cross-fades the two shots' sounds over the overlap (lib/editingKnowledge/capabilities.ts edge_fade; lib/studioClips/timeline.ts EDGE_FADE_FRAMES; read in code, not measured); that behaviour stands. A crossfade length a person can set per join is a preference a brand can state; the editor has no such control.",
    purpose: "Make each join in speech inaudible.",
    rationale: "A cut through speech or background noise can leave a click or a jump in the room's sound. A short fade at each edit removes the click and blends the noise, so the viewer hears one continuous voice and never notices the edit.",
    useCases: ["Any cut inside a voice track", "Joining takes of one speaker"],
    avoidCases: ["A deliberate hard stop for effect"],
    formats: ["talking_head", "educational", "ugc", "documentary"],
    objectives: ["clarity", "quality"],
    requires: ["Speech with a continuous background", "Spare audio (handles) either side of the cut"],
    steps: [
      "Cut in a pause or at a low point in the level",
      "Put a short fade or crossfade at each edit",
      "Lengthen it only until the edit cannot be heard",
      "Where the background changes between two takes, lay room tone under the join (dialogue-room-tone-under-joins)",
    ],
    timingNotes: ["No opened source gives a fade length: Sound on Sound says fades at edit points remove clicks and gives no number. Pages seen only in search give differing millisecond figures; none is recorded, and SOCIA sets none from one practitioner source"],
    parameters: [{ name: "Fade length", note: "As short as hides the join; no sourced number" }, { name: "Curve", note: "Its shape" }, { name: "Position", note: "Relative to the cut" }],
    adapts: { platform: "Phone speakers and headphones both expose clicks; short videos with many cuts need it at every join." },
    mistakes: ["Cutting mid-syllable", "A fade long enough to blur a consonant", "A fade in the wrong direction"],
    capabilities: [],
    related: ["speech-pauses-tightened", "dialogue-room-tone-under-joins", "l-cut-voice-carries-over", "clean-cut-no-glitches"],
    conflicts: [],
    evaluation: ["No join in the speech can be heard as a click or a jump in the background"],
    evaluationBasis: ["audiovisual"],
    support: { level: "guidance_only", needs: ["A fade or crossfade length per join that SOCIA or the person can set (the renderer's 2-frame edge fade is fixed)"] },
    evidence: [
      S9("Short fades at edit points reduce clicks and pops in edited dialogue; it gives no fade length."),
    ],
    evidenceClass: "professional_principle",
    kind: "established_principle",
    confidence: "medium",
  }),
  staged(1, {
    id: "dialogue-room-tone-under-joins",
    name: "Room tone under dialogue joins",
    category: "audio_editing",
    description: "Where lines are cut out, rearranged or joined from different takes, a clean passage of the room's own background runs under the joins, so the background never drops to digital silence or jumps between takes. The editor has no room tone or background bed; its pause rules (speech-pauses-tightened) stand.",
    purpose: "Keep the background steady across cuts.",
    rationale: "Listeners rarely notice room tone, but they notice when it disappears. Cutting dialogue leaves gaps where the room's noise pops in and out; laying room tone under them makes the cuts unheard.",
    useCases: ["Lines cut out, rearranged or joined from different takes", "Pauses taken out of on-location speech"],
    avoidCases: ["A recording with no steady background, such as a clean studio voiceover"],
    formats: ["talking_head", "educational", "documentary", "ugc"],
    objectives: ["quality", "clarity"],
    requires: ["A clean passage of the room's background, from a pause in the same recording or a clip's spare audio"],
    steps: [
      "Find or record a passage of the room's background (the iZotope guide suggests 30 to 60 s on a shoot)",
      "Lay it under the voice across the gaps",
      "Fade the tone into and out of noisy takes",
      "Do not loop a very short piece: under about 10 frames it loops audibly (Frame.io)",
    ],
    timingNotes: ["Capture 30 to 60 s of room tone per location (iZotope Learn)", "A room tone piece under about 10 frames loops audibly (Frame.io Workflow Guide)"],
    parameters: [{ name: "Tone level", note: "Matched to the background under the speech" }, { name: "Source passage", note: "From the same room" }, { name: "Loop length", note: "Longer than about 10 frames" }, { name: "Fades", note: "Into and out of noisy takes" }],
    adapts: { platform: "Matters most for talking heads and on-location videos with background noise; less for voiceover." },
    mistakes: ["Gaps left in digital silence", "Room tone from a different room", "An audible loop"],
    capabilities: [],
    related: ["dialogue-edit-points-crossfaded", "speech-pauses-tightened", "ambience-keeps-the-place", "breaths-reduced-not-removed"],
    conflicts: [],
    evaluation: ["No gap inside a spoken passage drops to silence or changes background"],
    evaluationBasis: ["audiovisual"],
    support: { level: "not_supported", needs: ["A room tone or background bed under the speech, taken from the clips"] },
    evidence: [
      S7("Listeners notice when room tone disappears; lay it under a replaced line; capture 30 to 60 s per location. No crossfade lengths are given."),
      S8("Dialogue cuts leave gaps where the room's noise pops in and out, which room tone fills; pieces under about 10 frames loop audibly; it can cover breaths and rustles."),
    ],
    evidenceClass: "professional_principle",
    kind: "established_principle",
    confidence: "high",
  }),
  staged(1, {
    id: "breaths-reduced-not-removed",
    name: "Breaths lowered, not deleted",
    category: "audio_editing",
    description: "A loud breath is lowered and faded rather than cut to silence, so speech stays human while it is tightened; where a breath collides with a word it is removed and covered with room tone. The editor's speech edit stands as it is (speech-pauses-tightened: a hesitation is cut to a breath, a lone um goes); lowering breaths is a preference a brand can state, and the editor has no breath control.",
    purpose: "Keep speech natural while tightening it.",
    rationale: "Speech with every breath removed sounds machine-made; a lowered breath keeps the rhythm of a person talking without drawing attention.",
    useCases: ["Breaths loud enough to distract", "A breath sitting on a join"],
    avoidCases: ["A breath that is part of the performance (a gasp, a sigh before a line)"],
    formats: ["talking_head", "educational", "ugc"],
    objectives: ["quality", "trust"],
    requires: ["Speech with audible breaths, as its own pieces"],
    steps: [
      "Isolate the breath as its own piece",
      "Lower its level and fade it (Sound on Sound's macro lowers it about 6 dB in steps)",
      "Where it collides with a word, remove it and cover the gap with room tone",
    ],
    timingNotes: ["About 6 dB lower in total, from one editing macro in Sound on Sound: a starting point, not a rule"],
    parameters: [{ name: "Breath level", note: "Lowered, about 6 dB as a starting point" }, { name: "Fades", note: "Either side of the breath" }],
    adapts: { brand: "A personal, conversational brand keeps more breath; a polished explainer lowers more." },
    mistakes: ["Gating every breath to silence", "Trimming pauses so tight that no breath is left"],
    capabilities: [],
    related: ["speech-pauses-tightened", "dialogue-room-tone-under-joins"],
    conflicts: [],
    evaluation: ["No breath between the words of one sentence is cut to silence", "The speech sounds like a person talking"],
    evaluationBasis: ["audiovisual", "human"],
    support: { level: "not_supported", needs: ["Breath detection", "A level change on one piece of a clip's sound"] },
    evidence: [
      S9("Reduce breaths rather than delete them; its macro lowers a breath by about 6 dB."),
      S8("Room tone can replace breaths and rustles where they are taken out."),
    ],
    evidenceClass: "professional_principle",
    kind: "creative_preference",
    confidence: "medium",
  }),
  staged(1, {
    id: "l-cut-voice-carries-over",
    name: "L cut: the voice carries over the next picture",
    category: "audio_editing",
    description: "The picture cuts to the next shot (the product, a reaction, the thing being talked about) while the speaker's voice runs on under it to the end of the sentence. The editor can do this (segments[].voiceTail): the next shot's own sound sits low while the voice carries over. A tail runs to where the sentence ends, or to a pause.",
    purpose: "Smooth the join between shots and keep the listener oriented.",
    rationale: "Sound continuing across a picture cut hides the join and keeps attention on what is being said, and it lets the viewer see something else while the line finishes. It smooths a cut without a fade.",
    useCases: ["A speaker's sentence continues while the picture moves to what they describe", "Talking head to B-roll"],
    avoidCases: ["The next shot holds another speaker's line whose sound would collide", "A cut meant to be abrupt"],
    formats: ["talking_head", "educational", "product_demo", "ugc"],
    objectives: ["clarity", "flow"],
    requires: ["Footage with its own sound", "The speaker's audio running past the picture cut (handles)"],
    steps: [
      "Find where the sentence ends",
      "Cut the picture before it ends",
      "Keep the voice running under the new picture to the sentence's end",
      "Bring the new shot's own sound down while the voice carries over",
    ],
    timingNotes: ["No opened source gives a tail length; in short videos keep the tail short so the line does not outstay the picture"],
    parameters: [{ name: "Tail length", note: "To the end of the sentence or a pause" }],
    adapts: { platform: "Short-form: a short tail, so the line ends soon after the picture changes." },
    mistakes: ["A tail running into the next speaker", "The next shot's sound left at full level under the voice"],
    capabilities: ["l_cut"],
    related: ["sentence-whole-picture-over-voice", "voice-first-quiet-b-roll", "j-cut-audio-leads-picture", "dialogue-edit-points-crossfaded"],
    conflicts: [],
    evaluation: [
      "Every voice tail ends where the sentence it carries ends, or at a pause",
      "The join between the two pictures is not heard as a jump in the sound",
    ],
    evaluationBasis: ["software", "audiovisual"],
    evidence: [
      S6("Defines the L cut (the sound of one shot runs over the next picture); used to smooth cuts and keep the viewer oriented instead of a fade, and for reactions in dialogue; it needs footage with its own audio."),
    ],
    evidenceClass: "professional_principle",
    kind: "established_principle",
    confidence: "medium",
  }),
  staged(1, {
    id: "j-cut-audio-leads-picture",
    name: "J cut: the sound arrives before the picture",
    category: "audio_editing",
    description: "The next shot's sound starts under the end of the current picture, and its picture follows a moment later: the viewer hears the sizzle or the voice first. The editor can carry a voice over the next shot (an L cut) but has no way to start a shot's sound before its picture.",
    purpose: "Pull the viewer into the next scene.",
    rationale: "A sound that arrives before its picture sets up curiosity or urgency, so the cut that follows feels motivated rather than imposed.",
    useCases: ["Moving to a new place or a reveal", "The next shot's sound is distinct (a sizzle, a voice line)"],
    avoidCases: ["The coming sound is generic, or confusing with no picture to explain it soon"],
    objectives: ["attention", "flow"],
    requires: ["A next shot whose sound is distinct", "Spare audio before that shot's picture starts"],
    steps: [
      "Start the next shot's sound earlier than its picture",
      "Keep the lead short, so the picture arrives while the sound is still fresh",
      "Bring the previous shot's background down under it",
    ],
    timingNotes: ["No opened source gives a lead length"],
    parameters: [{ name: "Lead length", note: "Short; no sourced number" }],
    adapts: { objective: "A reveal or a change of place benefits most; a steady explainer rarely needs it." },
    mistakes: ["A sound the viewer cannot place for too long", "A lead that steps on the last word of the shot before"],
    capabilities: [],
    related: ["l-cut-voice-carries-over", "audio-led-opening"],
    conflicts: [],
    evaluation: ["The next shot's sound starts before its picture and the picture explains it soon after"],
    evaluationBasis: ["audiovisual"],
    support: { level: "not_supported", needs: ["An audio lead: a shot's sound starting before its picture (a J cut)"] },
    evidence: [
      S6("Defines the J cut (the next shot's sound arrives before its picture); used to build suspense and add intrigue or urgency."),
    ],
    evidenceClass: "professional_principle",
    kind: "creative_preference",
    confidence: "medium",
  }),
  staged(1, {
    id: "loudness-for-phones-and-platforms",
    name: "Final loudness and peaks checked for phone playback",
    category: "audio_editing",
    description: "Before a video is finished its whole sound is measured as integrated loudness in LUFS and as true peak, by the ITU-R BS.1770 method, and listened to on a phone speaker. The targets differ by where it plays and are recorded, not chosen: EBU R128's -23 LUFS is broadcast TV; Spotify's -14 LUFS with true peak below -1 dB is music streaming; YouTube says it evens out loudness and gives no figure; Instagram, TikTok and YouTube Shorts publish no official target. SOCIA's editor measures in dB, not LUFS, and its own checks stand (cleanup keeps a peak at or under -1 dB; the render check wants an average between -30 and -8 dB).",
    purpose: "Make the voice clear on a phone without clipping and without being turned down.",
    rationale: "Platforms even out playback loudness, so a mix louder than their reference gains nothing and loses its dynamics to a limiter, while a mix far quieter can leave speech faint on a small speaker. Measuring by the standard method replaces guessing.",
    useCases: ["Finishing any video with sound"],
    avoidCases: ["A video with no sound at all"],
    objectives: ["clarity", "quality"],
    requires: ["A loudness reading (integrated LUFS) and a true-peak reading of the final mix"],
    steps: [
      "Measure integrated loudness in LUFS and true peak by the ITU-R BS.1770 method",
      "Keep true peak under a ceiling (Spotify's: below -1 dB TP, -2 if louder than -14 LUFS)",
      "Keep the speech even from shot to shot first",
      "Listen on a phone speaker",
    ],
    timingNotes: [
      "Official, broadcast TV, not social: EBU R128 -23 LUFS, tolerance +/-0.5 LU (v3.0, 2014)",
      "Official, music streaming, not short video: Spotify -14 LUFS; true peak below -1 dB TP, -2 if louder than -14",
      "YouTube (official): stable volume evens out loudness, no LUFS figure; Frame.io (unofficial) says YouTube tends toward -12 to -14 LUFS and publishes no exact value",
      "Instagram, TikTok, Facebook, YouTube Shorts: no official figure found. Every social loudness figure is unofficial and contested; none is chosen here",
    ],
    parameters: [{ name: "Target loudness", note: "Contested for social; recorded per platform above, not chosen" }, { name: "True-peak ceiling", note: "Spotify's documented -1 dB TP is the one official ceiling found" }],
    adapts: {
      platform: "Each platform normalises in its own way and only YouTube says it does; a figure for Instagram, TikTok or Shorts would be a guess, so speech clarity on a phone comes first.",
    },
    mistakes: ["Mastering to broadcast -23 LUFS and finding the video quiet on a phone", "Chasing loudness with a limiter and losing the dynamics", "Music louder than the voice", "Clipping"],
    capabilities: [],
    related: ["mix-priority-one-lead-sound", "dialogue-edit-points-crossfaded"],
    conflicts: [],
    evaluation: [
      "The finished sound's integrated loudness and true peak are measured and stated, with the platform figure they were compared to and its status",
      "The voice is clear on a phone speaker",
    ],
    evaluationBasis: ["audiovisual", "human"],
    support: { level: "not_supported", needs: ["Loudness measurement of the finished sound in LUFS and true peak", "Loudness normalisation to a chosen target"] },
    evidence: [
      S1("Programme loudness target -23 LUFS with a tolerance of +/-0.5 LU (v3.0, 2014); names true-peak and loudness-range descriptors without values. A broadcast standard, not a social-platform one."),
      S2("The measurement algorithm for programme loudness and true-peak level, the basis of LUFS. The page gives no method detail."),
      S3("Spotify normalises to -14 LUFS (ITU 1770); keep true peak below -1 dB TP, or -2 if the master is louder than -14. Music streaming, a documented reference point only."),
      S4("Stable volume is on by default and reduces swings between quiet and loud; it is not available for every video and is off for music. No LUFS figure."),
      S5("YouTube applies loudness equalisation and publishes no exact value; the guide's estimate of -12 to -14 LUFS is practitioner, not official."),
      S12("A loudness meter reads in LUFS (1 LU = 1 dB), with integrated (whole programme) and short-term (last 3 s) readouts; true peak is on the level meter."),
    ],
    evidenceClass: "technical_fact",
    kind: "established_principle",
    confidence: "medium",
  }),

  // -------------------------------------------------------------------------
  // sound_design
  // -------------------------------------------------------------------------
  staged(1, {
    id: "mix-priority-one-lead-sound",
    name: "One lead sound at a time",
    category: "sound_design",
    description: "At every moment one sound leads and the rest sit under it: for most business videos the voice first, then the action's own sound, then music, then effects and ambience. Only a few distinct sounds play at once. The editor already puts the voice first (voice-first-quiet-b-roll) and the action's sound over the music when nobody talks (action-sound-leads); those rules stand. A general order of every sound in the mix is beyond what the editor sets.",
    purpose: "Keep every moment clear by deciding what the viewer hears first.",
    rationale: "Walter Murch's practice is to keep about two and a half distinct lines of sound at once; beyond that the layers cancel each other, and the mix gets muddy and louder than it needs to be. An audience accepts more level when it understands the sound.",
    useCases: ["Mixing voice, music, ambience and effects together"],
    avoidCases: ["A deliberately dense moment (a montage hit) that lasts a beat"],
    objectives: ["clarity"],
    requires: ["Each sound in the cut as its own layer: voice, action, music, effects"],
    steps: [
      "Rank the sounds at each moment: voice, then the action's sound, then music, then effects",
      "Bring the lower ones down under the first",
      "Count the layers at once and drop to about two or three",
      "Give a sound that matters the space it needs, then restore the others",
    ],
    timingNotes: ["About two and a half distinct sound lines at once is Murch's figure on the filmsound.org page; a slide deck seen only in search gives a higher count, so the number is contested and is a heuristic only"],
    parameters: [{ name: "Lead sound", note: "Per moment" }, { name: "Layer count", note: "About two to three; contested" }],
    adapts: { brand: "A calm brand keeps fewer layers; a playful, fast brand tolerates a denser moment now and then." },
    mistakes: ["Lowering music for an effect and never bringing it back", "Adding a layer without removing another"],
    capabilities: ["music_volume", "action_sound"],
    related: ["voice-first-quiet-b-roll", "action-sound-leads", "sound-effects-help-or-cheapen", "music-no-lyrics-under-speech"],
    conflicts: [],
    evaluation: [
      "Where someone is heard over music, the music is set below the clips' own level or ducks under the speech",
      "No moment has more distinct sounds at once than the listener can follow",
    ],
    evaluationBasis: ["software", "audiovisual"],
    support: { level: "partially_executable", needs: ["An order of priority over every sound in the mix (voice, action, music, effects), beyond the music level and the action sound"] },
    evidence: [
      S10("Murch keeps about two and a half conceptual lines of sound at once; with more, layers cancel; audiences tolerate higher level when they understand the sound. A mirror of Murch's thinking, not his essay itself."),
    ],
    evidenceClass: "professional_principle",
    kind: "established_principle",
    confidence: "medium",
  }),
  staged(1, {
    id: "sound-effects-help-or-cheapen",
    name: "Sound effects only where the picture gives them a reason",
    category: "sound_design",
    description: "An added effect matches a visible event that is silent or weak (a tap, a pour, a text pop) and sits on or just before it, under the voice; effects pasted on every cut, or ones that do not match the material, are left out. The matching half is sourced; the claim that effects everywhere cheapen a video is practitioner opinion. The editor has no sound effect track.",
    purpose: "Add effects that sharpen a moment without making the video look cheap.",
    rationale: "A sound that matches an on-screen event makes it feel real and precise. Effects on everything, or generic ones that do not fit the object, read as clutter or a template.",
    useCases: ["A visible event with no sound or a weak one, where a matching sound would sharpen it"],
    avoidCases: ["The real sound already exists and is good (sound-of-the-action)", "An effect that adds nothing the picture does not show", "One effect on every transition across the video"],
    objectives: ["sensory appeal", "professional look"],
    requires: ["An effects library licensed for the use"],
    steps: [
      "List the moments with a visible event but no sound",
      "Pick a sound that matches the object and the material",
      "Place it on, or a few frames before, the event",
      "Keep it under the voice",
      "Limit the count: vary or drop repeats",
    ],
    timingNotes: ["No opened source gives a number for placement or count"],
    parameters: [{ name: "Effect", note: "Matched to the object" }, { name: "Level", note: "Under the voice" }, { name: "Offset", note: "On or just before the event" }, { name: "Count", note: "Few" }],
    adapts: { brand: "Premium and calm brands use few and quiet; playful and fast brands tolerate more." },
    mistakes: ["A whoosh on every cut", "Generic stock sounds that do not fit", "An effect louder than the voice"],
    capabilities: [],
    related: ["sound-of-the-action", "mix-priority-one-lead-sound", "action-sound-leads"],
    conflicts: [],
    evaluation: ["Each added effect matches a visible event", "Effects do not repeat on every cut"],
    evaluationBasis: ["human", "audiovisual"],
    support: { level: "not_supported", needs: ["A sound effect track with placement on the timeline"] },
    evidence: [
      S15("Effects establish realism; small, precise sounds matter and should fit the event rather than be generic. It gives no rule on overuse: the cheapening half is practitioner opinion."),
    ],
    evidenceClass: "professional_principle",
    kind: "creative_preference",
    confidence: "low",
  }),
  staged(1, {
    id: "ambience-keeps-the-place",
    name: "Ambience under cuts so a place stays one place",
    category: "sound_design",
    description: "One background sound (the main take's room tone or the location's sound) runs under every cut in one place, and changes only where the place changes. The editor has no background bed; its rule that shots without words go quiet under a voice (voice-first-quiet-b-roll) stands.",
    purpose: "Make a run of cuts in one location sound continuous.",
    rationale: "Ambient sound makes a setting feel real. Cutting between clips with different background noise makes every cut audible; one bed under them holds the place together.",
    useCases: ["Several clips of one place", "Speech edits", "B-roll over a voice"],
    avoidCases: ["A deliberate change of place"],
    formats: ["restaurant", "behind_the_scenes", "documentary", "talking_head"],
    objectives: ["quality", "flow"],
    requires: ["A clean passage of the location's sound"],
    steps: [
      "Pick one ambience: the main take's room tone or the location's sound",
      "Run it under the whole scene",
      "Crossfade the ambience where the place changes, not at each cut",
      "Keep it quiet",
    ],
    parameters: [{ name: "Ambience source", note: "From the same place" }, { name: "Level", note: "Quiet" }],
    adapts: { brand: "A place-led brand (a cafe, a salon) gains most; a studio product video needs little." },
    mistakes: ["A different background on each clip", "An ambience loop heard as a loop"],
    capabilities: [],
    related: ["dialogue-room-tone-under-joins", "voice-first-quiet-b-roll", "music-or-no-music"],
    conflicts: [],
    evaluation: ["One continuous background runs under each place, changing only where the place changes"],
    evaluationBasis: ["audiovisual"],
    support: { level: "not_supported", needs: ["An ambience bed under a run of shots"] },
    evidence: [
      S15("Ambient sound makes a setting feel real; layering builds mood."),
      S7("Listeners notice when the room's background disappears; room tone keeps it continuous."),
      S8("Gaps where noise pops in and out make dialogue cuts audible; room tone fills them."),
    ],
    evidenceClass: "professional_principle",
    kind: "established_principle",
    confidence: "medium",
  }),

  // -------------------------------------------------------------------------
  // beat_sync
  // -------------------------------------------------------------------------
  staged(1, {
    id: "cut-to-beat-vs-action-vs-sentence",
    name: "Choose what a cut follows: beat, action or sentence",
    category: "beat_sync",
    description: "Each cut follows whatever leads that moment: where someone speaks, the sentence or clause; in a montage with no speech, the beat or the bar; where an action has a peak (a pour, a hit), the action. A cut forced onto the beat that breaks a word or an action is worse than one slightly off the beat. The editor's beat alignment already leaves a join that would land on a word, and its tolerances stand.",
    purpose: "Decide, cut by cut, whether the music, the movement or the words set the timing.",
    rationale: "Murch ranks rhythm third among his criteria for a cut, below emotion and story, so a cut on the beat is not the first priority. Speech-led video follows the sentence; a music-led montage follows the beat. Some writers weight eye-trace above rhythm in fast cutting, so the ranking is contested.",
    useCases: ["Music and speech or action are both in the cut"],
    avoidCases: ["No music in the cut: cuts follow the sentence or the action alone"],
    objectives: ["flow", "clarity"],
    requires: ["Where speech is (the transcript)", "The music's tempo, where it is measured"],
    steps: [
      "If someone speaks, cut on the sentence or clause, and move a cut onto the beat only where it breaks no word",
      "If the video is a montage with no speech, cut on beats or bars",
      "If an action has a peak, cut on the action",
      "Keep a small tolerance: a join a little off reads as drift only on a steady beat",
    ],
    timingNotes: ["Rule of Six order (book, as summarised, not read): emotion first, story second, rhythm third; no weight is used; contested by writers who weight eye-trace higher in fast cuts", "No external source gives a beat tolerance; the editor's own (cuts-on-the-beat) stand"],
    parameters: [{ name: "What leads", note: "Sentence, beat or action, per cut" }],
    adapts: {
      brand: "Energetic brands and sports montages are beat-led; service and talking videos are sentence-led.",
      platform: "Music-led trend formats are beat-led.",
    },
    mistakes: ["Moving every cut to the grid", "A beat grid built from the wrong tempo (half or double)"],
    capabilities: ["beat_sync", "cut_trim_reorder"],
    support: { level: "partially_executable", needs: ["Beat alignment verified on real cuts (beat_sync is not verified: how many joins land on the beat has not been measured)", "A choice, cut by cut, of what leads: the sentence, the beat or the action"] },
    related: ["cut-on-action", "sentence-whole-picture-over-voice", "sports-montage-build", "energetic-quick-cuts"],
    conflicts: [],
    evaluation: [
      "Where someone speaks, no cut falls inside a spoken word",
      "Each cut follows what leads its moment: the sentence where someone speaks, the beat in a montage without speech, the peak of an action",
    ],
    evaluationBasis: ["software", "human"],
    evidence: [
      S19("The Rule of Six ranks a cut's criteria: emotion, story, rhythm, eye-trace, plane of the screen, space; rhythm is third, so cutting on the beat is not the first priority. The book was not read and no weight is used; contested by writers who weight eye-trace higher in fast cuts."),
    ],
    evidenceClass: "professional_principle",
    kind: "creative_preference",
    confidence: "medium",
  }),

  // -------------------------------------------------------------------------
  // audio_hooks
  // -------------------------------------------------------------------------
  staged(1, {
    id: "audio-led-opening",
    name: "Open on a sound the viewer must place",
    category: "audio_hooks",
    description: "Where the first frame is ordinary but the sound is strong, the strongest sound in the clip (a voice line, the action's sound, a musical hit) starts on the first frame and the picture explains it a moment later, the way a J cut works. Music stays out or under it. It adds to a strong first frame; it never replaces one, and a viewer on mute must still get the opening from the picture and captions.",
    purpose: "Catch the viewer in the first second with sound when the picture alone is not enough.",
    rationale: "A distinct sound that arrives before its picture opens a small question the viewer stays to answer. The mechanism (a J cut builds intrigue) is sourced; using it as an opening hook is SOCIA's synthesis.",
    useCases: ["An ordinary first frame with a strong sound", "A voice line that is the hook"],
    avoidCases: ["Noisy or confusing sound", "An audience watching mostly on mute (the opening must then work in picture and captions)", "A spoken first line: an opening music hit gives way to the voice"],
    objectives: ["attention"],
    requires: ["A clip with a strong, distinct sound", "A picture that explains it soon after"],
    steps: [
      "Find the strongest sound in the clips",
      "Start it on the first frame, or just before the picture explains it",
      "Keep music out or under it",
      "Show the source of the sound soon after",
    ],
    timingNotes: ["No external source gives a window for the sound or its picture"],
    parameters: [{ name: "Opening sound", note: "A voice line, the action's sound or a musical hit" }, { name: "Picture delay", note: "Short; no sourced number" }],
    adapts: { platform: "Where viewers often start muted, pair it with captions and an expressive first frame." },
    mistakes: ["A loud first sound the viewer cannot place", "A sound that does not match the picture"],
    capabilities: ["action_sound"],
    related: ["sound-of-the-action", "strongest-line-first", "hook-inside-three-seconds", "j-cut-audio-leads-picture"],
    conflicts: [],
    evaluation: ["Sound starts on the first frame and the voice or the action's sound is above the music", "The picture explains the opening sound soon after"],
    evaluationBasis: ["audiovisual", "audiovisual"],
    hook: {
      kind: "audio",
      openingFootage: "An ordinary first frame whose sound is strong, explained a moment later",
      sound: "The strongest sound in the clips (a voice line, the action's sound or a musical hit), from the first frame; music out or under it",
      timing: { atSec: 0 },
      expectation: "The viewer wants to know what made the sound",
      payoff: "The picture shows what made it",
      combinesWith: [{ id: "j-cut-audio-leads-picture", role: "sound", order: 1 }],
    },
    style: { hooks: { kinds: ["audio"] } },
    support: { level: "partially_executable", needs: ["An audio lead: a shot's sound starting before its picture (a J cut)"] },
    evidence: [
      S6("A J cut, the sound arriving before its picture, builds suspense and adds intrigue or urgency. The use as an opening hook is SOCIA's synthesis."),
    ],
    evidenceClass: "professional_principle",
    kind: "creative_preference",
    confidence: "low",
  }),

  // -------------------------------------------------------------------------
  // Combinations (research-B section 4). Members only from the seed and this file; each is SOCIA's synthesis of its
  // sourced members, said so in its first source.
  // -------------------------------------------------------------------------
  combination(1, {
    id: "clean-speech-bed",
    name: "Clean speech bed",
    category: "audio_editing",
    description: "For a speech-led video: every voice join faded, room tone under the gaps, breaths lowered not deleted, music without lyrics under the words, and the finished loudness measured for a phone. Each step makes the next one easier to hear.",
    purpose: "Speech that sounds continuous, natural and clear, with music that never fights it.",
    useCases: ["Talking heads, tutorials and service videos"],
    avoidCases: ["A video with no speech", "A clean studio voiceover with no background (room tone has nothing to fill)"],
    formats: ["talking_head", "educational", "ugc"],
    objectives: ["clarity", "quality"],
    mistakes: ["Pauses trimmed so tight that no breath is left (keep the pause and breath rules consistent)", "A lyrical track ducked under speech instead of replaced"],
    capabilities: [],
    related: ["speech-pauses-tightened"],
    conflicts: [],
    evaluation: ["No join in the speech can be heard and no gap drops to silence", "The speech is clear on a phone speaker over the music"],
    evaluationBasis: ["audiovisual", "human"],
    combination: {
      members: [
        { id: "dialogue-edit-points-crossfaded", role: "every voice join faded", order: 1 },
        { id: "dialogue-room-tone-under-joins", role: "the gaps filled with the room", order: 2 },
        { id: "breaths-reduced-not-removed", role: "breaths lowered, not deleted", order: 3 },
        { id: "music-no-lyrics-under-speech", role: "the bed chosen without lyrics", order: 4 },
        { id: "loudness-for-phones-and-platforms", role: "the finished sound measured", order: 5 },
      ],
      effectiveWhen: ["Someone speaks through most of the video", "The speech was recorded with a steady background"],
      memberConflicts: [],
      adapt: ["A voiceover-only video skips the room tone", "The editor's own pause rule (speech-pauses-tightened) stands; the breath step must not undo it"],
    },
    evidence: [
      S9(`${SYNTHESIS}. Fades at dialogue edit points and lowering rather than deleting breaths, both from this source.`),
      S7("Room tone under replaced or joined lines, the room tone step."),
      S11("Lyrical music distracts more than instrumental in reading studies, the bed step (an extrapolation to speech)."),
    ],
    evidenceClass: "hypothesis",
    kind: "hypothesis",
    confidence: "low",
  }),
  combination(1, {
    id: "split-edit-flow",
    name: "Split-edit flow",
    category: "audio_editing",
    description: "Where a talking head alternates with B-roll: the speaker's sentence is kept whole and the picture moves to what they describe while the voice carries over (an L cut). For a reveal, the next shot's sound can arrive first instead (j-cut-audio-leads-picture), as a swap, not alongside.",
    purpose: "The edit follows the meaning, not the shot boundary.",
    useCases: ["A talking head alternating with B-roll"],
    avoidCases: ["Two speakers whose lines would collide across the tail"],
    formats: ["talking_head", "educational", "product_demo", "ugc"],
    objectives: ["clarity", "flow"],
    mistakes: ["A tail crossing into another speaker's line"],
    capabilities: ["l_cut", "broll_over_voice"],
    related: ["voice-first-quiet-b-roll", "j-cut-audio-leads-picture"],
    conflicts: [],
    evaluation: ["Every sentence is heard whole across the picture changes", "Every voice tail ends where the sentence it carries ends, or at a pause"],
    evaluationBasis: ["audiovisual", "software"],
    combination: {
      members: [
        { id: "sentence-whole-picture-over-voice", role: "the sentence kept whole", order: 1 },
        { id: "l-cut-voice-carries-over", role: "the voice carried over the next picture", order: 2 },
      ],
      effectiveWhen: ["A speaker talks about something the footage can show"],
      memberConflicts: [],
      adapt: ["For a reveal, the next shot's sound leads instead (j-cut-audio-leads-picture)", "The editor already mutes shots without words under a voice (voice-first-quiet-b-roll), which holds alongside"],
    },
    evidence: [
      S6(`${SYNTHESIS}. The L cut smooths a cut and keeps the viewer oriented; the J cut is the swap for reveals. Keeping a sentence whole is the seed's own entry (sentence-whole-picture-over-voice).`),
    ],
    evidenceClass: "hypothesis",
    kind: "hypothesis",
    confidence: "low",
  }),
  combination(1, {
    id: "sound-led-hook",
    name: "Sound-led hook",
    category: "audio_hooks",
    description: "The opening shows the finished thing (the hero shot) while its own sound starts from the first frame and pulls the viewer in before they have read the picture. Captions or the picture still carry it for a viewer on mute.",
    purpose: "Picture and sound open the video together, with the sound leading.",
    useCases: ["Food, craft and product videos whose action makes a sound"],
    avoidCases: ["The first sound is speech: then the strongest line leads and the music waits", "Noisy or confusing sound"],
    formats: ["restaurant", "product_demo", "behind_the_scenes"],
    objectives: ["attention", "sensory appeal"],
    mistakes: ["Music over the opening sound", "A sound with no picture to explain it soon"],
    capabilities: ["action_sound", "cut_trim_reorder"],
    related: ["hero-shot-with-action-sound"],
    conflicts: [],
    evaluation: ["The opening sound starts on the first frame and the hero shot explains it", "The opening still reads with the sound off"],
    evaluationBasis: ["audiovisual", "human"],
    combination: {
      members: [
        { id: "audio-led-opening", role: "the sound that opens", order: 1 },
        { id: "sound-of-the-action", role: "the action's own sound as that sound", order: 1 },
        { id: "hero-shot-first", role: "the picture that explains it", order: 2 },
      ],
      effectiveWhen: ["The hero action makes a distinct sound", "Nobody talks over the opening"],
      memberConflicts: [],
      adapt: ["Where the sound is weak, keep the hero shot and let the picture lead (hero-shot-first alone)", "Where the first sound is speech, strongest-line-first leads instead"],
    },
    evidence: [
      S6(`${SYNTHESIS}. A sound before its picture (a J cut) builds intrigue; the hero shot and the action's sound are the seed's own entries.`),
    ],
    evidenceClass: "hypothesis",
    kind: "hypothesis",
    confidence: "low",
  }),
];
