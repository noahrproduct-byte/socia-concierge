// Build from Clips: the shapes shared by the browser (ingest, UI) and the
// server (analysis, routes). No SDK imports here — this file is bundled into
// client components.
import type { SplitSkinId } from "./splitSkins";
import type { Transcript, TranscriptWord } from "@/lib/transcribe/types";

import type { EdlStyle, VideoPresets } from "./style";
import type { TextPresetId, TextSlot } from "@/lib/textPresets";
import type { Soundtrack } from "@/lib/music/taste";
import type { EditStyleId } from "./profiles";
import type { HouseGenre } from "./houseStyle";
import type { CaptionOverride } from "./captionMotion";
import type { EdlScene } from "./scenes";

export type { Transcript, TranscriptWord };

export const STUDIO_BUCKET = "studio-sources";
/** Keyframe width sent to the model and shown as thumbnails. */
export const KEYFRAME_WIDTH = 480;
/** Width of the frames sampled for scene-change detection (never uploaded). */
export const SCAN_WIDTH = 160;
export const MIN_KEYFRAMES = 3;
export const MAX_KEYFRAMES = 40;
/** One frame this often, so SOCIA can see what really happens in a clip and when. */
export const KEYFRAME_STEP_SEC = 1.0;
/** Transcription audio: 16 kHz mono 16-bit WAV. */
export const WAV_SAMPLE_RATE = 16000;
/** Shortest and longest clip Build from Clips accepts, in seconds. */
export const MIN_CLIP_SEC = 1;
export const MAX_CLIP_SEC = 10 * 60;

export type ProjectStatus = "collecting" | "understanding" | "ready" | "failed";
export type ClipStatus = "registered" | "uploaded" | "ready" | "failed" | "expired";

/** Per-sampled-frame measurements (0..1 scales). */
export type FrameFacts = {
  t: number;
  /** mean luminance */
  luma: number;
  /** luminance standard deviation */
  contrast: number;
  /** share of near-white pixels (blown highlights) */
  clipHi: number;
  /** share of near-black pixels (crushed shadows) */
  clipLo: number;
  /** (mean red − mean blue) / 255: negative = cool, positive = warm */
  warmth: number;
};

export type VisualFacts = {
  sampled: FrameFacts[];
  /** timestamps where the picture changes sharply; null when scanning was not possible */
  sceneCuts: number[] | null;
  medianLuma: number;
  brightness: "dark" | "ok" | "bright";
  contrast: "low" | "ok" | "high";
  warmth: "cool" | "neutral" | "warm";
  clippedHighlights: boolean;
  crushedShadows: boolean;
};

export type AudioFacts = {
  hasAudio: boolean;
  /** RMS level in dBFS over the whole clip, null without audio */
  rmsDb: number | null;
  peakDb: number | null;
  /** share of 100 ms windows above the audible threshold */
  audibleRatio: number | null;
  /** stretches below the silence threshold for at least SILENCE_MIN_SEC */
  silences: { start: number; end: number }[];
  level: "silent" | "quiet" | "ok" | "loud" | "unknown";
};

export type ClipFacts = {
  /** how the file was read; "video-element" means a <video> fallback with no scene scan */
  method: "mediabunny" | "video-element";
  visual: VisualFacts | null;
  audio: AudioFacts | null; /** where the head is in its stills (heads.ts), read through headsOf */ heads?: import("./heads").ClipHead[];
};

export type ClipMoment = {
  start: number;
  end: number;
  label: string;
  strength: "strong" | "good" | "weak";
  why: string;
  /** The sound of this action is part of the appeal: cutting, sizzling, pouring. */
  sound?: boolean;
};

/** Pass 1: what SOCIA understood about one clip. Cached by fingerprint. */
export type ClipCard = {
  subject: string;
  setting: string;
  action: string;
  people: "none" | "one" | "several" | "unknown";
  moments: ClipMoment[];
  speech: { present: boolean; summary: string; hookLine: string | null };
  quality: {
    visual: "ok" | "dark" | "bright" | "low_contrast" | "mixed" | "unknown";
    audio: "ok" | "quiet" | "loud" | "noisy" | "silent" | "unknown";
    notes: string[];
  };
  tags: string[];
  /** true when the clip has a moment that could open a post (first seconds grab attention or a spoken hook) */
  openerCandidate: boolean;
  model: string;
  createdAt: string;
  /** How closely it was looked at (lib/studioClips/teach.ts CARD_DETAIL); absent = the first, coarse cards. */
  detail?: number; /** The content format the model read this clip as (editingKnowledge/style.ts FORMATS), asked only with the decision step on (analysis.ts clipCard `format`); on one line: lines below are pinned by number. */ format?: import("@/lib/editingKnowledge/style").ContentFormat;
};

export type StudioClip = {
  id: string;
  projectId: string;
  position: number;
  name: string;
  mime: string | null;
  bytes: number;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  recordedAt: string | null;
  status: ClipStatus;
  error: string | null;
  facts: ClipFacts | null;
  transcript: Transcript | null;
  card: ClipCard | null;
  /** signed keyframe URLs (short-lived) in time order; empty once footage expired */
  frames: { t: number; url: string }[];
  expiresAt: string | null;
  /** analysis was copied from an identical clip uploaded earlier */
  reused: boolean;
};

export type MomentRef = { clipId: string; start: number; end: number };

export type OpportunityEvidence = {
  clips: number;
  usableSec: number;
  distinctMoments: number;
  hasOpener: boolean;
  hasSpeech: boolean;
};

export type Opportunity = {
  idx: number;
  title: string;
  /** one sentence: what the post is and why this footage supports it */
  angle: string;
  clipIds: string[];
  moments: MomentRef[];
  opener: (MomentRef & { why: string }) | null;
  cta: string | null;
  evidence: OpportunityEvidence;
  strength: "strong" | "possible";
};

export type RejectedIdea = { title: string; reason: string };

export type YieldResult = {
  opportunities: Opportunity[];
  rejected: RejectedIdea[];
  clipsAnalyzed: number;
  footageSec: number;
  /** one or two sentences about the batch as a whole */
  summary: string;
  createdAt: string;
  model: string;
};

export type UnderstandStage = "transcribing" | "understanding" | "grouping" | "building";
export type UnderstandProgress = {
  stage: UnderstandStage;
  done: number;
  total: number;
  startedAt: string;
  updatedAt: string;
  /** clips whose audio is at the transcription provider right now */
  transcribing?: number;
  /** true when no transcription provider is configured: cards are built from frames and measured audio only */
  noTranscription?: boolean;
};

export type StudioProject = {
  id: string;
  title: string | null;
  status: ProjectStatus;
  progress: UnderstandProgress | null;
  yield: YieldResult | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  clips: StudioClip[]; /** the browser measures where the head is in clips that don't carry it yet (measureHeads.ts) */ measureHeads?: true;
  /** opportunity indices that already have a build (guide) */
  builds: number[];
};

// ------------------------------------------------------------------ EDL ----

export type EdlSegment = {
  id: string;
  clipId: string;
  in: number;
  out: number;
  role: "opener" | "body" | "ending";
  note: string;
  /** Reframe (Editor V1): zoom 1..3 and where the frame sits in the footage, 0..1 each way (0.5 = centred). Absent = centred cover. */
  frame?: SegmentFrame;
  /** This clip's volume (Editor V2): 0 mutes it, 2 is twice as loud. Absent = as recorded. */
  volume?: number;
  /** How this cut comes in from the one before (ignored on the first): a hard cut, a fade, a CapCut-style zoom or whip blur, or a flash (a hard cut with two white frames, sports-edit style). Absent = a hard cut. */
  transition?: TransitionKind;
  /** The real sound of what's happening here plays up front, over the music (lib/studioClips/teach.ts). */
  sound?: boolean;
  /** What this shot does for the viewer in SOCIA's plan for the cut: the hook, context, development, the payoff or the close. */
  purpose?: SegmentPurpose;
  /** An L-cut: this shot's voice keeps playing this many seconds over the start of the next shot, so a sentence finishes without the picture running long (lib/studioClips/cutCheck.ts). */
  voiceTail?: number;
  /**
   * Punch-ins: times in the clip (seconds) where the picture steps in closer, then back out at the next one.
   * The cuts of one continuous take SOCIA joined back into a single shot, so the take keeps its rhythm
   * without skipping footage (lib/studioClips/punch.ts). Absent = none.
   */
  punches?: number[];
  /** How the picture moves inside this cut (lib/studioClips/motion.ts): a slow zoom or pan with easing, handheld shake, a speed change. A theme sets it; the person may change it. */
  motion?: SegmentMotion;
  /** Play this clip's stabilized copy (lib/studioClips/stabilize.ts), made on the server at this strength. Absent = the clip as shot. */
  stabilize?: { strength: StabilizeStrength }; /** Why SOCIA did something here that isn't the usual way; the steps after it leave that alone (director.ts). */ intent?: import("./director").SegmentIntent; /** What those reasons are about, as SOCIA made it: one changed since is no longer its choice (director.ts trueIntents). */ chosen?: import("./director").Chosen; /** This shot goes on from the one before it in the same take, as two shots on purpose: no word is played on both sides (edl.ts partsMeet). */ playsOn?: true; /** The short look at the result SOCIA opens a process video on: the same moment is shown again, whole, where it happens (STUDIO_CRAFT). */ tease?: true;
};

export const STABILIZE_STRENGTHS = ["low", "medium", "high"] as const;
export type StabilizeStrength = (typeof STABILIZE_STRENGTHS)[number];
export const isStabilizeStrength = (v: unknown): v is StabilizeStrength => STABILIZE_STRENGTHS.includes(v as StabilizeStrength);

/** A slow move on the picture (Ken Burns): scale at the start and end of the cut, the point it moves toward (0..1 each way), and the easing. */
export type MotionZoom = { from: number; to: number; x: number; y: number; ease: "inOut" | "linear" | "out" };
/** Slow motion or speed-up on the whole cut: the rate (0.25 to 2) and how long the ramp in and out takes. */
export type MotionSpeed = { rate: number; rampSec: number };
export type SegmentMotion = {
  zoom?: MotionZoom;
  /** Handheld shake, 0 (none) to 1 (strong). */
  shake?: number;
  speed?: MotionSpeed;
  /** Punch-ins on emphasised words: times in the clip (seconds) where the picture steps in by `amount` (0.1 = ten percent) for a moment. */
  punch?: { at: number[]; amount: number };
  /** The person set this cut's motion by hand: a theme switch leaves it alone. */
  locked?: true;
};

/** A B-roll shot laid over the main picture without its sound (the talking-head themes): a clip range placed at an output time. */
export type BrollItem = { id: string; clipId: string; in: number; out: number; at: number; /** the spoken words it goes with, only while the cut is being made (overSpeech.ts) */ said?: string };

export const SEGMENT_PURPOSES = ["hook", "context", "development", "payoff", "close"] as const;
export type SegmentPurpose = (typeof SEGMENT_PURPOSES)[number];
export const isSegmentPurpose = (v: unknown): v is SegmentPurpose => SEGMENT_PURPOSES.includes(v as SegmentPurpose);

export const TRANSITIONS = [
  { id: "cut", label: "Cut" },
  { id: "fade", label: "Fade" },
  { id: "zoom", label: "Zoom blur" },
  { id: "whip", label: "Whip blur" },
  { id: "flash", label: "Flash" },
  // The Retro theme's join: a short roll with tape noise, like a VHS deck changing shot.
  { id: "tape", label: "Tape roll" },
  // The picture slides in from the right over the shot before.
  { id: "slide", label: "Slide" },
  // A warm light-leak wash across the join (the owner's act change in the Osh reel, 2026-11-16).
  { id: "leak", label: "Light leak" },
  // The joins that match the caption motion presets (lib/studioClips/captionMotion.ts, Nov 2026).
  // A torn-paper edge wipes the next shot in (Editorial Highlight).
  { id: "tear", label: "Paper tear" },
  // The shot pushes into its centre and the next one is revealed from the same place, settling back (Documentary Annotation).
  { id: "pushin", label: "Push in" },
  // Both shots move up through a directional blur, so the movement carries across the cut (Cinematic Title).
  { id: "motionblur", label: "Motion blur" },
] as const;
export type TransitionKind = (typeof TRANSITIONS)[number]["id"];
export const isTransition = (v: unknown): v is TransitionKind => TRANSITIONS.some((t) => t.id === v);

export type SegmentFrame = {
  zoom: number; x: number; y: number;
  /** The shot changes during the cut: what to show when, in seconds into the cut (lib/clipper/reframe.ts). Absent = it stays at x. */
  path?: { t: number; c: number; y: number; s: number }[];
};

/** The output sizes the editor offers (width × height at 1080 on the short side). */
export const ASPECTS = [
  { id: "9:16", label: "Vertical 9:16", width: 1080, height: 1920 },
  { id: "4:5", label: "Portrait 4:5", width: 1080, height: 1350 },
  { id: "1:1", label: "Square 1:1", width: 1080, height: 1080 },
  { id: "16:9", label: "Landscape 16:9", width: 1920, height: 1080 },
] as const;
export const aspectOf = (w: number, h: number) => ASPECTS.find((a) => a.width === w && a.height === h) ?? ASPECTS[0];

/**
 * One line of text on the video. The look comes from a locked preset
 * (lib/textPresets.ts): font, size range, colours, box and where it sits in
 * the safe zone; a person only writes the words, picks the preset, and may
 * move it between the zone's three slots. No position, scale or rotation is
 * stored. `at` is the line's start in output seconds.
 */
export type EdlText = {
  id: string;
  at: number;
  end: number;
  text: string;
  /** What the line is for (SOCIA's guide and learning read it); the look is the preset's. */
  role: "opening" | "mid" | "cta";
  /** The preset it renders with. Absent on cuts made before presets (Nov 2026): the role picks one (presetForRole). */
  presetId?: TextPresetId;
  /** Top, middle or bottom of the safe zone when the person moved it; absent = the preset's own slot. */
  slot?: TextSlot;
  /** SOCIA had to shorten the words to fit (at a whole word); the cut check says so until the person rewrites it. */
  shortened?: true; /** It comes on with the spoken words it names (lineTiming.ts). */ onWords?: true; /** The person gave its time: it stays there. */ byPerson?: true; /** SOCIA set this line as designed text (lib/textPresets.ts designedLine): drawn as a bold lead over its key words in the italic serif, the words kept as written. A Hook Pair line without it draws as it always did. */ designed?: true;
};

export type EdlEnhance = {
  clipId: string;
  kind: "brighten" | "darken" | "warm" | "cool" | "contrast";
  amount: "slight" | "moderate";
  why: string;
};

export type EdlAudio = {
  clipId: string;
  /** measured balance toward the loudest-median clip; ± dB */
  gainDb: number;
  why: string;
};

/**
 * The non-destructive edit model. Phase A renders it as an edit guide; Phase
 * B renders it in the Player and to a file. Times are clip-relative seconds
 * for segments and output-relative seconds for text.
 */
export type Edl = {
  version: 1;
  fps: 30;
  width: number;
  height: number;
  targetSec: { min: number; max: number };
  segments: EdlSegment[];
  text: EdlText[];
  /** captions come from the real transcript or not at all */
  captions: { source: "transcript" } | null;
  /** The person switched captions off themselves: they stay off when words arrive later or a theme is applied. */
  captionsOff?: true;
  enhance: EdlEnhance[];
  audio: EdlAudio[];
  cta: string | null;
  /** recommendation only — SOCIA never adds music */
  music: string | null;
  caption: string;
  notes: string[];
  /** The house-style genre the cut was made as (lib/studioClips/houseStyle.ts); pacing caps follow it. Absent = unclassified. */
  genre?: HouseGenre; /** What kind of video this is and what the viewer stays for, decided by the cut model and read by every later step (lib/editingCraft/read.ts). Absent = not decided. */ read?: import("../editingCraft/read").VideoRead;
  /** Phase C: measured picture and sound corrections (absent until measured). */
  finish?: EdlFinish;
  /** Reduce background noise in the clips' sound (lib/studioClips/cleanSound.ts), done in the browser. On for cuts made since 2026-11-02; absent = off. */
  cleanSound?: boolean;
  /** Editor V2: font, brand accent, text background and caption style (lib/studioClips/style.ts). Absent = the original look. */
  style?: EdlStyle;
  /** Several clips on screen at once over the start of the cut, when the reference is built that way (lib/studioClips/grid.ts). */
  grid?: import("./grid").EdlGrid;
  /** A cut made from a written brief and/or a reference video (lib/studioClips/reference.ts): what it follows, so Regenerate follows it too. */
  brief?: EdlBrief;
  /** The ending in big type in the middle of the frame: the place, the ask, the website. */
  endCard?: EndCard;
  /** No one is talking and the action's own sound is the point: the clips' sound is lifted for it, not just cleaned. */
  actionSound?: boolean;
  /** The sound mixed in, from the person's own playlist (lib/music/tracks.ts), and the two levels they chose. */
  soundtrack?: Soundtrack; /** Audio layers (lib/studioClips/audioMix.ts); absent = the cut's sound as before layers. Then the Creative Review tips the person dismissed (finishedReview.ts), by id. */ audioMix?: import("./audioMix").AudioMix; reviewDismissed?: string[]; /** what the person asked SOCIA to change and what came of it (askHistory.ts); the server's own list */ asks?: import("./askHistory").AskEntry[];
  /** The text safe zone of the destination the cut was made for (lib/safeZones.ts). Absent = the editor's zone, which every cut made before platform zones keeps. */
  safeZone?: import("../safeZones").SafeZoneId;
  /** A new cut of this video is being made (askHistory.ts remakingNow). The server's own, on the stored cut only: it is never sent to a browser nor taken from one. */
  remaking?: { at: string; said: string };
  /** The brand's confirmed look was applied to this cut, once (lib/studioClips/brandLook.ts): the preference and when. Absent = not applied. */
  brandLook?: { id: string; at: string };
  /** When SOCIA coloured the cut on its own (lib/studioClips/autoLook.ts), once per cut whatever happened. */
  lookAuto?: string;
  /** The editing style the cut was made in (lib/studioClips/profiles.ts): its pacing, joins and speech trimming. Absent = food and process. */
  editStyle?: EditStyleId;
  /** Words highlighted in the captions, one at most a line (lib/studioClips/emphasis.ts), normalised. Absent = no highlight. */
  emphasis?: string[];
  /** A voice SOCIA wrote and voiced for a cut nobody talks in (lib/studioClips/voiceover.ts). The lines and their audio are the server's; the person switches it on or off and sets its level. */
  voiceover?: Voiceover;
  /** When SOCIA tried adding a voiceover on its own (once per cut, whatever happened). Server-owned. */
  voiceAuto?: string;
  /** The theme this cut is styled with and the person's changes on top of it (lib/studioClips/themes). Absent = no theme: the cut's own style. */
  theme?: EdlTheme;
  /** The lower third's words (a name and a line under it), shown when the theme has a lower third. */
  lowerThird?: { name: string; line: string };
  /** B-roll over the main picture (its sound stays off): the talking-head themes place it, the person moves it. */
  broll?: BrollItem[];
  /** The person's changes to single captions (a style, the emphasised word, its beat, a callout's anchor), by caption key (lib/studioClips/captionMotion.ts). */
  /** The brand saved the soft shadow for its captions: SOCIA never puts another edge on them (captionLight.ts, STUDIO_CRAFT). */ edgeChosen?: true; captionOverrides?: Record<string, CaptionOverride>; /** Where single captions sit when SOCIA moved them off the face on their shot (lib/studioClips/placement.ts), by caption key. */ captionPlaces?: { /** the track place they were set against: they apply only while it still is */ from: import("./style").CaptionPosition; at: Record<string, import("./style").CaptionPosition>; /** one place a shot (placeShots.ts): a caption that would sit on a graphic there steps aside for it */ held?: true; /** with held: `from` is the place their request asked for, tried first in every shot */ asked?: true; /** the person said where they go: SOCIA leaves them there */ own?: true };
  /** Graphic scenes over the picture, each anchored to the word it starts on (lib/studioClips/scenes.ts). Every word on them was said in the cut. */
  scenes?: EdlScene[];
  /** The graphic scenes sit behind the person talking, who is cut out of the shot in the browser (lib/studioClips/matte.ts). Absent = in front. */
  scenesBehind?: true;
  /** The graphic scenes take the top of the frame as a panel of their own and the picture moves down under them while one is up. Absent = a card over the picture. */
  scenesSplit?: true;
  /** The look a split screen wears (lib/studioClips/splitSkins.ts). Absent = SOCIA's own. */
  scenesSkin?: SplitSkinId;
  /** A short sound as each graphic or effect lands (lib/studioClips/sceneFx.ts sceneSound). */
  scenesSound?: true;
  /** Split screen: where the person's face is in the picture, top (0) to bottom (1), so it stays in view under the field. Set when the cut is looked at (lib/studioClips/placement.ts). */
  scenesFocus?: number;
  /** The brand's logo on this cut (a small image kept with the cut): in the corner throughout, and/or on the ending. */
  logo?: EdlLogo;
  /** A stopwatch in the top corner over the whole cut (lib/studioClips/stopwatch.ts); its final time only as the person gave it. Absent = none. */
  stopwatch?: import("./stopwatch").EdlStopwatch;
  /**
   * "clean": the cut was built since 2026-11-29 with the clean default (lib/studioClips/newCut.ts asNewCut): a line of
   * live type (a theme's "letters" entrance) follows the Text background and wraps at whole words, and a change to the
   * lines' font or background leaves the captions' own. Absent = a stored cut, drawn exactly as before: live-type
   * lines in a dark pill under the accent rule, captions following the video's font.
   */
  textLook?: "clean";
  /** How the cut was decided (lib/creativeDecision; CREATIVE_DECISIONS.md s.17); server-owned, read with readDecision; absent on older cuts, which read as before. One line: lines below are pinned by number. */ decision?: import("@/lib/creativeDecision/types").CutDecision; /** SOCIA's automatic check of the video it made (lib/studioClips/autoQc.ts); server-owned like `decision`, set once. */ qc?: import("./autoQc").QcRecord; /** Stretches where the footage is covered and only the sound plays (the person asked not to show it, or nobody could use it), and the brand's own spellings kept in the captions (lib/studioClips/oneClip.ts); on this line so pinned lines below don't move. */ covers?: import("./oneClip").EdlCover[]; spellings?: string[] };

/** A logo kept with the cut: a PNG, JPEG or WebP made small in the browser (components/studio/LogoPanel.tsx), as a data URL. */
export type EdlLogo = { src: string; name?: string; corner?: true; ending?: true };
/** The longest a logo's data URL may be (about 110 KB of image). */
export const LOGO_MAX_CHARS = 150_000;
const LOGO_SRC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
/** A logo from anywhere (the browser, stored JSON), bounded; undefined when it is not one or shows nowhere. */
export function sanitizeLogo(v: unknown): EdlLogo | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.src !== "string" || o.src.length > LOGO_MAX_CHARS || !LOGO_SRC.test(o.src)) return undefined;
  if (o.corner !== true && o.ending !== true) return undefined;
  const name = typeof o.name === "string" ? o.name.replace(/\u2014/g, ",").replace(/\s+/g, " ").trim().slice(0, 40) : "";
  return { src: o.src, ...(name ? { name } : {}), ...(o.corner === true ? { corner: true as const } : {}), ...(o.ending === true ? { ending: true as const } : {}) };
}

/** A theme by id, and the person's overrides as a diff on top of it (a partial Theme, lib/studioClips/themes/schema.ts). */
export type EdlTheme = { id: string; overrides?: Record<string, unknown> };

/** One spoken word of a voiceover line, seconds from the line's start. */
export type VoiceWord = { text: string; start: number; end: number };

export type VoiceLine = {
  id: string;
  /** when the line starts on the cut's own timeline, seconds */
  at: number;
  text: string;
  /** the voiced audio (studio bucket), once made */
  path?: string;
  /** how long the voiced line runs, seconds */
  dur?: number;
  words?: VoiceWord[];
  /** the text and voice the audio was made from: a line whose text or voice changed is voiced again */
  voiced?: { text: string; voiceId: string };
};

export type Voiceover = {
  on: boolean;
  voiceId: string;
  voiceName: string;
  /** the voice's level, 0 to 1.5 */
  volume: number;
  lines: VoiceLine[];
  /** why SOCIA voiced this cut, in a few plain words */
  why?: string;
};

/**
 * The ending's words, and how they look. `look` "style": the cut's own face, case and edge (its style and theme) and
 * the brand colour on the ask, the default for cuts built since 2026-11-29 (Noah: endings follow the brand and the
 * video's style, never one forced look). "bold": big Anton capitals with a black outline, the look every ending had
 * before, kept for whoever picks it. Absent = "bold", so a stored ending draws as it did.
 */
export type EndCard = { location: string; cta: string; site: string; look?: EndCardLook };
export type EndCardLook = "style" | "bold";

export type EdlBrief = {
  /**
   * What the person typed, and nothing else (lib/studioClips/briefParts.ts). On cuts made before 2026-11-29 this
   * may also carry SOCIA's guide and the account's style lines, which were joined on then.
   */
  prompt: string | null; reference: string | null; referenceName: string | null;
  /**
   * The person's own words, on cuts made on 2026-11-29, before the four parts, whose `prompt` also carried SOCIA's guide and the style's
   * lines. Never written now; "Make it again" reads it on those cuts (briefParts.ts storedAskedOf).
   */
  asked?: string;
  /** SOCIA's fuller version of what they typed (the prompt improver), when the cut was made from it. Written by SOCIA. */
  expanded?: string;
  /** The settings the person chose for this video, as text: a length, a pace, a direction, the ready-made style they picked, the style sheet they approved. */
  chosen?: string;
  /** SOCIA's own guidance that went to the model with it: its general guide, the settings it suggested, the style read from the account's videos. Never a request. */
  guide?: string;
  /** The person turned on "Add a voiceover" when making it, with what it should say (Noah, 2026-11-12). */
  voiceover?: VoiceoverAsk;
  /**
   * The kind of video the person said this cut is ("Kind of video" in Make a video your way), as its key
   * (lib/editingKnowledge/kindScope.ts kindKey), on a cut whose request named one (lib/editingDna/cutKinds.ts). A
   * record of what this cut read: nothing reads it back, and it is never given to the editing model.
   */
  kind?: string;
  /**
   * The creative plan the cut was made from (lib/studioClips/creativePlan.ts): the brief, the beats, the clip the person
   * filmed for each. Kept through saves (withBrief) so the request check holds every later version to it.
   */
  plan?: import("./creativePlan").CreativePlan;
};

/** A voiceover the person asked for: on, and their notes on what it should say (the business, the offer, the story, the tone). */
export type VoiceoverAsk = {
  on: true; notes: string | null;
  /** the voice the person picked from the list (lib/voiceover/elevenlabs.ts listVoices); absent = the one that suits the cut */
  voiceId?: string;
  /** the notes are a script the person read and approved (Auto improve): the voiceover reads these words, not a new script */
  approved?: true;
};

/** The most a person's voiceover notes may run. */
export const VOICE_NOTES_MAX = 800;

/** A voiceover ask from anywhere (the browser, stored JSON), bounded; undefined when it isn't on. */
export function sanitizeVoiceAsk(v: unknown): VoiceoverAsk | undefined {
  if (!v || typeof v !== "object" || (v as { on?: unknown }).on !== true) return undefined;
  const n = (v as { notes?: unknown }).notes;
  const notes = typeof n === "string" ? n.replace(/\u2014/g, ",").replace(/[ \t]+/g, " ").trim().slice(0, VOICE_NOTES_MAX) : "";
  const vid = (v as { voiceId?: unknown }).voiceId;
  const voiceId = typeof vid === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(vid) ? vid : undefined;
  const approved = (v as { approved?: unknown }).approved === true && Boolean(notes);
  return { on: true, notes: notes || null, ...(voiceId ? { voiceId } : {}), ...(approved ? { approved: true as const } : {}) };
}

/**
 * The colorCorrection() parameters SOCIA chose for one clip (same names and
 * scales as @remotion/effects), always inside the gentle limits in
 * lib/studioClips/grade.ts. Neutral = { 0, 1, 0, 0, 0, 0, 1, 0 }.
 */
export type GradeParams = {
  exposure: number;
  contrast: number;
  shadows: number;
  highlights: number;
  temperature: number;
  tint: number;
  saturation: number;
  vibrance: number;
};

/** Measured look of a clip's frames, 0..1 scales (sRGB). */
export type LookStats = {
  /** median luminance */
  luma: number;
  /** luminance standard deviation */
  contrast: number;
  /** share of near-white / near-black pixels */
  clipHi: number;
  clipLo: number;
  /** mean red − mean blue */
  warmth: number;
  /** mean green − mean of red and blue (positive = green cast) */
  tint: number;
  /** mean HSL saturation */
  saturation: number;
};

export type ClipGrade = { params: GradeParams; before: LookStats; after: LookStats; reasons: string[] };

export type SoundStats = {
  /** mean level of the speech/sound, dBFS */
  levelDb: number | null;
  /** highest sample peak, dBFS */
  peakDb: number | null;
  /** level between sounds (10th percentile), dBFS */
  noiseDb: number | null;
};

export type ClipSound = {
  /** typical gain applied, dB */
  gainDb: number;
  /** gain over clip time: db[i] applies at t0 + i·step seconds */
  curve: { t0: number; step: number; db: number[] };
  before: SoundStats;
  after: SoundStats;
  reasons: string[];
};

export type EdlFinish = {
  look: "off" | "enhance" | "match";
  /** per clip, for the selected look; empty when look is off */
  grades: Record<string, ClipGrade>;
  /** audio cleanup on/off */
  sound: boolean;
  sounds: Record<string, ClipSound>;
  /** long pauses SOCIA cut out of this edit (the segments already reflect it) */
  pausesCut: { count: number; seconds: number } | null;
  measuredAt: string;
};

export type GuideStep = {
  n: number;
  text: string;
  clipId?: string;
  /** clip-relative range this step refers to */
  range?: [number, number];
  kind: "cut" | "text" | "enhance" | "audio" | "captions" | "music" | "length" | "ending";
};

export type StudioBuild = {
  id: string;
  projectId: string;
  opportunityIdx: number;
  edl: Edl;
  guide: GuideStep[];
  caption: string | null;
  createdAt: string;
  /** output length implied by the EDL */
  durationSec: number;
  /** the requests to SOCIA this video can be put back to before (askHistory.ts) */
  askBack?: string[];
  /** a new cut is being made right now, and the words it was asked for with ("" when it was a button) */
  remaking?: { said: string };
  /** footage this build refers to has expired */
  footageExpired: boolean;
  /** Phase B: how many times this build was regenerated with a directive */
  regenerations: number;
  /** earlier EDL versions kept for undo */
  historyLength: number;
  /** rendered file in scheduled-media, once exported */
  renderPath: string | null;
  renderedAt: string | null;
  /** the draft post the render was saved to */
  postId: string | null;
  /** a public link to the last video made from this cut (the player data only), for Download */
  renderUrl?: string | null;
};

// -------------------------------------------------------- Make This Video ----

/** "restyle" makes the cut again in another editing style (lib/studioClips/profiles.ts), named with the request. */
/** "asked": the change the person asked for in their own words (Tell SOCIA), carried with it as `ask`. */
export type RegenerateDirective = "faster" | "energetic" | "professional" | "shorter" | "different_hook" | "different_clips" | "restyle" | "asked";

export const REGENERATE_OPTIONS: { id: RegenerateDirective; label: string; hint: string }[] = [
  { id: "faster", label: "Faster paced", hint: "More, shorter cuts" },
  { id: "energetic", label: "More energetic", hint: "Punchier opener and text" },
  { id: "professional", label: "More professional", hint: "Calmer, fewer lines" },
  { id: "shorter", label: "Shorter", hint: "Keep only the strongest moments" },
  { id: "different_hook", label: "Different hook", hint: "Another opening moment and line" },
  { id: "different_clips", label: "Use different clips", hint: "Other footage where it exists" },
];

/** Regenerations allowed per build (server-enforced). */
export const MAX_REGENERATIONS = 8;

/** One clip as the Player and renderer need it. */
export type BuildSource = {
  clipId: string;
  position: number;
  name: string;
  /** signed URL of the raw clip (short-lived) */
  url: string;
  /** signed URL of the first keyframe, for lists */
  thumb: string | null;
  durationSec: number;
  width: number | null;
  height: number | null;
  words: TranscriptWord[] | null;
  /** usable moments from the clip card, for "replace clip" */
  moments: ClipMoment[];
  /** signed URLs of the clip's stabilized copies, by strength, once made (lib/studioClips/stabilize.ts) */
  stable?: Partial<Record<StabilizeStrength, string>>;
  /** when the clip was shot, from the file's own date (a camcorder stamp uses it) */
  recordedAt?: string | null;
  /** the clip has a sound track (measured at upload); words may still be on their way */
  hasAudio?: boolean;
  /** its words are still being transcribed (no transcript yet and the clip's card is not built): the editor asks again in a while. A clip transcribed with no speech has words [] and is not. */
  transcribing?: boolean;
  /** what the clip shows, from its card (for the two-act auto-edit): the subject, where, the action, and the tags */
  story?: ClipStory; /** where the head is in its stills (heads.ts), when SOCIA directs and it was measured */ heads?: import("./heads").ClipHead[]; /** the same only to draw a cut it placed (heads.ts HeadClip) */ drawHeads?: import("./heads").ClipHead[];
  /** the clip's measured median level (0..1, from its upload facts): a theme's contrast keeps it where it is (look.ts holdLevel) */
  level?: number;
};
/** What a clip shows, in a few words each, from its card. */
export type ClipStory = { subject: string; setting: string; action: string; tags: string[]; people: ClipCard["people"] };

export type BuildPlayerData = {
  build: StudioBuild;
  sources: BuildSource[];
  /** the viewer may edit and export (owner/admin, and the plan includes this kind of build) */
  canEdit: boolean;
  /** The person's own edit of their clips (Editor V1, every plan): no AI regenerate, no AI build counted. */
  manual: boolean;
  /** The brand's video style preset and saved templates (Editor V2). */
  presets?: VideoPresets;
  /** The viewer may change the brand's preset (owners and admins). */
  canManageBrand?: boolean;
  /** Whether the editor offers "Remember this" (lib/editingLearning/rememberGate.ts); absent is off. */
  remember?: import("@/lib/editingLearning/rememberPrompt").RememberGateView;
  /** The cut's soundtrack, playable: signed URL by track id (one entry, when the cut has music). */
  music?: Record<string, string>;
  /**
   * The cut's stored soundtrack, when it was not served this time, and why: `cannot_verify` (a read failed; loading
   * again may work) or `not_available` (not this account's file, or a former teammate's). The stored cut is unchanged
   * either way.
   */
  musicUnserved?: MusicUnserved;
  /** The voiceover's voiced lines: signed URL by storage path. */
  voice?: Record<string, string>;
  /** The Creative Review of the cut as loaded (lib/studioClips/finishedReview.ts reviewCut): what SOCIA did, open checks, tips. */
  review?: import("./finishedReview").CreativeReview;
  /** The review of exported videos is on (STUDIO_RENDERED_REVIEW=1): the editor sends frames of each export to it. */
  renderedReview?: true; /** SOCIA watches the video it makes, corrects it and looks again before calling it ready (makeReview.ts; STUDIO_MAKE_REVIEW). */ makeReview?: true;
  /** The automatic check of this video is due: SOCIA made it, it was never checked, and the check is on for this account. */
  autoQc?: true;
  /** SOCIA directs: making a video measures where the head is in the footage it shows (placeCut.ts). */
  measureHeads?: true;
  /** SOCIA designs this video's moments first (lib/motionSpec, STUDIO_MOTION_SPEC=1): its first check is due and none are designed yet. */
  motionDesign?: true; /** The make screen runs those designs itself, before SOCIA's check of the finished video (components/studio/designMade.ts). */ designFirst?: true;
};

export type MusicUnserved = { trackId: string; reason: "cannot_verify" | "not_available" };

/** Output canvas for every build (vertical, Reels/TikTok/Shorts). */
export const OUTPUT = { width: 1080, height: 1920, fps: 30 } as const;

/** Human label for a clip: its upload position, never the raw filename alone. */
export const clipLabel = (position: number): string => `Clip ${position + 1}`;

export const fmtClock = (s: number): string => {
  const whole = Math.max(0, Math.floor(s));
  const m = Math.floor(whole / 60);
  const sec = whole % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
};
