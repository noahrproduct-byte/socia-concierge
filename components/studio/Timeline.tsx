"use client";

// The editor's timeline: video cuts, text lines and captions on one time
// scale under the player, with a toolbar and the playhead. It works like a
// video editor's:
// - press anywhere on the ruler or an empty track and drag to scrub;
// - drag a cut's edges to trim it, drag its body to move it to another place;
// - drag a text line, or its ends, to time it (it snaps to cuts and the playhead);
// - click a cut or a line to select it (Delete removes it);
// - zoom in to work on short moments; while zoomed the view follows the playhead.
// Every drag is one undo step. Keyboard shortcuts live in ClipBuilder; on a
// focused text line, arrows move it by 0.1 s and Shift+arrows stretch its end.

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { PlayerRef } from "@remotion/player";
import { Pause, Play, Redo2, Scissors, Trash2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import type { AudioLane } from "@/lib/studioClips/audioLanes";
import { dropIndex, dropMarker, fmtTenths, moveSpan, reorder, resizeSpan, rulerTicks, snapTo, type Tracks } from "@/lib/studioClips/tracks";
import "@/app/(app)/studio/studio-motion.css";

export type TimelineSelection = { kind: "cut" | "text" | "broll"; index: number } | { kind: "audio"; index: number; /** the sound clip (edl.audioMix) */ id: string } | { kind: "caption"; index: number; /** the caption's key (edl.captionOverrides) */ key: string } | null;

type Drag =
  | { kind: "scrub" }
  | { kind: "text"; index: number; mode: "move" | "start" | "end"; x0: number; at0: number; end0: number; pps: number }
  | { kind: "broll"; index: number; x0: number; at0: number; pps: number }
  | { kind: "trim"; index: number; edge: "in" | "out"; x0: number; pps: number }
  | { kind: "cut"; index: number; x0: number; moved: boolean }
  | { kind: "audio"; id: string; mode: "move" | "start" | "end"; x0: number; at0: number; end0: number; pps: number };

const ZOOMS = [1, 1.5, 2, 3, 4, 6, 8];

/**
 * Whether a key pressed on `target` is the editor's to handle: never while
 * typing in a field; Space not on a button, link or tab (that presses it);
 * arrows not on a focused text line (it moves the line).
 */
export function editorKey(target: EventTarget | null, key: string): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return true;
  if (el.closest("input, textarea, select, [contenteditable='true'], [role='dialog'] [role='combobox']")) return false;
  if (key === " " && el.closest("button, a, [role='tab'], [role='switch']")) return false;
  if ((key === "ArrowLeft" || key === "ArrowRight") && el.closest("[role='slider']")) return false;
  return true;
}
/** How close (in pixels) a dragged text edge must come to a boundary to snap onto it. */
const SNAP_PX = 8;

export default function Timeline({
  tracks, fps, player, canEdit, selected, onSelect, onScene,
  onTextStart, onTextLive, onCutStart, onCutTrimLive, onCutMove, onBrollLive,
  onSplit, onDelete, onUndo, onRedo, canUndo, canRedo, note, onTime, audio,
}: {
  tracks: Tracks;
  fps: number;
  player: RefObject<PlayerRef | null>;
  canEdit: boolean;
  selected: TimelineSelection;
  onSelect: (s: TimelineSelection) => void;
  /** a graphic scene was clicked: the editor opens where it is changed */
  onScene?: () => void;
  /** The playhead in output seconds, ten times a second while playing. */
  onTime?: (sec: number) => void;
  /** Called once when a text drag or key change begins (pushes one undo step). */
  onTextStart: () => void;
  /** The line's new times while it moves. */
  onTextLive: (index: number, at: number, end: number) => void;
  /** Called once when a trim drag begins (pushes one undo step). */
  onCutStart: () => void;
  /** A cut's edge dragged by `delta` output seconds from where the drag began. */
  onCutTrimLive: (index: number, edge: "in" | "out", delta: number) => void;
  /** A cut dropped at a new place (one undo step). */
  onCutMove: (from: number, to: number) => void;
  /** A B-roll shot dragged to a new place in output time (live; onTextStart's undo step covers it). */
  onBrollLive?: (index: number, at: number) => void;
  onSplit: () => void;
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** A short message from the last action that couldn't be done (a split too close to an edge). */
  note?: ReactNode;
  /** The Audio section (lib/studioClips/audioLanes.ts): its lanes, and the drag of a layer's sound clip (one undo step from onStart). */
  audio?: { lanes: AudioLane[]; onStart: () => void; onLive: (id: string, mode: "move" | "start" | "end", t: number) => void; onPick?: (lane: AudioLane) => void };
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  // Nothing here is React state while the video plays: the playhead (a transform, so the browser moves it without
  // laying the timeline out again) and the time readout are written straight to their elements. Until 2026-11-26 the
  // time was state, so the whole timeline (every cut, caption and line on it) was drawn again ten times a second
  // during playback, and the playhead animated `left`, which is layout work on every frame.
  const head = useRef<HTMLSpanElement>(null);
  const timeEl = useRef<HTMLSpanElement>(null);
  const nowRef = useRef(0);
  const lastTick = useRef(0);
  const areaWRef = useRef(0);
  const placeHead = (t: number) => { if (head.current) head.current.style.transform = `translateX(${(Math.min(Math.max(t, 0), dRef.current) / dRef.current) * areaWRef.current}px)`; };
  const showTime = (t: number) => { const n = timeEl.current?.firstChild; if (n) n.nodeValue = fmtTenths(t); };
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [ghost, setGhost] = useState<{ index: number; dx: number; to: number } | null>(null);
  // The track's width in pixels, so ruler labels are spaced for the screen and the zoom.
  const [areaW, setAreaW] = useState(0);
  const drag = useRef<Drag | null>(null);
  const d = Math.max(0.1, tracks.duration);
  const dRef = useRef(d);
  dRef.current = d;
  const pct = (t: number) => `${(Math.min(Math.max(t, 0), d) / d) * 100}%`;
  const width = (a: number, b: number) => `${(Math.max(0, b - a) / d) * 100}%`;
  const pps = () => (area.current?.getBoundingClientRect().width ?? 0) / d;

  useEffect(() => {
    const el = area.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => { areaWRef.current = el.clientWidth; placeHead(nowRef.current); setAreaW(e.contentRect.width); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => {
      const t = e.detail.frame / fps;
      nowRef.current = t;
      placeHead(t);
      const at = performance.now();
      if (at - lastTick.current >= 100 || !p.isPlaying()) { lastTick.current = at; showTime(t); onTime?.(t); }
      // Zoomed in and playing: keep the playhead in view.
      const sc = scroller.current, ar = area.current;
      if (!sc || !ar || sc.scrollWidth <= sc.clientWidth) return;
      const x = (t / d) * ar.scrollWidth;
      if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 24) sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.2);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    p.addEventListener("frameupdate", onFrame);
    p.addEventListener("play", onPlay);
    p.addEventListener("pause", onPause);
    p.addEventListener("ended", onPause);
    return () => {
      p.removeEventListener("frameupdate", onFrame);
      p.removeEventListener("play", onPlay);
      p.removeEventListener("pause", onPause);
      p.removeEventListener("ended", onPause);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, fps, d]);

  const secAt = (clientX: number) => {
    const r = area.current?.getBoundingClientRect();
    return r && r.width ? Math.min(Math.max(0, ((clientX - r.left) / r.width) * d), d) : 0;
  };
  // Scrubbing: the playhead follows the pointer at once; the player is asked for a frame once per screen frame, not
  // once per pointer event (a fast drag sent hundreds of seeks a second, each one a video seek the browser had to drop).
  const seekRaf = useRef(0);
  const seekTo = useRef<number | null>(null);
  useEffect(() => () => { if (seekRaf.current) cancelAnimationFrame(seekRaf.current); }, []);
  const seek = (clientX: number) => {
    const t = secAt(clientX);
    nowRef.current = t;
    placeHead(t);
    showTime(t);
    onTime?.(t);
    seekTo.current = Math.min(Math.round(t * fps), Math.max(0, Math.round(d * fps) - 1));
    if (seekRaf.current) return;
    seekRaf.current = requestAnimationFrame(() => {
      seekRaf.current = 0;
      const f = seekTo.current;
      seekTo.current = null;
      if (f != null) player.current?.seekTo(f);
    });
  };

  // ---- pointer -----------------------------------------------------------
  const capture = (e: PointerEvent) => { try { area.current?.setPointerCapture(e.pointerId); } catch { /* not capturable */ } };

  const onAreaDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    capture(e);
    drag.current = { kind: "scrub" };
    onSelect(null);
    seek(e.clientX);
  };
  const startText = (e: PointerEvent, index: number, mode: "move" | "start" | "end") => {
    e.stopPropagation();
    onSelect({ kind: "text", index });
    if (!canEdit) return;
    capture(e);
    const t = tracks.text[index];
    drag.current = { kind: "text", index, mode, x0: e.clientX, at0: t.start, end0: t.end, pps: pps() };
    onTextStart();
  };
  const startBroll = (e: PointerEvent, index: number) => {
    e.stopPropagation();
    onSelect({ kind: "broll", index });
    if (!canEdit || !onBrollLive) return;
    capture(e);
    drag.current = { kind: "broll", index, x0: e.clientX, at0: tracks.broll[index].start, pps: pps() };
    onTextStart();
  };
  const startTrim = (e: PointerEvent, index: number, edge: "in" | "out") => {
    e.stopPropagation();
    onSelect({ kind: "cut", index });
    if (!canEdit) return;
    capture(e);
    drag.current = { kind: "trim", index, edge, x0: e.clientX, pps: pps() };
    onCutStart();
  };
  const startAudio = (e: PointerEvent, id: string, mode: "move" | "start" | "end", start: number, end: number) => {
    e.stopPropagation();
    onSelect({ kind: "audio", index: 0, id });
    if (!canEdit || !audio) return;
    capture(e);
    drag.current = { kind: "audio", id, mode, x0: e.clientX, at0: start, end0: end, pps: pps() };
    audio.onStart();
  };
  const startCut = (e: PointerEvent, index: number) => {
    e.stopPropagation();
    onSelect({ kind: "cut", index });
    capture(e);
    drag.current = { kind: "cut", index, x0: e.clientX, moved: false };
    seek(e.clientX);
  };

  const onMove = (e: PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    if (g.kind === "scrub") return seek(e.clientX);
    if (g.kind === "trim") {
      // Measured against the scale when the drag began: the track resizes as the cut does.
      onCutTrimLive(g.index, g.edge, (e.clientX - g.x0) / Math.max(1, g.pps));
      return;
    }
    if (g.kind === "broll") {
      const b = tracks.broll[g.index];
      const len = b.end - b.start;
      const delta = (e.clientX - g.x0) / Math.max(1, g.pps);
      const targets = [0, nowRef.current, ...tracks.video.map((v) => v.end)];
      const tol = SNAP_PX / Math.max(1, g.pps);
      const at = snapTo(moveSpan(g.at0, g.at0 + len, delta, d).at, targets, tol);
      onBrollLive?.(g.index, Math.min(Math.max(0, at), Math.max(0, d - len)));
      return;
    }
    if (g.kind === "audio") {
      const delta = (e.clientX - g.x0) / Math.max(1, g.pps);
      const targets = [0, nowRef.current, ...tracks.video.map((v) => v.end), ...tracks.text.flatMap((t) => [t.start, t.end]), ...tracks.scenes.map((x) => x.start)];
      const tol = SNAP_PX / Math.max(1, g.pps);
      if (g.mode === "move") audio?.onLive(g.id, "move", snapTo(Math.max(0, g.at0 + delta), targets, tol));
      else audio?.onLive(g.id, g.mode, snapTo(g.mode === "start" ? g.at0 + delta : g.end0 + delta, targets, tol));
      return;
    }
    if (g.kind === "text") {
      const delta = (e.clientX - g.x0) / Math.max(1, g.pps);
      const targets = [0, d, nowRef.current, ...tracks.video.map((v) => v.end)];
      const tol = SNAP_PX / Math.max(1, g.pps);
      if (g.mode === "move") {
        const next = moveSpan(g.at0, g.end0, delta, d);
        const len = next.end - next.at;
        const atSnap = snapTo(next.at, targets, tol), endSnap = snapTo(next.end, targets, tol);
        const at = atSnap !== next.at ? atSnap : endSnap !== next.end ? endSnap - len : next.at;
        const moved = moveSpan(at, at + len, 0, d);
        onTextLive(g.index, moved.at, moved.end);
      } else {
        const next = resizeSpan(g.at0, g.end0, g.mode, delta, d);
        const snapped = g.mode === "start" ? resizeSpan(snapTo(next.at, targets, tol), next.end, "start", 0, d) : resizeSpan(next.at, snapTo(next.end, targets, tol), "end", 0, d);
        onTextLive(g.index, snapped.at, snapped.end);
      }
      return;
    }
    // Moving a cut: only once the pointer has really moved, so a click stays a click.
    const dx = e.clientX - g.x0;
    if (!g.moved && Math.abs(dx) < 4) return;
    if (!canEdit || tracks.video.length < 2) return;
    g.moved = true;
    setGhost({ index: g.index, dx, to: dropIndex(tracks.video, secAt(e.clientX), g.index) });
  };
  const onUp = () => {
    const g = drag.current;
    drag.current = null;
    if (g?.kind === "cut" && g.moved && ghost && ghost.to !== g.index) onCutMove(g.index, ghost.to);
    setGhost(null);
  };

  const onTextKey = (e: KeyboardEvent, index: number) => {
    if (!canEdit || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const t = tracks.text[index];
    const delta = e.key === "ArrowLeft" ? -0.1 : 0.1;
    onTextStart();
    const next = e.shiftKey ? resizeSpan(t.start, t.end, "end", delta, d) : moveSpan(t.start, t.end, delta, d);
    onTextLive(index, next.at, next.end);
  };

  const zoomBy = (dir: 1 | -1) => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + dir))]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !editorKey(e.target, e.key)) return;
      if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomBy(1); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomBy(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const isSel = (kind: "cut" | "text" | "broll" | "caption", i: number) => selected?.kind === kind && selected.index === i;
  // While a cut is dragged, where every other cut would start once it is dropped: they slide there.
  const shifted = (() => {
    if (!ghost) return null;
    const order = reorder(tracks.video, ghost.index, ghost.to);
    const starts = new Map<number, number>();
    let t = 0;
    for (const v of order) { starts.set(v.index, t); t += v.end - v.start; }
    return starts;
  })();

  return (
    <div className="cbb-tl-wrap">
      <div className="cbb-tl-bar" role="toolbar" aria-label="Timeline tools">
        <button type="button" className="cbb-tl-btn" onClick={() => player.current?.toggle()} aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause (Space)" : "Play (Space)"}>
          {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
        </button>
        <span className="cbb-tl-time" aria-live="off"><span ref={timeEl}>{fmtTenths(nowRef.current)}</span> <span>/ {fmtTenths(d)}</span></span>
        <span className="cbb-tl-sep" aria-hidden />
        <button type="button" className="cbb-tl-btn" onClick={onSplit} disabled={!canEdit} title="Split at the playhead (S)">
          <Scissors size={14} aria-hidden /> <span>Split</span>
        </button>
        <button type="button" className="cbb-tl-btn" onClick={onDelete} disabled={!canEdit || !selected} title="Delete the selected cut or line (Delete)">
          <Trash2 size={14} aria-hidden /> <span>Delete</span>
        </button>
        <button type="button" className="cbb-tl-btn" onClick={onUndo} disabled={!canUndo} aria-label="Undo" title="Undo (Cmd or Ctrl+Z)"><Undo2 size={14} aria-hidden /></button>
        <button type="button" className="cbb-tl-btn" onClick={onRedo} disabled={!canRedo} aria-label="Redo" title="Redo (Shift+Cmd or Ctrl+Z)"><Redo2 size={14} aria-hidden /></button>
        <span className="cbb-tl-note" role="status">{note}</span>
        <button type="button" className="cbb-tl-btn" onClick={() => zoomBy(-1)} disabled={zoom === ZOOMS[0]} aria-label="Zoom out" title="Zoom out (-)"><ZoomOut size={14} aria-hidden /></button>
        <button type="button" className="cbb-tl-btn" onClick={() => zoomBy(1)} disabled={zoom === ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in" title="Zoom in (+)"><ZoomIn size={14} aria-hidden /></button>
      </div>
      <div className="cbb-tl" aria-label="Timeline" data-zoom={zoom}>
        <div className="cbb-tl-labels" aria-hidden>
          <span />
          {tracks.broll.length > 0 && <span>B-roll</span>}
          <span>Video</span>
          <span>Text</span>
          {tracks.captions.length > 0 && <span>Captions</span>}
          {tracks.scenes.length > 0 && <span>Graphics</span>}
          {audio?.lanes.map((l) => <span key={l.key} className={`cbb-tl-aud-label${l.quiet ? " is-quiet" : ""}`}>{l.name}</span>)}
        </div>
        <div className="cbb-tl-scroll" ref={scroller}>
          <div
            className="cbb-tl-area"
            ref={area}
            style={{ width: `${zoom * 100}%` }}
            onPointerDown={onAreaDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <div className="cbb-tl-ruler">
              {rulerTicks(d, areaW ? areaW / d : undefined).map((t) => <span key={t} style={{ left: pct(t) }}>{t}s</span>)}
            </div>
            {tracks.broll.length > 0 && (
              <div className="cbb-tl-track">
                {tracks.broll.map((b) => (
                  <span
                    key={b.index}
                    className={`cbb-tl-clip is-broll${isSel("broll", b.index) ? " on" : ""}`}
                    style={{ left: pct(b.start), width: width(b.start, b.end) }}
                    title={`B-roll: ${b.label}, ${b.start.toFixed(1)}s to ${b.end.toFixed(1)}s over the picture. Drag to move it.`}
                    onPointerDown={(e) => startBroll(e, b.index)}
                  >
                    <em>{b.label}</em>
                  </span>
                ))}
              </div>
            )}
            <div className="cbb-tl-track">
              {tracks.video.map((v) => (
                <span
                  key={v.index}
                  className={`cbb-tl-clip${v.index % 2 ? " alt" : ""}${isSel("cut", v.index) ? " on" : ""}${ghost?.index === v.index ? " lifted" : ""}${shifted ? " is-shifting" : ""}`}
                  style={{ left: pct(shifted && ghost?.index !== v.index ? shifted.get(v.index) ?? v.start : v.start), width: width(v.start, v.end), transform: ghost?.index === v.index ? `translateX(${ghost.dx}px)` : undefined }}
                  title={`${v.label}, ${v.start.toFixed(1)}s to ${v.end.toFixed(1)}s. Drag the edges to trim, drag the middle to move.`}
                  onPointerDown={(e) => startCut(e, v.index)}
                >
                  {canEdit && <i className="cbb-tl-cut-edge start" onPointerDown={(e) => startTrim(e, v.index, "in")} aria-hidden />}
                  <em>{v.label}</em>
                  {canEdit && <i className="cbb-tl-cut-edge end" onPointerDown={(e) => startTrim(e, v.index, "out")} aria-hidden />}
                </span>
              ))}
              {ghost && <span className="cbb-tl-drop" style={{ left: pct(dropMarker(tracks.video, ghost.index, ghost.to)) }} aria-hidden />}
            </div>
            <div className="cbb-tl-track">
              {tracks.text.map((t) => (
                <span
                  key={t.index}
                  className={`cbb-tl-text${isSel("text", t.index) ? " on" : ""}`}
                  style={{ left: pct(t.start), width: width(t.start, t.end) }}
                  role="slider"
                  tabIndex={canEdit ? 0 : -1}
                  aria-label={`Text line: ${t.label}`}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(d * 10) / 10}
                  aria-valuenow={t.start}
                  aria-valuetext={`${t.start.toFixed(1)} to ${t.end.toFixed(1)} seconds`}
                  onPointerDown={(e) => startText(e, t.index, "move")}
                  onKeyDown={(e) => onTextKey(e, t.index)}
                  onFocus={() => onSelect({ kind: "text", index: t.index })}
                >
                  <i className="cbb-tl-edge start" onPointerDown={(e) => startText(e, t.index, "start")} aria-hidden />
                  <em>{t.label}</em>
                  <i className="cbb-tl-edge end" onPointerDown={(e) => startText(e, t.index, "end")} aria-hidden />
                </span>
              ))}
            </div>
            {tracks.captions.length > 0 && (
              <div className="cbb-tl-track">
                {tracks.captions.map((c) => (
                  // A caption (one page of words) is picked to style it on its own; its words and times come from the transcript.
                  <button
                    key={c.key}
                    type="button"
                    className={`cbb-tl-cap${isSel("caption", c.index) ? " on" : ""}`}
                    style={{ left: pct(c.start), width: width(c.start, c.end) }}
                    title={`Caption: ${c.label}, ${c.start.toFixed(1)}s to ${c.end.toFixed(1)}s. Click to style this caption.`}
                    aria-label={`Caption: ${c.label}`}
                    aria-pressed={isSel("caption", c.index)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onSelect({ kind: "caption", index: c.index, key: c.key }); const p = player.current; if (p) { p.pause(); p.seekTo(Math.round(c.start * fps)); } }}
                  >
                    <em>{c.label}</em>
                  </button>
                ))}
              </div>
            )}
            {tracks.scenes.length > 0 && (
              <div className="cbb-tl-track">
                {tracks.scenes.map((g) => (
                  // A graphic scene sits on the words it shows: it is not dragged here; a click shows it and opens it under Words.
                  <button
                    key={g.index}
                    type="button"
                    className="cbb-tl-cap"
                    style={{ left: pct(g.start), width: width(g.start, g.end) }}
                    title={`${g.label}, ${g.start.toFixed(1)}s to ${g.end.toFixed(1)}s. Click to see it and change it under Words.`}
                    aria-label={g.label}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onScene?.(); const p = player.current; if (p) { p.pause(); p.seekTo(Math.round(g.start * fps) + 14); } }}
                  >
                    <em>{g.label}</em>
                  </button>
                ))}
              </div>
            )}
            {audio?.lanes.map((lane) => (
              <div key={lane.key} className={`cbb-tl-track cbb-tl-aud-track${lane.kind === "layer" ? "" : " is-fixed"}`} aria-label={`Audio: ${lane.name}`}>
                {lane.items.map((it) => lane.kind === "layer" ? (
                  <span
                    key={it.id}
                    className={`cbb-tl-aud${selected?.kind === "audio" && selected.id === it.id ? " on" : ""}${it.muted ? " is-muted" : ""}`}
                    style={{ left: pct(it.start), width: width(it.start, it.end) }}
                    role="slider"
                    tabIndex={canEdit ? 0 : -1}
                    aria-label={`Sound: ${it.label}`}
                    aria-valuemin={0}
                    aria-valuemax={Math.round(d * 10) / 10}
                    aria-valuenow={it.start}
                    aria-valuetext={`${it.start.toFixed(1)} to ${it.end.toFixed(1)} seconds`}
                    title={it.title}
                    onPointerDown={(e) => startAudio(e, it.id, "move", it.start, it.end)}
                    onKeyDown={(e) => { if (!canEdit || !audio || !["ArrowLeft", "ArrowRight"].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); audio.onStart(); audio.onLive(it.id, "move", Math.max(0, it.start + (e.key === "ArrowLeft" ? -0.1 : 0.1))); }}
                    onFocus={() => onSelect({ kind: "audio", index: 0, id: it.id })}
                  >
                    {canEdit && <i className="cbb-tl-aud-edge start" onPointerDown={(e) => startAudio(e, it.id, "start", it.start, it.end)} aria-hidden />}
                    <em>{it.label}</em>
                    {canEdit && <i className="cbb-tl-aud-edge end" onPointerDown={(e) => startAudio(e, it.id, "end", it.start, it.end)} aria-hidden />}
                  </span>
                ) : (
                  <button
                    key={it.id}
                    type="button"
                    className={`cbb-tl-cap cbb-tl-aud-fixed${it.muted ? " is-muted" : ""}`}
                    style={{ left: pct(it.start), width: width(it.start, it.end) }}
                    title={it.title}
                    aria-label={it.title}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); audio?.onPick?.(lane); }}
                  >
                    <em>{it.label}</em>
                  </button>
                ))}
              </div>
            ))}
            <span className="cbb-tl-head" ref={head} style={{ left: 0, transform: `translateX(${(Math.min(Math.max(nowRef.current, 0), d) / d) * areaW}px)` }} aria-hidden />
          </div>
        </div>
      </div>
      <p className="cbb-tl-keys">Space plays, S splits at the playhead (a selected sound splits on its own), Delete removes what&apos;s selected, arrows step a frame (Shift: a second), + and - zoom.</p>
    </div>
  );
}
