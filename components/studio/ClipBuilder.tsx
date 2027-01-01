"use client";

// The video editor. Two kinds of build share it: SOCIA's first cut of a post
// (Make This Video, Starter and up) and the person's own edit of their clips
// (Editor V1, every plan; no AI regenerate). Previewed by Remotion from the
// EDL: reorder, trim (by step or at the playhead), split, replace, delete,
// aspect ratio and reframe, text lines as presets (components/studio/TextLayersPanel.tsx),
// captions on/off, undo/redo. The video is rendered HERE
// in the browser (WebCodecs) and saved as a DRAFT post — nothing is scheduled
// or published without the person doing it in Create Post.
import { followsScript } from "@/lib/assistant/editorBrief";
import { artNeedingConfirmation, hasFlags, settleMarks, withoutFlags } from "@/lib/studioClips/sceneArt";
import { drawsFlags } from "@/lib/studioClips/flagDraw";
import { exportBitrate } from "@/lib/studioClips/exportQuality";
import { levelLoudness } from "@/lib/studioClips/loudness";
import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Player, type PlayerRef } from "@remotion/player";
import { ChevronLeft, Save, ArrowUp, ArrowDown, Trash2, Captions, Info, RefreshCw, Loader2, AlertTriangle, Clapperboard, ArrowRight, Check, Music, Crop, SkipBack, SkipForward, Palette, Volume2, VolumeX, Type, Download, X, Layers, Scissors, SlidersHorizontal, MessageSquare } from "lucide-react";
import PlanNotice from "../PlanNotice";
import { isPlanError, type PlanError } from "@/lib/planErrors";
import { createClient } from "@/lib/supabase/client";
import { uploadMedia } from "@/lib/supabase/uploadMedia";
import { ClipComposition } from "./remotion/ClipComposition";
import CaptionStylesPanel from "./CaptionStylesPanel";
import { captionMotion, type CaptionOverride } from "@/lib/studioClips/captionMotion";
import AudioPanel from "./AudioPanel";
import MusicBox from "./MusicBox";
import CutMusicCard from "./CutMusicCard";
import { linksAfterLoad, MUSIC_EXPORT_BLOCK, musicAfterReload } from "@/lib/studioClips/musicExport";
import VoiceoverCard from "./VoiceoverCard";
import FinishPanel from "./FinishPanel";
import TextLayersPanel from "./TextLayersPanel";
import ScenesPanel from "./ScenesPanel";
import LogoPanel from "./LogoPanel";
import StopwatchPanel from "./StopwatchPanel";
import MotionEffectsPanel from "./MotionEffectsPanel";
import { SCENE_FX } from "@/lib/studioClips/sceneFx";
import { addScene, effectAt, findScenes, sceneSpans } from "@/lib/studioClips/scenes";
import { useSafeZoneGuide } from "./TextOverlay";
import { zoneIdOf } from "@/lib/safeZones";
import AudioLayersPanel from "./AudioLayersPanel";
import { TrackUrlsCtx } from "./remotion/AudioLayers";
import { framePlan, MAX_REVIEWS_PER_SESSION, type RenderedReview } from "@/lib/studioClips/renderedReviewPlan";
import { sampleRender } from "@/lib/studioClips/sampleRender";
import { sampleComposition } from "./sampleComposition";
import { reviewPicks } from "@/lib/motionSpec/review";
import { designsSeen } from "@/lib/motionSpec/carry";
import { designBasis } from "@/lib/motionSpec/run";
import CreativeReview, { type WatchState } from "./CreativeReview";
import { audioLanes } from "@/lib/studioClips/audioLanes";
import { mixTrackIds, moveClip, removeClip, splitClip, tidyMix, trimClip } from "@/lib/studioClips/audioMix";
import Timeline, { editorKey, type TimelineSelection } from "./Timeline";
import { reorder, tracksFor, trimCut } from "@/lib/studioClips/tracks";
import { cleanSounds, releaseCleanSounds } from "@/lib/studioClips/cleanSound";
import EndCardPanel from "./EndCardPanel";
import { timeline } from "@/lib/studioClips/timeline";
import { speechShare, speechSpans } from "@/lib/studioClips/musicDuck";
import { cutSpeaks } from "@/lib/music/taste";
import { autoLook, wantsAutoLook } from "@/lib/studioClips/autoLook";
import { KIND, type FeedbackKind } from "@/lib/editingDna/feedback";
import RememberPrompt, { RememberLive, useRemember } from "./RememberPrompt";
import { EMPTY_PROMPT, afterSave, closeOffer, rememberHeld, rememberSlot, shownOffer, type PromptState, type RememberOffer } from "@/lib/editingLearning/rememberPrompt";
import type { ClipMeasure } from "@/lib/studioClips/measure";
import { alignToBeats, beatFromStart } from "@/lib/studioClips/beats";
import { beatOfTrack } from "@/lib/studioClips/beatClient";
import { clipsForEdl } from "@/lib/studioClips/clientClips";
import type { Beat } from "@/lib/audio/features";
import { MAX_WITH_FINDINGS, pacingReport, pacingRules } from "@/lib/studioClips/pacing";
import { EDIT_STYLES, EDIT_STYLE_IDS, isEditStyle, type EditStyleId } from "@/lib/studioClips/profiles";
import { checkCut, CHECK_LABEL } from "@/lib/studioClips/cutCheck";
import { renderFaults, type RenderReport } from "@/lib/studioClips/renderCheck";
import { isGraphicsLost, renderErrorCopy } from "@/lib/studioClips/renderErrors";
import { emphasisLabels, pickEmphasis } from "@/lib/studioClips/emphasis";
import { inspectRender } from "@/lib/studioClips/inspectRender";
import { bestMomentFor } from "@/lib/studioClips/rank";
import { localDraftAsk, localDraftSeen, readLocalDraft, writeLocalDraft, clearLocalDraft, readLocalExport, writeLocalExport, clearLocalExport, SOURCE_REFRESH_MS } from "@/lib/studioClips/localDraft";
import ThemesPanel from "./ThemesPanel";
import EffectsPanel from "./EffectsPanel";
import { LEGACY_THEME_ID, themeById, type Theme } from "@/lib/studioClips/themes";
import { muteSilentShots } from "@/lib/studioClips/shotSound";
import AskPanel, { ASK_STATE } from "./AskPanel";
import { ASKING_LINE, useAskSocia, type Answer, waitForCut } from "./useAskSocia";
import { asksOf, isMade, settleAsk, type AskEntry } from "@/lib/studioClips/askHistory";
import { applyTheme, captionSizeOverride, resetToTheme, resolveTheme, setThemeOverride } from "@/lib/studioClips/themes/apply";
import { autoEdit, captionsForSpeech } from "@/lib/studioClips/themes/autoEdit";
import { remotionLicenseKey } from "@/lib/studioClips/renderLicense";
import { exportProps, previewProps } from "@/lib/studioClips/renderProps";
import { preloadOrder } from "@/lib/studioClips/preload";
import { usePreloadMedia } from "./usePreloadMedia";
import "@/app/(app)/studio/studio.css";
import "@/app/(app)/studio/studio-motion.css";
import "@/app/(app)/dashboard/dashboard.css";
import { motion } from "framer-motion";
import { Bar, Details, Reveal, Ring, useMotionOk } from "@/components/dashboard/motion";
import { textBackgroundReach } from "@/lib/studioClips/liveType";
import { endCardLookOf } from "@/lib/studioClips/endCardLook";
import { CAPCUT_FONTS, CAPTION_ANIMATIONS, CAPTION_STYLES, FONTS, THEME_FONTS, LEGACY_STYLE, autoPlace, captionEdgeChoice, captionStyle, keepOwn, ownPlace, pinCaptionLook, withCaptionStyle, type CaptionAnimation, type CaptionStyleId, type EdlStyle, type VideoPresets } from "@/lib/studioClips/style";
import { ASPECTS, clipLabel, fmtClock, OUTPUT, REGENERATE_OPTIONS, MAX_REGENERATIONS, TRANSITIONS, type BuildPlayerData, type BuildSource, type Edl, type RegenerateDirective, type StudioBuild, type TransitionKind } from "@/lib/studioClips/types";

const MIN_SEG = 0.8;
/** What a hand change to the shots can move, of the things kept as evidence (lib/editingDna/feedback.ts). */
const SHAPE: FeedbackKind[] = [KIND.opening_shot, KIND.length, KIND.shots];
const r2 = (n: number) => Number(n.toFixed(2));

/**
 * Two panes, A then B, joined the way the transition joins two cuts: a hard
 * cut, a fade, a zoom or a whip. The join plays once (0.5 s) when the option
 * is pointed at, focused or chosen, then rests on its finished state; with
 * reduced motion it only shows the finished state.
 */
const THUMB_FROM: Record<TransitionKind, { opacity: number; scale: number; x: string }> = {
  cut: { opacity: 0, scale: 1, x: "0%" }, fade: { opacity: 0, scale: 1, x: "0%" }, zoom: { opacity: 0, scale: 1.6, x: "0%" }, whip: { opacity: 1, scale: 1, x: "100%" }, flash: { opacity: 0, scale: 1, x: "0%" },
  tape: { opacity: 1, scale: 1, x: "0%" }, slide: { opacity: 1, scale: 1, x: "100%" }, leak: { opacity: 0, scale: 1, x: "0%" },
  tear: { opacity: 1, scale: 1, x: "-100%" }, pushin: { opacity: 0, scale: 1.4, x: "0%" }, motionblur: { opacity: 0, scale: 1, x: "0%" },
};
function TransitionThumb({ kind, play }: { kind: TransitionKind; play: number }) {
  const ok = useMotionOk();
  const hard = kind === "cut" || kind === "flash" || kind === "tape";
  const t = hard ? { duration: 0 } : { duration: 0.5, ease: [0.23, 1, 0.32, 1] as [number, number, number, number] };
  return (
    <span className={`sd-tthumb is-${kind}`} aria-hidden>
      <motion.i className="is-a" key={`a${play}`} initial={{ x: "0%" }} animate={{ x: kind === "whip" ? "-100%" : "0%" }} transition={ok ? t : { duration: 0 }} />
      <motion.i className="is-b" key={`b${play}`} initial={ok ? THUMB_FROM[kind] : { opacity: 1, scale: 1, x: "0%" }} animate={{ opacity: 1, scale: 1, x: "0%" }} transition={ok ? (hard ? { duration: 0, delay: 0.25 } : t) : { duration: 0 }} />
      {kind === "flash" && ok ? <motion.i key={`f${play}`} style={{ position: "absolute", inset: 0, background: "#fff", pointerEvents: "none" }} initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0] }} transition={{ duration: 0.2, delay: 0.25, times: [0, 0.3, 1] }} /> : null}
    </span>
  );
}

/** One transition option: the thumbnail plays when pointed at, focused or picked. */
function TransitionOption({ kind, label, on, disabled, onPick }: { kind: TransitionKind; label: string; on: boolean; disabled: boolean; onPick: () => void }) {
  const [play, setPlay] = useState(0);
  const bump = () => setPlay((n) => n + 1);
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => { bump(); onPick(); }} onPointerEnter={bump} onFocus={bump}>
      <TransitionThumb kind={kind} play={play} />
      <span>{label}</span>
    </button>
  );
}

/** The finish: a check that scales in once, then holds. With reduced motion it is simply there. */
function Finished({ message }: { message: string }) {
  const ok = useMotionOk();
  return (
    <div className="sd-done" role="status">
      <motion.span className="sd-done-mark" initial={ok ? { scale: 0.4, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={ok ? { duration: 0.45, ease: [0.23, 1, 0.32, 1] } : { duration: 0 }}><Check aria-hidden /></motion.span>
      <span><b>Your video is made.</b><small>{message}</small></span>
    </div>
  );
}

/** The tabs, in CapCut's order: the theme first, then what it is made of. */
type Panel = "ask" | "motion" | "theme" | "cut" | "words" | "sound" | "look" | "regenerate";
/** The tools under the timeline, in order (the way CapCut lays its tools under the preview); one opens at a time as a panel. */
const SECTIONS: { id: Panel; label: string; hint: string }[] = [
  { id: "ask", label: "Tell SOCIA", hint: "Type or say what to change in this cut." },
  { id: "motion", label: "Motion effects", hint: "Press an effect to put it on the video at the playhead." },
  { id: "theme", label: "Theme", hint: "The look, the motion and the joins. Your trims and words stay." },
  { id: "cut", label: "This cut", hint: "Trim, sound, motion and the join of the cut under the playhead." },
  { id: "words", label: "Words", hint: "The lines on the video, the captions, the lower third and the ending." },
  { id: "sound", label: "Sound", hint: "Voice, music and background noise." },
  { id: "look", label: "Look", hint: "Size, framing, the type, the brand, the theme's look, and measured corrections." },
  { id: "regenerate", label: "Make it again", hint: "Another first cut, from SOCIA." },
];
const TOOL_ICON: Record<Panel, ReactNode> = {
  ask: <MessageSquare size={16} />, motion: <Clapperboard size={16} />, theme: <Layers size={16} />, cut: <Scissors size={16} />, words: <Type size={16} />, sound: <Music size={16} />, look: <SlidersHorizontal size={16} />, regenerate: <RefreshCw size={16} />,
};
const PANEL_FOR: Record<string, Panel> = { themes: "theme", cut: "cut", text: "words", captions: "words", effects: "cut", transitions: "cut", audio: "sound", finish: "look", adjust: "look", regenerate: "regenerate" };

/** A section's heading on the one page: the anchor the chips jump to. */
function ToolHead({ id, title, hint, onClose }: { id: Panel; title: string; hint: string; onClose: () => void }) {
  return (
    <div className="sd-tool-head">
      <div><h3 id={`sd-tool-${id}`}>{title}</h3><small>{hint}</small></div>
      <button type="button" className="sd-iconbtn" aria-label={`Close ${title}`} onClick={onClose}><X size={15} /></button>
    </div>
  );
}

type ExportPhase = "idle" | "checking" | "music" | "rendering" | "inspecting" | "review" | "uploading" | "saving" | "done" | "error";
/** The longest Export waits for the cut's music to load again before refusing (cannot_verify). */
const MUSIC_RELOAD_MS = 10_000;
/** `report`: what SOCIA saw when it watched the finished video (lib/studioClips/renderCheck.ts). */
type ExportState = { phase: ExportPhase; progress: number; message: string | null; postId: string | null; /** what is being done between the browser check and the render, so the wait is never unnamed */ step?: string | null; report?: RenderReport | null; /** the finished file, for Download video (an object URL, freed when the editor closes) */ url?: string | null };

/** How many times a layer song's link is read before the audio panel says it couldn't be loaded. */
const TRACK_TRIES = 3;

/** Playable links to the person's own playlist songs, by id: the ones the playlist answers for, none on a failed read. */
async function trackLinks(ids: string[]): Promise<Record<string, string>> {
  const want = new Set(ids);
  const j = await fetch("/api/studio/tracks").then((r) => (r.ok ? r.json() : null)).catch(() => null) as { tracks?: { id: string; url: string | null }[] } | null;
  return Object.fromEntries((j?.tracks ?? []).filter((t) => want.has(t.id) && t.url).map((t) => [t.id, t.url as string]));
}

export default function ClipBuilder({ buildId, title, onBack, fixture, initialPanel }: {
  buildId: string; title: string; onBack: () => void; fixture?: BuildPlayerData;
  /** the tab to open on (the Audio tab opens on Music; a fix from Rate opens on its own tab) */
  initialPanel?: "cut" | "text" | "finish" | "audio" | "themes";
}) {
  const supabase = useMemo(() => createClient(), []);
  const [data, setData] = useState<BuildPlayerData | null>(fixture ?? null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [planError, setPlanError] = useState<PlanError | null>(null);
  const [edl, setEdl] = useState<Edl | null>(fixture?.build.edl ?? null);
  const [past, setPast] = useState<Edl[]>([]);
  const [future, setFuture] = useState<Edl[]>([]);
  const [dirty, setDirty] = useState(false);
  // Which of the unsaved changes are the person's own hand work, for the one thing the server uses that for
  // (lib/editingDna/feedbackStore.ts keeps what a person changed by hand as evidence). Two things are kept:
  //   touched  the things whose own control the person has used since the last save, each with the count at
  //            which it was last used (hand() below is called from those controls and nowhere else);
  //   worked   how many times anything else that can move those things went into the cut: what SOCIA works out
  //            (a theme given to a cut on opening it, captions switched on when words arrive, an answer applied
  //            from Ask SOCIA, a theme or saved look applied whole, the theme's own re-cut, cuts moved onto the
  //            beat, the Finish panel's changes, a clip swapped in at the moment SOCIA picked, a draft brought
  //            back from an earlier visit) and undo and redo, which bring back whatever was there before.
  // A save names the touched things only while `worked` is where it was at the last save, so a control missed
  // here costs a record and a control wrongly listed here cannot be made up for by anything else.
  const touched = useRef(new Map<FeedbackKind, number>());
  const touchTick = useRef(0);
  const worked = useRef(0);
  const workedAtSave = useRef(0);
  const hand = (...kinds: FeedbackKind[]) => { touchTick.current += 1; for (const k of kinds) touched.current.set(k, touchTick.current); };
  const sociaWork = () => { worked.current += 1; };
  // "Remember this" (components/studio/RememberPrompt.tsx): offered after a save that names hand changes the route
  // can keep, only where the cut's load said the person may answer for the brand and the feature is on.
  const [rememberState, setRememberState] = useState<PromptState>(EMPTY_PROMPT);
  const rememberCtl = useRemember(buildId, (key) => setRememberState((cur) => closeOffer(cur, key)));
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [regen, setRegen] = useState<RegenerateDirective | null>(null);
  const [regenErr, setRegenErr] = useState<string | null>(null);
  const [exp, setExp] = useState<ExportState>({ phase: "idle", progress: 0, message: null, postId: null });
  // The finished file's object URL is freed when another export replaces it and when the editor closes (each one
  // held the whole video in memory until the tab was closed).
  const expUrl = exp.url;
  useEffect(() => () => { if (expUrl) URL.revokeObjectURL(expUrl); }, [expUrl]);
  // The stage: the preview, the timeline under it, the tools under that. One tool is open at a time as a panel
  // (a timeline selection opens the tool for it); none open is the clean stage.
  const [section, setSection] = useState<Panel | null>(initialPanel ? PANEL_FOR[initialPanel] ?? null : null);
  const setPanel = useCallback((id: Panel | keyof typeof PANEL_FOR) => { setSection((PANEL_FOR[id as string] ?? id) as Panel); }, []);
  const toggleTool = useCallback((id: Panel) => setSection((cur) => (cur === id ? null : id)), []);
  // Saving a finished video to the device: the file lives on another origin, which a plain download link only opens,
  // so it is fetched here and handed to the browser as a file (2026-11-16: "no save button to download").
  const [downloading, setDownloading] = useState(false);
  const downloadRender = async (url: string) => {
    setDownloading(true); setSaveErr(null);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`the file answered ${res.status}`);
      const blob = await res.blob();
      const obj = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = obj; a.download = `socia-${buildId.slice(0, 8)}.mp4`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(obj), 10_000);
    } catch (e) {
      setSaveErr(`Couldn't download the video: ${(e as Error).message}. Open it from the Calendar draft instead.`);
    } finally {
      setDownloading(false);
    }
  };
  // The Look tool in four short pages (it was one five-screen scroll).
  const [fxNote, setFxNote] = useState<string | null>(null);
  const [lookTab, setLookTab] = useState<"look" | "type" | "frame" | "fix">("look");
  const [presets, setPresets] = useState<VideoPresets>({ brand: null, templates: [] });
  const [tplName, setTplName] = useState("");
  const [styleNote, setStyleNote] = useState<string | null>(null);
  const [quality, setQuality] = useState<"high" | "medium">("high");
  // A short message from the last action that couldn't be done, or what the beat snap did.
  const [hereNote, setHereNote] = useState<string | null>(null);
  // Before/After for the measured corrections; the export always uses After.
  const [compare, setCompare] = useState<"before" | "after">("after");
  // The text safe zone over the preview (a check for us; never in the export).
  const [guide, setGuide, guideAvailable] = useSafeZoneGuide();
  const player = useRef<PlayerRef>(null);
  const abort = useRef<AbortController | null>(null);

  // When the clips' links were signed (they last an hour: lib/studioClips/storage.ts); refreshed before they run out.
  const signedAt = useRef(Date.now());
  /** The latest load of the cut's links (first load or refreshSources): what Export reads right after reloading. */
  const lastLoad = useRef<BuildPlayerData | null>(null);
  const [loadTry, setLoadTry] = useState(0);
  /** The cut's music is being loaded again after it couldn't be checked (data.musicUnserved). */
  const [musicRetry, setMusicRetry] = useState(false);
  // An edit left unsaved when the page closed (lib/studioClips/localDraft.ts), offered back once.
  const [localDraft, setLocalDraft] = useState<Edl | null>(null);
  /** The animations that edit's screen had shown, read with it: an edit made since writes over both. */
  const draftSeen = useRef<string[]>([]);
  const draftAsk = useRef<AskEntry | null>(null);
  useEffect(() => {
    if (fixture) return;
    let alive = true;
    setLoadErr(null);
    (async () => {
      const res = await fetch(`/api/studio/builds/${buildId}`).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!alive) return;
      if (!res) { setLoadErr("Couldn't reach SOCIA. Check your connection and try again."); return; }
      if (!res.ok) { if (isPlanError(j)) setPlanError(j); else setLoadErr(j?.error ?? "Couldn't load this build."); return; }
      signedAt.current = Date.now();
      lastLoad.current = j;
      setData(j);
      // The soundtrack's link in the same update as the cut, so no frame shows its music as not loaded when it was.
      setTrackUrls((u) => linksAfterLoad(u, j));
      // A cut saved before every new cut carried a theme (2026-11-13) opens with a theme applied and its silent shots
      // quiet; it is saved with the next change. That theme is the one stored cuts have always opened in
      // (LEGACY_THEME_ID): the clean default is for new cuts only (2026-11-29 ruling on PR #439).
      const loaded = j.build.edl as Edl;
      const theme = !loaded.theme && j.canEdit ? themeById(LEGACY_THEME_ID) : null;
      if (theme) {
        const words = Object.fromEntries((j.sources as BuildSource[]).map((x) => [x.clipId, x.words]));
        const themed = muteSilentShots(applyTheme(loaded, theme, { words }), words).edl;
        worked.current += 1;
        edlRef.current = themed; setEdl(themed); setDirty(true);
      } else setEdl(loaded);
      const kept = readLocalDraft(buildId, j.build.edl);
      if (kept) { draftSeen.current = localDraftSeen(buildId); draftAsk.current = localDraftAsk(buildId); setLocalDraft(kept); }
    })();
    return () => { alive = false; };
  }, [buildId, fixture, loadTry]);
  useEffect(() => () => { abort.current?.abort(); releaseCleanSounds(); }, []);

  /** The clips' links signed again (the same cut, fresh URLs), so a long session never plays or renders an expired link. */
  const refreshSources = useCallback(async (opts: { keepLinks?: boolean; retryMusic?: boolean } = {}): Promise<boolean> => {
    if (fixture) return true;
    // retryMusic: the person asked to load the music again ("Try again"); the route ignores it, the studio lab reads it.
    const res = await fetch(`/api/studio/builds/${buildId}${opts.retryMusic ? "?retry=music" : ""}`).catch(() => null);
    const j = res?.ok ? ((await res.json().catch(() => null)) as BuildPlayerData | null) : null;
    if (!j) return false;
    if (opts.keepLinks) {
      // Only what may have changed (the words, the moments, the transcribing flag) is taken: the links stay as they
      // are, so the player and every thumbnail keep what they have loaded. New links every few seconds made every
      // clip reload each time (2026-11-15).
      setData((d) => {
        if (!d) return j;
        const old = new Map(d.sources.map((x) => [x.clipId, x]));
        // A clip nothing changed for keeps its own object, and a poll that changed nothing changes no state: every
        // poll used to hand the player new sources, so the whole preview was laid out again every five seconds.
        const same = (o: BuildSource, n: BuildSource) => o.hasAudio === n.hasAudio && o.transcribing === n.transcribing && JSON.stringify(o.moments ?? null) === JSON.stringify(n.moments ?? null)
          && (o.words === n.words || (Boolean(o.words) === Boolean(n.words) && (o.words?.length ?? 0) === (n.words?.length ?? 0) && JSON.stringify(o.words?.[o.words.length - 1] ?? null) === JSON.stringify(n.words?.[n.words.length - 1] ?? null)));
        const sources = j.sources.map((n) => { const o = old.get(n.clipId); return !o ? n : same(o, n) ? o : { ...o, words: n.words, moments: n.moments, hasAudio: n.hasAudio, transcribing: n.transcribing }; });
        return sources.length === d.sources.length && sources.every((x, i) => x === d.sources[i]) ? d : { ...d, sources };
      });
      return true;
    }
    signedAt.current = Date.now();
    lastLoad.current = j;
    setData((d) => (d ? { ...d, sources: j.sources, music: j.music, voice: j.voice, musicUnserved: j.musicUnserved } : j));
    // Music this load didn't serve has no link any more: an older signed link isn't kept as if it still played, so the
    // card (with "Try again") and the export check read the same state. Served again later, it comes back here.
    setTrackUrls((u) => linksAfterLoad(u, j));
    if (j.voice) setVoiceUrls((u) => ({ ...u, ...j.voice }));
    return true;
  }, [buildId, fixture]);
  useEffect(() => {
    if (fixture) return;
    const t = setInterval(() => { if (Date.now() - signedAt.current > SOURCE_REFRESH_MS) void refreshSources(); }, 60_000);
    return () => clearInterval(t);
  }, [fixture, refreshSources]);
  // Clips with sound whose words are still being transcribed (the person's own edit): the sources are read
  // again every few seconds for up to five minutes; captions come on by themselves once the words are in.
  // The server says which clips are still at the transcription service (a clip heard with no speech has words []
  // and is done); an older server without the flag is read the old way.
  const transcribing = useMemo(() => Boolean(data && !fixture && data.sources.some((x) => (x.transcribing != null ? x.transcribing : x.hasAudio && !x.words))), [data, fixture]);
  const transcribePolls = useRef(0);
  useEffect(() => {
    if (!transcribing || transcribePolls.current >= 60) return;
    const t = setTimeout(async () => { transcribePolls.current += 1; await refreshSources({ keepLinks: true }); }, 5000);
    return () => clearTimeout(t);
  }, [transcribing, data, refreshSources]);
  // Words in (at open, or when the transcription lands): captions come on unless the person switched them off.
  const hadWords = useRef<boolean | null>(null);
  useEffect(() => {
    if (!data || fixture) return;
    const has = data.sources.some((x) => x.words?.length);
    const cur = edlRef.current;
    // Only for speech that is in the cut and heard (a few words inside the trims of shots whose sound is on), and
    // never against the look: background talk in a muted clip used to put captions over a whole food Reel.
    const next = has && cur ? captionsForSpeech(cur, resolveTheme(cur), Object.fromEntries(data.sources.map((x) => [x.clipId, x.words]))) : cur;
    if (cur && next && next !== cur) {
      worked.current += 1;
      edlRef.current = next; setEdl(next); setDirty(true);
      if (hadWords.current === false) setHereNote("The words are in: captions are on from the transcript.");
    }
    hadWords.current = has;
  }, [data, fixture]);

  useEffect(() => { if (data?.presets) setPresets(data.presets); }, [data?.presets]);


  // Once the cut is loaded: a cut nobody talks in that wants a voice gets a voiceover, once per cut
  // (lib/studioClips/voiceover.ts needsVoiceover; the server decides and stamps the cut).
  const [autoVoice, setAutoVoice] = useState<{ state: "adding" | "added" | "skipped" | "failed"; note: string | null } | null>(null);
  const voiceTried = useRef(false);
  useEffect(() => {
    if (fixture || !data?.canEdit || !edl || voiceTried.current) return;
    voiceTried.current = true;
    if (edl.voiceover || edl.voiceAuto) return;
    let alive = true;
    setAutoVoice({ state: "adding", note: null });
    (async () => {
      const res = await fetch(`/api/studio/builds/${buildId}/voiceover`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ auto: true }) }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as { state?: string; why?: string; voiceover?: Edl["voiceover"]; urls?: Record<string, string>; error?: string; notConfigured?: boolean } | null) : null;
      if (!alive) return;
      const stamp = new Date().toISOString();
      if (res?.ok && j?.state === "added" && j.voiceover) {
        if (j.urls) setVoiceUrls((u) => ({ ...u, ...j.urls }));
        // The server saved it, and turned captions on so the words can be read. That is SOCIA's change, not the
        // person's: nothing in this unsaved edit is sent as changed by hand (lib/editingDna/feedbackStore.ts).
        sociaWork();
        // (Not on a cut that follows a script: its own on-screen lines are the text, lib/voiceover/server.ts.)
        setEdl((e) => (e ? { ...e, voiceover: j.voiceover, voiceAuto: stamp, ...(e.captions || followsScript(e.brief) ? {} : { captions: { source: "transcript" as const } }) } : e));
        setAutoVoice({ state: "added", note: null });
        return;
      }
      if (res?.ok && j?.state === "not_needed") { setAutoVoice({ state: "skipped", note: j.why ? `SOCIA didn't add one because ${j.why}. You can still write one.` : null }); return; }
      if (res?.ok || isPlanError(j) || j?.notConfigured) { setAutoVoice({ state: "skipped", note: null }); return; }
      setEdl((e) => (e ? { ...e, voiceAuto: e.voiceAuto ?? stamp } : e));
      setAutoVoice({ state: "failed", note: `${j?.error ?? "SOCIA couldn't add a voiceover this time."} Nothing was counted.` });
    })();
    return () => { alive = false; };
    // Once per opened cut, after it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.canEdit, edl == null]);

  // Once the cut is loaded: colour it on its own, once per cut (lib/studioClips/autoLook.ts).
  // It goes in as one edit, so Undo takes it back and Look can change it or switch it off.
  const [lookState, setLookState] = useState<{ state: "working" | "done"; corrected: number; done: number; total: number } | null>(null);
  // What the colour pass measured: the Look & sound tab starts from it instead of measuring again.
  const [measures, setMeasures] = useState<Record<string, ClipMeasure> | null>(null);
  const lookTried = useRef(false);
  const edlRef = useRef<Edl | null>(null);
  const dirtyRef = useRef(false);
  useEffect(() => { edlRef.current = edl; dirtyRef.current = dirty; }, [edl, dirty]);
  // Every design this screen has shown. A save says so: one that was never on screen here (it landed while the person was
  // editing, or while a save was under way) is not one they took off.
  const designsShown = useRef(new Set<string>());
  useEffect(() => { for (const k of designsSeen(edl)) designsShown.current.add(k); }, [edl]);
  const sourceCount = data?.sources?.length ?? 0;
  useEffect(() => {
    if (fixture || !data?.canEdit || !edl || lookTried.current || !sourceCount) return;
    lookTried.current = true;
    if (!wantsAutoLook(edl)) return;
    const ctrl = new AbortController();
    setLookState({ state: "working", corrected: 0, done: 0, total: sourceCount });
    (async () => {
      const out = await autoLook(edl, sources, ctrl.signal, (done, total) => setLookState({ state: "working", corrected: 0, done, total })).catch(() => null);
      if (!out || ctrl.signal.aborted) return;
      // Not while SOCIA is changing the video for the person: its result would be put over this, or this over it.
      while (ask.askingRef.current && !ctrl.signal.aborted) await new Promise((r) => setTimeout(r, 500));
      if (ctrl.signal.aborted) return;
      const cur = edlRef.current;
      if (out.measures) setMeasures(out.measures);
      setLookState({ state: "done", corrected: out.corrected, done: sourceCount, total: sourceCount });
      // The person set a look in the meantime: theirs stays.
      if (!cur || cur.finish || cur.lookAuto) return;
      const next: Edl = { ...cur, ...(out.edl.finish ? { finish: out.edl.finish } : {}), lookAuto: out.edl.lookAuto };
      commit(next);
      // Saved right away unless the person has unsaved edits, which then save together.
      if (!dirtyRef.current) await save(next, { own: false });
    })();
    return () => ctrl.abort();
    // Once per opened cut, after it and its clips load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.canEdit, edl == null, sourceCount]);

  // Keyed on the clips themselves: a save or an export changes `data` (the build row) but not the clips, and the player must not be laid out again for it.
  const dataSources = data?.sources;
  const sources = useMemo(() => Object.fromEntries((dataSources ?? []).map((s) => [s.clipId, s])) as Record<string, BuildSource>, [dataSources]);
  const tl = useMemo(() => (edl ? timeline(edl) : null), [edl]);
  const tlRef = useRef(tl);
  tlRef.current = tl;
  // How much of the cut has speech, from the transcript's own word timings (the music panel offers ducking only when there is some).
  const speechPct = useMemo(() => {
    if (!edl || !tl) return 0;
    const spans = speechSpans(edl, Object.fromEntries(Object.values(sources).map((x) => [x.clipId, x.words])));
    return Math.round(speechShare(spans, tl.durationSec) * 100);
  }, [edl, tl, sources]);
  const anySpeech = useMemo(() => (edl ? edl.segments.some((s) => sources[s.clipId]?.words?.length) : false), [edl, sources]);
  const captionsOn = Boolean(edl?.captions);
  // The soundtrack's playable link: made tracks are signed when the cut loads, and when one is made here.
  const [trackUrls, setTrackUrls] = useState<Record<string, string>>({});
  useEffect(() => { if (data?.music) setTrackUrls((u) => ({ ...data.music, ...u })); }, [data?.music]);
  // A song on an audio layer with no link yet (Tell SOCIA added it, or an undo brought it back): the person's own
  // playlist links, so it plays in the preview and the export at once. A failed read is tried twice more, then the
  // audio panel names the songs that couldn't be loaded and offers to try again; the export refuses to drop them.
  const missingTracks = mixTrackIds(edl?.audioMix).map((t) => t.trackId).filter((id) => !trackUrls[id]).sort().join(",");
  const [trackTries, setTrackTries] = useState<{ key: string; n: number }>({ key: "", n: 0 });
  useEffect(() => {
    if (!missingTracks || fixture) return;
    const n = trackTries.key === missingTracks ? trackTries.n : 0;
    if (n >= TRACK_TRIES) return;
    let alive = true;
    const t = window.setTimeout(() => {
      void trackLinks(missingTracks.split(",")).then((got) => {
        if (!alive) return;
        if (Object.keys(got).length) setTrackUrls((u) => ({ ...got, ...u }));
        setTrackTries({ key: missingTracks, n: n + 1 });
      });
    }, n ? 1500 * n : 0);
    return () => { alive = false; window.clearTimeout(t); };
  }, [missingTracks, fixture, trackTries]);
  const unloadedSongs = useMemo(() => (trackTries.key === missingTracks && trackTries.n >= TRACK_TRIES ? mixTrackIds(edl?.audioMix).filter((t) => !trackUrls[t.trackId]) : []), [trackTries, missingTracks, edl?.audioMix, trackUrls]);
  const musicUrl = edl?.soundtrack ? trackUrls[edl.soundtrack.trackId] ?? null : null;
  /**
   * The one rule (lib/studioClips/musicExport.ts musicLinkBlock): a stored soundtrack with no link from the latest
   * load is not playing. The card says so (not_available when the load said so, else couldn't be loaded, with Try
   * again) and Export reads the same predicate, so they never disagree. No levels are offered for it.
   */
  const musicNotPlaying = Boolean(edl?.soundtrack && !musicUrl);
  const musicReason: "cannot_verify" | "not_available" = data?.musicUnserved?.trackId === edl?.soundtrack?.trackId && data?.musicUnserved?.reason === "not_available" ? "not_available" : "cannot_verify";
  // The voiceover's voiced lines, signed URL by storage path (lib/studioClips/voiceover.ts).
  const [voiceUrls, setVoiceUrls] = useState<Record<string, string>>({});
  useEffect(() => { if (data?.voice) setVoiceUrls((u) => ({ ...data.voice, ...u })); }, [data?.voice]);
  const voiceOn = Boolean(edl?.voiceover?.on && edl.voiceover.lines.some((l) => l.path && voiceUrls[l.path]));
  // The track's beat, measured here from the track itself (lib/studioClips/beat.ts); none when it can't be heard.
  const [trackBeat, setTrackBeat] = useState<(Beat & { trackId: string }) | null>(null);
  useEffect(() => {
    const id = edl?.soundtrack?.trackId;
    if (!id || !musicUrl) { setTrackBeat(null); return; }
    let alive = true;
    beatOfTrack(musicUrl).then((b) => { if (alive) setTrackBeat(b ? { ...b, trackId: id } : null); });
    return () => { alive = false; };
  }, [edl?.soundtrack?.trackId, musicUrl]);
  // The beat as this video hears it: its music starts at its own part of the track (Soundtrack.startSec).
  const musicStart = edl?.soundtrack?.startSec ?? 0;
  const beat = useMemo(() => (trackBeat ? beatFromStart(trackBeat, musicStart) : null), [trackBeat, musicStart]);
  // What a viewer would notice, checked again after every change (lib/studioClips/cutCheck.ts).
  const check = useMemo(() => (edl ? checkCut(edl, clipsForEdl(sources)) : null), [edl, sources]);
  // The pacing score, held down while the check has found something.
  const pace = useMemo(() => (edl ? pacingReport(edl, clipsForEdl(sources), beat, check) : null), [edl, sources, beat, check]);
  const rules = pacingRules(edl ?? {});
  // Regenerate in another editing style (lib/studioClips/profiles.ts).
  const [restyle, setRestyle] = useState<EditStyleId | null>(null);
  const snapToBeat = useCallback((b: Beat, note = true) => {
    const cur = edlRef.current;
    if (!cur || cur.segments.length < 2) return;
    const r = alignToBeats(cur, clipsForEdl(sources), b);
    if (r.moved) { sociaWork(); commit(r.edl); }
    if (note) setHereNote(r.moved ? `${r.moved} of ${r.total} cut${r.total === 1 ? "" : "s"} moved onto the beat (${Math.round(b.bpm)} BPM).` : `Every cut already lands on the beat (${Math.round(b.bpm)} BPM).`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources]);
  // Once per track chosen in this session: the cuts land on its beat (one undo step).
  const snappedFor = useRef<string | null>(null);
  // Choosing another part of the track moves its beat, so the cuts land on it again once the choice settles
  // (a slider drag is one snap, not one per step).
  // Never while an export runs: a reload during it must not edit or dirty the cut being rendered.
  const exportBusy = exp.phase !== "idle" && exp.phase !== "done" && exp.phase !== "error";
  useEffect(() => {
    const key = beat ? `${beat.trackId}@${musicStart}` : null;
    if (exportBusy || !beat || !key || !data?.canEdit || snappedFor.current === key) return;
    const first = !snappedFor.current?.startsWith(`${beat.trackId}@`);
    const t = window.setTimeout(() => { snappedFor.current = key; snapToBeat(beat); }, first ? 0 : 700);
    return () => window.clearTimeout(t);
  }, [beat, musicStart, data?.canEdit, snapToBeat, exportBusy]);
  // Background noise reduced in this browser, per clip (lib/studioClips/cleanSound.ts); the preview and the export play it.
  const [cleanAudio, setCleanAudio] = useState<Record<string, string>>({});
  const [cleaning, setCleaning] = useState<{ done: number; total: number } | null>(null);
  const cleanOn = Boolean(edl?.cleanSound);
  const actionOn = Boolean(edl?.actionSound);
  const usedClips = useMemo(() => (edl ? Array.from(new Set(edl.segments.map((s) => s.clipId))).filter((id) => sources[id]).sort() : []), [edl, sources]);
  const cleanFor = useCallback(async () => {
    const todo = usedClips.map((id) => ({ clipId: id, url: sources[id].url }));
    if (!todo.length) return {};
    setCleaning({ done: 0, total: todo.length });
    const out = await cleanSounds(todo, (done, total) => setCleaning({ done, total }), actionOn ? "action" : "clean");
    setCleanAudio((cur) => ({ ...cur, ...out }));
    setCleaning(null);
    return out;
  }, [usedClips, sources, actionOn]);
  useEffect(() => { if (cleanOn) void cleanFor(); }, [cleanOn, cleanFor]);
  const tracks = useMemo(() => (edl ? tracksFor(edl, (id) => (sources[id] ? clipLabel(sources[id].position) : "Expired clip"), Object.fromEntries(Object.values(sources).map((x) => [x.clipId, x.words])), captionsOn) : null), [edl, sources, captionsOn]);
  const missing = useMemo(() => (edl ? edl.segments.filter((s) => !sources[s.clipId]).length : 0), [edl, sources]);

  // ------------------------------------------------------------ editing ----
  // The history is a stack of whole cuts. edlRef is set here as well as in the effect above, so two
  // commits in one event (a swap, then a note) each push the cut as it was.
  const HISTORY = 40;
  const commit = useCallback((edited: Edl) => {
    // Whatever was changed, captions the person placed stay there (style.ts keepOwn).
    const cur = edlRef.current, next = keepOwn(edited);
    if (cur) setPast((p) => [...p.slice(-(HISTORY - 1)), cur]);
    edlRef.current = next;
    setEdl(next);
    setFuture([]); setDirty(true); setSaveErr(null);
  }, []);
  // The video just before the unsaved request and as the request left it, and whether the person has undone it since.
  const askBefore = useRef<Edl | null>(null), askMade = useRef<Edl | null>(null), askUndone = useRef(false);
  const undo = () => {
    const cur = edlRef.current, prev = past[past.length - 1];
    if (!prev || !cur) return;
    setPast((p) => p.slice(0, -1)); setFuture((f) => [cur, ...f]);
    sociaWork();
    if (prev === askBefore.current) askUndone.current = true;
    edlRef.current = prev; setEdl(prev); setDirty(true);
  };
  const redo = () => {
    const cur = edlRef.current, next = future[0];
    if (!next || !cur) return;
    setFuture((f) => f.slice(1)); setPast((p) => [...p.slice(-(HISTORY - 1)), cur]);
    sociaWork();
    if (cur === askBefore.current && next === askMade.current) askUndone.current = false;
    edlRef.current = next; setEdl(next); setDirty(true);
  };

  const move = (i: number, dir: -1 | 1) => { if (!edl) return; const j = i + dir; if (j < 0 || j >= edl.segments.length) return; const segs = [...edl.segments]; [segs[i], segs[j]] = [segs[j], segs[i]]; hand(...SHAPE); commit({ ...edl, segments: segs }); };
  const remove = (i: number) => { if (!edl || edl.segments.length <= 1) return; hand(...SHAPE); commit({ ...edl, segments: edl.segments.filter((_, k) => k !== i) }); };
  const replace = (i: number, clipId: string) => {
    if (!edl) return; const src = sources[clipId]; if (!src) return;
    const m = bestMomentFor(src);
    // The person chose the clip; where in it the shot starts and ends is SOCIA's pick.
    sociaWork();
    commit({ ...edl, segments: edl.segments.map((x, k) => (k === i ? { ...x, clipId, in: r2(m.start), out: r2(Math.max(m.end, m.start + MIN_SEG)), note: "" } : x)) });
    setHereNote(`Swapped in ${m.why}`);
  };
  const removeText = (i: number) => { if (!edl) return; commit({ ...edl, text: edl.text.filter((_, k) => k !== i) }); };
  const toggleCaptions = () => {
    if (!edl) return;
    const { captionsOff: _off, ...rest } = edl; void _off;
    hand(KIND.captions_shown);
    commit(edl.captions ? { ...rest, captions: null, captionsOff: true } : { ...rest, captions: { source: "transcript" } });
  };
  // Highlighted words in the captions (lib/studioClips/emphasis.ts): on picks numbers and names in what is said; off clears them.
  const spokenWords = useMemo(() => Object.fromEntries(Object.values(sources).map((x) => [x.clipId, x.words])), [sources]);
  const highlighted = useMemo(() => (edl?.emphasis?.length ? emphasisLabels(edl, spokenWords, edl.emphasis) : []), [edl, spokenWords]);
  const canHighlight = useMemo(() => (edl ? pickEmphasis(edl, spokenWords).length > 0 || Boolean(edl.emphasis?.length) : false), [edl, spokenWords]);
  const toggleEmphasis = () => {
    if (!edl) return;
    if (edl.emphasis?.length) { const { emphasis: _e, ...rest } = edl; void _e; commit(rest as Edl); return; }
    const list = pickEmphasis(edl, spokenWords);
    if (list.length) commit({ ...edl, emphasis: list });
  };

  // At the playhead: which cut it is in, and where that is inside the clip.
  const at = () => {
    if (!tl) return null;
    const sec = (player.current?.getCurrentFrame() ?? 0) / OUTPUT.fps;
    const i = tl.segments.findIndex((x) => sec >= x.startSec && sec < x.startSec + x.durationFrames / OUTPUT.fps);
    const k = i < 0 ? tl.segments.length - 1 : i;
    const seg = tl.segments[k];
    return { sec, i: k, clipT: r2(seg.in + Math.max(0, sec - seg.startSec)) };
  };
  const startHere = () => { const p = at(); if (!edl || !p) return; const s = edl.segments[p.i]; if (s.out - p.clipT < MIN_SEG) return setHereNote(`Too close to the end of that cut; a cut needs ${MIN_SEG}s.`); setHereNote(null); hand(...SHAPE); commit({ ...edl, segments: edl.segments.map((x, k) => (k === p.i ? { ...x, in: p.clipT } : x)) }); };
  const endHere = () => { const p = at(); if (!edl || !p) return; const s = edl.segments[p.i]; if (p.clipT - s.in < MIN_SEG) return setHereNote(`Too close to the start of that cut; a cut needs ${MIN_SEG}s.`); setHereNote(null); hand(...SHAPE); commit({ ...edl, segments: edl.segments.map((x, k) => (k === p.i ? { ...x, out: p.clipT } : x)) }); };
  const splitHere = () => {
    if (edl?.audioMix && sel?.kind === "audio") { const sec = (player.current?.getCurrentFrame() ?? 0) / OUTPUT.fps; const next = splitClip(edl.audioMix, sel.id, sec); if (next === edl.audioMix) return setHereNote("Move the playhead inside the selected sound to split it."); setHereNote(null); return commit({ ...edl, audioMix: next }); }
    const p = at(); if (!edl || !p) return; const s = edl.segments[p.i];
    if (p.clipT - s.in < MIN_SEG || s.out - p.clipT < MIN_SEG) return setHereNote(`Move the playhead at least ${MIN_SEG}s from either end of the cut to split it.`);
    setHereNote(null);
    const a = { ...s, out: p.clipT }, b = { ...s, id: `s${Date.now()}`, in: p.clipT, role: "body" as const };
    hand(...SHAPE);
    commit({ ...edl, segments: [...edl.segments.slice(0, p.i), a, b, ...edl.segments.slice(p.i + 1)] });
  };

  // Reframe: a drag is one undo step (history pushed when it starts), applied live while it moves.
  const beginLive = () => { if (edl) { setPast((p) => [...p.slice(-(HISTORY - 1)), edl]); setFuture([]); } };
  const setFrame = (i: number, patch: Partial<{ zoom: number; x: number; y: number }>) => {
    if (!edl) return;
    setEdl({ ...edl, segments: edl.segments.map((x, k) => (k === i ? { ...x, frame: { zoom: 1, x: 0.5, y: 0.5, ...x.frame, ...patch } } : x)) });
    setDirty(true);
  };
  const resetFrame = (i: number) => { if (!edl) return; commit({ ...edl, segments: edl.segments.map((x, k) => (k === i ? { ...x, frame: undefined } : x)) }); };
  const setAspect = (w: number, h: number) => { if (!edl || (edl.width === w && edl.height === h)) return; commit({ ...edl, width: w, height: h }); };

  // Style (Editor V2): discrete choices are one undo step each; the colour picker is live after one.
  const st: EdlStyle = edl?.style ?? LEGACY_STYLE;
  const setStyle = (patch: Partial<EdlStyle>, on = edl) => { if (on) commit({ ...on, style: { ...st, ...patch } }); };
  const liveAccent = (accent: string) => { if (!edl) return; hand(KIND.brand_colour); setEdl({ ...edl, style: { ...st, accent } }); setDirty(true); };
  const liveHighlight = (highlight: string) => { if (!edl) return; hand(KIND.caption_highlight); setEdl({ ...edl, style: { ...st, captions: { ...st.captions, highlight } } }); setDirty(true); };
  const applyPreset = (p: { style: EdlStyle; width: number; height: number }, label: string) => { if (!edl) return; sociaWork(); commit({ ...edl, style: p.style, width: p.width, height: p.height }); setStyleNote(`${label} applied.`); };
  const savePreset = async (body: Record<string, unknown>, ok: string) => {
    if (!edl) return;
    setStyleNote(null);
    const r = await fetch("/api/studio/style", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, style: st, width: edl.width, height: edl.height }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) return setStyleNote(j?.error ?? "Couldn't save that. Try again.");
    setPresets(j as VideoPresets);
    setStyleNote(ok);
  };
  // Themes (lib/studioClips/themes): applying one is instant and pure; the auto-edit on top of it (the hook, the
  // silences, the B-roll pacing, the beat) runs from the clips' own words and goes in as the same undo step.
  const applyCtx = useMemo(() => ({ words: Object.fromEntries(Object.values(sources).map((x) => [x.clipId, x.words])) }), [sources]);
  const theme = useMemo(() => (edl ? resolveTheme(edl) : null), [edl]);
  // Picking a theme changes how the cut looks and nothing else: the shots, their order, their lengths and every
  // word on screen stay (Noah, 2026-11-26: a theme click re-edited the video and replaced the text). Picking the
  // theme the cut is already in changes nothing, so the person's own changes on top are not lost to a second tap.
  const applyThemeHere = (t: Theme) => {
    if (!edl) return;
    if (edl.theme?.id === t.id) { setHereNote(`${t.name} is already on. Reset to theme takes your changes on top of it back.`); return; }
    sociaWork();
    commit(captionsForSpeech(applyTheme(edl, t, applyCtx), t, applyCtx.words));
    setHereNote(`${t.name} applied: the look, the motion and the joins. Your shots and words are as they were.`);
  };
  /** The theme's own edit of the cut (the hook first, dead air out, the theme's shot length, cuts on the beat): asked for, never a side effect. */
  const recutInTheme = () => {
    if (!edl || !theme) return;
    const r = autoEdit(edl, theme, { clips: clipsForEdl(sources), words: applyCtx.words, beat, sources });
    sociaWork();
    commit(r.edl);
    setHereNote(r.notes.length ? r.notes.join(" ") : `${theme.name} found nothing to change in the cut.`);
  };
  const resetThemeHere = () => { if (edl) { sociaWork(); commit(resetToTheme(edl, applyCtx)); } };
  const override = (patch: Record<string, unknown>, on = edl) => { if (on?.theme) commit(setThemeOverride(on, patch, applyCtx)); };
  /** A style change: an override on the theme when there is one (so Reset can take it back), the cut's own style otherwise. */
  const styleChange = (asked: Partial<EdlStyle>, on = edl) => {
    if (!edl) return;
    if (asked.font) hand(KIND.font);
    if (asked.textBox) hand(KIND.text_background);
    if (asked.accent) hand(KIND.brand_colour);
    // On a cut built with the clean default, the lines' font or background never reaches the captions: they keep theirs.
    const patch = pinCaptionLook(st, asked, edl.textLook === "clean");
    if (!edl.theme) { setStyle(patch, on); return; }
    const o: Record<string, unknown> = {};
    const ty: Record<string, unknown> = {};
    if (patch.font) ty.font = patch.font;
    if (patch.textBox) ty.textBox = patch.textBox;
    if (patch.accent) o.color = { accent: patch.accent };
    const c = patch.captions;
    if (c) {
      // The captions' own face and edge: the lines keep the theme's (an absent field clears an earlier override).
      if ("font" in c) ty.captionFont = c.font;
      if ("font" in c || "followFont" in c) ty.captionFollow = c.followFont;
      if ("textBox" in c) ty.captionTextBox = c.textBox;
      if (c.position) ty.captionPosition = c.position;
      if (c.size) Object.assign(ty, captionSizeOverride(theme, c.size, c.size === "s" ? 0.85 : c.size === "l" ? 1.2 : 1));
      if (typeof c.box === "boolean") ty.pill = c.box;
      if (typeof c.uppercase === "boolean") ty.transform = c.uppercase ? "upper" : "none";
      if (c.preset) ty.captionPreset = c.preset;
      if (c.highlight) ty.highlight = c.highlight;
      if (c.animation) ty.captionAnimation = c.animation;
    }
    if (Object.keys(ty).length) o.typography = ty;
    override(o, on);
  };
  // What the Text background reaches on this cut: the control shows only where it changes something.
  const bgReach = textBackgroundReach({
    letters: theme?.typography.titleAnimation === "letters",
    follow: edl?.textLook === "clean",
    captionsFollow: captionsOn && !st.captions.textBox && captionEdgeChoice(st) !== null,
    endCardStyle: Boolean(edl?.endCard) && endCardLookOf(edl?.endCard) === "style",
  });
  const captionChange = (patch: Partial<EdlStyle["captions"]>) => {
    // The one thing the person set. (A caption style is picked from its own row below, which names itself.)
    if ("font" in patch || "followFont" in patch) hand(KIND.caption_font);
    if (patch.position) hand(KIND.caption_position);
    if (patch.size) hand(KIND.caption_size);
    if (patch.highlight) hand(KIND.caption_highlight);
    if (patch.animation) hand(KIND.caption_animation);
    // A place the person picks is theirs: SOCIA stops placing the captions shot by shot (placeShots.ts).
    styleChange({ captions: { ...st.captions, ...patch } }, patch.position && edl ? ownPlace(edl, patch.position) : edl);
  };
  const setMotion = (i: number, patch: Partial<NonNullable<Edl["segments"][number]["motion"]>> | null) => {
    if (!edl) return;
    commit({ ...edl, segments: edl.segments.map((x, k) => {
      if (k !== i) return x;
      if (patch === null) { const { motion: _m, ...rest } = x; void _m; return rest; }
      return { ...x, motion: { ...x.motion, ...patch, locked: true as const } };
    }) });
  };
  const setStabilize = (i: number, strength: Edl["segments"][number]["stabilize"] extends infer T ? (T extends { strength: infer U } ? U : never) | null : never) => {
    if (!edl) return;
    commit({ ...edl, segments: edl.segments.map((x, k) => { if (k !== i) return x; if (!strength) { const { stabilize: _s, ...rest } = x; void _s; return rest; } return { ...x, stabilize: { strength } }; }) });
  };
  const setAllTransitions = (t: TransitionKind) => { if (!edl) return; hand(KIND.transitions); commit({ ...edl, segments: edl.segments.map((x, k) => (k === 0 ? x : { ...x, transition: t === "cut" ? undefined : t })) }); };
  const setVolume = (i: number, v: number) => { if (!edl) return; setEdl({ ...edl, segments: edl.segments.map((x, k) => (k === i ? { ...x, volume: v } : x)) }); setDirty(true); };
  const setTransition = (i: number, t: TransitionKind) => { if (!edl) return; hand(KIND.transitions); commit({ ...edl, segments: edl.segments.map((x, k) => (k === i ? { ...x, transition: t === "cut" ? undefined : t } : x)) }); };
  const toggleMute = (i: number) => { if (!edl) return; commit({ ...edl, segments: edl.segments.map((x, k) => (k === i ? { ...x, volume: (x.volume ?? 1) === 0 ? 1 : 0 } : x)) }); };

  // The request whose change is on screen and not stored yet: it goes with whichever save stores it, more edits or not.
  const unsavedAsk = useRef<AskEntry | null>(null);
  const saves = useRef<Promise<unknown>>(Promise.resolve());
  /**
   * Save the cut. Returns the cut as the server kept it (re-snapped), or null when it couldn't be saved.
   * `own: false`: a save SOCIA makes by itself (the automatic look), which names nothing as changed by hand.
   */
  // One save at a time: two together would each be built on the same stored cut, and the last would undo the first.
  const save = (next?: Edl, opts: { own?: boolean; /** the request to SOCIA this save carries out */ ask?: AskEntry } = {}): Promise<Edl | null> => {
    if (opts.ask) {
      const cut = next ?? edlRef.current;
      if (askMade.current !== cut) askBefore.current = null;
      unsavedAsk.current = opts.ask; askMade.current = cut; askUndone.current = false;
    }
    const mine = saves.current.then(() => saveNow(next, opts));
    saves.current = mine.catch(() => undefined);
    return mine;
  };
  const saveNow = async (next: Edl | undefined, opts: { own?: boolean }): Promise<Edl | null> => {
    const body = next ?? edlRef.current;
    if (!body) return null;
    const workedNow = worked.current;
    const tickNow = touchTick.current;
    const byHand = opts.own !== false && workedNow === workedAtSave.current ? [...touched.current.keys()] : [];
    if (fixture) { setDirty(false); clearLocalDraft(buildId); return body; }
    // Something the person asked for is their change of the cut, whoever made it, so it isn't sent as SOCIA's own save.
    // It is sent as it is true of this video: undone or taken off since, it isn't done.
    const held = unsavedAsk.current;
    const kept = !held ? null : askUndone.current ? { ...held, state: "nothing" as const, done: [], left: ["you undid it before it was saved"] } : askMade.current && askMade.current !== body ? settleAsk(held, askBefore.current, askMade.current, body) : held;
    const ask = kept && isMade(kept) ? kept : undefined;
    setSaving(true); setSaveErr(null);
    try {
      const res = await fetch(`/api/studio/builds/${buildId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ edl: body, seen: [...new Set([...designsShown.current, ...designsSeen(body)])], ...(byHand.length ? { byHand } : {}), ...(opts.own === false && !ask ? { by: "socia" } : {}), ...(ask ? { ask } : {}) }) }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!res) { setSaveErr("Couldn't save: SOCIA couldn't be reached. Your edit is still here; check your connection and save again."); return null; }
      if (!res.ok) { if (isPlanError(j)) setPlanError(j); else setSaveErr(`Couldn't save: ${j?.error ?? "the server refused it"}. Your edit is still here; try again.`); return null; }
      const { rememberOffers: offers, ...b } = j as StudioBuild & { rememberOffers?: RememberOffer[] };
      setRememberState((cur) => afterSave(cur, { allowed: Boolean(data?.remember?.on), saved: b.edl, byHand, offers }));
      if (unsavedAsk.current === held) unsavedAsk.current = null;
      // Everything up to this save is saved now, named or not: what is touched or worked out from here on counts again.
      workedAtSave.current = workedNow;
      for (const [k, t] of touched.current) if (t <= tickNow) touched.current.delete(k);
      // Edits made while the save was in flight are kept: only an unchanged cut takes the server's re-snapped copy.
      const unchanged = edlRef.current === body;
      setData((d) => (d ? { ...d, build: b } : d));
      if (kept && !ask) void fetch(`/api/studio/builds/${buildId}/asks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry: kept }) }).then((r) => (r.ok ? r.json() : null)).then((n: StudioBuild | null) => { if (n) setData((d) => (d ? { ...d, build: { ...d.build, ...n } } : d)); }).catch(() => undefined);
      if (unchanged) { edlRef.current = b.edl; setEdl(b.edl); setDirty(false); clearLocalDraft(buildId); }
      return b.edl;
    } finally {
      setSaving(false);
    }
  };

  const unmounted = useRef(false);
  useEffect(() => { unmounted.current = false; return () => { unmounted.current = true; }; }, []);
  const regenerate = async (directive: RegenerateDirective, style?: EditStyleId, ask?: string, entry?: AskEntry): Promise<{ error: string | null; left?: boolean }> => {
    if (!edl || fixture) return { error: "the video can't be cut again here" };
    const fail = (error: string) => { if (!entry) setRegenErr(error); return { error }; };
    setRegen(directive); setRegenErr(null);
    const made = (b: StudioBuild) => {
      unsavedAsk.current = null;
      commit(b.edl);
      // The cut is the server's new one and nothing is unsaved: what SOCIA worked out before it is not in the next edit.
      workedAtSave.current = worked.current;
      touched.current.clear();
      setData((d) => (d ? { ...d, build: b } : d)); setDirty(false);
      return { error: null };
    };
    const had = data?.build.regenerations ?? 0;
    try {
      const res = await fetch(`/api/studio/builds/${buildId}/regenerate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ directive, style, ...(ask ? { ask } : {}), ...(entry ? { entry } : {}) }) }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      // The connection was lost, not the cut: it is still being made, so the video stays covered until it is there.
      if (!res || res.status === 502 || res.status === 504) {
        const b = await waitForCut(buildId, () => unmounted.current);
        if (unmounted.current) return { error: null, left: true };
        if (b && b.regenerations > had) return made(b);
        return fail(b ? "the connection was lost before the new version was made. Try again" : "SOCIA couldn't be reached. Check your connection, then reload to see whether the new version is there");
      }
      if (!res.ok) { if (isPlanError(j)) { setPlanError(j); return { error: "your plan doesn't include another cut" }; } return fail(j?.error ?? "Couldn't make the cut again. The current cut is unchanged."); }
      return made(j as StudioBuild);
    } finally {
      setRegen(null);
    }
  };

  // Tell SOCIA what to change (useAskSocia.ts): while it works the video is covered and can't be edited, and the new one
  // is saved before it is called done.
  const ask = useAskSocia({
    buildId, edlRef, dirtyRef, canRemake: !data?.manual,
    commit: (next) => { sociaWork(); askBefore.current = edlRef.current; askMade.current = next; commit(next); setSel(null); },
    save,
    remake: (directive, words, entry) => regenerate(directive, undefined, words, entry),
    onBuild: (b, cut) => {
      if (cut) { sociaWork(); commit(b.edl); setSel(null); workedAtSave.current = worked.current; touched.current.clear(); setDirty(false); clearLocalDraft(buildId); }
      setData((d) => (d ? { ...d, build: { ...d.build, ...b } } : d));
    },
    onUnstored: (entry) => setData((d) => (d ? { ...d, build: { ...d.build, edl: { ...d.build.edl, asks: [...(d.build.edl.asks ?? []), entry] } } } : d)),
  });
  const asking = ask.asking;
  // Opened while a new cut of it is being made (asked for here before leaving, in another tab, or by a teammate).
  const remakingSaid = data?.build.remaking?.said;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!fixture && remakingSaid != null) void ask.resume(remakingSaid); }, [remakingSaid]);
  // Below 1100px the panel lies over the video (studio.css .sd-tool), so it steps aside while SOCIA works and for the new
  // video to be seen; it comes back by itself when something wasn't done, to say why (with the words, to send again).
  const overVideo = () => window.matchMedia("(max-width: 1099px)").matches;
  const aside = async (work: () => Promise<Answer>, words: string): Promise<Answer> => {
    const over = overVideo();
    if (over) setSection(null);
    const came = await work();
    if (over) { setAskSeed((a) => ({ words: came === "failed" ? words : "", n: (a?.n ?? 0) + 1 })); if (came !== "done") setSection("ask"); }
    return came;
  };
  // The video is what is changing: it stops, and is brought into view when the person is further down the page.
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asking) return;
    player.current?.pause();
    stageRef.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  // Once per request, not at each step of it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(asking)]);
  // A change made at one moment is played from just before it, so the person sees it.
  const playFrom = (sec: number) => { const p = player.current; if (!p) return; p.seekTo(Math.max(0, Math.round((sec - 1) * OUTPUT.fps))); p.play(); };
  const playedShown = useRef(0);
  useEffect(() => { if (!ask.shown || asking || ask.shown.n === playedShown.current) return; playedShown.current = ask.shown.n; playFrom(ask.shown.sec); }, [ask.shown, asking]);

  // Unsaved edits are mirrored to this browser (lib/studioClips/localDraft.ts) and the page warns before it
  // closes, so a reload or a closed tab never loses work; an export in progress warns too.
  // Once the cut is saved nothing is unsaved any more, so the copy goes (a save quicker than this effect used to leave it).
  const mirrored = useRef(false);
  useEffect(() => {
    if (fixture) return;
    if (dirty && edl) { mirrored.current = true; writeLocalDraft(buildId, edl, [...new Set([...designsShown.current, ...designsSeen(edl)])], askUndone.current ? undefined : unsavedAsk.current ?? undefined); }
    else if (mirrored.current) { mirrored.current = false; clearLocalDraft(buildId); }
  }, [dirty, edl, buildId, fixture]);
  const exporting = exp.phase !== "idle" && exp.phase !== "done" && exp.phase !== "error" && exp.phase !== "review";
  useEffect(() => {
    if (!dirty && !exporting && !asking) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, exporting, asking]);
  // A draft from an earlier visit may hold anything that visit did, so it is not taken for hand work alone.
  const takeLocalDraft = () => { if (localDraft) { designsShown.current = new Set(draftSeen.current); unsavedAsk.current = draftAsk.current; askBefore.current = edlRef.current; askMade.current = localDraft; askUndone.current = false; sociaWork(); commit(localDraft); setLocalDraft(null); } };
  // An export cut short by a reload (the tab closed mid-render) is made again as soon as the cut and its clips are back.
  const resumed = useRef(false);
  const exportRef = useRef<((resume?: { path: string }) => Promise<void>) | null>(null);
  useEffect(() => {
    if (fixture || resumed.current || !data || !edl || !tl || !data.canEdit || localDraft) return;
    const kept = readLocalExport(buildId);
    if (!kept) return;
    resumed.current = true;
    setQuality(kept.quality);
    void exportRef.current?.({ path: kept.path });
    // Once, when the cut has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, edl == null, tl == null, localDraft, fixture, buildId]);
  const dropLocalDraft = () => { clearLocalDraft(buildId); setLocalDraft(null); };

  // ------------------------------------------------------------- export ----
  // A render that still has a fault after the second try waits here for the person (Save it anyway, or back to the edit).
  const held = useRef<{ blob: Blob; path: string | null; report: RenderReport | null; cut: Edl } | null>(null);
  const [watched, setWatched] = useState<WatchState>(null);
  const reviewsRun = useRef(0);

  /** Upload the finished video and save the draft; in fixture mode, download it instead. */
  const saveRendered = async (blob: Blob, path: string | null, report: RenderReport | null) => {
    if (!edl || !tl) return;
    if (fixture || !path) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "socia-build.mp4"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      clearLocalExport(buildId);
      setExp({ phase: "done", progress: 1, message: `Rendered ${(blob.size / 1024 / 1024).toFixed(1)} MB (downloaded in fixture mode).`, postId: null, report });
      return;
    }
    setExp({ phase: "uploading", progress: 0, message: null, postId: null, report });
    const signal = abort.current?.signal;
    try {
      await uploadMedia(supabase, "scheduled-media", path, new File([blob], "video.mp4", { type: "video/mp4" }), (sent, total) => setExp((e) => (e.phase === "uploading" ? { ...e, progress: total ? sent / total : 0 } : e)), signal);
      setExp((e) => ({ ...e, phase: "saving", progress: 1 }));
      const d = await fetch(`/api/studio/builds/${buildId}/draft`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, durationSec: tl.durationSec, caption: edl.caption }), signal });
      const dj = await d.json().catch(() => null);
      if (!d.ok) throw new Error(dj?.error ?? "Couldn't save the draft.");
      clearLocalExport(buildId);
      setExp({ phase: "done", progress: 1, message: null, postId: dj.postId, report, url: URL.createObjectURL(blob) });
      setData((cur) => (cur ? { ...cur, build: { ...cur.build, renderPath: path, postId: dj.postId } } : cur));
    } catch (e) {
      // The render happened but nothing was saved: give the video build back.
      await giveBack(path);
      throw e;
    }
  };
  const giveBack = (path: string | null) => (path && !fixture ? fetch(`/api/studio/builds/${buildId}/export`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ path }) }).catch(() => null) : Promise.resolve(null));
  const failExport = (e: unknown) => {
    clearLocalExport(buildId);
    if ((e as Error)?.name === "AbortError") { setExp({ phase: "idle", progress: 0, message: null, postId: null }); return; }
    setExp({ phase: "error", progress: 0, message: renderErrorCopy(e), postId: null });
  };

  const [marksAsk, setMarksAsk] = useState(false);
  const marksRef = useRef<HTMLDivElement | null>(null);
  const marks = useMemo(() => artNeedingConfirmation(edl?.scenes), [edl?.scenes]);
  // Flags are drawn by this machine's font: where it can't (Windows), the video made here leaves them out.
  const [flagsOff, setFlagsOff] = useState(false);
  useEffect(() => { setFlagsOff(hasFlags(edl?.scenes) && !drawsFlags()); }, [edl?.scenes]);
  /** The person's choice on the waiting marks, saved with the cut so it isn't asked again. */
  const settle = (use: boolean) => {
    if (!edl) return;
    const next = { ...edl, scenes: settleMarks(edl.scenes ?? [], use) };
    commit(next);
    setMarksAsk(false);
    void save(next);
  };
  const exportVideo = async (resume?: { path: string }) => {
    if (!edl || !tl || !data) return;
    // Another company's mark is used only once the person has said yes to it (the card above the player).
    if (artNeedingConfirmation(edl.scenes).length) { setMarksAsk(true); requestAnimationFrame(() => marksRef.current?.focus()); return; }
    const ctrl = new AbortController(); abort.current = ctrl;
    held.current = null;
    // Each wait before the render says what it is (saving, links, the export's place, the sound).
    const step = (name: string) => setExp((e) => (e.phase === "checking" ? { ...e, step: name } : e));
    setExp({ phase: "checking", progress: 0, message: resume ? "An export was interrupted by a reload, so SOCIA is making the video again." : null, postId: null });
    let path: string | null = resume?.path ?? null;
    try {
      const { canRenderMediaOnWeb, renderMediaOnWeb } = await import("@remotion/web-renderer");
      const check = await canRenderMediaOnWeb({ width: edl.width, height: edl.height, container: "mp4" });
      if (!check.canRender) {
        const why = check.issues.filter((i) => i.severity === "error").map((i) => i.message).join(" ");
        setExp({ phase: "error", progress: 0, message: `This browser can't render video: ${why || "WebCodecs is unavailable."} Open SOCIA in Chrome or Edge on a computer to make the video; your edit is saved and opens there as it is.`, postId: null });
        return;
      }
      // Music the latest load didn't serve (the card shows why): the cut's links are loaded again first, as "Try again"
      // does, and the export is refused, before anything is saved or rendered, only if that load still doesn't serve
      // it (lib/studioClips/musicExport.ts). Served now, the export goes on with the fresh link and its beat.
      let renderMusicUrl = musicUrl;
      let renderBeat = beat;
      if (edl.soundtrack && !musicUrl) {
        // One reload, at most 10 seconds, and Cancel stops it; nothing is saved or asked for until it answers.
        setExp({ phase: "music", progress: 0, message: null, postId: null });
        const cancelled = () => { setExp({ phase: "idle", progress: 0, message: null, postId: null }); };
        if (ctrl.signal.aborted) { cancelled(); return; }
        const outcome = fixture ? "loaded" : await new Promise<"loaded" | "failed" | "timeout" | "cancelled">((resolve) => {
          const t = window.setTimeout(() => resolve("timeout"), MUSIC_RELOAD_MS);
          ctrl.signal.addEventListener("abort", () => { window.clearTimeout(t); resolve("cancelled"); }, { once: true });
          void refreshSources({ retryMusic: true }).then((ok) => { window.clearTimeout(t); resolve(ok ? "loaded" : "failed"); }, () => { window.clearTimeout(t); resolve("failed"); });
        });
        if (outcome === "cancelled" || ctrl.signal.aborted) { cancelled(); return; }
        const { block, url: freshUrl } = outcome === "loaded" ? musicAfterReload(edl, fixture ? data : lastLoad.current) : { block: MUSIC_EXPORT_BLOCK.cannot_verify, url: null };
        if (block) { setExp({ phase: "error", progress: 0, message: block, postId: null }); return; }
        // The music came back for this export: the cut is rendered as it is, never re-snapped to the beat while it renders.
        if (edl.soundtrack) snappedFor.current = `${edl.soundtrack.trackId}@${musicStart}`;
        setExp({ phase: "checking", progress: 0, message: null, postId: null });
        renderMusicUrl = freshUrl;
        step("Reading the music's beat");
        const measured = freshUrl ? await beatOfTrack(freshUrl).catch(() => null) : null;
        renderBeat = measured && edl.soundtrack ? beatFromStart({ ...measured, trackId: edl.soundtrack.trackId }, musicStart) : null;
        if (ctrl.signal.aborted) { cancelled(); return; }
      }
      // Every song on an audio layer needs its link: one more read, and the export stops rather than leave a song out.
      let layerUrls = trackUrls;
      const unlinked = mixTrackIds(edl.audioMix).filter((t) => !layerUrls[t.trackId]);
      if (unlinked.length && !fixture) {
        step("Loading the songs on the audio layers");
        layerUrls = { ...(await trackLinks(unlinked.map((t) => t.trackId))), ...layerUrls };
        const still = mixTrackIds(edl.audioMix).filter((t) => !layerUrls[t.trackId]);
        if (still.length) { setExp({ phase: "error", progress: 0, message: `${still.length === 1 ? "A song" : `${still.length} songs`} on the audio layers couldn't be loaded, so the video wasn't made without ${still.length === 1 ? "it" : "them"}. Make the video again in a moment, or remove ${still.length === 1 ? "it" : "them"} in the Audio section.`, postId: null }); return; }
        setTrackUrls((u) => ({ ...layerUrls, ...u }));
      }
      // What renders is the cut as saved: the server re-snaps cuts to words and pauses, so the file, the
      // saved edit and the preview after a reload are one and the same.
      // Flags this browser can't draw are left out of the video (the notice above says so), never shown as two letters.
      let toRender: Edl = flagsOff ? { ...edl, scenes: withoutFlags(edl.scenes ?? []) } : edl;
      if (dirty && !fixture) {
        step("Saving your edit");
        const saved = await save();
        if (!saved) { setExp({ phase: "error", progress: 0, message: "The edit couldn't be saved, so the video wasn't made. Save it first, then try again.", postId: null }); return; }
        toRender = flagsOff ? { ...saved, scenes: withoutFlags(saved.scenes ?? []) } : saved;
      }
      // Links signed over 50 minutes ago are signed again first (they last an hour).
      if (!fixture && Date.now() - signedAt.current > SOURCE_REFRESH_MS) step("Refreshing the clips' links");
      if (!fixture && Date.now() - signedAt.current > SOURCE_REFRESH_MS && !(await refreshSources())) { setExp({ phase: "error", progress: 0, message: "Couldn't refresh the clips' links. Check your connection and try again.", postId: null }); return; }
      if (!fixture && !path) {
        step("Starting the export");
        const res = await fetch(`/api/studio/builds/${buildId}/export`, { method: "POST" }).catch(() => null);
        const j = res ? await res.json().catch(() => null) : null;
        if (!res?.ok) { if (isPlanError(j)) setPlanError(j); setExp({ phase: "error", progress: 0, message: isPlanError(j) ? null : (j?.error ?? "Couldn't start the export: SOCIA couldn't be reached."), postId: null }); return; }
        path = j.path as string;
      }
      // The export in flight is remembered in this browser (lib/studioClips/localDraft.ts): a reload makes it again on the same reserved path.
      if (!fixture && path) writeLocalExport(buildId, { path, quality });
      const renderTl = timeline(toRender);
      // The export waits for the cleaned sound, so the video sounds like the preview.
      if (cleanOn) step("Cleaning the sound");
      const cleaned = cleanOn ? { ...cleanAudio, ...(await cleanFor()) } : {};
      const props = exportProps({ edl: toRender, sources, musicUrl: renderMusicUrl, voiceUrls, cleanAudio: cleaned, watermarkUrl, beat: renderBeat });
      const withTracks = { ...props, trackUrls: layerUrls };
      const render = async (message: string | null) => {
        setExp({ phase: "rendering", progress: 0, message, postId: null });
        const { getBlob } = await renderMediaOnWeb({
          composition: { id: "socia-clip-build", component: ClipComposition, durationInFrames: renderTl.durationFrames, fps: OUTPUT.fps, width: toRender.width, height: toRender.height, defaultProps: withTracks, calculateMetadata: null },
          inputProps: withTracks,
          container: "mp4",
          videoBitrate: exportBitrate(quality, edl.width, edl.height, tl.durationSec),
          pageResponsiveness: "medium",
          signal: ctrl.signal,
          licenseKey: remotionLicenseKey(),
          onProgress: ({ progress }) => setExp((e) => (e.phase === "rendering" ? { ...e, progress } : e)),
        });
        // The sound levelled to Reels loudness (lib/studioClips/loudness.ts).
        setExp({ phase: "rendering", progress: 1, message: "Levelling the sound", postId: null });
        return levelLoudness(await getBlob(), ctrl.signal);
      };
      // SOCIA watches the file it made (lib/studioClips/renderCheck.ts); a render fault gets one more try.
      const expect = { sound: Boolean(renderMusicUrl) || anySpeech || voiceOn, music: Boolean(renderMusicUrl) };
      const inspect = async (b: Blob, message: string | null) => {
        setExp({ phase: "inspecting", progress: 1, message, postId: null });
        return inspectRender(b, toRender, expect, ctrl.signal);
      };
      // The browser can drop its graphics context mid-render: one more try before the person is told (lib/studioClips/renderErrors.ts).
      const firstTry = async () => {
        try { return await render(null); } catch (e) {
          if (!isGraphicsLost(e) || ctrl.signal.aborted) throw e;
          await new Promise((r) => setTimeout(r, 1200));
          return render("The browser's graphics hiccuped, so SOCIA is making it once more.");
        }
      };
      let blob = await firstTry();
      let report = await inspect(blob, null);
      if (renderFaults(report).length) {
        const again = `The first try had a problem (${renderFaults(report)[0].detail.replace(/\.$/, "")}), so SOCIA is making it once more.`;
        blob = await render(again);
        report = await inspect(blob, again);
      }
      if (renderFaults(report).length) {
        held.current = { blob, path, report, cut: toRender };
        setExp({ phase: "review", progress: 1, message: null, postId: null, report });
        return;
      }
      await saveRendered(blob, path, report);
      void reviewExport(blob, toRender, report);
    } catch (e) {
      if (path && (e as Error)?.name === "AbortError") await giveBack(path);
      failExport(e);
    }
  };
  exportRef.current = exportVideo;
  // The review of the exported video (lib/studioClips/renderedReviewPlan.ts): frames taken from the file just made and
  // the sound the render check measured, judged once per export and at most twice an editor session. Only on when the
  // server says so (STUDIO_RENDERED_REVIEW=1); it changes nothing, and each fix goes to Tell SOCIA when the person sends it.
  const reviewExport = async (blob: Blob, cut: Edl, report: RenderReport | null) => {
    // Notes about an earlier export never stay up as if they were about this one.
    setWatched(null);
    if (!data?.renderedReview || reviewsRun.current >= MAX_REVIEWS_PER_SESSION) return;
    setWatched({ state: "working" });
    const frames = await sampleRender(blob, framePlan(cut));
    if (!frames.length) { setWatched(null); return; }
    // Counted once frames were really taken: a video the browser couldn't read uses up no review.
    reviewsRun.current++;
    const res = await fetch(`/api/studio/builds/${buildId}/rendered-review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ edl: cut, frames, sound: report?.sound ?? null }) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { setWatched({ state: "error", message: j?.error ?? "SOCIA couldn't review the video this time." }); return; }
    if (j?.off || !j?.looked?.frames) { setWatched(null); return; }
    setWatched({ state: "done", review: j as RenderedReview });
  };
  const saveAnyway = async () => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    try { await saveRendered(h.blob, h.path, h.report); void reviewExport(h.blob, h.cut, h.report); } catch (e) { failExport(e); }
  };
  const backToEdit = async () => {
    const h = held.current;
    held.current = null;
    clearLocalExport(buildId);
    await giveBack(h?.path ?? null);
    setExp({ phase: "idle", progress: 0, message: null, postId: null });
  };

  // ------------------------------------------------------ timeline edits ----
  // What's selected on the timeline (Delete removes it). Trims are applied live
  // from the cut as it was when the drag began, as one undo step.
  const [sel, setSel] = useState<TimelineSelection>(null);
  // Words a Creative Review tip puts in Tell SOCIA; the count remounts the box so the same words can be asked again.
  const [askSeed, setAskSeed] = useState<{ words: string; n: number } | null>(null);
  const reviewClips = useMemo(() => Object.values(sources).map((x) => ({ id: x.clipId, position: x.position, durationSec: x.durationSec, words: x.words })), [sources]);
  // The playhead in output seconds (from the timeline, ten times a second): the Cut tab follows it when nothing is selected.
  const [playSec, setPlaySec] = useState(0);
  // Ten reads a second from the timeline, but the state (and so this whole tree) changes only when the
  // playhead enters another cut.
  const playCut = useRef(-1);
  const onPlayTime = useCallback((sec: number) => {
    const segs = tlRef.current?.segments ?? [];
    let i = segs.findIndex((x) => sec >= x.startSec && sec < x.startSec + x.durationFrames / OUTPUT.fps);
    if (i < 0) i = segs.length - 1;
    // A transition: the tree is drawn again between frames instead of blocking one, so entering a cut doesn't hitch the picture.
    if (i !== playCut.current) { playCut.current = i; startTransition(() => setPlaySec(sec)); }
  }, []);
  // The Audio section of the timeline (lib/studioClips/audioLanes.ts) and its drags: one undo step per drag (beginLive).
  const audioLaneList = useMemo(() => (edl && tracks ? audioLanes(edl, tracks.video.map((v) => ({ start: v.start, end: v.end })), tracks.duration) : []), [edl, tracks]);
  const audioLive = (id: string, mode: "move" | "start" | "end", t: number) => {
    setEdl((cur) => { if (!cur?.audioMix) return cur; const d = tracks?.duration ?? 0; return { ...cur, audioMix: mode === "move" ? moveClip(cur.audioMix, id, t, d) : trimClip(cur.audioMix, id, mode, t, d) }; });
    setDirty(true);
  };
  const select = (next: TimelineSelection) => { setSel(next); if (next?.kind === "text" || next?.kind === "caption") setPanel("words"); else if (next?.kind === "cut" || next?.kind === "broll") setPanel("cut"); };
  // ---- captions styled one at a time (lib/studioClips/captionMotion.ts) ----
  const selCaption = useMemo(() => (sel?.kind === "caption" ? tracks?.captions.find((c) => c.key === sel.key) ?? null : null), [sel, tracks]);
  const selOverride = sel?.kind === "caption" ? edl?.captionOverrides?.[sel.key] : undefined;
  const overridesWithPreset = useMemo(() => Object.values(edl?.captionOverrides ?? {}).filter((o) => o.preset).length, [edl?.captionOverrides]);
  /** One caption's changes merged in (an undefined field clears it); an empty record is dropped. */
  const setCaptionOverride = (key: string, patch: Partial<CaptionOverride> | null) => {
    if (!edl) return;
    const all = { ...(edl.captionOverrides ?? {}) };
    const merged: Record<string, unknown> = patch === null ? {} : { ...all[key], ...patch };
    for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
    if (Object.keys(merged).length) all[key] = merged as CaptionOverride; else delete all[key];
    const { captionOverrides: _o, ...rest } = edl; void _o;
    commit(Object.keys(all).length ? { ...rest, captionOverrides: all } : rest);
  };
  /** A caption style on every caption, in one undo step: the track's style changes and the styles single captions carried go. */
  const applyTrackPreset = (id: CaptionStyleId) => {
    if (!edl) return;
    hand(KIND.caption_style);
    const next = withCaptionStyle(st, id);
    const all = Object.fromEntries(Object.entries(edl.captionOverrides ?? {}).flatMap(([k, o]) => { const { preset: _p, ...keep } = o; void _p; return Object.keys(keep).length ? [[k, keep]] : []; }));
    const { captionOverrides: _o, ...rest } = edl; void _o;
    const base: Edl = Object.keys(all).length ? { ...rest, captionOverrides: all } : rest;
    // Only the captions change: their own face and edge come with the style, the lines keep theirs.
    if (!base.theme) commit({ ...base, style: { ...st, captions: next.captions } });
    else commit(setThemeOverride(base, { typography: { captionFont: next.captions.font, captionTextBox: next.captions.textBox, captionPreset: id, captionPosition: next.captions.position, ...captionSizeOverride(theme, next.captions.size, next.captions.size === "s" ? 0.85 : next.captions.size === "l" ? 1.2 : 1), pill: next.captions.box, transform: next.captions.uppercase ? "upper" : "none", highlight: next.captions.highlight, captionAnimation: captionStyle(id).animation } }, applyCtx));
    setStyleNote(`${captionStyle(id).label} captions: ${captionStyle(id).hint}`);
  };
  /** Play the picked caption in the preview (or the captions from the first one). */
  const replayCaption = () => {
    const p = player.current;
    const c = selCaption ?? tracks?.captions[0];
    if (!p || !c) return;
    p.seekTo(Math.max(0, Math.round(c.start * OUTPUT.fps) - 2));
    p.play();
  };
  /** The join every cut has now, when they agree; null otherwise. */
  const everyJoin = useMemo((): TransitionKind | null => { if (!edl || edl.segments.length < 2) return null; const k = edl.segments[1].transition ?? "cut"; return edl.segments.slice(1).every((x) => (x.transition ?? "cut") === k) ? k : null; }, [edl]);
  // Placing a callout's point: a click on the preview sets where the leader line starts.
  const [placing, setPlacing] = useState(false);
  useEffect(() => { if (sel?.kind !== "caption") setPlacing(false); }, [sel]);
  const brollLive = (i: number, at: number) => { setEdl((cur) => (cur?.broll ? { ...cur, broll: cur.broll.map((b, k) => (k === i ? { ...b, at: r2(at) } : b)) } : cur)); setDirty(true); };
  const removeBroll = (i: number) => { if (!edl?.broll) return; const broll = edl.broll.filter((_, k) => k !== i); const { broll: _b, ...rest } = edl; void _b; commit(broll.length ? { ...rest, broll } : rest); };
  const trimBase = useRef<Edl | null>(null);
  const cutStart = () => { trimBase.current = edl; beginLive(); };
  const cutTrimLive = (i: number, edge: "in" | "out", delta: number) => {
    const base = trimBase.current;
    const s = base?.segments[i];
    if (!base || !s) return;
    const next = trimCut(s, edge, delta, sources[s.clipId]?.durationSec ?? s.out);
    hand(...SHAPE);
    setEdl({ ...base, segments: base.segments.map((x, k) => (k === i ? { ...x, ...next } : x)) });
    setDirty(true);
  };
  const cutMove = (from: number, to: number) => { if (!edl) return; hand(...SHAPE); commit({ ...edl, segments: reorder(edl.segments, from, to) }); setSel({ kind: "cut", index: to }); };
  const deleteSelected = () => {
    if (!edl || !sel) return;
    if (sel.kind === "audio") {
      if (edl.audioMix) commit({ ...edl, audioMix: tidyMix(removeClip(edl.audioMix, sel.id)) });
      return setSel(null);
    }
    if (sel.kind === "cut") {
      if (!edl.segments[sel.index]) return setSel(null);
      if (edl.segments.length <= 1) return setHereNote("A video needs at least one cut.");
      setHereNote(null); remove(sel.index);
    } else if (sel.kind === "broll") {
      if (!edl.broll?.[sel.index]) return setSel(null);
      removeBroll(sel.index);
    } else if (sel.kind === "caption") {
      // Captions are the words said: a caption goes when captions are switched off, not one at a time.
      if (edl.captionOverrides?.[sel.key]) setCaptionOverride(sel.key, null);
      return setHereNote("Captions come from the words said. Switch captions off in Words to remove them; this caption's own style was cleared.");
    } else {
      if (!edl.text[sel.index]) return setSel(null);
      removeText(sel.index);
    }
    setSel(null);
  };
  const step = (frames: number) => {
    const p = player.current;
    if (!p || !tl) return;
    p.pause();
    p.seekTo(Math.min(Math.max(0, p.getCurrentFrame() + frames), tl.durationFrames - 1));
  };

  // Keyboard shortcuts, as in a video editor. The handlers change every
  // render; the listener reads the latest through a ref.
  const keys = useRef({ edit: false, undo, redo, split: splitHere, del: deleteSelected, step, save: () => {} });
  keys.current = { edit: Boolean(data?.canEdit) && !regen && !saving && !asking && !(exp.phase !== "idle" && exp.phase !== "done" && exp.phase !== "error"), undo, redo, split: splitHere, del: deleteSelected, step, save: () => { if (dirtyRef.current) void save(); } };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setSection(null); return; }
      if (!editorKey(e.target, e.key)) return;
      const k = keys.current;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (e.key === " " && !mod) { e.preventDefault(); player.current?.toggle(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); k.step((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? OUTPUT.fps : 1)); }
      else if (!k.edit) return;
      else if (mod && key === "z") { e.preventDefault(); if (e.shiftKey) k.redo(); else k.undo(); }
      else if (mod && key === "y") { e.preventDefault(); k.redo(); }
      else if (mod && key === "s") { e.preventDefault(); k.save(); }
      else if (!mod && !e.altKey && key === "s") { e.preventDefault(); k.split(); }
      else if (!mod && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); k.del(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The cut's clips are fetched ahead so the preview plays from memory (lib/studioClips/preload.ts): each shot used
  // to start cold from storage and the player froze at the cut waiting for it. A clip is switched to its in-memory
  // copy only while the player is paused (a source that changes under a waiting player never recovers); the export
  // keeps reading the originals.
  const preloadUrls = useMemo(() => (edl ? preloadOrder(edl, sources) : []), [edl, sources]);
  const fetched = usePreloadMedia(preloadUrls, () => Boolean(player.current?.isPlaying()));
  const [inMemory, setInMemory] = useState<Record<string, string>>({});
  useEffect(() => {
    const p = player.current;
    if (!p || !p.isPlaying()) { setInMemory(fetched); return; }
    const adopt = () => setInMemory(fetched);
    p.addEventListener("pause", adopt);
    p.addEventListener("ended", adopt);
    return () => { p.removeEventListener("pause", adopt); p.removeEventListener("ended", adopt); };
  }, [fetched]);
  const previewSources = useMemo(() => {
    let swapped = false;
    const out: Record<string, BuildSource> = {};
    for (const [id, src] of Object.entries(sources)) {
      // Only a copy that is still held (a clip taken out of the cut gives its copy up).
      const copy = inMemory[src.url];
      if (copy && fetched[src.url] === copy) { out[id] = { ...src, url: copy }; swapped = true; } else out[id] = src;
    }
    return swapped ? out : sources;
  }, [sources, inMemory, fetched]);

  // The watermark slot: SOCIA's own mark on SOCIA's theme; any other brand's mark would have to be the account's own (not stored yet), so the slot stays empty.
  const watermarkUrl = edl?.theme?.id === "socia-brand" ? "/brand/socia-mark.png" : null;
  // The preview's props come from the same builder as the export's (lib/studioClips/renderProps.ts): the parity test keeps them one.
  // Hooks run before the loading guard below: with no cut yet (a build still loading from the server) there are no props.
  // The audio layers' playlist links reach the composition through TrackUrlsCtx around the Player, not its props.
  const playerProps = useMemo(() => (edl ? previewProps({ edl, sources: previewSources, musicUrl, voiceUrls, cleanAudio, watermarkUrl, beat, finishOn: compare === "after", guide }) : null), [edl, previewSources, compare, musicUrl, voiceUrls, cleanAudio, guide, watermarkUrl, beat]);

  // SOCIA's automatic check of a video it made (lib/studioClips/autoQc.ts), once, as the editor first opens it and
  // before anything is changed: frames drawn from the composition itself (no export), one review on the server, safe
  // corrections made there and saved as SOCIA's step, the rest held for the person. If the person starts editing while
  // it runs, nothing it found is applied here: their cut stays theirs.
  // SOCIA's designed moments (lib/motionSpec, only with STUDIO_MOTION_SPEC=1): before the automatic check, once, as the
  // editor first opens a video SOCIA made. The server designs and stores them; the editor draws each moment's key
  // frames from the composition for the one review, and takes each result as SOCIA's step (undoable) only if nothing
  // changed meanwhile. The check below waits for it, so it sees the finished video.
  const motionRan = useRef(false);
  const motionSteps = useRef(0);
  const [motionDone, setMotionDone] = useState(false);
  useEffect(() => {
    if (!data?.motionDesign || motionRan.current || !edl || !playerProps || past.length || dirty) return;
    motionRan.current = true;
    const step = async (body: object) => {
      const res = await fetch(`/api/studio/builds/${buildId}/motion`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
      const j = res?.ok ? ((await res.json().catch(() => null)) as { edl?: Edl } | null) : null;
      return j?.edl ?? null;
    };
    // The saved copy comes back (the server's own, its ids renumbered as every save does): the next step starts from
    // what is stored, so the review's frames, and the automatic check after it, match the stored cut.
    const take = async (sent: Edl, next: Edl | null): Promise<Edl | null> => {
      const cur = edlRef.current;
      // Taken only while nothing the designs rest on has changed here: the voice or music SOCIA added meanwhile is
      // kept (only the scenes are taken), an edit of the person's is never overwritten.
      if (!next || !cur || ask.askingRef.current || dirtyRef.current || designBasis(cur) !== designBasis(sent)) return null;
      // Already the cut here (a reload after the design): nothing to take, go on from it.
      if (JSON.stringify(cur.scenes ?? []) === JSON.stringify(next.scenes ?? [])) return cur;
      const merged = { ...cur, scenes: next.scenes };
      commit(merged); motionSteps.current++;
      const saved = await save(merged, { own: false });
      return saved && edlRef.current === saved ? saved : null;
    };
    void (async () => {
      try {
        const sent = edl;
        const designed = await take(sent, await step({ step: "design" }));
        if (!designed) return;
        const picks = reviewPicks((designed.scenes ?? []).filter((sc) => sc.motion && !sc.motion.reviewed));
        const frames = picks.length ? await sampleComposition(designed, { ...exportProps({ edl: designed, sources, musicUrl, voiceUrls, cleanAudio, watermarkUrl, beat }), trackUrls }, picks).catch(() => []) : [];
        if (frames.length) await take(designed, await step({ step: "review", frames }));
      } finally { setMotionDone(true); }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.motionDesign, edl, playerProps, past.length, dirty]);

  const qcRan = useRef(false);
  useEffect(() => {
    if (!data?.autoQc || qcRan.current || !edl || !playerProps || past.length > motionSteps.current || dirty || (data.motionDesign && !motionDone)) return;
    qcRan.current = true;
    const sent = edl;
    void (async () => {
      setWatched({ state: "working", auto: true });
      // The export's own settings (the frame renderer draws only what the export can), on the cut as it was loaded.
      const frames = await sampleComposition(sent, { ...exportProps({ edl: sent, sources, musicUrl, voiceUrls, cleanAudio, watermarkUrl, beat }), trackUrls }, framePlan(sent)).catch(() => []);
      if (!frames.length) { setWatched(null); return; }
      const res = await fetch(`/api/studio/builds/${buildId}/rendered-review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ edl: sent, frames, mode: "auto" }) }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!res?.ok || !j || j.off) { setWatched(j?.error ? { state: "error", message: j.error } : null); return; }
      // The corrected cut is taken only if nothing changed while SOCIA looked (the person, the automatic voiceover or
      // look): then it is one step the person can undo, saved through the editor's own save as SOCIA's work.
      const untouched = edlRef.current === sent && !ask.askingRef.current;
      if (j.edl && untouched) { commit(j.edl as Edl); void save(j.edl as Edl, { own: false }); }
      if (!j.looked?.frames && !j.qc?.safe?.length) { setWatched(null); return; }
      setWatched({ state: "done", review: { looked: j.looked, notes: j.notes ?? [] }, qc: { ...(j.qc ?? {}), ...(j.edl && !untouched ? { notApplied: true } : {}) } });
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.autoQc, edl, playerProps, past.length, dirty, motionDone]);

  // -------------------------------------------------------------- render ----
  if (planError) return <div className="cbb"><button type="button" className="cb-back" onClick={onBack}><ChevronLeft size={14} /> Back</button><div className="ov-card st-error"><span className="st-error-ico"><AlertTriangle size={16} /></span><div><PlanNotice error={planError} compact /></div></div></div>;
  if (loadErr) return <div className="cbb"><button type="button" className="cb-back" onClick={onBack}><ChevronLeft size={14} /> Back</button><div className="ov-card st-error"><span className="st-error-ico"><AlertTriangle size={16} /></span><div><b>Couldn&apos;t open the video editor</b><p>{loadErr}</p><button type="button" className="ov-btn ghost small" onClick={() => setLoadTry((n) => n + 1)}><RefreshCw size={12} /> Try again</button></div></div></div>;
  if (!data || !edl || !tl) return <div className="cbb"><div className="ov-card st-progress"><ul><li className="on"><i />Loading the cut and your clips</li></ul></div></div>;

  const busy = Boolean(regen) || Boolean(asking) || saving || (exp.phase !== "idle" && exp.phase !== "done" && exp.phase !== "error");
  const build = data.build;
  // "Remember this": one offer, drawn in the open tool panel or under the head (rememberSlot), read out by RememberLive.
  const rememberOffer = shownOffer(rememberState, Boolean(data.remember?.on));
  const rememberWait = rememberOffer ? rememberHeld(rememberOffer, { saving, current: edl }) : null;

  return (
    <div className="cbb">
      <div className="cbb-head">
        <button type="button" className="cb-back" onClick={onBack}><ChevronLeft size={14} /> {data.manual ? "Back to your clips" : "Back"}</button>
        <div className="cbb-head-actions">
          {data.canEdit && <button type="button" className={`ov-btn ${dirty ? "primary" : "ghost"} small sd-save`} disabled={!dirty || busy} title="Save (Ctrl+S or Cmd+S)" onClick={() => void save()}>{saving ? <Loader2 size={13} className="spin" /> : dirty ? <Save size={13} /> : <Check size={13} />} {saving ? "Saving" : dirty ? "Save" : "Saved"}</button>}
          {build.renderUrl && exp.phase === "idle" && <button type="button" className="ov-btn ghost small" disabled={downloading} title="Save the last video made from this cut to your device" onClick={() => void downloadRender(build.renderUrl!)}>{downloading ? <Loader2 size={13} className="spin" /> : <Download size={13} />} Download video</button>}
          {data.canEdit && (exp.phase === "idle" || exp.phase === "error" || exp.phase === "done") && (
            <button type="button" className="ov-btn primary" disabled={busy || missing > 0 || lookState?.state === "working"} onClick={() => void exportVideo()}><Clapperboard size={14} /> {build.renderPath ? "Make it again" : "Make this video"}</button>
          )}
        </div>
      </div>
      {data.canEdit && marks.length > 0 && (
        <div ref={marksRef} tabIndex={-1} className={`cbb-err sd-draft${marksAsk ? " is-asked" : ""}`} role={marksAsk ? "alert" : "status"}>
          <Info size={13} aria-hidden /> {marksAsk ? "Choose first, then the video is made. " : ""}This video shows {marks.length === 1 ? "another company's logo" : "other companies' logos"}: {marks.join(", ")}. {marks.length === 1 ? "It" : "They"} may only name that company, never stand for your own brand.{" "}
          <button type="button" className="sd-check-go" onClick={() => settle(true)}>Use {marks.length === 1 ? "it" : "them"}</button>{" "}
          <button type="button" className="sd-check-go" onClick={() => settle(false)}>Take {marks.length === 1 ? "it" : "them"} out</button>
        </div>
      )}
      {data.canEdit && flagsOff && <p className="cbb-err sd-draft" role="status"><Info size={13} aria-hidden /> This browser can&apos;t draw country flags, so the video made here leaves them out. Making it on a Mac keeps them.</p>}
      {saveErr && <p className="cbb-err" role="alert"><AlertTriangle size={13} aria-hidden /> {saveErr} <button type="button" className="sd-check-go" onClick={() => void save()}>Save again</button></p>}
      <RememberLive gate={data.remember} offer={rememberOffer} ctl={rememberCtl} />
      {rememberSlot(Boolean(section)) === "page" && <RememberPrompt gate={data.remember} offer={rememberOffer} ctl={rememberCtl} held={rememberWait} />}
      {localDraft && (
        <p className="cbb-err sd-draft" role="status"><Info size={13} aria-hidden /> An edit of this video was left unsaved in this browser. <button type="button" className="sd-check-go" onClick={takeLocalDraft}>Bring it back</button> <button type="button" className="sd-check-go" onClick={dropLocalDraft}>Discard it</button></p>
      )}

      <div className="sd-main">
      <div className="sd-stage">
        <div className="sd-stage-player">
          <div className="ov-card cbb-player-card">
            <div ref={stageRef} className={"cbb-player"} style={placing || asking || regen ? { position: "relative" } : undefined} aria-busy={Boolean(asking || regen)}>
              {placing && sel?.kind === "caption" && (
                <button
                  type="button"
                  className="cbb-capmo-place"
                  aria-label="Click where the leader line should start"
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setCaptionOverride(sel.key, { anchor: { x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000 } }); setPlacing(false); }}
                >
                  <span>Click the product to place the point</span>
                </button>
              )}
              <TrackUrlsCtx.Provider value={trackUrls}>
              <Player
                ref={player}
                component={ClipComposition}
                inputProps={playerProps!}
                durationInFrames={tl.durationFrames}
                fps={OUTPUT.fps}
                compositionWidth={edl.width}
                compositionHeight={edl.height}
                controls
                acknowledgeRemotionLicense
                style={{ width: "100%", aspectRatio: `${edl.width} / ${edl.height}` }}
              />
              </TrackUrlsCtx.Provider>
              {(asking || regen) && (
                <div className="sd-remaking" role="status">
                  <Loader2 size={22} className="spin" aria-hidden />
                  <b>Remaking your video</b>
                  <span>{ASKING_LINE[asking?.stage ?? "cut"]}</span>
                </div>
              )}
            </div>
            {/* Always here, so a screen reader hears the answer; seen where the panel with the history has stepped aside. */}
            <p className={`sd-ask-result${section === "ask" ? " is-heard" : ""}`} role="status">{!asking && ask.result && <><b>{ASK_STATE[ask.result.state]}.</b>{ask.result.line ? ` ${ask.result.line.charAt(0).toUpperCase()}${ask.result.line.slice(1).replace(/[.]$/, "")}.` : ""}</>}</p>
          </div>
          <div className="sd-stage-side">
            <div className="ov-card cbb-player-notes"><div className="cbb-player-meta">
              <b>{title}</b>
              <span>{tl.durationSec.toFixed(1)}s, {edl.segments.length} cut{edl.segments.length === 1 ? "" : "s"}, {edl.width}×{edl.height}</span>
              {isEditStyle(edl.editStyle) && <small className="sd-pace-line">Edited as {EDIT_STYLES[edl.editStyle].label.toLowerCase()}. That style goes for: {EDIT_STYLES[edl.editStyle].summary.charAt(0).toLowerCase()}{EDIT_STYLES[edl.editStyle].summary.slice(1)}</small>}
              {pace && pace.parts.length > 0 && (
                <div className="sd-ring-row sd-pace">
                  <Ring share={pace.score / 100} size={56} stroke={6} tone={pace.score >= 80 ? "good" : pace.score >= 60 ? "ok" : "low"} label={`Pacing ${pace.score} of 100: ${pace.line}`}><b>{pace.score}</b></Ring>
                  <div>
                    <small className="sd-pace-line">{pace.line}</small>
                    <Details label="How this is scored">
                      <ul className="sd-parts">
                        {pace.parts.map((p) => <li key={p.id} className={p.ok ? "" : "is-off"}><b>{p.label}</b><span>{p.detail}</span></li>)}
                      </ul>
                      <p className="ov-source">The share of these rules the cut meets{isEditStyle(edl.editStyle) ? ` for ${EDIT_STYLES[edl.editStyle].label.toLowerCase()}` : ""}: start on the action, {rules.averageCutSec[0]} to {rules.averageCutSec[1]} s cuts on average, no cut over {rules.silentMaxSec} s without speech ({rules.speechMaxSec} s with) and the shot after the opening at most {rules.followMaxSec} s, {rules.endingMinSec} s to land the ending, each line up long enough to read{beat ? ", and cuts on the track's beat" : ""}. While the check below finds something, the score stays at {MAX_WITH_FINDINGS} or under.</p>
                    </Details>
                  </div>
                </div>
              )}
              {check && (
                <div className="sd-check">
                  {check.findings.length ? (
                    <>
                      <small className="sd-check-line is-off"><AlertTriangle size={12} aria-hidden /> {check.line}</small>
                      <ul className="sd-parts">
                        {check.findings.map((f, i) => {
                          const shot = f.segmentId ? tl.segments.find((s) => s.id === f.segmentId) : null;
                          return (
                            <li key={`${f.id}-${i}`} className="is-off">
                              <b>{CHECK_LABEL[f.id]}</b>
                              <span>{f.detail}{shot && <> <button type="button" className="sd-check-go" onClick={() => { const p = player.current; if (p) { p.pause(); p.seekTo(shot.startFrame + 1); } }}>Show me</button></>}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  ) : <small className="sd-check-line"><Check size={12} aria-hidden /> {check.line}</small>}
                </div>
              )}
              {edl.finish && (
                <div className="cal2-seg cbf-compare" role="radiogroup" aria-label="Compare corrections">
                  <button type="button" role="radio" aria-checked={compare === "before"} className={compare === "before" ? "on" : ""} onClick={() => setCompare("before")}>Before</button>
                  <button type="button" role="radio" aria-checked={compare === "after"} className={compare === "after" ? "on" : ""} onClick={() => setCompare("after")}>After</button>
                </div>
              )}
              {guideAvailable && <label className="cbb-guide"><input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} /> Show the text safe zone</label>}
              {missing > 0 && <span className="cb-stale"><AlertTriangle size={12} /> {missing} cut{missing === 1 ? "" : "s"} point{missing === 1 ? "s" : ""} at footage that expired. Replace or remove {missing === 1 ? "it" : "them"}.</span>}
            </div></div>

          <div className="ov-card cbb-export">
            <h3><Clapperboard size={14} /> Make the video</h3>
            {exp.phase === "idle" || exp.phase === "error" ? (
              <>
                <p>Rendered on this computer at {edl.width}×{edl.height}, then saved as a <b>draft</b> in your Calendar. You schedule or publish it from Create Post.{data.manual ? " Nothing is counted against your plan." : ""} Works best in Chrome or Edge on a computer.</p>
                {exp.message && <p className="cbb-err"><AlertTriangle size={12} /> {exp.message}</p>}
                <label className="cbb-quality">Quality
                  <select value={quality} onChange={(e) => setQuality(e.target.value as "high" | "medium")} disabled={busy}>
                    <option value="high">High (larger file)</option>
                    <option value="medium">Standard (smaller, faster to upload)</option>
                  </select>
                </label>
                {lookState?.state === "working" && <small className="ov-source"><Loader2 size={11} className="spin" /> Measuring the colour of clip {Math.min(lookState.done + 1, lookState.total)} of {lookState.total} first.</small>}
                {lookState?.state === "done" && lookState.corrected > 0 && <small className="ov-source">SOCIA corrected the colour of {lookState.corrected} clip{lookState.corrected === 1 ? "" : "s"}. Change it or switch it off in Look &amp; sound.</small>}
                {build.postId && <Link className="ov-btn ghost small" href={`/create?post=${build.postId}`}>Open the saved draft <ArrowRight size={12} /></Link>}
              </>
            ) : exp.phase === "review" ? (
              <>
                <p className="cbb-err" role="alert"><AlertTriangle size={12} aria-hidden /> SOCIA made this video twice and found the same problem both times, so it hasn&apos;t been saved yet.</p>
                <ul className="sd-parts sd-render-found">
                  {renderFaults(exp.report ?? null).map((f, i) => <li key={`${f.id}-${i}`} className="is-off"><span>{f.detail}</span></li>)}
                </ul>
                <p className="ov-source">Play that moment in the preview. A clip that won&apos;t load in this browser, or one that expired, is the usual cause.</p>
                <div className="sd-render-actions">
                  <button type="button" className="ov-btn ghost small" onClick={() => void backToEdit()}>Back to the edit</button>
                  <button type="button" className="ov-btn primary small" onClick={() => void saveAnyway()}>Save it anyway</button>
                </div>
              </>
            ) : exp.phase === "done" ? (
              <>
                <Finished message={exp.message ?? "Rendered and saved as a draft in your Calendar."} />
                {exp.report && (
                  <div className="sd-check">
                    <small className={`sd-check-line${exp.report.findings.length ? " is-off" : ""}`}>{exp.report.findings.length ? <AlertTriangle size={12} aria-hidden /> : <Check size={12} aria-hidden />} {exp.report.line}</small>
                    {exp.report.findings.length > 0 && <ul className="sd-parts">{exp.report.findings.map((f, i) => <li key={`${f.id}-${i}`} className="is-off"><span>{f.detail}</span></li>)}</ul>}
                  </div>
                )}
                <div className="sd-done-actions">
                  {exp.url && <a className="ov-btn primary small" href={exp.url} download={`socia-${buildId.slice(0, 8)}.mp4`}><Download size={12} /> Download video</a>}
                  {exp.postId && <Link className={`ov-btn ${exp.url ? "ghost" : "primary"} small`} href={`/create?post=${exp.postId}`}>Review in Create Post <ArrowRight size={12} /></Link>}
                  <button type="button" className="ov-btn ghost small" onClick={() => setExp({ phase: "idle", progress: 0, message: null, postId: null })}>Make another version</button>
                </div>
              </>
            ) : (
              <>
                <ul className="st-progress">
                  <li className={exp.phase === "checking" && !exp.step ? "on" : "done"}><i />Checking this browser can render</li>
                  {exp.phase === "checking" && exp.step && <li className="on"><i />{exp.step}{cleaning && exp.step === "Cleaning the sound" ? `, clip ${Math.min(cleaning.total, cleaning.done + 1)} of ${cleaning.total}` : ""}</li>}
                  {exp.phase === "music" && <li className="on"><i />Loading this video&apos;s music</li>}
                  <li className={exp.phase === "rendering" ? "on" : exp.phase === "checking" || exp.phase === "music" ? "" : "done"}><i />Rendering {exp.phase === "rendering" ? `${Math.round(exp.progress * 100)}%` : ""}</li>
                  <li className={exp.phase === "inspecting" ? "on" : exp.phase === "uploading" || exp.phase === "saving" ? "done" : ""}><i />Watching the finished video</li>
                  <li className={exp.phase === "uploading" ? "on" : exp.phase === "saving" ? "done" : ""}><i />Uploading {exp.phase === "uploading" ? `${Math.round(exp.progress * 100)}%` : ""}</li>
                  <li className={exp.phase === "saving" ? "on" : ""}><i />Saving the draft</li>
                </ul>
                <div className="sd-progress" aria-hidden><Bar share={exp.phase === "saving" || exp.phase === "inspecting" ? 1 : exp.progress} /></div>
                {exp.message && <p className="ov-source">{exp.message}</p>}
                <button type="button" className="ov-btn ghost small" onClick={() => abort.current?.abort()}>Cancel</button>
                <p className="ov-source">Keep this tab open while it renders.</p>
              </>
            )}
          </div>
          </div>
        </div>
      </div>
      {(data.review || watched) && edl && (
        <CreativeReview
          review={data.review ?? { made: [], tips: [], checks: [] }}
          watched={watched}
          edl={edl}
          clips={reviewClips}
          canEdit={data.canEdit && !busy}
          onSeek={(sec) => { const p = player.current; if (p) { p.pause(); p.seekTo(Math.round(sec * OUTPUT.fps)); } }}
          onSwap={(clipId) => { const i = edl.segments.findIndex((x) => x.clipId === clipId); if (i < 0) return; select({ kind: "cut", index: i }); }}
          onAsk={(words) => { setAskSeed((a) => ({ words, n: (a?.n ?? 0) + 1 })); setPanel("ask"); }}
          onDismiss={(id) => commit({ ...edl, reviewDismissed: [...(edl.reviewDismissed ?? []), id] })}
        />
      )}
      {tracks && (
        <div className="ov-card cbb-tl-card">
          <Timeline
            tracks={tracks}
            fps={OUTPUT.fps}
            player={player}
            canEdit={data.canEdit && !busy}
            selected={sel}
            onSelect={select}
            onScene={() => setPanel("words")}
            onTime={onPlayTime}
            onTextStart={beginLive}
            onTextLive={(i, at, end) => { setEdl((cur) => (cur ? { ...cur, text: cur.text.map((t, k) => (k === i ? { ...t, at, end } : t)) } : cur)); setDirty(true); }}
            onCutStart={cutStart}
            onCutTrimLive={cutTrimLive}
            onCutMove={cutMove}
            onBrollLive={brollLive}
            onSplit={splitHere}
            onDelete={deleteSelected}
            onUndo={undo}
            onRedo={redo}
            canUndo={past.length > 0 && data.canEdit && !busy}
            canRedo={future.length > 0 && data.canEdit && !busy}
            note={hereNote}
            audio={{ lanes: audioLaneList, onStart: beginLive, onLive: audioLive, onPick: (lane) => { if (lane.kind === "original") setPanel("cut"); else setPanel("sound"); } }}
          />
          <AudioLayersPanel
            mix={edl?.audioMix}
            cutSec={tracks.duration}
            now={() => (player.current?.getCurrentFrame() ?? 0) / OUTPUT.fps}
            selectedId={sel?.kind === "audio" ? sel.id : null}
            canEdit={data.canEdit && !busy}
            onChange={(next) => { if (!edl) return; const { audioMix: _old, ...rest } = edl; void _old; commit(next ? { ...rest, audioMix: next } : rest); }}
            onLiveStart={beginLive}
            onLive={(next) => { setEdl((cur) => { if (!cur) return cur; const { audioMix: _old, ...rest } = cur; void _old; return next ? { ...rest, audioMix: next } : rest; }); setDirty(true); }}
            onSelect={(id) => setSel(id ? { kind: "audio", index: 0, id } : null)}
            onTrackUrl={(id, url) => setTrackUrls((u) => ({ ...u, [id]: url }))}
            unloaded={unloadedSongs}
            onRetryLoad={() => setTrackTries({ key: "", n: 0 })}
          />
        </div>
      )}
      <nav className="sd-tools" aria-label="Tools">
        {SECTIONS.filter((x) => x.id !== "regenerate" || !data.manual).map((x) => (
          <button key={x.id} type="button" className={`sd-tool-btn${section === x.id ? " is-on" : ""}`} aria-pressed={section === x.id} aria-controls={section === x.id ? `sd-tool-${x.id}` : undefined} onClick={() => toggleTool(x.id)}>
            {TOOL_ICON[x.id]}<span>{x.label}</span>
          </button>
        ))}
      </nav>
      </div>
      {section && (
        <div className="sd-tool" role="region" aria-labelledby={`sd-tool-${section}`}>
          <ToolHead id={section} title={SECTIONS.find((x) => x.id === section)!.label} hint={SECTIONS.find((x) => x.id === section)!.hint} onClose={() => setSection(null)} />
          {rememberSlot(Boolean(section)) === "panel" && <RememberPrompt gate={data.remember} offer={rememberOffer} ctl={rememberCtl} held={rememberWait} reveal />}
        {section === "ask" && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-ask">
          <AskPanel
            key={askSeed?.n ?? 0}
            seed={askSeed?.words}
            canEdit={data.canEdit && !fixture}
            busy={busy}
            asking={Boolean(asking)}
            error={ask.error}
            asks={asksOf(build.edl)}
            canGoBack={build.askBack ?? []}
            onSend={async (words, chip) => (await aside(() => ask.send(words, chip), chip ? "" : words)) !== "failed"}
            onGoBack={(entry) => void aside(() => ask.goBack(entry), "")}
            onShow={(sec) => { if (overVideo()) setSection(null); playFrom(sec); }}
          />
          </section>
        )}
        {section === "theme" && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-theme">
          {(
            <ThemesPanel edl={edl} sources={previewSources} ctx={applyCtx} canEdit={data.canEdit} busy={busy} onApply={applyThemeHere} onReset={resetThemeHere} onRecut={recutInTheme} />
          )}
          </section>
        )}
        {section === "cut" && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-cut">
          {(() => {
            const k = sel?.kind === "cut" && edl.segments[sel.index] ? sel.index : Math.max(0, Math.min(edl.segments.length - 1, tl.segments.findIndex((x) => playSec >= x.startSec && playSec < x.startSec + x.durationFrames / OUTPUT.fps)));
            const cur = edl.segments[k];
            const src = cur ? sources[cur.clipId] : undefined;
            const locked = !data.canEdit || busy;
            return (
              <div className="sd-cut">
                {cur && (
                  <Reveal key={cur.id} as="section" className="ov-card sd-inspector" aria-label={`Cut ${k + 1}`}>
                    <div className="sd-inspector-head">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL */}
                      {src?.thumb ? <img src={src.thumb} alt="" /> : <span className="sd-ph" />}
                      <div>
                        <b>{src ? clipLabel(src.position) : "Expired clip"} <small>{cur.role === "opener" ? "opener" : cur.role === "ending" ? "ending" : `cut ${k + 1} of ${edl.segments.length}`}</small></b>
                        <span className="sd-times">{fmtClock(cur.in)} to {fmtClock(cur.out)} in the clip, {(cur.out - cur.in).toFixed(1)}s</span>
                        {cur.note && <small className="cbb-note">{cur.note}</small>}
                      </div>
                      <button type="button" className="sd-iconbtn is-danger" aria-label="Remove this cut" disabled={locked || edl.segments.length <= 1} onClick={() => { remove(k); setSel(null); }}><Trash2 size={13} /></button>
                    </div>
                    <div className="sd-row" role="group" aria-label="At the playhead">
                      <button type="button" className="ov-btn ghost small" disabled={locked} onClick={startHere}><SkipBack size={12} /> Start here</button>
                      <button type="button" className="ov-btn ghost small" disabled={locked} onClick={endHere}><SkipForward size={12} /> End here</button>
                      {beat && <button type="button" className="ov-btn ghost small" disabled={locked} onClick={() => snapToBeat(beat)} title={`Move every cut onto the nearest beat of the track (${Math.round(beat.bpm)} BPM)`}><Music size={12} /> Snap cuts to the beat</button>}
                      <small className="sd-hint">Drag a cut&apos;s edges on the timeline to trim it; drag its middle to move it.</small>
                    </div>
                    {k > 0 && (
                      <div className="sd-field">
                        <span>Comes in with</span>
                        <div className="sd-trans sd-trans-inline" role="radiogroup" aria-label={`Transition into cut ${k + 1}`}>
                          {TRANSITIONS.map((t) => <TransitionOption key={t.id} kind={t.id} label={t.label} on={(cur.transition ?? "cut") === t.id} disabled={locked} onPick={() => setTransition(k, t.id)} />)}
                        </div>
                      </div>
                    )}
                    <div className="sd-field">
                      <span>Sound</span>
                      <div className="sd-vol">
                        <button type="button" className="sd-iconbtn" aria-label={(cur.volume ?? 1) === 0 ? "Unmute this clip" : "Mute this clip"} disabled={locked} onClick={() => toggleMute(k)}>{(cur.volume ?? 1) === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>
                        <input type="range" min={0} max={2} step={0.05} value={cur.volume ?? 1} aria-label="Clip volume" disabled={locked} onPointerDown={beginLive} onKeyDown={beginLive} onChange={(e) => setVolume(k, Number(e.target.value))} />
                        <em>{Math.round((cur.volume ?? 1) * 100)}%</em>
                      </div>
                    </div>
                    {data.sources.length > 1 && (
                      <label className="sd-field">
                        <span>Swap for</span>
                        <select aria-label="Swap this cut for another clip" disabled={locked} value="" onChange={(e) => { if (e.target.value) replace(k, e.target.value); }}>
                          <option value="">Another clip&apos;s best moment</option>
                          {data.sources.filter((x) => x.clipId !== cur.clipId).map((x) => <option key={x.clipId} value={x.clipId}>{clipLabel(x.position)} · {fmtClock(x.durationSec)}</option>)}
                        </select>
                      </label>
                    )}
                    {hereNote && <small className="sd-note" role="status">{hereNote}</small>}
                  </Reveal>
                )}
                <ol className="sd-cutlist" aria-label="Cuts in order">
                  {edl.segments.map((s2, i) => {
                    const src2 = sources[s2.clipId];
                    return (
                      <li key={s2.id} className={`${i === k ? "is-on" : ""}${src2 ? "" : " is-missing"}`}>
                        <button type="button" className="sd-cutlist-btn" onClick={() => { setSel({ kind: "cut", index: i }); const p = player.current; const seg = tl.segments[i]; if (p && seg) { p.pause(); p.seekTo(seg.startFrame + 1); } }} aria-current={i === k ? "true" : undefined}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL */}
                          {src2?.thumb ? <img src={src2.thumb} alt="" /> : <span className="sd-ph" />}
                          <span><b>{src2 ? clipLabel(src2.position) : "Expired clip"}</b><small>{(s2.out - s2.in).toFixed(1)}s{i > 0 && s2.transition ? ` · ${TRANSITIONS.find((t) => t.id === s2.transition)?.label.toLowerCase()}` : ""}</small></span>
                        </button>
                        <span className="sd-cutlist-move">
                          <button type="button" aria-label={`Move cut ${i + 1} earlier`} disabled={locked || i === 0} onClick={() => { move(i, -1); setSel({ kind: "cut", index: i - 1 }); }}><ArrowUp size={12} /></button>
                          <button type="button" aria-label={`Move cut ${i + 1} later`} disabled={locked || i === edl.segments.length - 1} onClick={() => { move(i, 1); setSel({ kind: "cut", index: i + 1 }); }}><ArrowDown size={12} /></button>
                          <button type="button" className="is-danger" aria-label={`Delete cut ${i + 1}`} title={edl.segments.length <= 1 ? "A video needs at least one cut" : "Delete this cut"} disabled={locked || edl.segments.length <= 1} onClick={() => { remove(i); setSel(null); }}><Trash2 size={12} /></button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <p className="cbb-hint"><Info size={12} /> Cuts snap to pauses and word boundaries when you save. Levels are balanced from measured loudness{edl.audio.length ? ` (${edl.audio.map((a) => `${clipLabel(sources[a.clipId]?.position ?? 0)} ${a.gainDb > 0 ? "+" : ""}${a.gainDb} dB`).join(", ")})` : ""}.</p>
              </div>
            );
          })()}
          {(
            <EffectsPanel
              edl={edl}
              sources={sources}
              theme={theme}
              index={sel?.kind === "cut" && edl.segments[sel.index] ? sel.index : Math.max(0, Math.min(edl.segments.length - 1, tl.segments.findIndex((x) => playSec >= x.startSec && playSec < x.startSec + x.durationFrames / OUTPUT.fps)))}
              canEdit={data.canEdit}
              busy={busy}
              fixture={Boolean(fixture)}
              list={false}
              look={false}
              onSelect={(i) => { setSel({ kind: "cut", index: i }); const p = player.current; const seg = tl.segments[i]; if (p && seg) { p.pause(); p.seekTo(seg.startFrame + 1); } }}
              onMotion={setMotion}
              onStabilize={setStabilize}
              onLook={(grade) => override({ color: { grade } })}
              onSources={(patch) => setData((d) => (d ? { ...d, sources: d.sources.map((x) => (patch[x.clipId] ? { ...x, stable: { ...x.stable, ...patch[x.clipId] } } : x)) } : d))}
            />
          )}
          <details className="sd-more">
            <summary>Every join at once</summary>
            <div>
              <small className="sd-fx-note">{theme ? `${theme.name} joins cuts with ${TRANSITIONS.find((t) => t.id === theme.motion.transition)?.label.toLowerCase() ?? "a cut"}. Set every join here; one join is set on its cut above.` : "The join between two cuts. Set every join here; one join is set on its cut above."}</small>
              <div className="sd-trans" role="radiogroup" aria-label="Transition for every join">
                {TRANSITIONS.map((t) => (
                  <TransitionOption key={t.id} kind={t.id} label={t.label} on={edl.segments.length > 1 && edl.segments.slice(1).every((x) => (x.transition ?? "cut") === t.id)} disabled={!data.canEdit || busy || edl.segments.length < 2} onPick={() => { setAllTransitions(t.id); if (edl.theme) override({ motion: { transition: t.id } }); }} />
                ))}
              </div>
              {theme && (
                <label className="sd-fx-row"><span>Join length</span><input type="range" min={2} max={24} step={1} value={theme.motion.transitionFrames} disabled={!data.canEdit || busy} onChange={(e) => override({ motion: { transitionFrames: Number(e.target.value) } })} /><em>{theme.motion.transitionFrames} fr</em></label>
              )}
            </div>
          </details>
          </section>
        )}
        {section === "motion" && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-motion">
            <MotionEffectsPanel
              scenes={edl.scenes ?? []}
              spans={sceneSpans(edl, applyCtx.words)}
              disabled={!data.canEdit || busy}
              hasWords={anySpeech}
              note={fxNote}
              onAdd={(fx) => {
                const sec = (player.current?.getCurrentFrame() ?? 0) / OUTPUT.fps;
                const made = effectAt(edl, applyCtx.words, fx, sec);
                if (!made) { setFxNote("There is no speech in this cut to put an effect on."); return; }
                const scenes = addScene(edl, applyCtx.words, made);
                const mine = scenes.find((x) => x.kind === "effect" && x.key === made.key && x.fx === fx);
                if (!mine) { setFxNote("There is not enough of the video left after the playhead for an effect. Move the playhead earlier."); return; }
                const next = { ...edl, scenes };
                commit(next);
                const span = sceneSpans(next, applyCtx.words).find((x) => x.scene.id === mine.id);
                const p = player.current;
                if (p && span) { p.pause(); p.seekTo(Math.min(tl.durationFrames - 1, span.from + 18)); }
                setFxNote(`${SCENE_FX[fx].label} is on the video${mine.text ? `, with "${mine.text}" from what is said there` : ""}. Change its words below, or press play.`);
              }}
              onChange={(scenes) => { const { scenes: _old, scenesBehind: _b, scenesSplit: _s, ...rest } = edl; commit(scenes.length ? { ...rest, scenes, ...(edl.scenesSplit ? { scenesSplit: true as const } : edl.scenesBehind ? { scenesBehind: true as const } : {}) } : rest); }}
              onShow={(span) => { const p = player.current; if (p) { p.pause(); p.seekTo(Math.min(tl.durationFrames - 1, span.from + 18)); } }}
            />
          </section>
        )}
        {section === "words" && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-words">
          {(
            <div className="cbb-text">
              <TextLayersPanel
                layers={edl.text}
                onChange={(text) => commit({ ...edl, text })}
                durationSec={tl.durationSec}
                frame={{ width: edl.width, height: edl.height }}
                style={st}
                zone={zoneIdOf(edl)}
                canEdit={data.canEdit}
                busy={busy}
                playhead={() => at()?.sec ?? null}
                openId={sel?.kind === "text" ? edl.text[sel.index]?.id ?? null : null}
                onOpen={(l) => { const p = player.current; if (p) { p.pause(); p.seekTo(Math.min(tl.durationFrames - 1, Math.round(l.at * OUTPUT.fps) + 1)); } }}
              />
              <ScenesPanel
                scenes={edl.scenes ?? []}
                spans={sceneSpans(edl, applyCtx.words)}
                disabled={!data.canEdit || busy}
                hasWords={anySpeech}
                place={edl.scenesSplit ? "split" : edl.scenesBehind ? "behind" : "over"}
                skin={edl.scenesSkin ?? "socia"}
                sound={Boolean(edl.scenesSound)}
                onSound={(on) => { const { scenesSound: _n, ...rest } = edl; commit(on ? { ...rest, scenesSound: true } : rest); }}
                onSkin={(id) => { const { scenesSkin: _k, ...rest } = edl; commit(id === "socia" ? rest : { ...rest, scenesSkin: id }); }}
                onPlace={(p) => { const { scenesBehind: _old, scenesSplit: _s, ...rest } = edl; commit(p === "split" ? { ...rest, scenesSplit: true } : p === "behind" ? { ...rest, scenesBehind: true } : rest); }}
                onChange={(scenes) => { const { scenes: _old, scenesBehind: _b, scenesSplit: _s, ...rest } = edl; commit(scenes.length ? { ...rest, scenes, ...(edl.scenesSplit ? { scenesSplit: true as const } : edl.scenesBehind ? { scenesBehind: true as const } : {}) } : rest); }}
                onFind={() => { const { scenes: _old, ...rest } = edl; const found = findScenes(rest, applyCtx.words); commit(found.length ? { ...rest, scenes: found } : rest); return found.length; }}
                onShow={(span) => { const p = player.current; if (p) { p.pause(); p.seekTo(Math.min(tl.durationFrames - 1, span.from + 12)); } }}
              />
              <LogoPanel
                logo={edl.logo}
                disabled={!data.canEdit || busy}
                hasEndCard={Boolean(edl.endCard)}
                onChange={(logo) => { const { logo: _old, ...rest } = edl; commit(logo ? { ...rest, logo } : rest); }}
              />
              <StopwatchPanel
                stopwatch={edl.stopwatch}
                disabled={!data.canEdit || busy}
                onChange={(stopwatch) => { const { stopwatch: _old, ...rest } = edl; commit(stopwatch ? { ...rest, stopwatch } : rest); }}
              />
              <div className="ov-card cbb-caption-copy">
                <b><Type size={14} /> Lower third</b>
                <small className="sd-fx-note">{theme ? (theme.layout.lowerThird === "none" ? `${theme.name} has no lower third; another theme shows these words bottom-left.` : `Shown bottom-left for the whole video in ${theme.name}'s style.`) : "Shown bottom-left with a theme that has a lower third."}</small>
                <div className="cbb-endcard-fields">
                  <label>Name<input type="text" maxLength={40} value={edl.lowerThird?.name ?? ""} disabled={!data.canEdit || busy} placeholder="Who is talking" onChange={(e) => commit({ ...edl, lowerThird: { name: e.target.value, line: edl.lowerThird?.line ?? "" } })} /></label>
                  <label>Line under it<input type="text" maxLength={60} value={edl.lowerThird?.line ?? ""} disabled={!data.canEdit || busy} placeholder="The business, the place" onChange={(e) => commit({ ...edl, lowerThird: { name: edl.lowerThird?.name ?? "", line: e.target.value } })} /></label>
                </div>
              </div>
              <EndCardPanel
                card={edl.endCard ?? null}
                newLook={edl.textLook === "clean" ? "style" : undefined}
                lookFixed={theme?.layout.outro === "lockup" ? `${theme.name} draws its own ending, so the look follows the theme.` : theme?.layout.outro === "none" ? `${theme.name} shows no ending; another theme shows these words.` : null}
                disabled={!data.canEdit || busy}
                onChange={(endCard) => { const { endCard: _old, ...rest } = edl; commit(endCard ? { ...rest, endCard } : rest); }}
                onShow={() => { const p = player.current; if (p) { p.pause(); p.seekTo(tl.durationFrames - 2); } }}
              />
              <div className="ov-card cbb-caption-copy">
                <b>Caption for the post</b>
                <textarea rows={4} value={edl.caption} disabled={!data.canEdit || busy} onChange={(e) => commit({ ...edl, caption: e.target.value.slice(0, 2200) })} />
              </div>
            </div>
          )}
          {(
            <div className="cbb-text">
              <div className="ov-card cbb-captions">
                <div>
                  <b><Captions size={14} /> Captions</b>
                  <small>{anySpeech ? "From the real transcript, word by word." : voiceOn ? "From the voiceover, word by word as it's read." : transcribing ? "Transcribing the clips' speech; captions come on when the words are in (about a minute)." : "No speech was detected in these clips, so there is nothing to caption."}</small>
                  {captionsOn && <button type="button" className="ov-btn ghost small danger cbb-captions-del" disabled={!data.canEdit || busy} onClick={toggleCaptions}><Trash2 size={12} /> Delete captions</button>}
                </div>
                <button type="button" className={`cbb-toggle${captionsOn ? " on" : ""}`} role="switch" aria-checked={captionsOn} disabled={!(anySpeech || voiceOn) || !data.canEdit || busy} onClick={toggleCaptions}><i /></button>
              </div>
              {captionsOn && (
                <div className="ov-card cbb-captions">
                  <div>
                    <b>Highlight the key words</b>
                    <small>
                      {highlighted.length
                        ? `One word a line at most, in the highlight colour: ${highlighted.join(", ")}.`
                        : canHighlight
                          ? "Colours the number or name that carries each line, one word at most. The fast themes punch in on them too."
                          : "Nothing in what is said stands out to highlight: no numbers or names."}
                    </small>
                  </div>
                  <button type="button" className={`cbb-toggle${highlighted.length ? " on" : ""}`} role="switch" aria-checked={highlighted.length > 0} aria-label="Highlight the key words" disabled={!canHighlight || !data.canEdit || busy} onClick={toggleEmphasis}><i /></button>
                </div>
              )}
              <div className="ov-card">
                <b>Caption style</b>
                <div className="cbb-capstyles" role="radiogroup" aria-label="Caption style">
                  {CAPTION_STYLES.map((c) => (
                    <button key={c.id} type="button" role="radio" aria-checked={st.captions.preset === c.id} className={`cbb-capstyle is-${c.id}${st.captions.preset === c.id ? " on" : ""}`} disabled={!data.canEdit || busy} onClick={() => { const next = withCaptionStyle(st, c.id); hand(KIND.caption_style); styleChange({ captions: { ...next.captions, animation: c.animation } }); setStyleNote(`${c.label} captions: ${c.hint}`); }}>
                      <span className="cbb-capstyle-demo" aria-hidden style={{ "--cap-hi": st.captions.highlight } as React.CSSProperties}><i>know</i> <em>what</em> <i>to post</i></span>
                      <span className="cbb-capstyle-name">{c.label}</span>
                    </button>
                  ))}
                </div>
                <small>{captionStyle(st.captions.preset).hint} Picking a style sets the captions&apos; font, case and position; change any of them below. Text on screen keeps its own look.{theme ? " With a theme, every change here is kept on top of it; Reset to theme (Themes tab) takes it back." : ""}</small>
                <label className="cbb-field">Caption font
                  <select value={st.captions.font ?? ""} disabled={!data.canEdit || busy} onChange={(e) => captionChange({ font: (e.target.value || undefined) as EdlStyle["font"] | undefined, followFont: e.target.value ? undefined : true })}>
                    <option value="">Same as the text</option>
                    {FONTS.filter((f) => f.id === st.captions.font || CAPCUT_FONTS.some((c) => c.id === f.id) || THEME_FONTS.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </label>
                {/* Only where it changes something: a motion caption style draws its own edge, and with the caption box on
                    every edge draws the same box (lib/studioClips/style.ts captionEdgeChoice, read by the renderer too). */}
                {captionEdgeChoice(st) && (
                  <div className="cbb-field">
                    <span>Caption edge</span>
                    <div className="cal2-seg" role="radiogroup" aria-label="Caption edge">
                      {([["none", "Soft shadow"], ["outline", "Outline"], ["plain", "None"]] as const).map(([id, label]) => {
                        const on = captionEdgeChoice(st) === id;
                        return <button key={id} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} disabled={!data.canEdit || busy} onClick={() => captionChange({ textBox: id })}>{label}</button>;
                      })}
                    </div>
                  </div>
                )}
                <label className="cbb-field">Highlight colour
                  <input type="color" value={st.captions.highlight} disabled={!data.canEdit || busy} onPointerDown={beginLive} onFocus={beginLive} onChange={(e) => liveHighlight(e.target.value)} onBlur={(e) => { if (edl.theme) override({ typography: { highlight: e.target.value } }); }} />
                </label>
                <label className="cbb-field">Animation
                  <select value={st.captions.animation ?? captionStyle(st.captions.preset).animation} disabled={!data.canEdit || busy} onChange={(e) => captionChange({ animation: e.target.value as CaptionAnimation })}>
                    {CAPTION_ANIMATIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select>
                </label>
                <div className="cal2-seg" role="radiogroup" aria-label="Caption position">
                  {(edl.captionPlaces?.held || edl.captionPlaces?.own) && <button type="button" role="radio" title="Kept off the face in each shot" aria-checked={Boolean(edl.captionPlaces.held)} className={edl.captionPlaces.held ? "on" : ""} disabled={!data.canEdit || busy} onClick={() => { if (edl.captionPlaces?.own) { hand(KIND.caption_position); commit(autoPlace(edl)); } }}>Auto</button>}
                  {([["top", "Top"], ["middle", "Middle"], ["lower", "Lower"], ["bottom", "Bottom"]] as const).map(([id, label]) => (
                    <button key={id} type="button" role="radio" aria-checked={!edl.captionPlaces?.held && st.captions.position === id} className={!edl.captionPlaces?.held && st.captions.position === id ? "on" : ""} disabled={!data.canEdit || busy} onClick={() => captionChange({ position: id })}>{label}</button>
                  ))}
                </div>
                <div className="cal2-seg" role="radiogroup" aria-label="Caption size">
                  {([["s", "Small"], ["m", "Medium"], ["l", "Large"]] as const).map(([id, label]) => (
                    <button key={id} type="button" role="radio" aria-checked={st.captions.size === id} className={st.captions.size === id ? "on" : ""} disabled={!data.canEdit || busy} onClick={() => captionChange({ size: id })}>{label}</button>
                  ))}
                </div>
                <label className="cbb-check"><input type="checkbox" checked={st.captions.box} disabled={!data.canEdit || busy} onChange={(e) => captionChange({ box: e.target.checked })} /> Box behind captions</label>
                <label className="cbb-check"><input type="checkbox" checked={st.captions.uppercase} disabled={!data.canEdit || busy} onChange={(e) => captionChange({ uppercase: e.target.checked })} /> Capital letters</label>
                {styleNote && <small role="status">{styleNote}</small>}
              </div>
              {captionsOn && (
                <CaptionStylesPanel
                  style={st}
                  width={edl.width}
                  height={edl.height}
                  canEdit={data.canEdit}
                  busy={busy}
                  selected={selCaption}
                  override={selOverride}
                  overridesWithPreset={overridesWithPreset}
                  onTrackPreset={applyTrackPreset}
                  onCaptionPreset={(id) => { if (sel?.kind === "caption") setCaptionOverride(sel.key, { preset: id }); }}
                  onOverride={(patch) => { if (sel?.kind === "caption") setCaptionOverride(sel.key, patch); }}
                  onClearCaption={() => { if (sel?.kind === "caption") setCaptionOverride(sel.key, null); }}
                  onReplay={replayCaption}
                  everyJoin={everyJoin}
                  canJoin={edl.segments.length > 1}
                  onUseTransition={(kind) => { setAllTransitions(kind); if (edl.theme) override({ motion: { transition: kind } }); setHereNote(`${TRANSITIONS.find((t) => t.id === kind)?.label ?? kind} on every join.`); }}
                  placing={placing}
                  onPlacing={captionMotion(selOverride?.preset ?? st.captions.preset)?.anchor ? setPlacing : undefined}
                />
              )}
            </div>
          )}
          </section>
        )}
        {section === "sound" && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-sound">
          {(
            <div className="cbb-audio">
              {(
            <div className="ov-card cbb-captions">
              <div>
                <b><Volume2 size={14} /> Reduce background noise</b>
                <small>
                  {cleaning ? `Cleaning the sound in this browser: ${cleaning.done} of ${cleaning.total} clips.`
                    : cleanOn ? (Object.keys(cleanAudio).length ? (actionOn ? "The hum is taken out and the sound of the action is brought up, over the music." : "Hum, hiss and steady background noise are turned down, and the level is evened out.") : "This browser couldn't clean the sound, so the clips keep their own.")
                    : "Turns down hum, hiss and steady background noise, and evens out the level. Done in this browser; your clips aren't changed."}
                </small>
              </div>
              <button type="button" className={`cbb-toggle${cleanOn ? " on" : ""}`} role="switch" aria-checked={cleanOn} aria-label="Reduce background noise" disabled={!data.canEdit || busy} onClick={() => commit({ ...edl, cleanSound: !cleanOn })}><i /></button>
            </div>
          )}
              <VoiceoverCard
                buildId={buildId}
                edl={edl}
                canEdit={data.canEdit && !busy && !fixture}
                adding={autoVoice?.state === "adding"}
                autoNote={autoVoice?.note ?? null}
                // The server already saved these: the cut takes them without becoming "unsaved".
                onVoiceover={(vo) => { if (vo) sociaWork(); /* adding one switches captions on: SOCIA's change, not the person's */ setEdl((e) => { if (!e) return e; if (vo) return { ...e, voiceover: vo, captions: e.captions ?? (e.voiceover || followsScript(e.brief) ? e.captions : { source: "transcript" }) }; const { voiceover: _drop, ...rest } = e; void _drop; return rest; }); }}
                onUrls={(urls) => setVoiceUrls((u) => ({ ...u, ...urls }))}
                onLevel={(volume) => { setEdl((e) => (e?.voiceover ? { ...e, voiceover: { ...e.voiceover, volume } } : e)); setDirty(true); }}
                onSwitch={(on) => { setEdl((e) => (e?.voiceover ? { ...e, voiceover: { ...e.voiceover, on } } : e)); setDirty(true); }}
              />
              <CutMusicCard
                name={edl.soundtrack?.name ?? null}
                canEdit={data.canEdit}
                // The stored music wasn't served by the latest load (BuildPlayerData.musicUnserved); the saved cut is unchanged.
                unserved={musicNotPlaying ? musicReason : null}
                retrying={musicRetry}
                onRetry={fixture ? null : async () => { setMusicRetry(true); await refreshSources({ retryMusic: true }); setMusicRetry(false); }}
                note={theme && theme.audio.mood !== "none" ? <small className="sd-fx-note">{theme.name} suits {theme.audio.mood === "lofi" ? "lo-fi" : theme.audio.mood} music.</small> : null}
              />
              <MusicBox
                buildId={buildId}
                edl={edl}
                notPlaying={musicNotPlaying}
                canEdit={data.canEdit && !busy}
                fixture={Boolean(fixture)}
                onTrackUrl={(id, url) => setTrackUrls((u) => ({ ...u, [id]: url }))}
                // The server already saved these: the cut takes them without becoming "unsaved".
                onSoundtrack={(st) => setEdl((e) => { if (!e) return e; if (st) return { ...e, soundtrack: st }; const { soundtrack: _drop, ...rest } = e; void _drop; return rest; })}
                onLevels={(musicVolume, originalVolume) => { setEdl((e) => (e?.soundtrack ? { ...e, soundtrack: { ...e.soundtrack, musicVolume, originalVolume } } : e)); setDirty(true); }}
                onDuck={(on) => { setEdl((e) => { if (!e?.soundtrack) return e; const { duck: _old, ...st } = e.soundtrack; void _old; return { ...e, soundtrack: on ? { ...st, duck: true } : st }; }); setDirty(true); }}
                onStart={(sec) => { setEdl((e) => { if (!e?.soundtrack) return e; const { startSec: _old, ...st } = e.soundtrack; void _old; return { ...e, soundtrack: sec > 0 ? { ...st, startSec: Math.round(sec * 10) / 10 } : st }; }); setDirty(true); }}
                videoSec={tl?.durationSec ?? 0}
                trackUrl={musicUrl}
                speechPct={speechPct}
                speaks={Boolean(edl && cutSpeaks(edl.segments, spokenWords))}
              />
              <AudioPanel canEdit={data.canEdit && !busy} current={edl.music} onUse={(line) => commit({ ...edl, music: line })} />
            </div>
          )}
          </section>
        )}
        {section === "look" && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-look">
          <nav className="sd-subtabs" aria-label="Look">
            {([["look", "Look"], ["type", "Type and brand"], ["frame", "Size and framing"], ["fix", "Corrections"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={`sd-subtab${lookTab === id ? " is-on" : ""}`} aria-pressed={lookTab === id} onClick={() => setLookTab(id)}>{label}</button>
            ))}
          </nav>
          {lookTab === "look" && (
          <EffectsPanel edl={edl} sources={sources} theme={theme} index={0} canEdit={data.canEdit} busy={busy} fixture={Boolean(fixture)} list={false} cut={false} onSelect={() => undefined} onMotion={setMotion} onStabilize={setStabilize} onLook={(grade) => override({ color: { grade } })} onSources={() => undefined} />
          )}
          {lookTab === "type" && (
            <div className="cbb-frame cbb-style">
              <div className="ov-card">
                <b><Palette size={14} /> Text</b>
                <label className="cbb-field">Font
                  <select value={st.font} disabled={!data.canEdit || busy} onChange={(e) => styleChange({ font: e.target.value as EdlStyle["font"] })}>
                    {FONTS.filter((f) => f.id === st.font || CAPCUT_FONTS.some((c) => c.id === f.id) || THEME_FONTS.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </label>
                <label className="cbb-field">Brand colour
                  <input type="color" value={st.accent} disabled={!data.canEdit || busy} onPointerDown={beginLive} onFocus={beginLive} onChange={(e) => liveAccent(e.target.value)} onBlur={(e) => { if (edl.theme) override({ color: { accent: e.target.value } }); }} />
                </label>
                <small>Used for the call to action, text boxes set to Brand colour, the lower third bar and the progress bar.</small>
                {/* Only where it changes something: a stored cut's live-type lines (Showroom, Mograph) keep the dark pill they
                    were saved with (lib/studioClips/liveType.ts textBackgroundReach, liveTypeLook). */}
                {bgReach.any ? (
                  <div className="cal2-seg" role="radiogroup" aria-label="Text background">
                    {([["none", "Soft shadow"], ["plain", "None"], ["outline", "Outline (CapCut)"], ["dark", "Dark box"], ["light", "Light box"], ["accent", "Brand colour"]] as const).map(([id, label]) => (
                      <button key={id} type="button" role="radio" aria-checked={st.textBox === id} className={st.textBox === id ? "on" : ""} disabled={!data.canEdit || busy} onClick={() => styleChange({ textBox: id })}>{label}</button>
                    ))}
                  </div>
                ) : <small>This look draws its own text background.</small>}
                {bgReach.any && !bgReach.lines && <small>The text lines in this look keep their own background.</small>}
              </div>
              <div className="ov-card">
                <b>Brand style and templates</b>
                <small>A brand style is the starting look for every new edit; templates keep other looks to reuse. Both hold the size, font, colours and caption style.</small>
                <div className="st-row-actions">
                  {presets.brand && <button type="button" className="ov-btn ghost small" disabled={!data.canEdit || busy} onClick={() => applyPreset(presets.brand!, "Brand style")}>Use brand style</button>}
                  {data.canManageBrand && <button type="button" className="ov-btn ghost small" disabled={busy} onClick={() => void savePreset({ action: "brand" }, "Saved as the brand style: new edits start with it.")}>Save as brand style</button>}
                </div>
                {presets.templates.length > 0 && (
                  <ul className="cbb-templates">
                    {presets.templates.map((t) => (
                      <li key={t.id}>
                        <span>{t.name} <small>{t.width}×{t.height}</small></span>
                        <button type="button" className="ov-btn ghost small" disabled={!data.canEdit || busy} onClick={() => applyPreset(t, `"${t.name}"`)}>Apply</button>
                        <button type="button" className="cbb-icon danger" aria-label={`Delete template ${t.name}`} disabled={busy} onClick={() => void savePreset({ action: "delete_template", id: t.id }, "Template deleted.")}><Trash2 size={13} /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="cbb-tpl-new">
                  <input type="text" placeholder="Template name" value={tplName} maxLength={40} onChange={(e) => setTplName(e.target.value)} aria-label="Template name" />
                  <button type="button" className="ov-btn ghost small" disabled={busy || !tplName.trim()} onClick={() => { void savePreset({ action: "template", name: tplName }, `Saved "${tplName.trim()}".`); setTplName(""); }}>Save as template</button>
                </div>
                {styleNote && <small role="status">{styleNote}</small>}
              </div>
            </div>
          )}
          {lookTab === "frame" && (
            <div className="cbb-frame">
              <div className="ov-card">
                <b><Crop size={14} /> Size</b>
                <div className="cal2-seg cbb-aspects" role="radiogroup" aria-label="Aspect ratio">
                  {ASPECTS.map((a) => (
                    <button key={a.id} type="button" role="radio" aria-checked={edl.width === a.width && edl.height === a.height} className={edl.width === a.width && edl.height === a.height ? "on" : ""} disabled={!data.canEdit || busy} onClick={() => setAspect(a.width, a.height)}>{a.label}</button>
                  ))}
                </div>
                <small>Reels, TikTok and Shorts are vertical; 4:5 and square suit the feed; 16:9 suits YouTube.</small>
              </div>
              <ol className="cbb-frames">
                {edl.segments.map((s, i) => {
                  const src = sources[s.clipId];
                  const f = s.frame ?? { zoom: 1, x: 0.5, y: 0.5 };
                  return (
                    <li key={s.id} className="ov-card">
                      <div className="cbb-frame-head">
                        <b>{src ? clipLabel(src.position) : "Expired clip"} <small>{fmtClock(s.in)} to {fmtClock(s.out)}</small></b>
                        <button type="button" className="ov-btn ghost small" disabled={!data.canEdit || busy || !s.frame} onClick={() => resetFrame(i)}>Reset</button>
                      </div>
                      {!src?.width || !src?.height ? <small>This clip&apos;s size wasn&apos;t measured, so it stays centred.</small> : (
                        <>
                          <label className="cbb-range"><span>Zoom</span><input type="range" min={1} max={3} step={0.05} value={f.zoom} disabled={!data.canEdit || busy} onPointerDown={beginLive} onKeyDown={beginLive} onChange={(e) => setFrame(i, { zoom: Number(e.target.value) })} /><em>{f.zoom.toFixed(2)}×</em></label>
                          <label className="cbb-range"><span>Left to right</span><input type="range" min={0} max={1} step={0.01} value={f.x} disabled={!data.canEdit || busy} onPointerDown={beginLive} onKeyDown={beginLive} onChange={(e) => setFrame(i, { x: Number(e.target.value) })} /><em>{Math.round(f.x * 100)}%</em></label>
                          <label className="cbb-range"><span>Top to bottom</span><input type="range" min={0} max={1} step={0.01} value={f.y} disabled={!data.canEdit || busy} onPointerDown={beginLive} onKeyDown={beginLive} onChange={(e) => setFrame(i, { y: Number(e.target.value) })} /><em>{Math.round(f.y * 100)}%</em></label>
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
          {lookTab === "fix" && (
            <FinishPanel edl={edl} sources={sources} canEdit={data.canEdit} busy={busy} initialMeasures={measures} onCommit={(next) => { sociaWork(); commit(next); setCompare("after"); }} />
          )}
          </section>
        )}
        {section === "regenerate" && !data.manual && (
          <section className="sd-tool-body" aria-labelledby="sd-tool-regenerate">
          {(
            <div className="cbb-regen">
              <p>A new first cut of the same post with one change. The current cut stays in Undo.</p>
              <ul>
                {REGENERATE_OPTIONS.map((o) => (
                  <li key={o.id}><button type="button" disabled={!data.canEdit || busy} onClick={() => regenerate(o.id)}>{regen === o.id ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}<span><b>{o.label}</b><small>{o.hint}</small></span></button></li>
                ))}
              </ul>
              <div className="sd-restyle">
                <label className="cbb-quality">Edit it as
                  <select value={restyle ?? (isEditStyle(edl.editStyle) ? edl.editStyle : "process")} onChange={(e) => setRestyle(e.target.value as EditStyleId)} disabled={!data.canEdit || busy}>
                    {EDIT_STYLE_IDS.map((id) => <option key={id} value={id}>{EDIT_STYLES[id].label}</option>)}
                  </select>
                </label>
                <small className="ov-source">{EDIT_STYLES[restyle ?? (isEditStyle(edl.editStyle) ? edl.editStyle : "process")].summary}</small>
                <button type="button" className="ov-btn ghost small" disabled={!data.canEdit || busy || !restyle || restyle === edl.editStyle} onClick={() => restyle && regenerate("restyle", restyle)}>
                  {regen === "restyle" ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Make it again in this style
                </button>
              </div>
              {regenErr && <p className="cbb-err"><AlertTriangle size={12} /> {regenErr}</p>}
              <p className="ov-source">{MAX_REGENERATIONS - build.regenerations} of {MAX_REGENERATIONS} regenerations left for this post. Each one is written from the clips&apos; real moments and transcript, then checked the same way as the first.</p>
            </div>
          )}
          </section>
        )}
        </div>
      )}
    </div>
  );
}
