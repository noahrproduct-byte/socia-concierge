// Key-word highlighting, path by path, for the "behaves exactly as on origin/main" proof (P21.7 step B2, PR #439).
// The same scenarios run in two trees: here on the branch (keyWordIdentity.test.ts) and, once, in a worktree of
// origin/main 49936fb6 (generateMain.test.ts), which wrote what main does into main.json. Each scenario records the
// stored emphasis and the caption plan the composition draws from: every caption page, the word coloured on it (its
// index) and the colour. Everything here is imported from the tree it runs in; only the wiring that differs between
// main and the branch (how server.ts, ClipBuilder and the AI Clipper put the pure steps together) comes in as `api`.
//
// The renderer's choice of key word (components/studio/remotion/ClipComposition.tsx CaptionPage, CaptionMotion.tsx
// MotionCaption) is a .tsx module vitest cannot load, so it is restated in pagePlan below; keyWordIdentity.test.ts
// checks those renderer lines are the same on main and the branch, and that keyWordOf here is a copy of the
// renderer's. Pure; no model calls.
import type { BuildSource, Edl, TranscriptWord } from "../types";
import type { ClipForEdl, RawEdl } from "../edl";
import type { CaptionStyleId, EdlStyle } from "../style";
import { captionStyle, withCaptionStyle } from "../style";
import { captionPages, clearOfText, timeline, FPS, type CaptionPageSpan } from "../timeline";
import { END_CARD_SEC } from "../teach";
import { emphasisWord } from "../captionMotion";
import { pickEmphasis } from "../emphasis";
import { applyTheme, resolveTheme, setThemeOverride } from "../themes/apply";
import { THEMES, themeById } from "../themes";
import { quickCut, quickLook } from "../quickEdit";
import { applyOps, type EditOp, type InstructClip } from "../instruct";
import { validateEdl } from "../edl";
import { DEFAULT_CREATIVE, themePatch, type Creative } from "../creative";
import { exportProps } from "../renderProps";
import { checkEmphasis, emphasisIndex, readEmphasis } from "@/lib/clipper/emphasis";
import { checkPicks } from "@/lib/clipper/pick";

/** The wiring that differs between the two trees (mainApi.ts for origin/main, branchApi.ts for this branch). */
export type KeyWordApi = {
  /** What the composition draws a cut with no style in. */
  fallbackStyle: EdlStyle;
  /** buildFromBrief's pure steps: shaped, the style, the default theme (and on the branch asNewCut). */
  newCutFromBrief(raw: RawEdl, clips: ClipForEdl[], a: { prompt: string; preset?: EdlStyle | null }): Edl;
  /** regenerateBuild's pure steps on a stored row: shaped again, the row's style, brief, theme and captions kept. */
  makeItAgain(row: Edl, raw: RawEdl, clips: ClipForEdl[]): Edl;
  /** ClipBuilder opening a cut: a stored cut without a theme is given one. */
  openStored(edl: Edl, words: Words): Edl;
  /** ClipBuilder's styleChange, then commit. */
  styleChange(edl: Edl, patch: Partial<EdlStyle>, words: Words): Edl;
  /** ClipBuilder's caption style buttons ("Caption style" radiogroup). */
  pickCaptionStyle(edl: Edl, id: CaptionStyleId, words: Words): Edl;
  /** The AI Clipper's style (components/ai/renderClip.ts CLIP_STYLE). */
  clipperStyle: EdlStyle;
};

export type Words = Record<string, TranscriptWord[] | null | undefined>;

// ------------------------------------------------------------------ fixtures ----

/** Words said one after another from `start`, `step` seconds each. */
export function say(text: string, start: number, step = 0.34): TranscriptWord[] {
  return text.split(" ").map((t, i) => ({ text: t, startMs: Math.round((start + i * step) * 1000), endMs: Math.round((start + i * step + step - 0.04) * 1000), confidence: 1 }));
}

const clip = (id: string, position: number, words: TranscriptWord[] | null): ClipForEdl => ({ id, position, durationSec: 6, words, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: Boolean(words?.length) });

/** A number and a name in what is said ("two hundred", "Nashville"), and a silent B-roll shot. */
export const NUMBERS: ClipForEdl[] = [
  clip("c1", 0, say("We bake two hundred loaves every morning in Nashville.", 0.2)),
  clip("c2", 1, say("Come early because the sourdough sells out fast.", 0.3)),
  clip("c3", 2, null),
];
/** No number and no name: with no marks SOCIA picks no word. */
export const PLAIN: ClipForEdl[] = [
  clip("c1", 0, say("We bake fresh loaves every single morning here.", 0.2)),
  clip("c2", 1, say("Come early because the sourdough sells out fast.", 0.3)),
  clip("c3", 2, null),
];
const wordsOf = (clips: ClipForEdl[]): Words => Object.fromEntries(clips.map((c) => [c.id, c.words]));
const sourcesOf = (clips: ClipForEdl[]): BuildSource[] => clips.map((c) => ({ clipId: c.id, position: c.position, name: `${c.id}.mp4`, url: `https://x/${c.id}.mp4`, thumb: null, durationSec: c.durationSec, width: 1080, height: 1920, words: c.words, moments: [] }));
const instructClips = (clips: ClipForEdl[]): InstructClip[] => clips.map((c) => ({ id: c.id, position: c.position, durationSec: c.durationSec, words: c.words }));

/** The editing model's answer: three shots, no lines, and its marks (`emphasis`). */
export const raw = (emphasis: unknown, more: Partial<RawEdl> = {}): RawEdl => ({
  targetSec: { min: 8, max: 20 },
  segments: [{ clipId: "c1", in: 0, out: 4, role: "opener" }, { clipId: "c2", in: 0, out: 4, role: "body" }, { clipId: "c3", in: 0, out: 3, role: "ending" }],
  text: [], enhance: [], cta: null, music: null, caption: "Fresh bread.", notes: [], emphasis, ...more,
});

const PROMPT = "A short video about our bread, with captions.";
/** A brand preset with its own caption style and highlight colour. */
const PRESET: EdlStyle = { font: "anton", accent: "#00c853", textBox: "outline", captions: { position: "middle", size: "l", box: false, uppercase: true, preset: "highlight", highlight: "#ff3ab0" } };
/** The style a stored cut saved before styles had themes might carry. */
const STORED_STYLE: EdlStyle = { font: "montserrat", accent: "#ffd400", textBox: "outline", captions: { position: "bottom", size: "m", box: false, uppercase: false, preset: "karaoke", highlight: "#2d9cff" } };

/** A cut as stored: validated, with captions, the stored emphasis and whatever else is passed. */
function stored(clips: ClipForEdl[], over: Partial<Edl>): Edl {
  const base = validateEdl(raw([]), clips).edl;
  return { ...base, captions: { source: "transcript" }, ...over };
}

// ---------------------------------------------------------------- the plan ----

/** The renderer's key word of a "script" page (ClipComposition.tsx keyWordOf), copied verbatim; keyWordIdentity.test.ts checks the copy. */
const SMALL_WORDS = new Set(["the", "a", "an", "and", "or", "but", "so", "to", "of", "in", "on", "at", "for", "with", "by", "from", "is", "are", "was", "were", "be", "been", "it", "its", "it's", "this", "that", "these", "those", "i", "you", "we", "they", "he", "she", "me", "my", "your", "our", "us", "them", "his", "her", "if", "as", "than", "then", "just", "very", "really", "here", "there", "do", "does", "did", "have", "has", "had", "can", "could", "would", "should", "will", "not", "no", "yes", "up", "out", "how", "what", "huh", "um", "uh", "like"]);
export function keyWordOf(words: string[]): number {
  const clean = words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}'$%]/gu, ""));
  for (let i = clean.length - 1; i >= 0; i--) if (clean[i].length >= 3 && !SMALL_WORDS.has(clean[i])) return i;
  return clean.length ? clean.length - 1 : -1;
}

/**
 * One caption page: its start frame and words, the index of the coloured word (-1 = none), that word and its colour,
 * the page's caption style and mark, and the person's own pick for this caption when there is one (null = none).
 */
export type PagePlan = { at: number; text: string; key: number; word: string | null; colour: string | null; preset: string; mark: string; pick?: string | null };
export type Plan = {
  theme: string | null; preset: string; highlight: string;
  /** the key words the composition is given: stored on the cut, or the Clipper's stored list passed as a prop */
  emphasis: string[] | null;
  captionsOn: boolean;
  /** every caption page, before lines and the ending card take any away */
  pages: PagePlan[];
  /** the pages that are drawn (clearOfText), by their start frame */
  drawn: number[];
};

/** The composition's props that matter here: exportProps for a Content Studio cut, the Clipper's own for a clip. */
type Props = { edl: Edl; captionsOn: boolean; captionWords?: number; emphasis?: string[] };

/** One page as CaptionPage / MotionCaption choose its key word and colour. */
function pagePlan(span: CaptionPageSpan, edl: Edl, style: EdlStyle, emphasis: string[] | undefined): PagePlan {
  const override = edl.captionOverrides?.[span.key];
  const st = override?.preset && override.preset !== style.captions.preset ? withCaptionStyle(style, override.preset) : style;
  const spec = captionStyle(st.captions.preset);
  const tokens = span.page.tokens.filter((t) => t.text.trim()).map((t) => t.text);
  const key = spec.mark === "motion"
    ? emphasisWord(tokens.map((t) => t.trim()), override?.emphasis, emphasis)
    : emphasis?.length ? emphasisIndex(tokens, emphasis) : spec.mark === "script" ? keyWordOf(tokens) : -1;
  return { at: span.from, text: tokens.join("").trim(), key, word: key >= 0 ? tokens[key].trim() : null, colour: key >= 0 ? st.captions.highlight : null, preset: st.captions.preset, mark: spec.mark, ...(override && "emphasis" in override ? { pick: override.emphasis ?? null } : {}) };
}

/** The caption plan the composition draws for these props (ClipComposition.tsx ClipCompositionView). */
export function planOf(props: Props, words: Words, fallbackStyle: EdlStyle): Plan {
  const { edl } = props;
  const style = edl.style ?? fallbackStyle;
  const theme = resolveTheme(edl);
  const capSpec = captionStyle(style.captions.preset);
  const pageWords = props.captionWords ?? capSpec.maxWords;
  const pageMs = capSpec.pageMs;
  const card = edl.endCard && (!theme || theme.layout.outro !== "none") ? edl.endCard : null;
  const tl = timeline(edl);
  const cardFrom = card ? tl.durationFrames - Math.round(END_CARD_SEC * FPS) + 9 : Infinity;
  const linesClearCaptions = theme?.typography.titleAnimation !== "letters" && theme?.typography.captionPreset !== "vox";
  const all = props.captionsOn ? captionPages(edl, words, FPS, pageMs, pageWords) : [];
  const drawn = props.captionsOn ? clearOfText(all, linesClearCaptions ? edl : { text: [] }, FPS, cardFrom) : [];
  const emphasis = props.emphasis ?? edl.emphasis;
  return {
    theme: edl.theme?.id ?? null, preset: style.captions.preset, highlight: style.captions.highlight,
    emphasis: emphasis ?? null, captionsOn: props.captionsOn,
    pages: all.map((p) => pagePlan(p, edl, style, emphasis)),
    drawn: drawn.map((p) => p.from),
  };
}

/** A Content Studio cut's plan, from the props the export gets. */
const studioPlan = (edl: Edl, clips: ClipForEdl[], api: KeyWordApi): Plan => {
  const sources = Object.fromEntries(sourcesOf(clips).map((s) => [s.clipId, s]));
  return planOf(exportProps({ edl, sources, musicUrl: null, voiceUrls: {}, cleanAudio: {}, watermarkUrl: null }), wordsOf(clips), api.fallbackStyle);
};

export type Outcome = { plan: Plan; notes?: string[] };

// --------------------------------------------------------------- scenarios ----

/** Every scenario, by name. Each path's scenarios are prefixed with its number in the task (1 to 8). */
export function runScenarios(api: KeyWordApi): Record<string, Outcome> {
  const out: Record<string, Outcome> = {};
  const put = (name: string, edl: Edl, clips: ClipForEdl[], notes?: string[]) => { out[name] = { plan: studioPlan(edl, clips, api), ...(notes ? { notes } : {}) }; };

  // 1. A new cut from a brief.
  const marked = api.newCutFromBrief(raw(["sourdough", "loaves"]), NUMBERS, { prompt: PROMPT });
  const unmarked = api.newCutFromBrief(raw([]), NUMBERS, { prompt: PROMPT });
  const none = api.newCutFromBrief(raw([]), PLAIN, { prompt: PROMPT });
  const offered = api.newCutFromBrief(raw(["Sourdough", "flour"]), NUMBERS, { prompt: PROMPT }); // "flour" was never said
  const preset = api.newCutFromBrief(raw(["sourdough", "loaves"]), NUMBERS, { prompt: PROMPT, preset: PRESET });
  const presetNone = api.newCutFromBrief(raw([]), PLAIN, { prompt: PROMPT, preset: PRESET });
  put("1 brief: model marks two words", marked, NUMBERS, marked.notes);
  put("1 brief: model marks none, numbers and a name said", unmarked, NUMBERS);
  put("1 brief: model marks none, nothing to pick", none, PLAIN);
  put("1 brief: a mark that was never said", offered, NUMBERS);
  put("1 brief: brand preset, model marks two words", preset, NUMBERS);
  put("1 brief: brand preset, nothing to pick", presetNone, PLAIN);
  // The same new cuts with one theme picked on them, so the key words are compared in one look whatever the default
  // theme of a new cut is.
  const showroomOn = (edl: Edl, clips: ClipForEdl[]) => applyTheme(edl, themeById("showroom")!, { words: wordsOf(clips) });
  const pickedShowroom: [string, Edl, ClipForEdl[]][] = [
    ["model marks two words", showroomOn(marked, NUMBERS), NUMBERS], ["model marks none, numbers and a name said", showroomOn(unmarked, NUMBERS), NUMBERS],
    ["model marks none, nothing to pick", showroomOn(none, PLAIN), PLAIN], ["a mark that was never said", showroomOn(offered, NUMBERS), NUMBERS],
  ];
  for (const [label, edl, clips] of pickedShowroom) put(`1 brief: ${label}, Showroom picked`, edl, clips);

  // 2. The one-screen editor: one drop, a theme pick and a caption style pick from the settings (themePatch).
  const start = stored(NUMBERS, { emphasis: pickEmphasis(validateEdl(raw([]), NUMBERS).edl, wordsOf(NUMBERS), ["sourdough"]) });
  const startPlain = stored(PLAIN, {});
  const creative = (captions: Creative["captions"]): Creative => ({ ...DEFAULT_CREATIVE, captions });
  const quick = (fn: typeof quickCut, base: Edl, themeId: string, captions: Creative["captions"], clips: ClipForEdl[]) => {
    const cut = fn(base, themeById(themeId)!, sourcesOf(clips), { scenes: false });
    const patch = themePatch(creative(captions));
    return { edl: patch && cut.edl.theme ? setThemeOverride(cut.edl, patch, { words: wordsOf(clips) }) : cut.edl, notes: cut.notes };
  };
  for (const [fn, label] of [[quickCut, "quickCut"], [quickLook, "quickLook"]] as const) {
    for (const themeId of ["bold-hook", "showroom", "mograph", "socia-brand"]) {
      for (const captions of ["style", "highlight", "karaoke", "script", "punch"] as const) {
        const a = quick(fn, start, themeId, captions, NUMBERS);
        put(`2 ${label}: ${themeId}, captions ${captions}, emphasis stored`, a.edl, NUMBERS, a.notes);
        const b = quick(fn, startPlain, themeId, captions, PLAIN);
        put(`2 ${label}: ${themeId}, captions ${captions}, no emphasis`, b.edl, PLAIN, b.notes);
      }
    }
  }

  // 3. The editor: a stored cut opened, then a change that has nothing to do with the key words, then committed.
  const storedThemeless = stored(NUMBERS, { style: STORED_STYLE, emphasis: ["sourdough", "two"] });
  const storedNoStyle = stored(NUMBERS, { emphasis: ["sourdough", "two"] });
  const storedShowroom = stored(NUMBERS, { theme: { id: "showroom" }, emphasis: ["sourdough", "two"] });
  const storedShowroomEmpty = stored(PLAIN, { theme: { id: "showroom" } });
  const editorInputs: [string, Edl, ClipForEdl[]][] = [
    ["stored, no theme, own style", storedThemeless, NUMBERS], ["stored, no theme, no style", storedNoStyle, NUMBERS],
    ["stored, Showroom", storedShowroom, NUMBERS], ["stored, Showroom, no emphasis", storedShowroomEmpty, PLAIN],
    ["new cut, model marked", marked, NUMBERS], ["new cut, nothing to pick", none, PLAIN], ["new cut, Showroom picked", pickedShowroom[0][1], NUMBERS],
  ];
  for (const [label, edl0, clips] of editorInputs) {
    const w = wordsOf(clips);
    const opened = api.openStored(edl0, w);
    put(`3 editor: ${label}, opened`, opened, clips);
    const st = opened.style ?? api.fallbackStyle;
    put(`3 editor: ${label}, cuts swapped`, { ...opened, segments: [opened.segments[1], opened.segments[0], ...opened.segments.slice(2)] }, clips);
    put(`3 editor: ${label}, brand colour changed`, api.styleChange(opened, { accent: "#123456" }, w), clips);
    put(`3 editor: ${label}, text background changed`, api.styleChange(opened, { textBox: "light" }, w), clips);
    put(`3 editor: ${label}, font changed`, api.styleChange(opened, { font: "anton" }, w), clips);
    put(`3 editor: ${label}, caption size changed`, api.styleChange(opened, { captions: { ...st.captions, size: "l" } }, w), clips);
    put(`3 editor: ${label}, highlight colour changed`, api.styleChange(opened, { captions: { ...st.captions, highlight: "#00e5ff" } }, w), clips);
    for (const id of ["classic", "highlight", "karaoke", "script", "editorial", "subtitle"] as const) put(`3 editor: ${label}, caption style ${id}`, api.pickCaptionStyle(opened, id, w), clips);
    // The highlight switch (ClipBuilder toggleEmphasis): off clears the words, on picks numbers and names.
    const off = (() => { const { emphasis: _e, ...rest } = opened; void _e; return rest as Edl; })();
    put(`3 editor: ${label}, highlight switch off`, off, clips);
    const list = pickEmphasis(off, w);
    put(`3 editor: ${label}, highlight switch on again`, list.length ? { ...off, emphasis: list } : off, clips);
  }

  // 4. Tell SOCIA (applyOps): caption styles with key words, the highlight colour, and turning captions down.
  const opsInputs: [string, Edl, ClipForEdl[]][] = [
    ["stored, no theme, own style", storedThemeless, NUMBERS], ["stored, no theme, no style", storedNoStyle, NUMBERS],
    ["stored, Showroom", storedShowroom, NUMBERS], ["new cut, model marked", marked, NUMBERS], ["new cut, nothing to pick", none, PLAIN],
    ["new cut, Showroom picked", pickedShowroom[0][1], NUMBERS],
  ];
  const opsList: [string, EditOp[]][] = [
    ["highlight preset", [{ op: "caption_style", preset: "highlight" }]],
    ["highlight preset and colour", [{ op: "caption_style", preset: "highlight", highlight: "#ff0000" }]],
    ["karaoke preset", [{ op: "caption_style", preset: "karaoke" }]],
    ["karaoke preset and colour", [{ op: "caption_style", preset: "karaoke", highlight: "#00ff00" }]],
    ["highlight colour only", [{ op: "caption_style", highlight: "#abcdef" }]],
    ["script preset", [{ op: "caption_style", preset: "script" }]],
    ["classic preset", [{ op: "caption_style", preset: "classic" }]],
    ["subtitle preset", [{ op: "caption_style", preset: "subtitle" }]],
    ["captions off", [{ op: "captions", on: false }]],
    ["captions off then on", [{ op: "captions", on: false }, { op: "captions", on: true }]],
    ["accent only", [{ op: "accent", color: "#123456" }]],
  ] as [string, EditOp[]][];
  for (const [label, edl0, clips] of opsInputs) {
    for (const [what, ops] of opsList) {
      const r = applyOps(edl0, ops, instructClips(clips));
      put(`4 tell: ${label}, ${what}`, r.edl, clips, [...r.done, ...r.skipped]);
    }
  }

  // 5. Make it again: on a new cut, and on stored cuts.
  const brief = { prompt: PROMPT, reference: null, referenceName: null };
  const storedBrief = stored(NUMBERS, { brief, style: STORED_STYLE, emphasis: ["sourdough"] });
  const storedBriefShowroom = stored(NUMBERS, { brief, theme: { id: "showroom", overrides: { typography: { captionPreset: "highlight", highlight: "#ff3ab0" } } }, emphasis: ["sourdough"] });
  const storedBriefOff = stored(NUMBERS, { brief, theme: { id: "bold-hook" }, captions: null, captionsOff: true, emphasis: ["sourdough"] });
  const storedYield = stored(NUMBERS, { style: STORED_STYLE, emphasis: ["sourdough"] });
  const againInputs: [string, Edl][] = [
    ["new cut, model marked", marked], ["new cut, model marked none", unmarked], ["new cut, brand preset", preset],
    ["new cut, Showroom picked", pickedShowroom[0][1]],
    ["stored brief cut, no theme", storedBrief], ["stored brief cut, Showroom with a highlight override", storedBriefShowroom],
    ["stored brief cut, captions off", storedBriefOff], ["stored post cut, no brief", storedYield],
  ];
  for (const [label, row] of againInputs) {
    put(`5 again: ${label}, new marks`, api.makeItAgain(row, raw(["bake", "fast"]), NUMBERS), NUMBERS);
    put(`5 again: ${label}, no marks`, api.makeItAgain(row, raw([]), NUMBERS), NUMBERS);
    put(`5 again: ${label}, nothing to pick`, api.makeItAgain(row, raw([]), PLAIN), PLAIN);
  }

  // 6. A theme pick (the Theme strip and the theme op apply it; a change on top is an override).
  for (const t of THEMES) {
    const themeInputs: [string, Edl, ClipForEdl[]][] = [["emphasis stored", storedThemeless, NUMBERS], ["no emphasis", stored(PLAIN, { style: STORED_STYLE }), PLAIN]];
    for (const [label, edl0, clips] of themeInputs) {
      const w = wordsOf(clips);
      const themed = applyTheme(edl0, t, { words: w });
      put(`6 theme: ${t.id}, ${label}`, themed, clips);
      put(`6 theme: ${t.id}, ${label}, highlight colour override`, setThemeOverride(themed, { typography: { highlight: "#00ff00" } }, { words: w }), clips);
      put(`6 theme: ${t.id}, ${label}, script preset override`, setThemeOverride(themed, { typography: { captionPreset: "script" } }, { words: w }), clips);
      put(`6 theme: ${t.id}, ${label}, highlight preset override`, setThemeOverride(themed, { typography: { captionPreset: "highlight" } }, { words: w }), clips);
    }
  }

  // 7. The script caption style: Showroom's own, and "Script key word" picked on any cut, emphasis empty and set,
  // and on one caption only (a per-caption style).
  const showroom = themeById("showroom")!;
  for (const [label, emphasis] of [["emphasis empty", undefined], ["emphasis set", ["sourdough", "two"]], ["emphasis with a word not said", ["flour"]]] as [string, string[] | undefined][]) {
    const base = stored(NUMBERS, emphasis ? { emphasis } : {});
    put(`7 script: Showroom theme, ${label}`, applyTheme(base, showroom, { words: wordsOf(NUMBERS) }), NUMBERS);
    put(`7 script: script preset on a stored style, ${label}`, { ...base, style: withCaptionStyle(STORED_STYLE, "script") }, NUMBERS);
    put(`7 script: script preset, no style stored, ${label}`, { ...base, style: withCaptionStyle(api.fallbackStyle, "script") }, NUMBERS);
    const pages = captionPages(base, wordsOf(NUMBERS));
    const first = pages[0]?.key;
    if (first) put(`7 script: one caption set to script, ${label}`, { ...base, style: STORED_STYLE, captionOverrides: { [first]: { preset: "script" } } }, NUMBERS);
    if (first) put(`7 script: one caption's key word picked by the person, ${label}`, { ...base, style: withCaptionStyle(STORED_STYLE, "editorial"), captionOverrides: { [first]: { emphasis: "bake" } } }, NUMBERS);
  }

  // 8. The AI Clipper: the picker's marks checked against what was said, stored, read back, drawn by the clip's style.
  const talk = say("So last year we sold twelve thousand loaves from one tiny oven in Nashville and honestly the secret is a forty eight hour sourdough that nobody else in town bothers to make because it takes forever.", 0.5, 0.42);
  for (const [label, marks] of [["picker marks", ["sourdough", "Nashville", "oven"]], ["picker marks none", []], ["picker marks a word not said", ["flour", "sourdough"]]] as [string, string[]][]) {
    const picks = checkPicks({ clips: [{ start: 0.5, end: 15, title: "The secret", hook: "h", score: 8, reason: "r", emphasis: marks }] }, talk, { maxClips: 3, lengths: ["under30"], clipType: "best" }).picks;
    const kept = readEmphasis(JSON.parse(JSON.stringify(picks[0]?.emphasis ?? [])));
    const p = picks[0];
    const edl: Edl = {
      version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 0, max: 60 },
      segments: p ? [{ id: "cut-1", clipId: "source", in: p.startMs / 1000, out: p.endMs / 1000, role: "body", note: "" }] : [],
      text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
      style: api.clipperStyle,
    };
    out[`8 clipper: ${label}`] = { plan: planOf({ edl, captionsOn: true, captionWords: 4, emphasis: kept }, { source: talk }, api.fallbackStyle), notes: [`checked: ${checkEmphasis(marks, talk.map((x) => x.text)).join(",")}`, `stored: ${kept.join(",")}`] };
    const headline: Edl = { ...edl, text: [{ id: "title", at: 0, end: 3, text: "The secret", role: "opening", presetId: "clip_headline" }] };
    out[`8 clipper: ${label}, headline look`] = { plan: planOf({ edl: headline, captionsOn: true, captionWords: 4, emphasis: kept }, { source: talk }, api.fallbackStyle) };
  }
  return out;
}
