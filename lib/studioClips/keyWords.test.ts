// Default captions for NEW cuts (Noah, 2026-11-30): "Clean. Modern. White. Transparent background. Without automatic
// yellow keyword highlighting." Highlighting stays available when the person asks for it: the switch, a caption
// style or theme whose look is a coloured word, the highlight colour, Tell SOCIA, or their own words in the brief.
// A stored cut keeps its key words and draws them as before. Once the person chooses, on or off, the cut records it
// (Edl.keyWords) and every later step keeps it: the editor's commit (commitKeyWords), Tell SOCIA (applyOps), Make it
// again (nextVersion) and save (revalidateEdl).
import { describe, expect, it } from "vitest";
import { nextVersion, shaped, withDefaultTheme } from "./server";
import { revalidateEdl, type ClipForEdl, type RawEdl } from "./edl";
import type { AccountContext } from "./analysis";
import { asNewCut } from "./newCut";
import { captionKeyWord, commitKeyWords, marksKeyWords } from "./emphasis";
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
      const next = commitKeyWords(fresh, withPreset(fresh, id), words);
      expect(next.emphasis?.length).toBeGreaterThan(0);
      expect(coloured(next)).toBe(2);
    }
  });
  it("picking Word pop or Subtitle adds none, and neither does a change that is not about highlighting", () => {
    expect(commitKeyWords(fresh, withPreset(fresh, "pop"), words).emphasis).toBeUndefined();
    const bigger = { ...fresh, style: { ...effectiveStyle(fresh), captions: { ...effectiveStyle(fresh).captions, size: "l" as const } } };
    expect(commitKeyWords(fresh, bigger, words)).toBe(bigger);
  });
  it("a new highlight colour colours the key words, on the cut's own style and on its theme", () => {
    const own = { ...fresh, theme: undefined };
    const red = { ...own, style: { ...effectiveStyle(own), captions: { ...effectiveStyle(own).captions, highlight: "#ff0000" } } };
    expect(coloured(commitKeyWords(own, red, words))).toBe(2);
    expect(fresh.theme?.id).toBe("clean");
    const themed = setThemeOverride(fresh, { typography: { highlight: "#ff0000" } });
    expect(coloured(commitKeyWords(fresh, themed, words))).toBe(2);
  });
  it("a theme whose look is a coloured word brings key words; a theme that only brings its own colour does not", () => {
    expect(commitKeyWords(fresh, applyTheme(fresh, themeById("bold-hook")!), words).emphasis?.length).toBeGreaterThan(0);
    const talkingHead = applyTheme(fresh, themeById("talking-head")!);
    expect(effectiveStyle(talkingHead).captions.preset).toBe("classic");
    expect(commitKeyWords(fresh, talkingHead, words).emphasis).toBeUndefined();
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
    const off = switchOff(commitKeyWords(fresh, withPreset(fresh, "highlight"), words));
    const moved = { ...off, style: { ...effectiveStyle(off), captions: { ...effectiveStyle(off).captions, position: "top" as const } } };
    expect(commitKeyWords(off, moved, words).emphasis).toBeUndefined();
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
    expect(commitKeyWords(none as Edl, next, words)).toBe(next);
  });
  it("the script style still sets its key word in script with no emphasis, as it always did", () => {
    expect(captionKeyWord(["we", "sold", "rugs", "today"], undefined, "script")).toBe(3);
  });
});

const TC: InstructClip[] = [{ id: "talk", position: 0, durationSec: 8, words: TALK }, { id: "rug", position: 1, durationSec: 8, words: null }];
/** "Make it again" as regenerateBuild wires it: the model's cut shaped, then made the next version of `previous`. */
const regenerate = (previous: Edl, more: Partial<RawEdl> = {}): Edl => nextVersion(previous, shaped(raw(more), clips, acct, null, "process", null), clips, null, null);
const bigger = (edl: Edl): Edl => ({ ...edl, style: { ...effectiveStyle(edl), captions: { ...effectiveStyle(edl).captions, size: "l" as const } } });
const save = (edl: Edl): Edl => revalidateEdl(edl, clips).edl;
/** The switch as the editor commits it (ClipBuilder toggleEmphasis then commit). */
const switchOn = (edl: Edl): Edl => commitKeyWords(edl, { ...edl, keyWords: "on" }, words);
const switchOff = (edl: Edl): Edl => { const { emphasis: _e, ...rest } = edl; void _e; return commitKeyWords(edl, { ...rest, keyWords: "off" }, words); };

describe("the key-word choice is stored on the cut and holds", () => {
  const fresh = newCut({ emphasis: [] });
  it("a new cut starts with no key words and no choice", () => {
    expect(fresh.emphasis).toBeUndefined();
    expect(fresh.keyWords).toBeUndefined();
  });
  it("R1: Tell SOCIA karaoke with key words off, then the editor's commit: no key words, off, and the reply says so", () => {
    const r = applyOps(fresh, [{ op: "caption_style", preset: "karaoke", keyWords: false }], TC);
    expect(r.edl.emphasis).toBeUndefined();
    expect(r.edl.keyWords).toBe("off");
    expect(r.done).toContain("captions: every word white, no key word highlighted");
    expect(r.done.join(" ")).not.toContain("key words highlighted");
    // The editor takes Tell SOCIA's answer as decided; even read as an ordinary change it stays off.
    for (const committed of [commitKeyWords(fresh, r.edl, words, { decided: true }), commitKeyWords(fresh, r.edl, words)]) {
      expect(committed).toBe(r.edl);
      expect(coloured(committed)).toBe(-1);
    }
  });
  it("Tell SOCIA key words off with a highlight style on a cut already off stays off through the editor's commit", () => {
    const off = switchOff(switchOn(fresh));
    const r = applyOps(off, [{ op: "caption_style", preset: "highlight", keyWords: false }], TC);
    expect(r.edl.keyWords).toBe("off");
    expect(commitKeyWords(off, r.edl, words, { decided: true }).emphasis).toBeUndefined();
  });
  it("Tell SOCIA: a highlight style turns key words on, records it, and the reply says it", () => {
    const r = applyOps(fresh, [{ op: "caption_style", preset: "highlight" }], TC);
    expect(r.edl.keyWords).toBe("on");
    expect(r.edl.emphasis?.length).toBeGreaterThan(0);
    expect(r.done).toContain("captions: key words highlighted");
  });
  it("R2: key words turned on by the switch survive Make it again when the model marks none", () => {
    const on = switchOn(fresh);
    expect(on.keyWords).toBe("on");
    const again = regenerate(on, { emphasis: [] });
    expect(again.keyWords).toBe("on");
    expect(again.emphasis).toEqual(on.emphasis);
    expect(coloured(again)).toBe(2);
  });
  it("Make it again after the switch turned them off stays off, whatever the model marks", () => {
    const off = switchOff(switchOn(fresh));
    const again = regenerate(off, { emphasis: ["rugs", "300"] });
    expect(again.keyWords).toBe("off");
    expect(again.emphasis).toBeUndefined();
  });
  it("Make it again keeps the key words still said and fills from the picker only when on", () => {
    const on = { ...switchOn(fresh), emphasis: ["gone", "300"] };
    const again = regenerate(on, { emphasis: [] });
    expect(again.emphasis?.[0]).toBe("300");
    expect(again.emphasis).not.toContain("gone");
    expect(again.emphasis!.length).toBeGreaterThan(1);
  });
  it("a new cut with no choice stays without key words through Make it again, whatever the model marks", () => {
    expect(regenerate(fresh, { emphasis: [] }).emphasis).toBeUndefined();
    expect(regenerate(fresh, { emphasis: [] }).keyWords).toBeUndefined();
    expect(regenerate(fresh, { emphasis: ["rugs"] }).emphasis).toBeUndefined();
    expect(regenerate(fresh, { emphasis: ["rugs"] }).keyWords).toBeUndefined();
  });
  it("switch off, then an unrelated change (caption size): still off", () => {
    const off = switchOff(switchOn(fresh));
    expect(off.keyWords).toBe("off");
    const next = commitKeyWords(off, bigger(off), words);
    expect(next.keyWords).toBe("off");
    expect(next.emphasis).toBeUndefined();
  });
  it("switch off, then a highlight caption style: the style is an explicit ask, so they come back on", () => {
    const off = switchOff(switchOn(fresh));
    const next = commitKeyWords(off, withPreset(off, "karaoke"), words);
    expect(next.keyWords).toBe("on");
    expect(coloured(next)).toBe(2);
  });
  it("switch off, then a new highlight colour: the colour is an explicit ask, so they come back on", () => {
    const off = switchOff(switchOn(fresh));
    const red = setThemeOverride(off, { typography: { highlight: "#ff0000" } });
    const next = commitKeyWords(off, red, words);
    expect(next.keyWords).toBe("on");
    expect(coloured(next)).toBe(2);
  });
  it("switch off, then a theme whose captions are a coloured word: a theme is not an ask, still off", () => {
    const off = switchOff(switchOn(fresh));
    expect(commitKeyWords(off, applyTheme(off, themeById("bold-hook")!), words).emphasis).toBeUndefined();
  });
  it("switch on, then an unrelated change that dropped the key words: they stay", () => {
    const on = switchOn(fresh);
    const { emphasis: _e, ...dropped } = bigger(on); void _e;
    const next = commitKeyWords(on, dropped as Edl, words);
    expect(next.keyWords).toBe("on");
    expect(next.emphasis).toEqual(on.emphasis);
  });
  it("a highlight style or colour sets the choice on, not just the words", () => {
    expect(commitKeyWords(fresh, withPreset(fresh, "highlight"), words).keyWords).toBe("on");
  });
  it("save and reload keep the choice, and off saves with no key words", () => {
    const on = switchOn(fresh), off = switchOff(on);
    expect(save(on).keyWords).toBe("on");
    expect(save(on).emphasis).toEqual(on.emphasis);
    expect(save(off).keyWords).toBe("off");
    expect(save({ ...off, emphasis: ["300"] }).emphasis).toBeUndefined();
    expect(save({ ...fresh, keyWords: "maybe" } as unknown as Edl).keyWords).toBeUndefined();
  });
});

describe("a stored cut with no choice behaves as before", () => {
  it("an unrelated change and a highlight style leave it as it was (the same object)", () => {
    const edl = stored();
    const next = bigger(edl);
    expect(commitKeyWords(edl, next, words)).toBe(next);
    const styled = withPreset(edl, "highlight");
    expect(commitKeyWords(edl, styled, words)).toBe(styled);
  });
  it("Make it again keeps the key words it had and adds no choice", () => {
    const again = regenerate(stored(), { emphasis: [] });
    expect(again.emphasis).toEqual(["300", "nashville"]);
    expect(again.keyWords).toBeUndefined();
  });
  it("saves with its key words and no choice", () => {
    const saved = save(stored());
    expect(saved.emphasis).toEqual(["300", "nashville"]);
    expect("keyWords" in saved).toBe(false);
  });
});
