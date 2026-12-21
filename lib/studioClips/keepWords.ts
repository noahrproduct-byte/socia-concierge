// What a prompt about one's own talking asks of the cut, carried out whatever the length aim says (Noah's founder clip,
// 2026-12-13: "Keep everything I say" came back 50.8 s from 67.6 s with the product's name and its core line cut).
//
// - Keep everything: every word heard in the clips the cut uses stays in, in the order it was said; only the pauses
//   between phrases are shortened. It beats a length the person or a style asked for, and the cut says so.
// - Covered stretches (oneClip.ts) carry a new visual beat where something is said, made from the words said there,
//   where no graphic or line is already on screen ("modern motion graphics like a tech ad").
// - A clean look the person named (black and white, minimal, a tech ad) stays one look: no rubber stamp, no script
//   font on the ending.
// Pure.

import { captionKey } from "./captionMotion";
import { patternPicks, stageBeats, type HeardWord } from "./coverStage";
import { coverSpans } from "./oneClip";
import { outputSecAt } from "./outputTime";
import { MAX_MOMENTS } from "./sceneFx";
import { sceneSpans, type EdlScene } from "./scenes";
import { graphicAtEnding } from "./lineClear";
import { captionPages, timeline } from "./timeline";
import { captionStyle, LEGACY_STYLE } from "./style";
import type { Edl, EdlSegment, TranscriptWord } from "./types";

export type WordsClip = { id: string; words: TranscriptWord[] | null | undefined; durationSec: number };

// ------------------------------------------------------------------ keep everything ----

/** Whether the person asked for every word they say to stay in. */
export function asksKeepAll(prompt: string | null | undefined): boolean {
  // Clause by clause: a "don't" elsewhere in the sentence ("keep everything I say, don't use any music") is about
  // something else. Only a negation on the keep itself turns it round ("you don't have to keep everything I say", "no
  // need to keep every word"), and a topic after it narrows it ("everything I say about pricing", "every word on screen").
  const clauses = (prompt ?? "").toLowerCase().split(/[.!?\n;,]+|\s+(?:and|but|then)\s+/);
  const KEEP = "(keep|leave|use|include)\\s+(in\\s+)?(absolutely\\s+)?";
  const NARROW = "(?!\\s+(about|on screen|on the screen|regarding)\\b)";
  return clauses.some((p) => {
    if (new RegExp(`\\b((don'?t|do not|doesn'?t|does not|never|not)\\s+((have|need|got)\\s+to\\s+)?|no need to\\s+|not\\s+)${KEEP}(everything|all|every|each)\\b`).test(p)) return false;
    return new RegExp(`\\b${KEEP}(everything|all)\\s+(of\\s+)?(what\\s+|that\\s+)?(i|we)\\s+(say|said)\\b${NARROW}`).test(p)
      || new RegExp(`\\b(keep|leave in|use|include)\\s+(every|each)\\s+(single\\s+)?(word|thing i say)\\b${NARROW}`).test(p)
      || /\b(don'?t|do not|never)\s+cut\s+(any|out any|a single)\s+(of\s+)?(my\s+|the\s+)?words?\b/.test(p)
      || /\b(don'?t|do not|never)\s+cut\s+(anything|out anything)\s+(i|we)\s+(say|said)\b/.test(p);
  });
}

/** Pauses longer than this between words are shortened to KEEP_PAD on each side; shorter ones stay as said. A phrase
 *  is never shorter than KEEP_MIN, so the cut's own check never drops it as too short to see (cutCheck.ts). */
const KEEP_GAP = 0.6, KEEP_PAD = 0.15, KEEP_MIN = 0.7;
const spoken = (words: TranscriptWord[] | null | undefined) => (words ?? []).filter((w) => w.text.trim() && w.endMs > w.startMs).slice().sort((a, b) => a.startMs - b.startMs);

/** The words of `clip` no cut of `edl` plays (each counted once). */
export function wordsCut(edl: Pick<Edl, "segments">, clips: WordsClip[]): { clipId: string; words: TranscriptWord[] }[] {
  const used = new Set(edl.segments.map((s) => s.clipId));
  return clips.filter((c) => used.has(c.id)).map((c) => {
    const segs = edl.segments.filter((s) => s.clipId === c.id && s.volume !== 0);
    // A clip that only plays muted was silenced on purpose: its words are not the ones asked to be kept.
    if (!segs.length) return { clipId: c.id, words: [] };
    // A word is in when most of it plays.
    return { clipId: c.id, words: spoken(c.words).filter((w) => { const a = w.startMs / 1000, b = w.endMs / 1000; return !segs.some((s) => Math.min(b, s.out) - Math.max(a, s.in) >= (b - a) * 0.5); }) };
  }).filter((x) => x.words.length);
}

/** One clip's talking as cuts: every word in, pauses over KEEP_GAP shortened. */
function phrases(c: WordsClip): { in: number; out: number }[] {
  const ws = spoken(c.words);
  const len = c.durationSec > 0 ? c.durationSec : Infinity;
  const out: { in: number; out: number }[] = [];
  for (const w of ws) {
    const a = w.startMs / 1000, b = w.endMs / 1000;
    const last = out.at(-1);
    if (last && a - (last.out - KEEP_PAD) <= KEEP_GAP) last.out = Math.min(len, b + KEEP_PAD);
    else out.push({ in: Math.max(0, a - KEEP_PAD), out: Math.min(len, b + KEEP_PAD) });
  }
  for (const p of out) if (p.out - p.in < KEEP_MIN) { const grow = (KEEP_MIN - (p.out - p.in)) / 2; p.in = Math.max(0, p.in - grow); p.out = Math.min(len, p.in + KEEP_MIN); }
  // Grown phrases may now touch: one cut each way.
  const merged: typeof out = [];
  for (const p of out) { const last = merged.at(-1); if (last && p.in <= last.out) last.out = Math.max(last.out, p.out); else merged.push({ ...p }); }
  return merged.map((p) => ({ in: r2(p.in), out: r2(p.out) }));
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Where an output second of the old cut is in the new one: through the clip moment it shows; null when that moment is gone. */
function remap(before: Edl, after: Edl, t: number, renumbered = false): number | null {
  const tl = timeline(before);
  const i = tl.segments.findIndex((s) => t >= s.startSec && t < s.startSec + s.durationFrames / before.fps);
  if (i < 0) return null;
  const s = tl.segments[i];
  const clipSec = s.in + (t - s.startSec) * (s.motion?.speed?.rate ?? 1);
  const showing = (e: Edl) => e.segments.flatMap((x, k) => (x.clipId === s.clipId && clipSec >= x.in && clipSec < x.out ? [k] : []));
  const was = showing(before), now = showing(after);
  // A moment shown twice (a teaser, then the ending): its own showing, never the other one. With one of them gone, only
  // the same shot will do; where the shots are new ones (keepEveryWord), the one place the words are said now.
  const j = now.length >= was.length ? now[Math.max(0, was.indexOf(i))] : renumbered ? now[0] : now.find((k) => after.segments[k].id === before.segments[i].id);
  return j == null ? null : r2(outputSecAt(after, j, clipSec));
}

/** As remap; a moment that is gone goes to the next one that stayed. Null when nothing after it did. */
export function nextMoment(before: Edl, after: Edl, t: number, renumbered = false): number | null {
  const end = timeline(before).durationSec;
  for (let s = t; s < end; s += 0.05) { const at = remap(before, after, s, renumbered); if (at != null) return at; }
  return null;
}

/**
 * The cut with every word of its talking clips in. Each phrase goes to the cut of its clip nearest it in the clip
 * (the one it overlaps most, else the last one before it), in the order said; so the order of the cut, and the shots
 * of other clips between, stay as they were. Lines, graphics placed by time and b-roll move with the moment they sat
 * on (the ending's line stays at the end). Null when no word was missing.
 */
export function keepEveryWord(edl: Edl, clips: WordsClip[], askedSec?: number | null, usualSec?: number | null): { edl: Edl; note: string; restored: number; longer: string } | null {
  const missing = wordsCut(edl, clips);
  if (!missing.length) return null;
  const restored = missing.reduce((a, m) => a + m.words.length, 0);
  const redo = new Map(missing.map((m) => [m.clipId, clips.find((c) => c.id === m.clipId)!]));
  // Each talking clip's phrases, handed to the cut of that clip they belong with.
  const home = new Map<number, { in: number; out: number }[]>();
  for (const c of redo.values()) {
    const mine = edl.segments.map((s, k) => ({ s, k })).filter((x) => x.s.clipId === c.id && x.s.volume !== 0);
    if (!mine.length) continue;
    for (const p of phrases(c)) {
      const ov = (x: { s: EdlSegment }) => Math.min(p.out, x.s.out) - Math.max(p.in, x.s.in);
      const best = mine.reduce((b, x) => (ov(x) > ov(b) ? x : b), mine[0]);
      const before = [...mine].sort((a, b) => a.s.in - b.s.in).filter((x) => x.s.in <= p.in).at(-1);
      const k = ov(best) > 0 ? best.k : (before ?? [...mine].sort((a, b) => a.s.in - b.s.in)[0]).k;
      home.set(k, [...(home.get(k) ?? []), p]);
    }
  }
  const segments: EdlSegment[] = [];
  edl.segments.forEach((s, k) => {
    if (!redo.has(s.clipId) || s.volume === 0) { segments.push({ ...s }); return; }
    const ps = (home.get(k) ?? []).sort((a, b) => a.in - b.in);
    // The shot's own settings carry over (its frame, look, theme motion); a speed change and punch-ins were for its old
    // span. Its join stays on its first phrase; the phrases after it cut hard.
    const { punches: _p, voiceTail: _v, ...keep } = s;
    const motion = s.motion?.speed ? undefined : s.motion;
    ps.forEach((p, n) => { const seg: EdlSegment = { ...keep, id: "", in: p.in, out: p.out }; if (motion) seg.motion = motion; else delete seg.motion; if (n > 0) delete seg.transition; segments.push(seg); });
  });
  segments.forEach((s, i) => { s.id = `s${i + 1}`; s.role = i === 0 ? "opener" : i === segments.length - 1 && segments.length >= 3 ? "ending" : "body"; });
  const total = segments.reduce((a, s) => a + (s.out - s.in), 0);
  const next: Edl = { ...edl, segments, targetSec: { min: Math.min(edl.targetSec.min, Math.floor(total)), max: Math.max(edl.targetSec.max, Math.ceil(total) + 1) } };
  const oldEnd = edl.segments.length ? timeline(edl).durationSec : 0;
  const newEnd = timeline(next).durationSec;
  const move = (t: number, ending: boolean) => (ending || t >= oldEnd - 3 ? r2(Math.max(0, newEnd - (oldEnd - t))) : nextMoment(edl, next, t, true) ?? r2(t * (newEnd / Math.max(0.1, oldEnd))));
  // Only the ending's own line is held to the end: any other line near it follows its moment. Until 2026-12-15 every line
  // in the last 3 s was held, so one on its words went 13 s late when the words after it came back (build 0f98c75c).
  next.text = edl.text.map((x) => { const at = (x.role === "cta" ? null : nextMoment(edl, next, x.at, true)) ?? move(x.at, x.role === "cta"); return { ...x, at, end: r2(Math.min(newEnd, at + (x.end - x.at))) }; });
  if (edl.scenes) next.scenes = edl.scenes.map((c) => (c.atSec != null ? { ...c, atSec: move(c.atSec, false) } : c));
  if (edl.broll) next.broll = edl.broll.map((b) => ({ ...b, at: move(b.at, false) }));
  // Running past the length asked for, or past the length the cut was aiming at: said, never hidden.
  const usual = usualSec ?? edl.targetSec.max;
  const over = askedSec && newEnd > askedSec + 1 ? askedSec : !askedSec && newEnd > usual + 1 ? usual : null;
  const longer = over ? `it runs ${Math.round(newEnd)} seconds, longer than the ${over} ${askedSec ? "you asked for" : "the cut was set to"}, because keeping every word comes first` : "";
  return { edl: next, restored, longer, note: `You asked to keep everything you say, so every word is in and only the pauses are shortened.${longer ? ` ${longer[0].toUpperCase()}${longer.slice(1)}.` : ""}` };
}

// ------------------------------------------------------------------ beats over covered stretches ----

/** A stretch with nothing said for longer than this is bare even with the captions on. */
export const BEAT_GAP = 3;
/** Covered footage with nothing designed on screen for longer than this gets the stage (founder ad, 2026-12-13: the
 *  3 s that suits footage left 10 s of a single caption word on black). */
export const COVER_GAP = 1;

/** The words heard in the finished video, in output seconds. */
export function heard(edl: Edl, clips: WordsClip[]): HeardWord[] {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const tl = timeline(edl);
  return edl.segments.flatMap((s, i) => (s.volume === 0 ? [] : spoken(byId.get(s.clipId)?.words).filter((w) => w.startMs / 1000 >= s.in && w.startMs / 1000 < s.out).map((w) => ({ text: w.text.trim(), at: outputSecAt(edl, i, w.startMs / 1000, tl), key: captionKey(s.clipId, w.startMs) }))));
}

/** Stretches of covered footage (output seconds) where no graphic or line is on screen for longer than `gap`. */
export function bareCovers(edl: Edl, clips: WordsClip[], gap: number = COVER_GAP): { at: number; end: number }[] {
  const covers = coverSpans(edl);
  if (!covers.length) return [];
  const fps = edl.fps;
  const busy = [
    ...sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), fps).map((s) => ({ at: s.from / fps, end: (s.from + s.durationInFrames) / fps })),
    ...edl.text.filter((t) => t.text.trim()).map((t) => ({ at: t.at, end: t.end })),
    ...(edl.broll ?? []).map((b) => ({ at: b.at, end: b.at + (b.out - b.in) })),
  ].sort((a, b) => a.at - b.at);
  const out: { at: number; end: number }[] = [];
  for (const c of covers) {
    let t = c.at;
    for (const b of busy) {
      if (b.end <= t || b.at >= c.end) continue;
      if (b.at - t > gap) out.push({ at: r2(t), end: r2(b.at) });
      t = Math.max(t, b.end);
    }
    if (c.end - t > gap) out.push({ at: r2(t), end: r2(c.end) });
  }
  return out;
}

/**
 * The bare stretches the captions don't carry once the stage has been made: one under a cover with no stage beat at
 * all (a cover added since), or one where nothing is said for more than BEAT_GAP (no caption, no graphic), or any
 * when the captions are off. Output seconds.
 */
export function uncarried(edl: Edl, clips: WordsClip[]): { at: number; end: number }[] {
  const bare = bareCovers(edl, clips);
  if (!bare.length) return [];
  if (!edl.captions) return bare;
  const fps = edl.fps;
  const beats = sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), fps).filter((s) => s.scene.beat).map((s) => ({ at: s.from / fps, end: (s.from + s.durationInFrames) / fps }));
  const covers = coverSpans(edl);
  const said = heard(edl, clips).map((w) => w.at);
  return bare.filter((g) => {
    const cover = covers.find((c) => g.at >= c.at - 0.05 && g.end <= c.end + 0.05);
    if (!cover || !beats.some((b) => b.at < cover.end && b.end > cover.at)) return true;
    const times = [g.at, ...said.filter((t) => t > g.at && t < g.end), g.end];
    return times.slice(1).some((t, k) => t - times[k] > BEAT_GAP);
  });
}

/** Beats for those stretches: the stage (coverStage.ts), made from the words said under it. Marked `beat`, so they
 *  don't count against the graphics the cut is allowed. */
export function coverBeats(edl: Edl, clips: WordsClip[]): EdlScene[] {
  // The stage over the covered stretches, in Noah's own patterns (coverStage.ts), spelled the brand's way.
  return stageBeats(heard(edl, clips), bareCovers(edl, clips), edl.spellings ?? []).map((b, i) => ({ ...b, id: `beat-${i + 1}` }));
}

/** An on-camera stretch this long with nothing on screen gets designed moments; at most this many in a video. */
export const CAMERA_BARE = 8, CAMERA_MAX = MAX_MOMENTS;

/**
 * Designed moments over the person on camera (founder ad, 2026-12-13: 35 s of one take with nothing on it). In each
 * stretch of at least CAMERA_BARE seconds with no graphic, line or b-roll, the moments where what is said has a shape of
 * its own: a list or a pair (each row on its word), a figure, the brand's name the first time it is said
 * (coverStage.ts patternPicks; every word on screen was said there). One for every CAMERA_BARE seconds of the stretch,
 * CAMERA_MAX in the video, each two seconds clear of the last; two too close together, the one carrying more of what is
 * said stays. They are cards, not the stage: the face check afterwards (placement.ts placeClear) keeps them off the face.
 * Only in a cut that has graphics of its own: with graphics off (only SOCIA's cover graphics), none.
 */
export function cameraMoments(edl: Edl, clips: WordsClip[]): EdlScene[] {
  const scenes = edl.scenes ?? [];
  const covers = coverSpans(edl);
  // Graphics are in use: the cut has graphics of its own (the model's or the person's), not only what SOCIA put over
  // covered footage. With graphics off there are none, and none are added on camera.
  const isMoment = (x: EdlScene) => Boolean(x.camera) || x.id.startsWith("moment-");
  if (!scenes.some((x) => !x.beat && !isMoment(x))) return [];
  // Their own allowance (scenes.ts MAX_MOMENTS), outside the cut's six graphics: the save keeps them by the camera flag.
  const room = CAMERA_MAX - scenes.filter(isMoment).length;
  if (room <= 0) return [];
  const fps = edl.fps;
  const total = timeline(edl).durationFrames / fps;
  const busy = [
    ...covers,
    ...sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), fps).map((x) => ({ at: x.from / fps, end: (x.from + x.durationInFrames) / fps })),
    ...edl.text.filter((t) => t.text.trim()).map((t) => ({ at: t.at, end: t.end })),
    ...(edl.broll ?? []).map((b) => ({ at: b.at, end: b.at + (b.out - b.in) })),
  ].sort((a, b) => a.at - b.at);
  const stretches: { at: number; end: number }[] = [];
  let t = 0;
  for (const b of busy) { if (b.at - t >= CAMERA_BARE) stretches.push({ at: t, end: b.at }); t = Math.max(t, b.end); }
  if (total - t >= CAMERA_BARE) stretches.push({ at: t, end: total });
  const words = heard(edl, clips);
  const spellings = edl.spellings ?? [];
  const named = new Set(spellings.map((x) => x.toLowerCase()));
  // The brand's name already on screen before a moment (a graphic or a line) makes it no reveal.
  const spansAll = sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), fps);
  const shownBefore = (at: number) =>
    spansAll.some((x) => x.from / fps < at && named.has((x.scene.text ?? "").toLowerCase())) || edl.text.some((t) => t.at < at && named.has(t.text.trim().toLowerCase()));
  let nameSaid = false;
  const out: EdlScene[] = [];
  for (const g of stretches) {
    const ws = words.filter((w) => w.at >= g.at && w.at < g.end);
    const picks = patternPicks(ws, spellings).sort((a, b) => ws[a.from].at - ws[b.from].at);
    const placed: { at: number; end: number; size: number; scene: Omit<EdlScene, "id"> }[] = [];
    for (const p of picks) {
      const at = r2(ws[p.from].at);
      const { beat: _b, plain: _p, ...base } = p.scene;
      const wordmark = base.kind === "line";
      if (wordmark && (nameSaid || shownBefore(at) || placed.some((y) => y.scene.kind === "line"))) continue;
      const want = wordmark ? 1.8 : base.kind === "counter" ? 2.4 : Math.min(6, base.dur);
      const end = Math.min(g.end - 0.07, at + want);
      if (at < g.at + 0.3 || end - at < 1.4) continue;
      const x = { at, end, size: p.to - p.from, scene: { ...base, dur: r2(end - at), ...(base.atSec != null ? { atSec: at } : {}) } };
      const prev = placed.at(-1);
      if (prev && at < prev.end + 2) { if (x.size > prev.size) placed[placed.length - 1] = x; continue; }
      placed.push(x);
    }
    const n = Math.max(1, Math.floor((g.end - g.at) / CAMERA_BARE));
    for (const x of placed.slice(0, n)) { out.push({ ...x.scene, id: "" } as EdlScene); if (x.scene.kind === "line") nameSaid = true; }
  }
  const last = Math.max(0, ...scenes.map((x) => Number(/^moment-(\d+)$/.exec(x.id)?.[1] ?? 0)));
  return out.slice(0, room).map((x, i) => ({ ...x, id: `moment-${last + i + 1}`, camera: true as const }));
}

/**
 * What the stage leaves bare over covered footage, the words carry as the design: each caption that comes on there is
 * set large in the middle of the frame ("Word pop", for that caption alone; the pages stay as they are). Captions
 * already styled by the person keep their style. Null when there is nothing to set.
 */
export function stageCaptions(edl: Edl, clips: WordsClip[]): Edl | null {
  if (!edl.captions) return null;
  const bare = bareCovers(edl, clips, 0.5);
  if (!bare.length) return null;
  // The style the renderer draws with (ClipComposition: edl.style ?? LEGACY_STYLE), for the same pages.
  const spec = captionStyle((edl.style ?? LEGACY_STYLE).captions.preset);
  const words = Object.fromEntries(clips.map((c) => [c.id, (c.words ?? null) as TranscriptWord[] | null]));
  const pages = captionPages(edl, words, edl.fps, spec.pageMs, spec.maxWords);
  const overrides = { ...(edl.captionOverrides ?? {}) };
  let n = 0;
  for (const p of pages) {
    const at = p.from / edl.fps;
    if (!bare.some((g) => at >= g.at - 0.05 && at < g.end) || overrides[p.key]?.preset) continue;
    overrides[p.key] = { ...overrides[p.key], preset: "pop" };
    n++;
  }
  return n ? { ...edl, captionOverrides: overrides } : null;
}

// ------------------------------------------------------------------ one clean look ----

/** Whether the person named a clean, plain look (black and white, minimal, modern, a tech ad). */
export function asksCleanLook(prompt: string | null | undefined): boolean {
  return /\b(black and white|black & white|b&w|monochrome|minimal(ist)? (look|style|design|aesthetic)|clean (look|style|feel|design|aesthetic)|modern (look|style|feel|motion graphics)|tech ad|apple style|sleek (look|style|design))\b/i.test(prompt ?? "");
}

/** Faces outside one bold sans look. */
const SCRIPT_FONTS = new Set(["kaushan"]);
/** Where the cut steps outside that look: a rubber stamp graphic, a script face, a script ending. `lockup`: the
 *  ending the theme resolves to is the script lockup (the caller resolves it). */
export function lookDrift(edl: Edl, lockup = false): string[] {
  const out: string[] = [];
  if ((edl.scenes ?? []).some((c) => c.kind === "effect" && c.fx === "stamp")) out.push("a rubber stamp graphic");
  if (SCRIPT_FONTS.has(edl.style?.font ?? "") || edl.style?.captions.preset === "script" || Object.values(edl.captionOverrides ?? {}).some((c) => c.preset === "script")) out.push("a script font");
  if (lockup) out.push("a script ending");
  if (edl.text.some((t) => smallLine(t, edl.text))) out.push("small text lines");
  return out;
}

/** A short line set in the small caption look: in the clean look it is a bold headline, big enough to read. One on
 *  screen at the same time as another line stays as it is (the headline could land on the other line's place), and
 *  is not counted, so the check and the repair agree. */
const smallLine = (t: Edl["text"][number], all: Edl["text"]) => t.presetId === "caption_bar" && t.role !== "cta" && t.text.length <= 40 && !all.some((u) => u !== t && u.at < t.end && u.end > t.at);

/** The cut held to one bold sans look: stamps become plain lines, a script face becomes Montserrat, script key words
 *  become plain captions, short small lines become bold headlines, and the ending is the plain bold one (the theme's script lockup set aside by override). */
export function cleanLook(edl: Edl, lockup = false): Edl {
  const scenes = edl.scenes?.map((c) => (c.kind === "effect" && c.fx === "stamp" ? ({ id: c.id, kind: "line", key: c.key, ...(c.atSec != null ? { atSec: c.atSec } : {}), dur: c.dur, text: [c.text, ...(c.lines ?? [])].filter(Boolean).join(" ") } as EdlScene) : c));
  const style = edl.style ? { ...edl.style, ...(SCRIPT_FONTS.has(edl.style.font) ? { font: "montserrat" as typeof edl.style.font } : {}), captions: { ...edl.style.captions, ...(edl.style.captions.preset === "script" ? { preset: "classic" as typeof edl.style.captions.preset } : {}) } } : undefined;
  const overrides = (edl.theme?.overrides ?? {}) as { layout?: Record<string, unknown> };
  return {
    ...edl,
    ...(scenes ? { scenes } : {}),
    ...(style ? { style } : {}),
    text: edl.text.map((t) => (smallLine(t, edl.text) ? { ...t, presetId: "hook_title" as const } : t)),
    ...(edl.captionOverrides ? { captionOverrides: Object.fromEntries(Object.entries(edl.captionOverrides).map(([k, c]) => { if (c.preset !== "script") return [k, c]; const { preset: _p, ...rest } = c; return [k, rest]; })) } : {}),
    ...(edl.endCard ? { endCard: { ...edl.endCard, look: "bold" as const } } : {}),
    ...(lockup && edl.theme ? { theme: { ...edl.theme, overrides: { ...overrides, layout: { ...(overrides.layout ?? {}), outro: "cta" } } } } : {}),
  };
}

// ------------------------------------------------------------------ the comment ending ----

/**
 * The word the person asked viewers to comment ("comment SOCIA", "tell people to comment 'menu'"); null when none.
 * Only an ask: "comment" used as a verb (not "every comment", "the top comment"), followed by a word that is plainly
 * the one to type: in quotes, in capitals, or the brand's own spelling. "Comment about", "comment what they think"
 * and "comment in the video" are not asks for a word.
 */
export function commentWord(prompt: string | null | undefined, spellings: string[] = []): string | null {
  const text = prompt ?? "";
  if (/\b(don'?t|do not|no|never)\s+(ask\s+\w+\s+to\s+)?comment\b/i.test(text)) return null;
  for (const m of text.matchAll(/(^|[^\p{L}])comment\s+(["'“‘])?(\p{L}[\p{L}\p{N}]{1,23})(["'”’])?(?![\p{L}\p{N}%])/giu)) {
    const before = text.slice(0, m.index! + m[1].length).toLowerCase().trimEnd();
    if (/\b(a|an|the|every|each|top|first|last|my|your|our|their|his|her|this|that|one|any|no)$/.test(before)) continue;
    const word = m[3];
    const quoted = Boolean(m[2] && m[4]);
    const capitals = word.length >= 2 && word === word.toUpperCase();
    const brand = spellings.some((x) => x.toLowerCase() === word.toLowerCase());
    // A small word typed in capitals ("COMMENT BELOW") is still not a word to type.
    if (!brand && /^(below|above|on|in|with|about|what|how|why|from|under|for|to|and|or|if|it|this|that|down|here|now|please|something|anything|section|box|they|you|them)$/i.test(word)) continue;
    if (quoted || capitals || brand) return word;
  }
  return null;
}

/**
 * Whether the cut already asks for that comment on screen: its end card, its closing lines, or, when the cut's
 * transcripts are given, a graphic the viewer sees at the ending that shows the ask. A graphic counts since
 * 2026-12-21: both founder ads of the OpenAI benchmark showed "Comment SOCIA" as a designed graphic and again on the
 * card, in another typeface, and the finished check kept putting the card back. Only at the ending, and only one that
 * is in the cut (lineClear.ts graphicAtEnding): the same words five seconds in are not how the video ends. A graphic
 * has to show the word "comment" and the word itself, each as a whole word.
 */
export function endsOnComment(edl: Edl, word: string, words?: Record<string, TranscriptWord[] | null | undefined>): boolean {
  const asks = (t: string | undefined) => Boolean(t && /\bcomment/i.test(t) && t.toLowerCase().includes(word.toLowerCase()));
  const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const shows = (t: string) => { const b = ` ${bare(t)} `; return b.includes(" comment ") && b.includes(` ${bare(word)} `); };
  return asks(edl.endCard?.cta) || edl.text.some((t) => t.role === "cta" && asks(t.text)) || Boolean(words && graphicAtEnding(edl, words, shows));
}

/** The cut ending on the comment the person asked for: the bold end card, its ask "Comment <word>" in the brand's
 *  spelling, shown to the end (the theme's "no ending" or script lockup set aside by override). Null when nothing was asked or it is there. */
export function withCommentEnding(edl: Edl, prompt: string | null | undefined, outro: string | undefined = undefined, words?: Record<string, TranscriptWord[] | null | undefined>): Edl | null {
  const word = commentWord(prompt, edl.spellings ?? []);
  if (!word || endsOnComment(edl, word, words)) return null;
  const spelled = edl.spellings?.find((x) => x.toLowerCase() === word.toLowerCase()) ?? word;
  const overrides = (edl.theme?.overrides ?? {}) as { layout?: Record<string, unknown> };
  return {
    ...edl,
    endCard: { location: edl.endCard?.location ?? "", site: edl.endCard?.site ?? "", ...edl.endCard, cta: `Comment ${spelled}`, look: "bold" },
    // The bold card, not the theme's "no ending" nor its script lockup.
    ...((outro === "none" || outro === "lockup") && edl.theme ? { theme: { ...edl.theme, overrides: { ...overrides, layout: { ...(overrides.layout ?? {}), outro: "cta" } } } } : {}),
  };
}
