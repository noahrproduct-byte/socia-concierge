"use client";

// A check page for text presets (development only; app/dev/text-lab). The
// same lines are shown three ways, so a difference would be visible at once:
// the renderer's PNG laid over a frame (what Rate shows), the Remotion Player
// (what the Video editor shows) and a real browser export (what is made).
// Any aspect, the safe zone on or off, the six presets, long, emoji and
// Arabic lines. Nothing here is reachable in production.
import { useMemo, useState } from "react";
import { Player } from "@remotion/player";
import TextLayersPanel, { newTextLayer } from "./TextLayersPanel";
import { TextOverlayPreview } from "./TextOverlay";
import { ClipComposition } from "./remotion/ClipComposition";
import { ASPECTS, OUTPUT, type Edl, type EdlText } from "@/lib/studioClips/types";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import { designedLine, fitLine, presetForLine, TEXT_PRESETS, type TextPresetId, type TextSlot } from "@/lib/textPresets";

const DURATION = 6;

/** Preset, words, start and end: at most one line per slot at any moment, so nothing overlaps in the lab. */
// Two moments of three lines, one in each place, so the Player and the export show every kind of look without two
// lines sharing a place. The first line is a full-sentence hook set as designed text (its bold lead wraps).
const SAMPLES: [NonNullable<EdlText["presetId"]>, string, number, number, boolean?][] = [
  ["hook_pair", "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", 0, 3, true],
  ["step_label", "fresh basil", 0, 3],
  ["callout_box", "Only 20 made a day", 0, 3],
  ["hook_title", "Wait for the cheese pull", 3, 6],
  ["big_stat", "200+\nburgers every Friday", 3, 6],
  ["caption_bar", "Open every day from 7am, downtown", 3, 6],
];

/**
 * Still frames that show every look at once, three lines to a frame (top, middle, bottom). A line with no preset is
 * one SOCIA wrote: it gets the look a fresh cut gives it (lib/studioClips/edl.ts): designed text when its words
 * allow, else the plain look for its place.
 */
type SheetLine = { text: string; preset?: TextPresetId; slot?: TextSlot; opening?: boolean };
const SHEETS: { name: string; lines: SheetLine[] }[] = [
  { name: "Short hook, step, caption", lines: [{ text: "Fresh out of the oven", opening: true }, { text: "fresh basil", preset: "step_label" }, { text: "Open every day from 7am, downtown", preset: "caption_bar" }] },
  { name: "Long hook, chapter, tag", lines: [{ text: "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", opening: true }, { text: "We make it", preset: "chapter" }, { text: "Hermitage, since 2007", preset: "lower_third" }] },
  { name: "Hook title, stat, label", lines: [{ text: "Wait for the cheese pull", preset: "hook_title" }, { text: "200+\nburgers every Friday", preset: "big_stat" }, { text: "Only 20 made a day", preset: "callout_box" }] },
  { name: "Long hook title, subtitle", lines: [{ text: "The slice everyone in Nashville keeps coming back for, made fresh daily", preset: "hook_title" }, { text: "Need catering? There's still time.", slot: "middle" }, { text: "we start the dough at 5am every single morning", preset: "subtitle" }] },
  { name: "Emoji and special characters", lines: [{ text: "Every guest gets a special holiday surprise \u{1F381}", opening: true }, { text: "crème brûlée & jalapeño", preset: "step_label" }, { text: "Call today: (615) 555-0142 \u{1F4DE}", preset: "callout_box" }] },
  { name: "Several layers, edge of the zone", lines: [{ text: "WWWWWWWWWWWWWWWW MMMMMMMMMMMMMMM", preset: "hook_title" }, { text: "$4.99\nlunch slice + drink, weekdays 11 to 2", preset: "big_stat" }, { text: "Salvo's Pizza & Pasta · Hermitage, Tennessee", preset: "lower_third" }] },
];
const sheetLayers = (lines: SheetLine[]): EdlText[] => lines.map((l, i) => {
  const role = l.opening ? "opening" as const : "mid" as const;
  if (l.preset) return { id: `s${i}`, at: 0, end: 9, text: l.text, role, presetId: l.preset, ...(l.slot ? { slot: l.slot } : {}) };
  if (designedLine(l.text) !== null) return { id: `s${i}`, at: 0, end: 9, text: l.text, role, presetId: "hook_pair" as const, designed: true as const, ...(l.slot ? { slot: l.slot } : {}) };
  const fit = fitLine(l.text, presetForLine(role, l.text));
  const slot = l.slot ?? fit.slot;
  return { id: `s${i}`, at: 0, end: 9, text: fit.text, role, presetId: fit.preset.id, ...(slot && slot !== TEXT_PRESETS[fit.preset.id].slot ? { slot } : {}) };
});

type Phase = { state: "idle" } | { state: "rendering"; progress: number } | { state: "done"; url: string; bytes: number } | { state: "error"; message: string };

export default function TextLab() {
  const [aspect, setAspect] = useState(0);
  const [layers, setLayers] = useState<EdlText[]>(() => SAMPLES.map(([p, text, at, end, designed]) => ({ ...newTextLayer(p, DURATION, at, text), end, ...(designed ? { text, designed: true as const } : {}) })));
  const [t, setT] = useState(1);
  const [guide, setGuide] = useState(true);
  const [textBox, setTextBox] = useState<"none" | "outline">("none");
  const [bright, setBright] = useState(false);
  const look = useMemo(() => ({ font: DEFAULT_STYLE.font, textBox, accent: DEFAULT_STYLE.accent }), [textBox]);
  const [phase, setPhase] = useState<Phase>({ state: "idle" });
  const { width, height } = ASPECTS[aspect];
  const edl = useMemo<Edl>(() => ({ version: 1, fps: 30, width, height, targetSec: { min: 1, max: DURATION }, segments: [], text: layers, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], style: { ...DEFAULT_STYLE, textBox } }), [width, height, layers, textBox]);
  const frames = DURATION * OUTPUT.fps;

  const exportTest = async () => {
    setPhase({ state: "rendering", progress: 0 });
    try {
      const { canRenderMediaOnWeb, renderMediaOnWeb } = await import("@remotion/web-renderer");
      const check = await canRenderMediaOnWeb({ width, height, container: "mp4" });
      if (!check.canRender) { setPhase({ state: "error", message: check.issues.map((i) => i.message).join(" ") || "This browser can't render video." }); return; }
      const props = { edl, sources: {}, captionsOn: false };
      const { getBlob } = await renderMediaOnWeb({
        composition: { id: "socia-text-lab", component: ClipComposition, durationInFrames: frames, fps: OUTPUT.fps, width, height, defaultProps: props, calculateMetadata: null },
        inputProps: props, container: "mp4", videoBitrate: "medium", pageResponsiveness: "medium",
        onProgress: ({ progress }) => setPhase({ state: "rendering", progress }),
      });
      const blob = await getBlob();
      setPhase({ state: "done", url: URL.createObjectURL(blob), bytes: blob.size });
    } catch (e) {
      setPhase({ state: "error", message: (e as Error)?.message ?? "Render failed." });
    }
  };

  return (
    <div className="txlab">
      <h1>Text presets lab</h1>
      <p className="ov-source">Development only. Left: the renderer over a frame (Rate preview). Middle: the Remotion Player (Video editor). Right: a real export of the same lines.</p>
      <div className="txlab-controls">
        <label>Aspect <select value={aspect} onChange={(e) => setAspect(Number(e.target.value))}>{ASPECTS.map((a, i) => <option key={a.id} value={i}>{a.label} ({a.width}×{a.height})</option>)}</select></label>
        <label><input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} /> Safe zone</label>
        <label>Text background <select value={textBox} onChange={(e) => setTextBox(e.target.value === "outline" ? "outline" : "none")}><option value="none">Soft shadow (new cuts)</option><option value="outline">Outline</option></select></label>
        <label><input type="checkbox" checked={bright} onChange={(e) => setBright(e.target.checked)} /> Bright footage</label>
        <label>Time {t.toFixed(1)}s <input type="range" min={0} max={DURATION} step={0.1} value={t} onChange={(e) => setT(Number(e.target.value))} /></label>
        <button type="button" className="ov-btn primary small" disabled={phase.state === "rendering"} onClick={exportTest}>{phase.state === "rendering" ? `Rendering ${Math.round(phase.progress * 100)}%` : "Export 6 s test"}</button>
      </div>
      <div className="txlab-grid">
        <div className="txlab-col">
          <b>Renderer over a frame</b>
          <div className="txlab-frame" style={{ aspectRatio: `${width} / ${height}` }}>
            <TextOverlayPreview layers={layers} t={t} width={width} height={height} guide={guide} look={look} />
          </div>
        </div>
        <div className="txlab-col">
          <b>Remotion Player</b>
          <div className="txlab-frame" style={{ aspectRatio: `${width} / ${height}` }}>
            <Player component={ClipComposition} inputProps={{ edl, sources: {}, captionsOn: false, safeZoneGuide: guide }} durationInFrames={frames} fps={OUTPUT.fps} compositionWidth={width} compositionHeight={height} controls acknowledgeRemotionLicense style={{ width: "100%", height: "100%" }} />
          </div>
        </div>
        <div className="txlab-col">
          <b>Browser export</b>
          <div className="txlab-frame" style={{ aspectRatio: `${width} / ${height}` }}>
            {phase.state === "done" && <video src={phase.url} controls playsInline style={{ width: "100%", height: "100%" }} />}
            {phase.state === "error" && <p className="txp-problem">{phase.message}</p>}
          </div>
          {phase.state === "done" && <small className="ov-source">{(phase.bytes / 1024).toFixed(0)} KB</small>}
        </div>
      </div>
      <b>Every look, still</b>
      <div className="txlab-sheets">
        {SHEETS.map((s) => (
          <div key={s.name} className="txlab-col">
            <span>{s.name}</span>
            <div className={`txlab-frame txlab-sheet${bright ? " bright" : ""}`} style={{ aspectRatio: `${width} / ${height}` }}>
              <TextOverlayPreview layers={sheetLayers(s.lines)} t={1} width={width} height={height} guide={guide} look={look} />
            </div>
          </div>
        ))}
      </div>
      <div className="txlab-panel">
        <TextLayersPanel layers={layers} onChange={setLayers} durationSec={DURATION} frame={{ width, height }} playhead={() => t} onOpen={(l) => setT(l.at + 0.1)} />
      </div>
    </div>
  );
}
