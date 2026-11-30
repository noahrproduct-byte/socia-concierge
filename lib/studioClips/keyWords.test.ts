// Default captions for NEW cuts (Noah, 2026-11-30): "Clean. Modern. White. Transparent background. Without automatic
// yellow keyword highlighting." Highlighting stays available when the person asks for it: the switch, a caption
// style or theme whose look is a coloured word, the highlight colour, Tell SOCIA, or their own words in the brief.
// A stored cut keeps its key words and draws them as before.
import { describe, expect, it } from "vitest";
import { shaped, withDefaultTheme } from "./server";
import type { ClipForEdl, RawEdl } from "./edl";
import type { AccountContext } from "./analysis";
import { asNewCut } from "./newCut";
import { captionKeyWord, marksKeyWords, withAskedKeyWords } from "./emphasis";
import { captionStyle, withCaptionStyle, CAPTION_STYLES, type CaptionStyleId } from "./style";
import { applyTheme, effectiveStyle, setThemeOverride } from "./themes/apply";
import { themeById } from "./themes";
import { applyOps, type InstructClip } from "./instruct";
import { emphasisIndex } from "@/lib/clipper/emphasis";
import type { Edl, TranscriptWord } from "./types";

const say = (text: string, from = 0): TranscriptWord[] => text.split(" ").map((t, i) => ({ text: t, startMs: Math.round((from + i * 0.3) * 1000), endMs: Math.round((from + i * 0.3 + 0.28) * 1000), confidence: 1 }));
const TALK = say("We sold 300 rugs in Nashville last month and every one was woven by hand in twenty days");
const clip = (id: string, position: number, words: TranscriptWord[] | null): ClipForEdl => ({ id, position, durationSec: 8, words, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: Boolean(words?.length) });
const clips = [clip("talk", 0, TALK), clip("rug", 1, null)];
const words = { talk: TALK, rug: null };
const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };
const raw = (more: Partial<RawEdl> = {}): RawEdl => ({
  targetSec: { min: 5, max: 15 },
  segments: [{ clipId: "talk", in: 0, out: 6, role: "opener" }, { clipId: "rug", in: 0, out: 3, role: "ending" }],
  text: [], enhance: [], cta: null, music: null, caption: "", notes: [], ...more,
});
/** A NEW cut the way the build makes it: shaped, the clean default theme, made new. */
const newCut = (more: Partial<RawEdl> = {}): Edl => asNewCut(withDefaultTheme(shaped(raw(more), clips, acct, null, "process", null), clips));
/** A STORED cut, saved before the clean default: no textLook, the classic look, the model's key words. */
const stored = (): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 15 },
  segments: [{ id: "s1", clipId: "talk", in: 0, out: 6, role: "opener", note: "" }],
  text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
  style: { font: "inter", accent: "#5b4bd6", textBox: "dark", captions: { position: "bottom", size: "m", box: true, uppercase: false, preset: "classic", highlight: "#ffd60a" } },
  emphasis: ["300", "nashville"],
});
const LINE = ["We", "sold", "300", "rugs", "in", "Nashville"];
/** The word of a caption line the renderer colours on this cut, -1 = every word white. */
const coloured = (edl: Edl, line = LINE) => captionKeyWord(line, edl.emphasis, captionStyle(effectiveStyle(edl).captions.preset).mark);
const withPreset = (edl: Edl, id: CaptionStyleId): Edl => ({ ...edl, style: withCaptionStyle(effectiveStyle(edl), id) });

describe("a new cut's captions are all white", () => {
  it("keeps no key words when the model marked none (the person did not ask), and colours no word", () => {
    const edl = newCut({ emphasis: [] });
    expect(edl.textLook).toBe("clean");
    expect(effectiveStyle(edl).captions.preset).toBe("classic");
    expect(edl.emphasis).toBeUndefined();
    expect(coloured(edl)).toBe(-1);
  });
  it("adds no numbers or names by itself when the model's answer has no emphasis at all", () => {
    expect(newCut().emphasis).toBeUndefined();
  });
  it("keeps the key words when the person's words asked and the model marked them", () => {
    const edl = newCut({ emphasis: ["rugs"] });
    expect(edl.emphasis?.[0]).toBe("rugs");
    expect(coloured(edl)).not.toBe(-1);
  });
});

describe("highlighting stays one request away on a new cut", () => {
  const fresh = newCut({ emphasis: [] });
  it("the caption styles whose look is a coloured word are the ones that ask for key words", () => {
    expect(CAPTION_STYLES.filter((s) => !marksKeyWords(s.id)).map((s) => s.id)).toEqual(["classic", "pop", "subtitle"]);
  });
  it("picking Highlight or Karaoke colours the key words", () => {
    for (const id of ["highlight", "karaoke"] as const) {
      const next = withAskedKeyWords(fresh, withPreset(fresh, id), words);
      expect(next.emphasis?.length).toBeGreaterThan(0);
      expect(coloured(next)).toBe(2);
    }
  });
  it("picking Word pop or Subtitle adds none, and neither does a change that is not about highlighting", () => {
    expect(withAskedKeyWords(fresh, withPreset(fresh, "pop"), words).emphasis).toBeUndefined();
    const bigger = { ...fresh, style: { ...effectiveStyle(fresh), captions: { ...effectiveStyle(fresh).captions, size: "l" as const } } };
    expect(withAskedKeyWords(fresh, bigger, words)).toBe(bigger);
  });
  it("a new highlight colour colours the key words, on the cut's own style and on its theme", () => {
    const own = { ...fresh, theme: undefined };
    const red = { ...own, style: { ...effectiveStyle(own), captions: { ...effectiveStyle(own).captions, highlight: "#ff0000" } } };
    expect(coloured(withAskedKeyWords(own, red, words))).toBe(2);
    expect(fresh.theme?.id).toBe("clean");
    const themed = setThemeOverride(fresh, { typography: { highlight: "#ff0000" } });
    expect(coloured(withAskedKeyWords(fresh, themed, words))).toBe(2);
  });
  it("a theme whose look is a coloured word brings key words; a theme that only brings its own colour does not", () => {
    expect(withAskedKeyWords(fresh, applyTheme(fresh, themeById("bold-hook")!), words).emphasis?.length).toBeGreaterThan(0);
    const talkingHead = applyTheme(fresh, themeById("talking-head")!);
    expect(effectiveStyle(talkingHead).captions.preset).toBe("classic");
    expect(withAskedKeyWords(fresh, talkingHead, words).emphasis).toBeUndefined();
  });
  it("Tell SOCIA: key words on, a highlight style or a highlight colour colours them; key words off keeps every word white", () => {
    const tc: InstructClip[] = [{ id: "talk", position: 0, durationSec: 8, words: TALK }, { id: "rug", position: 1, durationSec: 8, words: null }];
    const on = applyOps(fresh, [{ op: "caption_style", keyWords: true }], tc);
    expect(on.edl.emphasis?.length).toBeGreaterThan(0);
    expect(on.done).toContain("captions: key words highlighted");
    expect(applyOps(fresh, [{ op: "caption_style", preset: "highlight" }], tc).edl.emphasis?.length).toBeGreaterThan(0);
    expect(coloured(applyOps(fresh, [{ op: "caption_style", highlight: "#00ff00" }], tc).edl)).toBe(2);
    const off = applyOps(on.edl, [{ op: "caption_style", keyWords: false, preset: "highlight" }], tc);
    expect(off.edl.emphasis).toBeUndefined();
    expect(applyOps(fresh, [{ op: "caption_style", size: "l" }], tc).edl.emphasis).toBeUndefined();
  });
  it("the person's own choice to turn key words off is not undone by a later unrelated change", () => {
    const highlighted = withAskedKeyWords(fresh, withPreset(fresh, "highlight"), words);
    const { emphasis: _e, ...off } = highlighted; void _e;
    const moved = { ...off, style: { ...effectiveStyle(off), captions: { ...effectiveStyle(off).captions, position: "top" as const } } };
    expect(withAskedKeyWords(off, moved, words).emphasis).toBeUndefined();
  });
});

describe("a stored cut draws its key words as before", () => {
  it("colours the same word the renderer always did", () => {
    const edl = stored();
    expect(coloured(edl)).toBe(emphasisIndex(LINE, edl.emphasis!));
    expect(coloured(edl)).toBe(2);
    expect(coloured(edl, ["every", "one", "was", "woven"])).toBe(-1);
  });
  it("is never given key words by a change: a stored cut with none stays without", () => {
    const { emphasis: _e, ...none } = stored(); void _e;
    const next = withPreset(none as Edl, "highlight");
    expect(withAskedKeyWords(none as Edl, next, words)).toBe(next);
  });
  it("the script style still sets its key word in script with no emphasis, as it always did", () => {
    expect(captionKeyWord(["we", "sold", "rugs", "today"], undefined, "script")).toBe(3);
  });
});
