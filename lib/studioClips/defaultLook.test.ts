import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scriptBeats } from "@/lib/assistant/editorBrief";
// The clean default for on-screen text (Noah's editor brief, 2026-11-29, sections 3, 4, 9, 10 and acceptance test
// 12), under the ruling on PR #439: new defaults apply to newly built cuts only; a stored cut renders and saves
// exactly as before. Proved on the build pipeline's pure steps, starting from the cut on the live site that showed
// the problem: a Showroom cut, a dark text box and boxed captions, the line "day 1 of 30" as a Caption at 8 to
// 12.8 s, a picture graphic nobody asked for, and the account's colours given to the model as "text #F2F1EC on
// #07080A". What a NEW cut from that brief gets, and that the STORED cut itself draws as it did.
import { describe, expect, it } from "vitest";
import type { VideoStyle } from "../videoStyle";
import { shaped, withDefaultTheme } from "./server";
import { revalidateEdl, validateEdl, type ClipForEdl, type RawEdl } from "./edl";
import type { AccountContext } from "./analysis";
import { edlStyleFromVideoStyle, sheetFromVideoStyle, styleLines, styleName, withStyle } from "./styleTemplates";
import { briefQuotedLines, keepBriefWords } from "./briefIntent";
import { CAPCUT_STYLE, DEFAULT_STYLE, LEGACY_STYLE, captionBoxOf, captionEdgeChoice, captionEdgeDrawn, captionFontOf, captionStyle, pinCaptionLook, sanitizeStyle, withCaptionStyle, type EdlStyle } from "./style";
import { DEFAULT_THEME_ID, LEGACY_THEME_ID, THEMES, themeById } from "./themes";
import { applyTheme, effectiveStyle, overridesForStyle, resolveTheme, setThemeOverride, styleFromTheme } from "./themes/apply";
import { DEFAULT_CREATIVE, recommend, settingsInForce, wantsPictures } from "./creative";
import { cleanBreakdown, referenceStyle } from "./reference";
import { overlayStyle } from "./overlay";
import { applyOps } from "./instruct";
import { asNewCut, keepPersonLines } from "./newCut";
import { askedOf, joinText, settingsOf, storedAskedOf, type BriefParts } from "./briefParts";
import { LIVE_TYPE_PILL, letterEm, liveTypeBleed, liveTypeLook, liveTypeSize, textBackgroundReach, wordEm } from "./liveType";
import { endCardDraw, endCardFace, endCardLookOf } from "./endCardLook";
import { cleanEndCard, teachEdit } from "./teach";
import { applyHouseStyle } from "./houseStyle";
import { captionPages } from "./timeline";
import { CLIPPER_STYLE } from "@/lib/clipper/captionLook";
import { TEXT_PRESETS, designedLine, presetForLine, presetForRole, presetInStyle, presetOf } from "@/lib/textPresets";
import type { Edl, EdlBrief, TranscriptWord } from "./types";

const clip = (id: string, position: number, words: TranscriptWord[] | null = null): ClipForEdl => ({ id, position, durationSec: 6, words, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: Boolean(words?.length) });
const clips = [clip("c1", 0), clip("c2", 1), clip("c3", 2)];
/** A style whose captions were set to "Same as the text". */
const CLEAN_FOLLOW: EdlStyle = { ...DEFAULT_STYLE, font: "inter", captions: { ...DEFAULT_STYLE.captions, font: undefined, followFont: true } };
const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };
const PROMPT = 'Put one line on screen, "day 1 of 30", all lowercase, and add captions.';

// The account's look as SOCIA read it from its Reels (the repro's "Your colours: text #F2F1EC on #07080A").
const own = {
  version: 1, read_at: "2026-11-28T00:00:00Z", sources: [{ id: "a", from: "own" }],
  measured: { own: { seconds: 30, cutsPer10s: 3, palette: [] }, competitors: { seconds: null, cutsPer10s: null } },
  identity: { background: "#07080A", text: "#F2F1EC", accent: "#B29377", key: "#B29377", palette: [], font: "sans", type: "Heavy, tight-set sans-serif in sentence case", logo: { spot: "none", what: "" }, characters: "", stage: "", formats: [] },
  structure: { hooks: [], pacing: "", spines: [], endings: [] }, limitations: [], confirmed_at: null,
} as unknown as VideoStyle;
/** The account-style block as a sheet saved before 2026-11-29 gave it to the model, background colour and all. */
const SAVED_SHEET = { direction: {}, notes: ["Your colours: text #F2F1EC on #07080A, key words in #B29377."] };
/** The brief the model got: the person's prompt and the account-style block (app/api/studio/projects/[id]/brief). */
const BRIEF = `${PROMPT}\n${styleLines(SAVED_SHEET, { name: "Follow this account's style", hasDirection: true })}`;

/** The model's answer: three shots and the one line it was asked for, as a middle line. */
const raw = (text: RawEdl["text"], more: Partial<RawEdl> = {}): RawEdl => ({
  targetSec: { min: 10, max: 20 },
  segments: [{ clipId: "c1", in: 0, out: 5, role: "opener" }, { clipId: "c2", in: 0, out: 5, role: "body" }, { clipId: "c3", in: 0, out: 5, role: "ending" }],
  text, enhance: [], cta: null, music: null, caption: "Day 1.", notes: [], ...more,
});

/** A NEW cut from a brief, the way buildFromBrief makes it: shaped, the account's look as its preset, themed, made new. */
function briefCut(text: RawEdl["text"], prompt = BRIEF, more: Partial<RawEdl> = {}, account = acct): Edl {
  const preset = { style: edlStyleFromVideoStyle(own)!, width: 1080, height: 1920 };
  const edl = shaped(raw(text, more), clips, account, prompt, "process", null, true, prompt);
  edl.style = preset.style;
  edl.captions = { source: "transcript" };
  return asNewCut(withDefaultTheme(edl, clips, preset.style), { brief: prompt });
}

/** The repro cut as it is STORED: Showroom, dark text box, boxed captions, the line as a Caption, a picture graphic, an ending in the old look. */
function storedRepro(): Edl {
  const showroom = themeById("showroom")!;
  const st = styleFromTheme(showroom);
  return {
    version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 10, max: 20 },
    segments: [{ id: "s1", clipId: "c1", in: 0, out: 5, role: "opener", note: "" }, { id: "s2", clipId: "c2", in: 0, out: 5, role: "body", note: "" }, { id: "s3", clipId: "c3", in: 0, out: 5, role: "ending", note: "" }],
    text: [{ id: "t1", at: 8, end: 12.8, text: "day 1 of 30", role: "mid", presetId: "caption_bar" }],
    captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "Day 1.", notes: [],
    style: { ...st, textBox: "dark", captions: { ...st.captions, box: true } },
    theme: { id: "showroom" },
    scenes: [{ id: "g1", kind: "line", key: "c2@0", dur: 2, text: "thirty days of this" }],
    endCard: { location: "Nashville, Tennessee", cta: "ORDER NOW", site: "" },
  };
}

/** What makes a look decorative: a box behind lines or captions, a script or italic face, a rule, a glow. */
function expectClean(style: EdlStyle) {
  expect(["none", "plain", "outline"]).toContain(style.textBox);
  expect(style.captions.box).toBe(false);
  expect(["none", "plain", "outline"]).toContain(captionBoxOf(style));
  for (const f of [style.font, captionFontOf(style)]) expect(["kaushan", "serif", "playfair"]).not.toContain(f);
  expect(["script", "boxed", "subtitle"]).not.toContain(style.captions.preset);
  expect(captionStyle(style.captions.preset).mark).not.toBe("motion");
}

describe("the repro (A12): what a NEW cut from that brief gets", () => {
  const edl = briefCut([{ at: 8, end: 12.8, text: "day 1 of 30", role: "mid" }]);
  it("the Clean theme, the clean text look written in, and marked as a new cut", () => {
    expect(DEFAULT_THEME_ID).toBe("clean");
    expect(edl.theme?.id).toBe("clean");
    expect(edl.textLook).toBe("clean");
    expectClean(edl.style!);
    expect(edl.style!.textBox).toBe("none");
    expect(edl.style!.accent).toBe("#b29377"); // the brand colour, for the ask and brand-coloured choices only
    // The captions carry their own face and edge, on the style and on the theme (A9).
    expect(edl.style!.captions).toMatchObject({ font: edl.style!.font, textBox: "none", box: false });
    expect(resolveTheme(edl)!.typography).toMatchObject({ captionFont: edl.style!.font, captionTextBox: "none" });
  });
  // Until 2026-12-23 this line was drawn plain, with no italic (Noah's editor brief, 2026-11-29). Noah's word on
  // 2026-12-23 made designed text the default for a line nobody gave a look: a bold lead over its key words in the
  // italic serif. The words are still the brief's, letter for letter, and there is still no box.
  it("its one line is the brief's, word for word, drawn as designed text: no box, white with the soft shadow, a bold lead over an italic serif key", () => {
    expect(edl.text.map((t) => t.text)).toEqual(["day 1 of 30"]);
    expect(edl.text.map((t) => [t.presetId, t.designed])).toEqual([["hook_pair", true]]);
    expect(designedLine("day 1 of 30")).toBe("day 1\nof 30");
    for (const t of edl.text) {
      const p = presetInStyle(presetOf(t), edl.style!.font, edl.style!.textBox, edl.style!.accent);
      expect(p.box.kind).toBe("shadow");
      expect(p.lead?.font.italic).toBeFalsy();
      expect(p.font.italic).toBe(true);
      expect(p.color).toBe("#ffffff");
    }
  });
  it("its captions are drawn with the soft shadow and no box, and the Caption edge control shows exactly that", () => {
    expect(captionEdgeDrawn(edl.style!)).toBe("shadow");
    expect(captionEdgeChoice(edl.style!)).toBe("none");
  });
  it("no picture graphic: the real gate (QuickEdit's /visuals step) says no for this brief, with words to draw from", () => {
    expect(edl.scenes ?? []).toEqual([]);
    expect(DEFAULT_CREATIVE.graphics).toBe("off");
    expect(wantsPictures(settingsInForce(recommend({ prompt: BRIEF }).creative, {}), true)).toBe(false);
    // Words never switch graphics (2026-11-30): only the graphics control or a chosen style does.
    expect(wantsPictures(settingsInForce(recommend({ prompt: "add some pictures of the places I talk about" }).creative, {}), true)).toBe(false);
    expect(wantsPictures(settingsInForce(recommend({ prompt: BRIEF }).creative, { graphics: "some" }), true)).toBe(true);
    expect(wantsPictures(settingsInForce(recommend({ prompt: BRIEF }).creative, { graphics: "lots" }), false)).toBe(false);
    expect(recommend({ prompt: "no graphics please" }).creative.graphics).toBeUndefined();
  });
  it("the account-style block never tells the model the page colour as a text background", () => {
    expect(BRIEF).toContain("Your colours: text #F2F1EC, key words in #B29377.");
    expect(BRIEF).not.toContain("#07080A");
    const colours = sheetFromVideoStyle(own)!.notes.find((n) => n.startsWith("Your colours"))!;
    expect(colours).toBe("Your colours: text #F2F1EC, key words in #B29377.");
    expectClean(edlStyleFromVideoStyle(own)!);
  });
});

describe("the repro (A12): the STORED cut itself draws and saves as it did", () => {
  const stored = storedRepro();
  const saved = revalidateEdl(stored, clips).edl;
  it("a save keeps its look: the style, the theme, the line's look and time, the graphic, the ending; it never becomes a new cut", () => {
    expect(saved.style).toEqual(stored.style);
    expect(saved.theme).toEqual(stored.theme);
    expect(saved.text).toEqual(stored.text);
    expect(saved.scenes).toHaveLength(1);
    expect(saved.endCard).toEqual(stored.endCard);
    expect(saved.textLook).toBeUndefined();
  });
  it("its live-type line (Showroom's letters) is drawn as before: the dark pill, the shadow, the rule, one line (A5)", () => {
    const showroom = resolveTheme(saved)!;
    expect(showroom.typography.titleAnimation).toBe("letters");
    const look = liveTypeLook({ textBox: saved.style!.textBox, accent: saved.style!.accent, themePill: showroom.typography.titlePill, themeRule: showroom.typography.titleRule, follow: saved.textLook === "clean" });
    expect(look).toEqual({ fill: LIVE_TYPE_PILL, ink: "#fff", edge: "shadow", rule: true, wrap: false });
    // Whatever the text background says on a stored cut: an outline or a light box drew the same dark pill, and still does.
    for (const textBox of ["outline", "light", "accent", "plain"] as const) expect(liveTypeLook({ textBox, accent: "#b29377", themePill: true, themeRule: true, follow: false })).toEqual(look);
  });
  it("its captions keep their box, its ending keeps the bold capitals", () => {
    expect(captionEdgeDrawn(saved.style!)).toBe("box");
    expect(endCardDraw(saved.endCard!, saved.style!)).toEqual({ look: "bold" });
  });
});

describe("stored cuts keep their fallbacks (A2, A3, A4, A6)", () => {
  it("an old cut with no theme opens in Showroom, as before, and its words stay (A2)", () => {
    expect(LEGACY_THEME_ID).toBe("showroom");
    const base = shaped(raw([{ at: 0, end: 2, text: "fresh bread", role: "opening" }]), clips, acct, null, "process", null);
    const old = { ...base, theme: undefined, style: { ...LEGACY_STYLE, textBox: "outline" as const } };
    const opened = applyTheme(old, themeById(LEGACY_THEME_ID)!);
    expect(opened.theme).toEqual({ id: "showroom" });
    expect(opened.text.map((t) => t.text)).toEqual(old.text.map((t) => t.text));
    expect(opened.textLook).toBeUndefined();
  });
  it("a cut with no style draws in the look stored cuts always had (A3)", () => {
    expect(LEGACY_STYLE).toEqual({ font: "inter", accent: "#5b4bd6", textBox: "dark", captions: { position: "bottom", size: "m", box: true, uppercase: false, preset: "classic", highlight: "#ffd60a" } });
    expect(effectiveStyle({})).toEqual(LEGACY_STYLE);
  });
  it("a stored line with no look keeps the look it renders with on save; a line SOCIA just wrote is designed text, plain only when too long (A4, changed 2026-12-23)", () => {
    const lines = [{ at: 0, end: 2, text: "the cleanest\nfade", role: "opening" }, { at: 5, end: 7, text: "Book today", role: "cta" }];
    const savedLines = validateEdl(raw(lines), clips).edl.text;
    expect(savedLines.map((t) => t.presetId)).toEqual([presetOf({ role: "opening" }).id, presetOf({ role: "cta" }).id]);
    expect(savedLines.map((t) => t.presetId)).toEqual([presetForRole("opening").id, "callout_box"]);
    const fresh = validateEdl(raw(lines), clips, { fresh: true }).edl.text;
    expect(fresh.map((t) => t.presetId)).toEqual(["hook_pair", "hook_pair"]);
    expect(fresh.every((t) => t.designed === true)).toBe(true);
    expect(savedLines.some((t) => t.designed)).toBe(false);
    const long = validateEdl(raw([{ at: 0, end: 3, text: "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", role: "opening" }]), clips, { fresh: true }).edl.text;
    // A full-sentence hook is designed text too, every word as written: its bold lead wraps (2026-12-23; it had fallen to the small Caption).
    expect(long.map((t) => [t.presetId, t.designed, t.text, t.shortened])).toEqual([["hook_pair", true, "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", undefined]]);
    // Only words too long to set that way keep the plain look.
    const longer = validateEdl(raw([{ at: 0, end: 3, text: "this is a very long line of words that keeps going well past what one bold lead and a key can hold", role: "opening" }]), clips, { fresh: true }).edl.text;
    expect(longer.map((t) => [t.presetId, t.designed])).toEqual([["caption_bar", undefined]]);
    expect(presetForLine("opening", "the cleanest\nfade").id).toBe("hook_title");
  });
  it("a stored partial style fills in the stored-data fallback, not the new default (A6)", () => {
    expect(sanitizeStyle({})).toEqual(LEGACY_STYLE);
    expect(sanitizeStyle({ font: "anton", captions: {} })).toEqual({ ...LEGACY_STYLE, font: "anton" });
    expect(sanitizeStyle({ textBox: "glitter" })!.textBox).toBe("dark");
    // New cuts never reach the fallback: they are written with every value, the captions' own included.
    expect(sanitizeStyle(DEFAULT_STYLE)).toEqual(DEFAULT_STYLE);
  });
});

describe("other ways a new cut starts", () => {
  it("a reference with no readable box gets none; one that shows a box keeps it; the captions take its face", () => {
    const b = { summary: "s", hook: "h", pace: "p", ending: "e", beats: [{ start: 0, end: 3, shows: "dough" }], text: { position: "top", box: "??", uppercase: false, size: "m", font: "anton", accent: "" }, captions: true };
    expectClean(referenceStyle(cleanBreakdown(b, 10)!, undefined));
    expect(referenceStyle(cleanBreakdown(b, 10)!, undefined).captions.font).toBe("anton");
    expect(referenceStyle(cleanBreakdown({ ...b, text: { ...b.text, box: "dark" } }, 10)!, undefined)).toMatchObject({ textBox: "dark", captions: { box: true } });
  });
  it("text SOCIA puts on a rated video is the clean default on dark footage too", () => {
    expectClean(overlayStyle({ preset: null, brightness: "dark" }));
  });
  it("the Clean theme asks for no decoration, and is the clean default's look", () => {
    const t = themeById("clean")!;
    expect(THEMES[0].id).toBe("clean");
    expect(t.typography).toMatchObject({ textBox: "none", pill: false, captionPreset: "classic", captionAnimation: "none", titlePreset: "hook_title", titleAnimation: "settle", titleRule: false, titlePill: false });
    expect(t.typography.scriptFont).toBeUndefined();
    expect(t.pacing.hook).toBe(false);
    const { animation: _a, ...caps } = styleFromTheme(t).captions; void _a;
    const { font: _f, textBox: _b, ...defaultCaps } = DEFAULT_STYLE.captions; void _f; void _b;
    expect({ ...styleFromTheme(t), captions: caps }).toEqual({ ...DEFAULT_STYLE, captions: defaultCaps });
  });
});

describe("captions and on-screen text style apart (A9, brief section 4)", () => {
  const lineLook = (e: Edl) => ({ font: e.style!.font, textBox: e.style!.textBox, words: e.text.map((t) => [t.text, t.presetId, t.slot ?? null]) });
  it("on a new cut, changing the lines' font or background leaves the captions' own", () => {
    const edl = briefCut([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]);
    const capsBefore = { font: captionFontOf(edl.style!), edge: captionBoxOf(edl.style!) };
    const changed = setThemeOverride(edl, { typography: { font: "poppins", textBox: "dark" } });
    expect(changed.style!.font).toBe("poppins");
    expect({ font: captionFontOf(changed.style!), edge: captionBoxOf(changed.style!) }).toEqual(capsBefore);
    // The editor's own change (no theme or a theme) pins them the same way; a stored cut is left to its fallback.
    const st = { ...LEGACY_STYLE };
    expect(pinCaptionLook(st, { font: "poppins" }, true).captions).toMatchObject({ font: "inter", textBox: "dark" });
    expect(pinCaptionLook(st, { font: "poppins" }, false)).toEqual({ font: "poppins" });
  });
  it("captions set to \"Same as the text\" keep following the text through later font changes", () => {
    const edl = briefCut([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]);
    // No theme: the editor's own change.
    const st = { ...edl.style!, captions: { ...edl.style!.captions, font: undefined, followFont: true as const } };
    const p = pinCaptionLook(st, { font: "poppins" }, true);
    expect(p.captions?.font).toBeUndefined();
    expect(captionFontOf({ ...st, ...p } as EdlStyle)).toBe("poppins");
    // It survives a save.
    expect(sanitizeStyle({ ...st, ...p })!.captions.followFont).toBe(true);
    // On a theme: "Same as the text" is recorded on the theme, and a later font change reaches the captions.
    const follow = setThemeOverride(edl, { typography: { captionFont: undefined, captionFollow: true } });
    expect(follow.style!.captions.followFont).toBe(true);
    const pinned = pinCaptionLook(follow.style!, { font: "anton" }, true);
    const after = setThemeOverride(follow, { typography: { font: "anton", ...(pinned.captions?.font ? { captionFont: pinned.captions.font } : {}) } });
    expect(captionFontOf(after.style!)).toBe("anton");
    // Picking a face again ends it.
    expect(pinCaptionLook({ ...st, captions: { ...st.captions, font: "inter" } }, { font: "poppins" }, true).captions?.font).toBe("inter");
    expect(withCaptionStyle(st, "script").captions.followFont).toBeUndefined();
  });
  it("a caption style or caption font changes only the captions, and never re-applies the theme", () => {
    const edl = briefCut([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]);
    const before = lineLook(edl);
    const next = withCaptionStyle(edl.style!, "script");
    const styled = setThemeOverride(edl, { typography: { captionFont: next.captions.font, captionTextBox: next.captions.textBox, captionPreset: "script", pill: next.captions.box } });
    expect(lineLook(styled)).toEqual(before);
    expect(styled.segments).toEqual(edl.segments);
    expect(captionFontOf(styled.style!)).toBe("intertight");
  });
  it("a cut saved before captions had their own face draws its captions in the video's font and edge", () => {
    const old = sanitizeStyle({ font: "anton", textBox: "outline", captions: { position: "bottom", size: "m", box: false, preset: "classic" } })!;
    expect(old.captions.font).toBeUndefined();
    expect(captionFontOf(old)).toBe("anton");
    expect(captionEdgeDrawn(old)).toBe("outline");
  });
  it("a new cut from a preset or reference sized s or l draws its captions that size once, as before the PR", () => {
    // The renderer (ClipComposition CaptionPage) lays captions out at captions.size and multiplies by the theme's sizeScale.
    for (const size of ["s", "l"] as const) {
      const st: EdlStyle = { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, size } };
      const kept = withDefaultTheme(shaped(raw([]), clips, acct, null, "process", null), clips, st);
      const t = resolveTheme(kept)!;
      // Before this PR: the kept style on the cut alone, the default theme's own scale.
      expect(kept.style!.captions.size).toBe(size);
      expect(t.typography.sizeScale).toBe(themeById(DEFAULT_THEME_ID)!.typography.sizeScale);
      // A later unrelated look change keeps the size.
      const later = setThemeOverride(kept, { color: { accent: "#123456" } });
      expect(later.style!.captions.size).toBe(size);
      expect(resolveTheme(later)!.typography.sizeScale).toBe(t.typography.sizeScale);
      // Changing the size later records the size, not a second scale.
      const big = applyOps(later, [{ op: "caption_style", size: size === "s" ? "l" : "s" }], []).edl;
      expect(big.style!.captions.size).toBe(size === "s" ? "l" : "s");
      expect(resolveTheme(big)!.typography.sizeScale).toBe(t.typography.sizeScale);
    }
    // A stored theme cut with no caption size changes size the way it always did.
    const stored = applyTheme(shaped(raw([]), clips, acct, null, "process", null), themeById("showroom")!);
    const changed = applyOps(stored, [{ op: "caption_style", size: "l" }], []).edl;
    expect(resolveTheme(changed)!.typography.sizeScale).toBe(1.2);
    expect(resolveTheme(changed)!.typography.captionSize).toBeUndefined();
  });
  it("a kept style keeps its captions' animation when the look changes later (A10)", () => {
    const st: EdlStyle = { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, preset: "highlight" } };
    expect((overridesForStyle(st).typography as Record<string, unknown>).captionAnimation).toBe("pop");
    const kept = withDefaultTheme(shaped(raw([]), clips, acct, null, "process", null), clips, st);
    const later = setThemeOverride(kept, { color: { accent: "#123456" } });
    expect(later.style!.captions.animation).toBe("pop");
  });
});

describe("the Caption edge control matches what draws (A1)", () => {
  const st = (patch: Partial<EdlStyle["captions"]>, textBox: EdlStyle["textBox"] = "none"): EdlStyle => ({ ...DEFAULT_STYLE, textBox, captions: { ...DEFAULT_STYLE.captions, ...patch } });
  it("is hidden where it would do nothing: a motion caption style, or the caption box on", () => {
    expect(captionEdgeChoice(st({ preset: "editorial" }))).toBeNull();
    expect(captionEdgeChoice(st({ preset: "punch", textBox: "outline" }))).toBeNull();
    expect(captionEdgeChoice(st({ box: true, textBox: "outline" }))).toBeNull();
    expect(captionEdgeDrawn(st({ box: true, textBox: "outline" }))).toBe("box");
  });
  it("shows the edge that draws: a box look with the box off draws the soft shadow, and says so", () => {
    for (const textBox of ["dark", "light", "accent", "none"] as const) {
      expect(captionEdgeDrawn(st({ textBox }))).toBe("shadow");
      expect(captionEdgeChoice(st({ textBox }))).toBe("none");
    }
    expect(captionEdgeChoice(st({ textBox: "outline" }))).toBe("outline");
    expect(captionEdgeChoice(st({ textBox: "plain" }))).toBe("plain");
    // A stored style with no caption edge of its own follows the video's text background.
    expect(captionEdgeChoice({ ...LEGACY_STYLE, captions: { ...LEGACY_STYLE.captions, box: false } })).toBe("none");
    expect(captionEdgeChoice({ ...LEGACY_STYLE, textBox: "outline", captions: { ...LEGACY_STYLE.captions, box: false } })).toBe("outline");
  });
});

describe("live type on a new cut (A5)", () => {
  it("follows the Text background: a pill only for a box or when the theme asks, the rule only when the theme asks, and wraps", () => {
    const at = (textBox: EdlStyle["textBox"], themePill = false, themeRule = false) => liveTypeLook({ textBox, accent: "#b29377", themePill, themeRule, follow: true });
    expect(at("none")).toEqual({ fill: null, ink: "#fff", edge: "shadow", rule: false, wrap: true });
    expect(at("none", true, true)).toMatchObject({ fill: LIVE_TYPE_PILL, rule: true });
    expect(at("outline")).toMatchObject({ fill: null, edge: "outline" });
    expect(at("plain")).toMatchObject({ fill: null, edge: "none" });
    expect(at("light")).toMatchObject({ fill: "rgba(255,255,255,0.92)", ink: "#000", edge: "none" });
    expect(at("accent")).toMatchObject({ fill: "#b29377" });
  });
  it("the longest word always fits the frame, and the mask reaches past the letters' shadow or outline", () => {
    const width = 1080;
    const long = ["Supercalifragilisticexpialidocious"];
    const size = liveTypeSize(long, width, 36);
    expect(wordEm(long[0]) * size + long[0].length).toBeLessThanOrEqual(width * 0.92 - 72);
    // A long word in heavy capitals shrinks to fit rather than losing its last letters: measured at the widest letters.
    for (const word of ["WWWWWWWWWWWWWWWW", "MARKETPLACEWORKSHOPS", "UNBELIEVABLE"]) {
      const sz = liveTypeSize([word], width, 0);
      expect(wordEm(word) * sz + word.length).toBeLessThanOrEqual(width * 0.92);
      expect(word.length * 0.82 * sz).toBeLessThanOrEqual(width * 0.92);
    }
    expect(liveTypeSize(["MARKETPLACEWORKSHOPS"], width, 0)).toBeLessThan(liveTypeSize(["marketplaceworkshops"], width, 0));
    expect(letterEm("W")).toBeGreaterThan(letterEm("A"));
    expect(letterEm("A")).toBeGreaterThan(0.66);
    // Set big where it wraps, by how much it says (the founder ad's on-camera lines read as tiny at 64 px).
    expect(liveTypeSize(["day 1 of 30"], width, 0)).toBe(112);
    expect(liveTypeSize(["Your entire social media team"], width, 36)).toBe(92);
    expect(liveTypeSize(["A line that says a good deal more than a headline should"], width, 36)).toBe(76);
    expect(liveTypeBleed("shadow", 78, width)).toBeGreaterThanOrEqual(13); // the 0 3px 10px shadow
    expect(liveTypeBleed("outline", 78, width)).toBeGreaterThanOrEqual(Math.round(78 * 0.1) / 2);
    expect(liveTypeBleed("none", 78, width)).toBe(0);
  });
});

describe("the brief's words (A7, B3 iii)", () => {
  it("come back as the brief spells them; only words change, never their number", () => {
    expect(briefCut([{ at: 0, end: 3, text: "Day 1 Of 30", role: "opening" }]).text.map((t) => t.text)).toEqual(["day 1 of 30"]);
    expect(briefCut([{ at: 0, end: 3, text: "day 1 of\n30", role: "opening" }]).text.map((t) => t.text)).toEqual(["day 1 of 30"]);
    const pov = 'Open with "POV: You order from Salvos Pizza".';
    expect(keepBriefWords([{ text: "pov: you order from salvos pizza" }], pov)[0].text).toBe("POV: You order from Salvos Pizza");
    expect(keepBriefWords([{ text: "fresh dough" }], pov)[0].text).toBe("fresh dough");
    expect(keepBriefWords([{ text: "day 1" }], null)[0].text).toBe("day 1");
    // Quote marks and punctuation on the line stay; the words aren't added to, removed or cut short.
    expect(keepBriefWords([{ text: "“pov: you order from salvos pizza”" }], pov)[0].text).toBe("“POV: You order from Salvos Pizza”");
    expect(keepBriefWords([{ text: "Day 1 of 30!" }], 'say "day 1 of 30"')[0].text).toBe("day 1 of 30!");
    // Only a whole quoted line: a part of one is SOCIA's line and keeps its letters.
    expect(keepBriefWords([{ text: "“pov: you order”" }], pov)[0].text).toBe("“pov: you order”");
  });
  it("keep the person's own letters; no case is read from the brief", () => {
    expect(keepBriefWords([{ text: "DAY 1 OF 30" }], 'Put "day 1 of 30" on screen in capitals.')[0].text).toBe("day 1 of 30");
    expect(keepBriefWords([{ text: "day 1 of 30" }], 'Put "Day 1 of 30" on screen, all caps')[0].text).toBe("Day 1 of 30");
    expect(keepBriefWords([{ text: "day 1 of 30" }], 'Put "DAY 1 OF 30" on screen, all lowercase')[0].text).toBe("DAY 1 OF 30");
  });
  it("a line the person wrote stays in the cut, whole, even where the house style would move the ask off screen or under the ending", () => {
    const brief = 'Show the pizza, then end with "Book a table today".';
    expect(briefQuotedLines(brief)).toEqual(["Book a table today"]);
    const withCard = { ...acct, location: "Nashville, Tennessee" };
    const edl = briefCut([{ at: 11, end: 14, text: "Book a table today", role: "cta" }], brief, { genre: "food_reel", endCard: { location: "Nashville, Tennessee", cta: "Book now" } }, withCard);
    expect(edl.endCard).toBeTruthy();
    expect(edl.text.map((t) => t.text)).toContain("Book a table today");
    // Without the restore, the house style and the ending would have taken it out.
    const card = teachEdit(validateEdl(raw([{ at: 11, end: 14, text: "Book a table today", role: "cta" }]), clips).edl, { location: "Nashville", website: null }, clips, { location: "Nashville", cta: "Book now" });
    expect(card.text).toEqual([]);
    // A line shortened somewhere on the way gets its words back.
    const short = { ...card, text: [{ id: "t1", at: 1, end: 3, text: "Book a table", role: "mid" as const, presetId: "caption_bar" as const, shortened: true as const }] };
    expect(keepPersonLines(short, [{ at: 1, end: 3, text: "Book a table today", role: "mid" }], brief).text[0]).toMatchObject({ text: "Book a table today" });
    expect(keepPersonLines(short, [{ at: 1, end: 3, text: "Book a table today", role: "mid" }], brief).text[0].shortened).toBeUndefined();
  });
});

describe("no opening line by rule (B3)", () => {
  it("no rule removes lines or captions from words in a brief, and no note claims it did (Noah, 2026-11-30)", () => {
    for (const brief of ["Cut the best moments together. No text on screen.", "No captions or text, just the footage.", "no text", "text-free"]) {
      const edl = briefCut([{ at: 0, end: 2, text: "fresh pizza", role: "opening" }], brief, { genre: "food_reel" });
      expect(edl.text.map((t) => t.text), brief).toEqual(["fresh pizza"]);
      expect(edl.notes.some((n) => /as the brief asked/.test(n)), brief).toBe(false);
    }
  });
  it("a cut without an opening line is left without one, and no note asks for one", () => {
    const base = validateEdl(raw([], { genre: "product_ab" }), clips).edl;
    const house = applyHouseStyle(base, clips);
    expect(house.edl.text).toEqual([]);
    expect(house.edl.notes.some((n) => /opening line/i.test(n))).toBe(false);
  });
});

describe("the font op says what it is for (A8, brief section 10)", () => {
  const ic = clips.map((c) => ({ ...c }));
  const cut = () => briefCut([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]);
  it("'Change the font to Montserrat' (no target) changes every word on screen", () => {
    const r = applyOps(cut(), [{ op: "caption_style", font: "anton" }], ic);
    expect(r.edl.style!.font).toBe("anton");
    expect(captionFontOf(r.edl.style!)).toBe("anton");
    expect(r.done.join(" ")).toMatch(/every word on screen/);
  });
  it("captions only, or lines only, leave the other alone", () => {
    const edl = cut();
    const caps = applyOps(edl, [{ op: "caption_style", font: "anton", fontFor: "captions" }], ic).edl;
    expect(caps.style!.font).toBe(edl.style!.font);
    expect(captionFontOf(caps.style!)).toBe("anton");
    const lines = applyOps(edl, [{ op: "caption_style", font: "poppins", fontFor: "lines" }], ic).edl;
    expect(lines.style!.font).toBe("poppins");
    expect(captionFontOf(lines.style!)).toBe(captionFontOf(edl.style!));
    // On a stored cut with no theme and no caption face of its own, "lines" writes the captions' current face onto them.
    const stored = { ...storedRepro(), theme: undefined, style: LEGACY_STYLE };
    const s = applyOps(stored, [{ op: "caption_style", font: "poppins", fontFor: "lines" }], ic).edl;
    expect(s.style!.font).toBe("poppins");
    expect(captionFontOf(s.style!)).toBe("inter");
    expect(captionBoxOf(s.style!)).toBe("dark");
  });
});

describe("the ending follows the video (B1)", () => {
  it("a new cut's ending is drawn in the cut's own style; a stored ending keeps the bold capitals", () => {
    const withCard = { ...acct, location: "Nashville, Tennessee" };
    const edl = briefCut([{ at: 0, end: 2, text: "day 1 of 30", role: "opening" }], BRIEF, { endCard: { location: "Nashville, Tennessee", cta: "Order now" } }, withCard);
    expect(edl.endCard?.look).toBe("style");
    const draw = endCardDraw(edl.endCard!, edl.style!);
    expect(draw).toEqual({ look: "style", font: edl.style!.font, weight: 800, uppercase: false, edge: "shadow", fill: null, ink: "#ffffff", ask: "#b29377", widthRatio: 0.62 });
    expect(endCardLookOf({})).toBe("bold");
    expect(endCardDraw({}, edl.style!)).toEqual({ look: "bold" });
  });
  it("the face loaded ahead of the ending is the one it is drawn in", () => {
    const st: EdlStyle = { ...DEFAULT_STYLE, font: "poppins" };
    expect(endCardFace({ look: "style" }, st)).toBe("poppins");
    expect(endCardFace({ look: "bold" }, st)).toBe("anton");
    expect(endCardFace({}, st)).toBe("anton");
    // The Showroom lockup is drawn bold whatever the card's look.
    expect(endCardFace({ look: "style" }, st, true)).toBe("anton");
  });
  it("its face, case and edge come from the style: an outline, a box, a condensed face, capitals", () => {
    const s = (patch: Partial<EdlStyle>, caps: Partial<EdlStyle["captions"]> = {}): EdlStyle => ({ ...DEFAULT_STYLE, ...patch, captions: { ...DEFAULT_STYLE.captions, ...caps } });
    expect(endCardDraw({ look: "style" }, s({ textBox: "outline" }))).toMatchObject({ edge: "outline", fill: null });
    expect(endCardDraw({ look: "style" }, s({ textBox: "plain" }))).toMatchObject({ edge: "none", fill: null });
    expect(endCardDraw({ look: "style" }, s({ textBox: "dark", accent: "#b29377" }))).toMatchObject({ fill: "rgba(10,8,6,0.62)", edge: "none", ask: "#ffffff" });
    expect(endCardDraw({ look: "style" }, s({ font: "anton" }))).toMatchObject({ font: "anton", weight: 400, widthRatio: 0.46 });
    expect(endCardDraw({ look: "style" }, s({}, { uppercase: true }))).toMatchObject({ uppercase: true });
  });
  it("the bold capitals stay a choice: kept on save, set by the Ending card or by words", () => {
    expect(cleanEndCard({ location: "", cta: "Order now", site: "", look: "bold" })).toEqual({ location: "", cta: "Order now", site: "", look: "bold" });
    expect(cleanEndCard({ location: "", cta: "Order now", site: "", look: "sparkly" })).toEqual({ location: "", cta: "Order now", site: "" });
    const edl = briefCut([], BRIEF);
    const bold = applyOps(edl, [{ op: "end_card", cta: "Order now", look: "bold" }], clips.map((c) => ({ ...c }))).edl;
    expect(bold.endCard).toMatchObject({ cta: "Order now", look: "bold" });
    expect(revalidateEdl(bold, clips).edl.endCard?.look).toBe("bold");
    // A card added by words to a new cut takes the video's look; to a stored cut, the look stored cuts have.
    expect(applyOps(edl, [{ op: "end_card", cta: "Order now" }], clips.map((c) => ({ ...c }))).edl.endCard?.look).toBe("style");
    const stored = { ...storedRepro(), endCard: undefined };
    expect(applyOps(stored, [{ op: "end_card", cta: "Order now" }], clips.map((c) => ({ ...c }))).edl.endCard?.look).toBeUndefined();
  });
});

describe("the AI Clipper's captions (B4)", () => {
  const words: TranscriptWord[] = ["this", "is", "the", "best", "pizza", "in", "town", "honestly"].map((w, i) => ({ text: ` ${w}`, startMs: i * 400, endMs: i * 400 + 350, confidence: 1 }));
  const clipCut = (style: EdlStyle): Edl => ({
    version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 4, max: 4 },
    segments: [{ id: "cut-1", clipId: "source", in: 0, out: 4, role: "body", note: "" }],
    text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], style,
  });
  it("default to the clean look: white sans, the soft shadow, no outline, no box", () => {
    expect(CLIPPER_STYLE).toMatchObject({ captions: { box: false, font: "montserrat", textBox: "none", position: "lower", size: "m" } });
    expect(captionEdgeDrawn(CLIPPER_STYLE)).toBe("shadow");
  });
  it("the headline keeps the look it had before the clean captions: Montserrat in the black outline", () => {
    // What a clip's lines were drawn in until 2026-11-29: CapCut's look (the clip_headline line takes the style's font and text background).
    expect({ font: CLIPPER_STYLE.font, textBox: CLIPPER_STYLE.textBox, accent: CLIPPER_STYLE.accent }).toEqual({ font: CAPCUT_STYLE.font, textBox: "outline", accent: CAPCUT_STYLE.accent });
    expect(presetInStyle(TEXT_PRESETS.clip_headline, CLIPPER_STYLE.font, CLIPPER_STYLE.textBox).box).toEqual(TEXT_PRESETS.clip_headline.box);
    // The captions stay clean whatever the lines' background.
    expect(captionBoxOf(CLIPPER_STYLE)).toBe("none");
  });
  it("a change of caption style restyles them and never touches their words or timing", () => {
    const tokens = (style: EdlStyle) => {
      const spec = captionStyle(style.captions.preset);
      return captionPages(clipCut(style), { source: words }, 30, spec.pageMs, spec.maxWords).flatMap((p) => p.page.tokens.map((t) => [t.text.trim(), t.fromMs, t.toMs]));
    };
    const clean = tokens(CLIPPER_STYLE);
    expect(clean.map((t) => t[0])).toEqual(words.map((w) => w.text.trim()));
    for (const id of ["classic", "highlight", "pop", "karaoke"] as const) expect(tokens(withCaptionStyle(CLIPPER_STYLE, id))).toEqual(clean);
    expect(tokens({ ...CLIPPER_STYLE, captions: { ...CLIPPER_STYLE.captions, textBox: "outline" } })).toEqual(clean);
  });
});

describe("the None choice", () => {
  it("is a stored text background that draws no shadow and no outline on lines, and survives a save", () => {
    const s = sanitizeStyle({ ...DEFAULT_STYLE, textBox: "plain" })!;
    expect(s.textBox).toBe("plain");
    expect(presetInStyle(TEXT_PRESETS.hook_title, s.font, s.textBox).box).toEqual({ kind: "shadow", padding: { x: 0, y: 10 }, radius: 0 });
  });
});

describe("the rules about words on screen read only the person's own request (P21.7 step A)", () => {
  /** What the person chose with the approved sheet's lines after it, as the brief route writes it (app/api/studio/projects/[id]/brief). */
  const withSheet = (sent: string | null, notes: string[], cutPauses = false) => joinText(sent, styleLines({ direction: {}, notes, cutPauses }, { name: styleName(null, true), hasDirection: true }));
  /** A new cut from a brief in parts, the way buildFromBrief makes it: the pace from settingsOf, every text rule from askedOf. */
  function partsCut(text: RawEdl["text"], parts: BriefParts): Edl {
    const preset = { style: edlStyleFromVideoStyle(own)!, width: 1080, height: 1920 };
    const edl = shaped(raw(text), clips, acct, settingsOf(parts), "process", null, true, askedOf(parts));
    edl.style = preset.style;
    edl.captions = { source: "transcript" };
    return asNewCut(withDefaultTheme(edl, clips, preset.style), { brief: askedOf(parts) });
  }
  const lines = [{ at: 0, end: 2.5, text: "Day 1 of 30", role: "opening" }];

  it("the repro: a quoted line with 'no text box' after it keeps the line, through the real pipeline", () => {
    const prompt = 'Put "Day 1 of 30" on screen, white, no text box.';
    const edl = partsCut(lines, { prompt });
    expect(edl.text.map((t) => t.text)).toEqual(["Day 1 of 30"]);
    expect(edl.notes.some((n) => /as the brief asked/.test(n))).toBe(false);
    expect(edl.captions).not.toBeNull();
    // And through the old one-text helper too.
    expect(briefCut(lines, prompt).text.map((t) => t.text)).toEqual(["Day 1 of 30"]);
  });

  it("'no text' removes no lines by rule, from the person, SOCIA or a style: the editing model follows it", () => {
    for (const parts of [
      { prompt: "No text." },
      { prompt: "Cut it fast.", chosen: "No text. No captions." },
      { prompt: "Cut it fast.", expanded: "Cut it fast. No text. No captions." },
      { prompt: "Cut it fast.", guide: "No text. No captions." },
      { prompt: "Cut it fast.", chosen: withSheet(null, ["Your look: no text, no captions, all caps."]) },
      { prompt: null, expanded: "No text on screen.", guide: "No captions.", chosen: withSheet(null, ["No text."]) },
    ] as BriefParts[]) {
      const edl = partsCut(lines, parts);
      expect(edl.text.map((t) => t.text), JSON.stringify(parts)).toEqual(["Day 1 of 30"]);
      expect(edl.captions, JSON.stringify(parts)).not.toBeNull();
      expect(edl.notes.some((n) => /as the brief asked/.test(n))).toBe(false);
    }
  });

  it("the person's quoted lines come only from their own request, in their own letters", () => {
    const short = [{ at: 0, end: 2.5, text: "day 1 of 30", role: "opening" }];
    // No case is read from any part of the brief: the quoted line comes back as the person typed it.
    expect(partsCut(short, { prompt: 'Put "Day 1 of 30" on screen in capitals.' }).text[0].text).toBe("Day 1 of 30");
    expect(partsCut(short, { prompt: 'Put "Day 1 of 30" on screen.', chosen: withSheet(null, ['Your look: all caps, "DAY 1 OF 30".']) }).text[0].text).toBe("Day 1 of 30");
    expect(partsCut(short, { prompt: 'Put "Day 1 of 30" on screen.', expanded: 'Open on "Day 1 of 30" in capitals.', guide: "All caps." }).text[0].text).toBe("Day 1 of 30");
    // A line in quotes in SOCIA's version, its guidance or a style is not the person's: a step that took it out is not undone.
    const gone = validateEdl(raw([]), clips).edl;
    const said = [{ at: 1, end: 3, text: "Best pizza in town", role: "mid" }];
    for (const parts of [{ prompt: "Make it fun.", expanded: 'Open on "Best pizza in town".' }, { prompt: "Make it fun.", guide: 'End on "Best pizza in town".' }, { prompt: "Make it fun.", chosen: withSheet("About 15 seconds.", ['Your look: "Best pizza in town" as the sign-off.']) }] as BriefParts[]) {
      expect(keepPersonLines(gone, said, askedOf(parts)).text, JSON.stringify(parts)).toEqual([]);
    }
    expect(keepPersonLines(gone, said, askedOf({ prompt: 'Open on "Best pizza in town".' })).text.map((t) => t.text)).toEqual(["Best pizza in town"]);
  });

  it("picture graphics never follow words, the person's or the text SOCIA wrote into the box", () => {
    const g = (input: Parameters<typeof recommend>[0]) => settingsInForce(recommend(input).creative, {}).graphics;
    expect(g({ prompt: "Add pictures of the places I mention.", promptBy: "socia" })).toBe("off");
    expect(g({ prompt: "Add pictures of the places I mention.", promptBy: "person" })).toBe("off");
    expect(g({ prompt: "Lots of motion graphics, fast.", promptBy: "socia" })).toBe("off");
    expect(recommend({ prompt: "Lots of motion graphics, fast.", promptBy: "person" }).reasons.join(" ")).not.toMatch(/graphics/i);
    expect(recommend({ prompt: "Make it fast.", promptBy: "socia" }).creative.pace).toBe("fast");
  });

  it("the style the person chose is still followed and still sets the pace", () => {
    const parts: BriefParts = { prompt: "Make it fun.", chosen: withSheet("About 15 seconds.", [], true), guide: "Show the making." };
    expect(askedOf(parts)).toBe("Make it fun.\n\nAbout 15 seconds.\n\nCut every pause longer than 0.1 seconds.");
    expect(settingsOf(parts)).toBe("Make it fun.\n\nAbout 15 seconds.\n\nCut every pause longer than 0.1 seconds.");
    const named: BriefParts = { prompt: "Make it fun.", chosen: withSheet("About 15 seconds.", ["Your look: heavy sans."], true) };
    expect(askedOf(named)).toBe("Make it fun.\n\nAbout 15 seconds.");
    expect(settingsOf(named)).toContain("Cut every pause longer than 0.1 seconds.");
  });
});

describe("\"Make it again\" on a brief stored before this change (third review #4)", () => {
  /** A cut made again from a stored brief, the way regenerateBuild makes it: the pace from settingsOf, the person's lines from storedAskedOf. */
  function remake(text: RawEdl["text"], brief: EdlBrief): Edl {
    const person = storedAskedOf(brief);
    const edl = shaped(raw(text), clips, acct, settingsOf(brief), "process", null, true, person);
    edl.style = edlStyleFromVideoStyle(own)!;
    edl.captions = { source: "transcript" };
    return asNewCut(withDefaultTheme(edl, clips), { brief: person });
  }
  const SHEET = { direction: {}, notes: ['Openings that work in your niche: "BEST PIZZA IN TOWN"; "Wait for it"'] };
  const said = [{ at: 0, end: 2.5, text: "Day 1 of 30", role: "opening" }, { at: 3, end: 5, text: "best pizza in town", role: "mid" }];
  const gone = validateEdl(raw([]), clips).edl;
  const lost = [{ at: 1, end: 3, text: "Wait for it", role: "mid" }];
  const own1 = 'Put "Day 1 of 30" on screen.';
  const shapes: [string, EdlBrief][] = [
    ["one joined prompt (before the brief had parts)", { prompt: withStyle(own1, styleLines(SHEET, { name: "Follow this account's style", hasDirection: false }), 6000), reference: null, referenceName: null }],
    ["one joined prompt with the person's words kept apart", { prompt: withStyle(`${own1}\n\nShow the making.`, styleLines(SHEET, { name: "Follow this account's style", hasDirection: true }), 6000), asked: own1, reference: null, referenceName: null }],
    ["four parts, the style inside what they chose", { prompt: own1, chosen: joinText("About 15 seconds.", styleLines(SHEET, { name: "The style approved for this account", hasDirection: false }))!, guide: "Show the making.", reference: null, referenceName: null }],
    ["four parts, a ready-made style", { prompt: own1, chosen: joinText(null, styleLines(SHEET, { name: "Fast and punchy style", hasDirection: true }))!, reference: null, referenceName: null }],
  ];
  for (const [name, brief] of shapes) {
    it(`${name}: the style's quoted lines are not the person's, their own still are`, () => {
      const edl = remake(said, brief);
      // The style's quoted line does not give a line SOCIA wrote its letters.
      expect(edl.text.map((t) => t.text)).toEqual(["Day 1 of 30", "best pizza in town"]);
      // A line in quotes only in the style is not brought back.
      expect(keepPersonLines(gone, lost, storedAskedOf(brief)).text).toEqual([]);
      // The person's own quoted line is.
      expect(keepPersonLines(gone, [{ at: 1, end: 3, text: "Day 1 of 30", role: "mid" }], storedAskedOf(brief)).text.map((t) => t.text)).toEqual(["Day 1 of 30"]);
      // The style still reaches the settings, as it does on main.
      expect(settingsOf(brief)).toContain("Wait for it");
    });
  }
});

describe("\"Same as the text\" through \"Make it again\" (third review #5)", () => {
  it("a new cut's captions that follow the text keep following after asNewCut, on a theme", () => {
    const first = briefCut([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]);
    const follow = setThemeOverride(first, { typography: { captionFont: undefined, captionFollow: true } });
    expect(follow.style!.captions.followFont).toBe(true);
    // Make it again: the stored style and the theme with the person's changes, then made a new cut (regenerateBuild).
    const again = validateEdl(raw([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]), clips).edl;
    again.style = follow.style;
    const remade = asNewCut(withDefaultTheme(again, clips, null, follow.theme!.id, follow.theme!.overrides));
    expect(remade.style!.captions.followFont).toBe(true);
    expect(remade.style!.captions.font).toBeUndefined();
    // A later change of the text font reaches the captions.
    const pinned = pinCaptionLook(remade.style!, { font: "anton" }, true);
    const after = setThemeOverride(remade, { typography: { font: "anton", ...(pinned.captions?.font ? { captionFont: pinned.captions.font } : {}) } });
    expect(captionFontOf(after.style!)).toBe("anton");
  });
  it("and without a theme", () => {
    const st = { ...CLEAN_FOLLOW };
    const remade = asNewCut({ ...validateEdl(raw([]), clips).edl, style: st, theme: undefined });
    expect(remade.style!.captions).toMatchObject({ followFont: true });
    expect(remade.style!.captions.font).toBeUndefined();
    const p = pinCaptionLook(remade.style!, { font: "poppins" }, true);
    expect(captionFontOf({ ...remade.style!, ...p } as EdlStyle)).toBe("poppins");
  });
  it("captions with their own face keep that face, as before", () => {
    const st = { ...DEFAULT_STYLE, font: "inter" as const, captions: { ...DEFAULT_STYLE.captions, font: undefined } };
    const remade = asNewCut({ ...validateEdl(raw([]), clips).edl, style: st, theme: undefined });
    expect(remade.style!.captions.font).toBe("inter");
    expect(pinCaptionLook(remade.style!, { font: "poppins" }, true).captions?.font).toBe("inter");
  });
});

describe("the Text background control shows only where it changes something (stored live type)", () => {
  it("is hidden on a stored Showroom or Mograph cut where nothing takes the text background", () => {
    expect(textBackgroundReach({ letters: true, follow: false, captionsFollow: false, endCardStyle: false })).toEqual({ lines: false, any: false });
    // The lines keep their pill, but captions or a styled ending still take it: the control stays, with a note.
    expect(textBackgroundReach({ letters: true, follow: false, captionsFollow: true, endCardStyle: false })).toEqual({ lines: false, any: true });
    expect(textBackgroundReach({ letters: true, follow: false, captionsFollow: false, endCardStyle: true })).toEqual({ lines: false, any: true });
    // A new cut's live type, and every other look's lines, follow it.
    expect(textBackgroundReach({ letters: true, follow: true, captionsFollow: false, endCardStyle: false })).toEqual({ lines: true, any: true });
    expect(textBackgroundReach({ letters: false, follow: false, captionsFollow: false, endCardStyle: false })).toEqual({ lines: true, any: true });
    // And the stored cut still draws exactly as before, whatever the background says.
    for (const textBox of ["plain", "none", "outline", "light"] as const) expect(liveTypeLook({ textBox, accent: "#5b4bd6", themePill: false, themeRule: true, follow: false }).fill).toBe(LIVE_TYPE_PILL);
  });
});

// Sentinel, 2026-12-23: the script's nine on-screen lines were asked for and five were kept (MAX_TEXT_LAYERS was 5),
// so "Need catering?" and the three closing lines never reached the video, and a repair that added them lost them
// again at the next save.
describe("a script's on-screen lines all reach the cut and stay", () => {
  const body = readFileSync(join(process.cwd(), "lib/assistant/fixtures/salvo-holiday-script.txt"), "utf8");
  const said = scriptBeats(body).flatMap((b) => b.lines);
  const nine = said.map((text, i) => ({ at: i * 1.6, end: i * 1.6 + 1.5, text, role: i === 0 ? "opening" : "mid" }));
  it("all nine are kept, word for word, on a new cut and through a save", () => {
    expect(said).toHaveLength(9);
    const fresh = validateEdl(raw(nine), clips, { fresh: true }).edl;
    expect(fresh.text.map((t) => t.text)).toEqual(said);
    expect(fresh.text.every((t) => !t.shortened)).toBe(true);
    const saved = revalidateEdl(fresh, clips).edl;
    expect(saved.text.map((t) => t.text)).toEqual(said);
    expect(saved.text.map((t) => [t.presetId, t.designed])).toEqual(fresh.text.map((t) => [t.presetId, t.designed]));
  });
  it("all nine are designed text, the full-sentence opening line too (2026-12-23: it had kept the plain look)", () => {
    const fresh = validateEdl(raw(nine), clips, { fresh: true }).edl;
    expect(fresh.text.filter((t) => t.designed).length).toBe(9);
    expect(fresh.text[0]).toMatchObject({ presetId: "hook_pair", designed: true });
  });
});

