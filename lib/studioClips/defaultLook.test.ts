// The clean default for on-screen text (Noah's editor brief, 2026-11-29, sections 3, 4, 9 and acceptance test 12),
// proved on the build pipeline's pure steps with the cut from the live site that showed the problem: a new cut,
// three clips, a prompt asking for one lowercase line "day 1 of 30" and captions, no styling asked for. It came back
// in Showroom with the account's colours read as a dark text box, captions in a box, and a picture graphic nobody
// asked for.
import { describe, expect, it } from "vitest";
import type { VideoStyle } from "../videoStyle";
import { shaped, withDefaultTheme } from "./server";
import type { ClipForEdl, RawEdl } from "./edl";
import type { AccountContext } from "./analysis";
import { edlStyleFromVideoStyle, sheetFromVideoStyle, styleLines } from "./styleTemplates";
import { keepBriefWords } from "./briefIntent";
import { DEFAULT_STYLE, captionBoxOf, captionFontOf, captionStyle, sanitizeStyle, withCaptionStyle, type EdlStyle } from "./style";
import { DEFAULT_THEME_ID, THEMES, themeById } from "./themes";
import { applyTheme, setThemeOverride, styleFromTheme } from "./themes/apply";
import { DEFAULT_CREATIVE, recommend, settingsInForce } from "./creative";
import { cleanBreakdown, referenceStyle } from "./reference";
import { overlayStyle } from "./overlay";
import { applyOps } from "./instruct";
import { TEXT_PRESETS, presetForLine, presetInStyle, presetOf } from "@/lib/textPresets";
import type { Edl } from "./types";

const clip = (id: string, position: number): ClipForEdl => ({ id, position, durationSec: 6, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false });
const clips = [clip("c1", 0), clip("c2", 1), clip("c3", 2)];
const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };
const PROMPT = 'Put one line on screen, "day 1 of 30", all lowercase, and add captions.';

// The account's look as SOCIA read it from its Reels (the repro's "Your colours: text #F2F1EC on #07080A").
const own = {
  version: 1, read_at: "2026-11-28T00:00:00Z", sources: [{ id: "a", from: "own" }],
  measured: { own: { seconds: 30, cutsPer10s: 3, palette: [] }, competitors: { seconds: null, cutsPer10s: null } },
  identity: { background: "#07080A", text: "#F2F1EC", accent: "#B29377", key: "#B29377", palette: [], font: "sans", type: "Heavy, tight-set sans-serif in sentence case", logo: { spot: "none", what: "" }, characters: "", stage: "", formats: [] },
  structure: { hooks: [], pacing: "", spines: [], endings: [] }, limitations: [], confirmed_at: null,
} as unknown as VideoStyle;

/** The model's answer for the repro: three shots and the one line it was asked for, as a middle line. */
const raw = (text: RawEdl["text"]): RawEdl => ({
  targetSec: { min: 10, max: 20 },
  segments: [{ clipId: "c1", in: 0, out: 5, role: "opener" }, { clipId: "c2", in: 0, out: 5, role: "body" }, { clipId: "c3", in: 0, out: 5, role: "ending" }],
  text, enhance: [], cta: null, music: null, caption: "Day 1.", notes: [],
});

/** The brief path's look steps (lib/studioClips/server.ts buildFromBrief), with the account's look as its preset. */
function briefCut(text: RawEdl["text"], prompt = PROMPT): Edl {
  const preset = { style: edlStyleFromVideoStyle(own)!, width: 1080, height: 1920 };
  const edl = shaped(raw(text), clips, acct, prompt, "process", null, true);
  edl.style = preset.style;
  edl.captions = { source: "transcript" };
  return withDefaultTheme(edl, clips, preset.style);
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

describe("a new cut from the repro brief (1): the clean default look", () => {
  it("carries the Clean theme, white sans words with a soft shadow, no box behind lines or captions", () => {
    const edl = briefCut([{ at: 8, end: 12.8, text: "day 1 of 30", role: "mid" }]);
    expect(DEFAULT_THEME_ID).toBe("clean");
    // The account's face and brand colour are kept on top of the theme as overrides; nothing else differs from Clean.
    expect(edl.theme).toEqual({ id: "clean", overrides: { typography: { font: "inter" }, color: { accent: "#b29377" } } });
    expectClean(edl.style!);
    expect(edl.style!.textBox).toBe("none");
    expect(edl.style!.font).toBe("inter"); // the account's own sans
    expect(edl.style!.accent).toBe("#b29377"); // its brand colour, for the ask and brand-coloured choices only
    // Every line is drawn in a plain look: no fill, no italic, no outline, the soft shadow.
    for (const t of edl.text) {
      const p = presetInStyle(presetOf(t), edl.style!.font, edl.style!.textBox, edl.style!.accent);
      expect(p.box.kind).toBe("shadow");
      expect(p.font.italic).toBeFalsy();
      expect(p.color).toBe("#ffffff");
    }
  });
  it("the Clean theme asks for no decoration: no letters-in-a-pill, no rule, no script face, no pops", () => {
    const t = themeById("clean")!;
    expect(THEMES[0].id).toBe("clean");
    expect(t.typography).toMatchObject({ textBox: "none", pill: false, captionPreset: "classic", captionAnimation: "none", titlePreset: "hook_title", titleAnimation: "settle", titleRule: false, titlePill: false });
    expect(t.typography.scriptFont).toBeUndefined();
    expect(t.layout.outro).not.toBe("lockup");
    expect(t.audio.pops).toBe(false);
    expect(t.pacing.hook).toBe(false); // no line pulled to the front on its own
    // DEFAULT_STYLE is the Clean theme's style, so every fallback lands on the same look.
    const { animation: _a, ...caps } = styleFromTheme(t).captions; void _a;
    expect({ ...styleFromTheme(t), captions: caps }).toEqual(DEFAULT_STYLE);
  });
  it("Showroom and the other themes are still there, unchanged, for whoever picks them", () => {
    const showroom = themeById("showroom")!;
    expect(showroom.typography).toMatchObject({ textBox: "dark", pill: true, captionPreset: "script", titleAnimation: "letters", scriptFont: "kaushan", titleRule: true, titlePill: true });
    expect(showroom.layout.outro).toBe("lockup");
    expect(themeById("clean-minimal")!.typography.titlePreset).toBe("hook_pair");
  });
});

describe("every other way a cut starts (1)", () => {
  const base = shaped(raw([{ at: 0, end: 2, text: "fresh bread", role: "opening" }]), clips, acct, null, "process", null);
  it("a regenerate with no look before, and an old cut opened with no theme, take the clean default", () => {
    const again = withDefaultTheme({ ...base, style: DEFAULT_STYLE }, clips, null, undefined, undefined);
    expect(again.theme?.id).toBe("clean");
    expectClean(again.style!);
    const old = { ...base, style: { ...DEFAULT_STYLE, textBox: "outline" as const } };
    const opened = applyTheme(old, themeById(DEFAULT_THEME_ID)!);
    expectClean(opened.style!);
    expect(opened.text.map((t) => t.text)).toEqual(old.text.map((t) => t.text));
  });
  it("a stored style missing values, and DEFAULT_STYLE, fall back to no box", () => {
    expectClean(sanitizeStyle({})!);
    expectClean(sanitizeStyle({ font: "anton", captions: {} })!);
    expectClean(DEFAULT_STYLE);
    expect(sanitizeStyle({ textBox: "glitter" })!.textBox).toBe("none");
  });
  it("a reference with no readable box choice gets no box; one that shows a box keeps it", () => {
    const b = { summary: "s", hook: "h", pace: "p", ending: "e", beats: [{ start: 0, end: 3, shows: "dough" }], text: { position: "top", box: "??", uppercase: false, size: "m", font: "anton", accent: "" }, captions: true };
    const unread = cleanBreakdown(b, 10)!;
    expectClean(referenceStyle(unread, undefined));
    const boxed = cleanBreakdown({ ...b, text: { ...b.text, box: "dark" } }, 10)!;
    expect(referenceStyle(boxed, undefined)).toMatchObject({ textBox: "dark", captions: { box: true } });
  });
  it("text SOCIA puts on a rated video is the clean default on dark footage too", () => {
    expectClean(overlayStyle({ preset: null, brightness: "dark" }));
  });
});

describe("the account's style block (2): colours are never a box, handwriting is never the face", () => {
  it("the learned look builds on the clean default and keeps only the face and the brand colour", () => {
    const look = edlStyleFromVideoStyle(own)!;
    expectClean(look);
    expect(look.textBox).toBe("none");
    expect(edlStyleFromVideoStyle({ ...own, identity: { ...own.identity, font: "handwritten" } } as VideoStyle)!.font).toBe(DEFAULT_STYLE.font);
  });
  it("tells the model the text colour, never the page behind it as 'text on' a colour", () => {
    const sheet = sheetFromVideoStyle(own)!;
    const colours = sheet.notes.find((n) => n.startsWith("Your colours"))!;
    expect(colours).toBe("Your colours: text #F2F1EC, key words in #B29377.");
    expect(colours).not.toMatch(/#07080A/);
    // A sheet saved before the fix loses the background when it is added to a brief.
    const saved = { direction: {}, notes: ["Your colours: text #F2F1EC on #07080A, key words in #B29377."] };
    const lines = styleLines(saved, { name: "Follow this account's style", hasDirection: true });
    expect(lines).toContain("Your colours: text #F2F1EC, key words in #B29377.");
    expect(lines).not.toContain("#07080A");
  });
});

describe("only what the brief asked for (3)", () => {
  it("the brief's line is the only line, word for word with its case, and there is no picture graphic", () => {
    const edl = briefCut([{ at: 8, end: 12.8, text: "day 1 of 30", role: "mid" }]);
    expect(edl.text.map((t) => t.text)).toEqual(["day 1 of 30"]);
    expect(edl.scenes ?? []).toEqual([]);
  });
  it("the brief's words come back exactly when a later step changed their case or broke the line", () => {
    expect(briefCut([{ at: 0, end: 3, text: "Day 1 Of 30", role: "opening" }]).text.map((t) => t.text)).toEqual(["day 1 of 30"]);
    expect(briefCut([{ at: 0, end: 3, text: "day 1 of\n30", role: "opening" }]).text.map((t) => t.text)).toEqual(["day 1 of 30"]);
    // "POV: You order from Salvos Pizza" (the brief's own example) keeps its capitals in a label-style edit.
    const pov = 'Open with "POV: You order from Salvos Pizza".';
    expect(keepBriefWords([{ text: "pov: you order from salvos pizza" }], pov)[0].text).toBe("POV: You order from Salvos Pizza");
    // A line SOCIA wrote itself is left as written.
    expect(keepBriefWords([{ text: "fresh dough" }], pov)[0].text).toBe("fresh dough");
    expect(keepBriefWords([{ text: "day 1" }], null)[0].text).toBe("day 1");
  });
  it("a new line SOCIA writes is plain: an opening is a Hook Title, never a Hook Pair split; an ask is never a boxed label", () => {
    expect(presetForLine("opening", "the cleanest\nfade").id).toBe("hook_title");
    expect(presetForLine("cta", "Book today").id).toBe("caption_bar");
    const two = shaped(raw([{ at: 0, end: 3, text: "fresh out of the oven", role: "opening" }]), clips, acct, null, "process", null);
    expect(two.text[0]).toMatchObject({ text: "fresh out of the oven", presetId: "hook_title" });
  });
  it("picture graphics are off unless asked for: the repro's prompt asks for none", () => {
    expect(DEFAULT_CREATIVE.graphics).toBe("off");
    expect(settingsInForce(recommend({ prompt: PROMPT }).creative, {}).graphics).toBe("off");
    expect(recommend({ prompt: "add some pictures of the places I talk about" }).creative.graphics).toBe("some");
    expect(recommend({ prompt: "lots of motion graphics" }).creative.graphics).toBe("lots");
    expect(recommend({ prompt: "no graphics please" }).creative.graphics).toBe("off");
  });
});

describe("captions and on-screen text style apart (4, 6)", () => {
  const cut = (): Edl => briefCut([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]);
  const lineLook = (e: Edl) => ({ font: e.style!.font, textBox: e.style!.textBox, words: e.text.map((t) => [t.text, t.presetId, t.slot ?? null]) });
  it("a caption style picked without a theme changes only the captions", () => {
    const edl = { ...cut(), theme: undefined };
    const next = withCaptionStyle(edl.style!, "tape");
    expect(next.font).toBe(edl.style!.font);
    expect(next.textBox).toBe(edl.style!.textBox);
    expect(captionFontOf(next)).toBe("kaushan");
    expect(captionBoxOf(next)).toBe("none");
    expect(withCaptionStyle(edl.style!, "classic").captions.textBox).toBe("outline");
    expect(withCaptionStyle(edl.style!, "classic").textBox).toBe("none");
  });
  it("a caption style or caption font picked on a theme changes only the captions, and never re-applies the theme", () => {
    const edl = cut();
    const before = lineLook(edl);
    const next = withCaptionStyle(edl.style!, "script");
    const styled = setThemeOverride(edl, { typography: { captionFont: next.captions.font, captionTextBox: next.captions.textBox, captionPreset: "script", pill: next.captions.box } });
    expect(lineLook(styled)).toEqual(before);
    expect(styled.segments).toEqual(edl.segments);
    expect(captionFontOf(styled.style!)).toBe("intertight");
    expect(styled.style!.captions).toMatchObject({ preset: "script", box: true, textBox: "dark" });
    // The natural-language edit "set the captions in Anton" does the same.
    const said = applyOps(edl, [{ op: "caption_style", font: "anton" }], clips.map((c) => ({ ...c })));
    expect(lineLook(said.edl)).toEqual(before);
    expect(captionFontOf(said.edl.style!)).toBe("anton");
    const plain = applyOps({ ...edl, theme: undefined }, [{ op: "caption_style", font: "poppins" }], clips.map((c) => ({ ...c })));
    expect(plain.edl.style!.font).toBe(edl.style!.font);
    expect(captionFontOf(plain.edl.style!)).toBe("poppins");
  });
  it("a cut saved before captions had their own face draws its captions as it did: in the video's font and edge", () => {
    const old = sanitizeStyle({ font: "anton", textBox: "outline", captions: { position: "bottom", size: "m", box: false, preset: "classic" } })!;
    expect(old.captions.font).toBeUndefined();
    expect(captionFontOf(old)).toBe("anton");
    expect(captionBoxOf(old)).toBe("outline");
    // And the captions' own face and edge survive a save.
    const own = sanitizeStyle({ ...old, captions: { ...old.captions, font: "poppins", textBox: "plain" } })!;
    expect(own.captions).toMatchObject({ font: "poppins", textBox: "plain" });
    expect(sanitizeStyle({ ...old, captions: { ...old.captions, font: "comic", textBox: "neon" } })!.captions).not.toHaveProperty("font");
  });
});

describe("the None choice (7)", () => {
  it("is a stored text background that draws no shadow and no outline on lines, and survives a save", () => {
    const s = sanitizeStyle({ ...DEFAULT_STYLE, textBox: "plain" })!;
    expect(s.textBox).toBe("plain");
    const p = presetInStyle(TEXT_PRESETS.hook_title, s.font, s.textBox);
    expect(p.box).toEqual({ kind: "shadow", padding: { x: 0, y: 10 }, radius: 0 });
  });
  it("works on a theme too, as an override kept on top of it", () => {
    const edl = briefCut([{ at: 0, end: 3, text: "day 1 of 30", role: "opening" }]);
    const none = setThemeOverride(edl, { typography: { textBox: "plain" } });
    expect(none.style!.textBox).toBe("plain");
    expect(none.theme).toEqual({ id: "clean", overrides: { typography: { font: "inter", textBox: "plain" }, color: { accent: "#b29377" } } });
    expect(none.text).toEqual(edl.text);
  });
});
