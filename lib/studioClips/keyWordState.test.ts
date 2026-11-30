// Key-word highlighting as a state machine over the real functions. The one record is the cut's own state
// (Edl.keyWords "on" / "off" plus Edl.emphasis); nothing re-derives it from words. It turns on only from an explicit
// choice, and the same choice gives the same result wherever it is made: the editor's switch, a highlight caption
// style or colour, Tell SOCIA, the brief panel's "Bold key words", a ready-made style whose own definition highlights
// them (Explainer), and a caption style picked in the one-screen editor before building. Every later step (an
// unrelated change committed, Make it again whatever the model marks, a look-only theme change, save and reload)
// leaves the marker, the key words and the rendered caption plan as they were. A stored cut with no marker too.
import { describe, expect, it } from "vitest";
import { nextVersion, shaped, withBriefKeyWords, withDefaultTheme } from "./server";
import { revalidateEdl, type ClipForEdl, type RawEdl } from "./edl";
import type { AccountContext } from "./analysis";
import { asNewCut } from "./newCut";
import { captionKeyWord, commitKeyWords } from "./emphasis";
import { captionStyle } from "./style";
import { effectiveStyle, setThemeOverride } from "./themes/apply";
import { applyOps, shownReply, type EditOp, type InstructClip } from "./instruct";
import { captionPages, FPS } from "./timeline";
import { briefKeyWords, creativeIsTheirs, panelKeyWords } from "./briefRequest";
import { DEFAULT_DIRECTION, type DirectionKey, type EditDirection } from "./editDirection";
import { STYLE_TEMPLATES, templateById } from "./styleTemplates";
import { DEFAULT_CREATIVE, themePatch, type Creative } from "./creative";
import { withLookSettings } from "./quickEdit";
import type { Edl, EdlBrief, TranscriptWord } from "./types";

const say = (text: string, from = 0): TranscriptWord[] => text.split(" ").map((t, i) => ({ text: t, startMs: Math.round((from + i * 0.3) * 1000), endMs: Math.round((from + i * 0.3 + 0.28) * 1000), confidence: 1 }));
const TALK = say("We sold 300 rugs in Nashville last month and every one was woven by hand in twenty days");
const clip = (id: string, position: number, words: TranscriptWord[] | null): ClipForEdl => ({ id, position, durationSec: 8, words, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: Boolean(words?.length) });
const clips = [clip("talk", 0, TALK), clip("rug", 1, null)];
const words = { talk: TALK, rug: null };
const TC: InstructClip[] = [{ id: "talk", position: 0, durationSec: 8, words: TALK }, { id: "rug", position: 1, durationSec: 8, words: null }];
const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };
const raw = (more: Partial<RawEdl> = {}): RawEdl => ({
  targetSec: { min: 5, max: 15 },
  segments: [{ clipId: "talk", in: 0, out: 6, role: "opener" }, { clipId: "rug", in: 0, out: 3, role: "ending" }],
  text: [], enhance: [], cta: null, music: null, caption: "", notes: [], ...more,
});

/** A NEW cut the way the build makes it, the model marking no key words (the person's words did not ask). */
const fresh = (): Edl => asNewCut(withDefaultTheme(shaped(raw({ emphasis: [] }), clips, acct, null, "process", null), clips));

/**
 * A new cut made from a brief, in buildFromBrief's order: shaped, the brief set, the default theme, made new, then the
 * key-word choice the brief carries as data (withBriefKeyWords). `body`: what the screen sent (keyWords,
 * styleTemplate), read the way the brief route reads it (briefKeyWords).
 */
const fromBrief = (body: { keyWords?: unknown; styleTemplate?: unknown }): Edl => {
  const keyWords = briefKeyWords({ sent: body.keyWords, template: templateById(body.styleTemplate) });
  const brief: EdlBrief = { prompt: "A short video about the rugs", reference: null, referenceName: null, ...(keyWords ? { keyWords } : {}) };
  const made = shaped(raw({ emphasis: [] }), clips, acct, null, "process", null, true);
  made.brief = brief;
  return withBriefKeyWords(asNewCut(withDefaultTheme(made, clips)), clips);
};
/** What BriefPanel sends for this direction and these settings of the person's (panelKeyWords). */
const panel = (direction: EditDirection, theirs: DirectionKey[], styleTemplate: string | null = null) => ({ keyWords: panelKeyWords({ direction, theirs }), styleTemplate });

/** A STORED cut, saved before the clean default and before the marker: the model's key words, no choice. */
const stored = (): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 15 },
  segments: [{ id: "s1", clipId: "talk", in: 0, out: 6, role: "opener", note: "" }],
  text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
  style: { font: "inter", accent: "#5b4bd6", textBox: "dark", captions: { position: "bottom", size: "m", box: true, uppercase: false, preset: "classic", highlight: "#ffd60a" } },
  emphasis: ["300", "nashville"],
});

/**
 * The caption plan the renderer draws (ClipComposition: captionPages with the style's page length and words, then
 * captionKeyWord on each page's words): every page's words with the one coloured, as "word word [key] word".
 */
const plan = (edl: Edl): string[] => {
  const spec = captionStyle(effectiveStyle(edl).captions.preset);
  const withCaptions = edl.captions ? edl : { ...edl, captions: { source: "transcript" as const } };
  return captionPages(withCaptions, words, FPS, spec.pageMs, spec.maxWords).map((p) => {
    const tokens = p.page.tokens.filter((t) => t.text.trim()).map((t) => t.text.trim());
    const k = captionKeyWord(tokens, edl.emphasis, spec.mark);
    return tokens.map((t, i) => (i === k ? `[${t}]` : t)).join(" ");
  });
};
/** The words a plan colours, in order. */
const colouredWords = (edl: Edl): string[] => plan(edl).flatMap((line) => [...line.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]));

// ---- the ways the state is set ----
/** The editor's switch, as ClipBuilder toggleEmphasis then commit. */
const switchOn = (edl: Edl): Edl => commitKeyWords(edl, { ...edl, keyWords: "on" }, words);
const switchOff = (edl: Edl): Edl => { const { emphasis: _e, ...rest } = edl; void _e; return commitKeyWords(edl, { ...rest, keyWords: "off" }, words); };
/** A caption style picked in the editor on a themed cut (ClipBuilder applies it through setThemeOverride), then committed. */
const editorStyle = (edl: Edl, preset: string): Edl => commitKeyWords(edl, setThemeOverride(edl, { typography: { captions: true, captionPreset: preset } }, { words }), words);
/** The highlight colour let go in the editor on a themed cut (ClipBuilder endHighlight). */
const editorColour = (edl: Edl, highlight: string): Edl => commitKeyWords(edl, setThemeOverride(edl, { typography: { highlight } }, { words }), words);
/** Tell SOCIA, as the editor takes its answer (commit decided). */
const tell = (edl: Edl, ops: EditOp[]): Edl => commitKeyWords(edl, applyOps(edl, ops, TC).edl, words, { decided: true });
/** A caption style picked in the one-screen editor before building (QuickEdit withLookSettings, the person's pick). */
const quickPick = (edl: Edl, captions: Creative["captions"]): Edl => {
  const creative: Creative = { ...DEFAULT_CREATIVE, captions };
  return withLookSettings(edl, themePatch(creative), creativeIsTheirs({ creative, mine: { captions } }, "captions"), words);
};

const SETTERS: { name: string; make: () => Edl; marker: "on" | "off" }[] = [
  { name: "switch on", make: () => switchOn(fresh()), marker: "on" },
  { name: "switch off", make: () => switchOff(switchOn(fresh())), marker: "off" },
  { name: "highlight caption style", make: () => editorStyle(fresh(), "highlight"), marker: "on" },
  { name: "highlight colour", make: () => editorColour(fresh(), "#ff0000"), marker: "on" },
  { name: "Tell SOCIA key words on", make: () => tell(fresh(), [{ op: "caption_style", keyWords: true }]), marker: "on" },
  { name: "Tell SOCIA key words off", make: () => tell(switchOn(fresh()), [{ op: "caption_style", keyWords: false }]), marker: "off" },
  { name: "Tell SOCIA highlight preset", make: () => tell(fresh(), [{ op: "caption_style", preset: "highlight" }]), marker: "on" },
  { name: "brief Bold key words", make: () => fromBrief(panel({ ...DEFAULT_DIRECTION, captions: "bold" }, ["captions"])), marker: "on" },
  { name: "Explainer style", make: () => { const t = templateById("explainer")!; return fromBrief(panel(t.direction, Object.keys(t.direction) as DirectionKey[], t.id)); }, marker: "on" },
  { name: "QuickEdit highlight pick", make: () => quickPick(fresh(), "highlight"), marker: "on" },
];

const LATER: { name: string; step: (e: Edl) => Edl }[] = [
  { name: "an unrelated change committed", step: (e) => commitKeyWords(e, { ...e, style: { ...effectiveStyle(e), captions: { ...effectiveStyle(e).captions, size: "l" as const } } }, words) },
  { name: "Make it again, the model marking none", step: (e) => nextVersion(e, shaped(raw({ emphasis: [] }), clips, acct, null, "process", null), clips, e.brief ?? null, null) },
  { name: "Make it again, the model marking other words", step: (e) => nextVersion(e, shaped(raw({ emphasis: ["rugs", "woven", "month"] }), clips, acct, null, "process", null), clips, e.brief ?? null, null) },
  { name: "a look-only theme change", step: (e) => commitKeyWords(e, setThemeOverride(e, { typography: { captionPosition: "top" } }, { words }), words) },
  { name: "save and reload", step: (e) => revalidateEdl(e, clips).edl },
];

describe("each way of setting the key words gives a recorded state", () => {
  for (const s of SETTERS) {
    it(`${s.name}: marker ${s.marker}, key words ${s.marker === "on" ? "coloured" : "none"}`, () => {
      const e = s.make();
      expect(e.keyWords).toBe(s.marker);
      if (s.marker === "on") { expect(e.emphasis?.length).toBeGreaterThan(0); expect(colouredWords(e).length).toBeGreaterThan(0); }
      else { expect(e.emphasis).toBeUndefined(); expect(colouredWords(e)).toEqual([]); }
    });
  }
});

describe("a later step leaves the marker, the key words and the caption plan as they were", () => {
  for (const s of SETTERS) {
    for (const l of LATER) {
      it(`${s.name}, then ${l.name}`, () => {
        const e = s.make();
        const after = l.step(e);
        expect(after.keyWords).toBe(e.keyWords);
        expect(after.emphasis).toEqual(e.emphasis);
        expect(colouredWords(after)).toEqual(colouredWords(e));
        // Steps that keep the cut's shots and caption style draw exactly the same pages.
        if (!/Make it again/.test(l.name)) expect(plan(after)).toEqual(plan(e));
      });
    }
  }
});

describe("a stored cut (no marker) through each later step", () => {
  for (const l of LATER) {
    it(`${l.name}: no marker, the same key words, the same coloured words`, () => {
      const e = stored();
      const after = l.step(e);
      expect(after.keyWords).toBeUndefined();
      expect(after.emphasis).toEqual(e.emphasis);
      expect(colouredWords(after)).toEqual(colouredWords(e));
    });
  }
});

describe("R3: key words chosen with the brief reach the new cut as data", () => {
  it("the panel's Bold key words, as the person's choice: the new cut has key words on", () => {
    const body = panel({ ...DEFAULT_DIRECTION, captions: "bold" }, ["captions"]);
    expect(body.keyWords).toBe("on");
    const e = fromBrief(body);
    expect(e.brief?.keyWords).toBe("on");
    expect(e.keyWords).toBe("on");
    expect(colouredWords(e)).toContain("300");
  });
  it("the Explainer style picked: the new cut has key words on, though its captions setting is Clean lines", () => {
    const t = templateById("explainer")!;
    expect(t.direction.captions).toBe("clean");
    const e = fromBrief(panel(t.direction, Object.keys(t.direction) as DirectionKey[], t.id));
    expect(e.keyWords).toBe("on");
    expect(colouredWords(e).length).toBeGreaterThan(0);
  });
  it("the same choice gives the same key words wherever it is made: brief, editor switch, Tell SOCIA", () => {
    const brief = fromBrief(panel({ ...DEFAULT_DIRECTION, captions: "bold" }, ["captions"]));
    expect(switchOn(fresh()).emphasis).toEqual(brief.emphasis);
    expect(tell(fresh(), [{ op: "caption_style", keyWords: true }]).emphasis).toEqual(brief.emphasis);
  });
  it("Bold key words left as SOCIA's default asks for nothing; neither does a style without highlighting", () => {
    expect(DEFAULT_DIRECTION.captions).toBe("bold");
    const e = fromBrief(panel(DEFAULT_DIRECTION, []));
    expect(e.keyWords).toBeUndefined();
    expect(e.emphasis).toBeUndefined();
    expect(e.brief?.keyWords).toBeUndefined();
    for (const t of STYLE_TEMPLATES.filter((x) => x.id !== "explainer")) expect(fromBrief(panel(t.direction, Object.keys(t.direction) as DirectionKey[], t.id)).keyWords).toBeUndefined();
  });
  it("only the structured field counts: the chosen text and unknown values ask for nothing", () => {
    expect(briefKeyWords({ sent: "Captions with the key word bold or larger on each line.", template: null })).toBeUndefined();
    expect(briefKeyWords({ sent: true, template: null })).toBeUndefined();
    expect(briefKeyWords({ sent: "on", template: null })).toBe("on");
    expect(briefKeyWords({ sent: null, template: templateById("explainer") })).toBe("on");
  });
  it("a new cut whose model output marks key words, with no explicit choice: no key words", () => {
    // The model suggests "woven", "rugs" and "Nashville" though nobody asked for highlighting.
    const marks = ["woven", "rugs", "Nashville"];
    const made = shaped(raw({ emphasis: marks }), clips, acct, null, "process", null, true);
    expect(made.emphasis?.length).toBeGreaterThan(0);
    made.brief = { prompt: "A short video about the rugs, highlight the key words", reference: null, referenceName: null };
    const e = withBriefKeyWords(asNewCut(withDefaultTheme(made, clips)), clips);
    expect(e.keyWords).toBeUndefined();
    expect(e.emphasis).toBeUndefined();
    expect(colouredWords(e)).toEqual([]);
    // A cut from a Content Yield post (no brief) the same.
    const post = withBriefKeyWords(asNewCut(withDefaultTheme(shaped(raw({ emphasis: marks }), clips, acct, null, "process", null), clips)), clips);
    expect(post.emphasis).toBeUndefined();
    expect(colouredWords(post)).toEqual([]);
  });
  it("Make it again on a new cut nobody chose key words for: the model's new marks stay a suggestion", () => {
    const e = fresh();
    expect(e.textLook).toBe("clean");
    expect(e.keyWords).toBeUndefined();
    const again = nextVersion(e, shaped(raw({ emphasis: ["rugs", "woven", "month"] }), clips, acct, null, "process", null), clips, e.brief ?? null, null);
    expect(again.keyWords).toBeUndefined();
    expect(again.emphasis).toBeUndefined();
    expect(colouredWords(again)).toEqual([]);
  });
  it("the same model marks with Bold key words chosen: key words on, the model's marks first", () => {
    const made = shaped(raw({ emphasis: ["woven"] }), clips, acct, null, "process", null, true);
    made.brief = { prompt: "A short video about the rugs", reference: null, referenceName: null, keyWords: briefKeyWords({ sent: panel({ ...DEFAULT_DIRECTION, captions: "bold" }, ["captions"]).keyWords, template: null }) };
    const e = withBriefKeyWords(asNewCut(withDefaultTheme(made, clips)), clips);
    expect(e.keyWords).toBe("on");
    expect(e.emphasis?.[0]).toBe("woven");
    expect(colouredWords(e)).toContain("woven");
    // Without the model's mark, the picker alone does not choose "woven".
    expect(fromBrief(panel({ ...DEFAULT_DIRECTION, captions: "bold" }, ["captions"])).emphasis).not.toContain("woven");
  });
  it("a brief stored before the field (no keyWords) builds as before: the same object, no key words", () => {
    const made = asNewCut(withDefaultTheme({ ...shaped(raw({ emphasis: [] }), clips, acct, null, "process", null, true), brief: { prompt: "x", reference: null, referenceName: null } }, clips));
    expect(withBriefKeyWords(made, clips)).toBe(made);
  });
});

describe("QuickEdit parity: a pick before building matches the same pick in the editor after", () => {
  for (const preset of ["highlight", "karaoke", "pop", "classic"] as const) {
    it(`${preset}: the same marker and key words`, () => {
      const before = quickPick(fresh(), preset);
      const after = editorStyle(fresh(), preset);
      expect(before.keyWords).toBe(after.keyWords);
      expect(before.emphasis).toEqual(after.emphasis);
      expect(plan(before)).toEqual(plan(after));
    });
  }
  it("a caption style SOCIA only recommended asks for no key words", () => {
    const creative: Creative = { ...DEFAULT_CREATIVE, captions: "highlight" };
    const e = withLookSettings(fresh(), themePatch(creative), creativeIsTheirs({ creative, mine: {} }, "captions"), words);
    expect(e.keyWords).toBeUndefined();
    expect(e.emphasis).toBeUndefined();
  });
  it("after Tell SOCIA turned them off, a pick of a style without highlighting keeps them off", () => {
    const off = tell(switchOn(fresh()), [{ op: "caption_style", keyWords: false }]);
    const e = quickPick(off, "pop");
    expect(e.keyWords).toBe("off");
    expect(e.emphasis).toBeUndefined();
  });
});

describe("Tell SOCIA's reply says nothing about key words the returned cut does not show", () => {
  const CLAIM = "I highlighted the key words for you.";
  it("a key-word request the cut could not follow: the model's sentence is not shown", () => {
    // Nothing stands out to highlight in a cut nobody talks in, so the key words stay off.
    const silent: Edl = { ...fresh(), segments: [{ id: "s1", clipId: "rug", in: 0, out: 3, role: "opener", note: "" }] };
    const ops: EditOp[] = [{ op: "caption_style", keyWords: true }];
    const r = applyOps(silent, ops, TC);
    expect(r.edl.emphasis).toBeUndefined();
    expect(shownReply({ reply: CLAIM, ops, before: silent, after: r.edl, done: r.done })).toBe("Nothing changed.");
  });
  it("a key-word request that was followed: the sentence is Done. and the done lines say it from the cut", () => {
    const e = fresh();
    const ops: EditOp[] = [{ op: "caption_style", keyWords: true }];
    const r = applyOps(e, ops, TC);
    expect(shownReply({ reply: CLAIM, ops, before: e, after: r.edl, done: r.done })).toBe("Done.");
    expect(r.done).toContain("captions: key words highlighted");
  });
  it("a highlight style that changed the key words: the done lines say it, the model's sentence does not", () => {
    const e = fresh();
    const ops: EditOp[] = [{ op: "caption_style", preset: "highlight" }];
    const r = applyOps(e, ops, TC);
    expect(shownReply({ reply: "Switched to the highlight style.", ops, before: e, after: r.edl, done: r.done })).toBe("Done.");
  });
  it("a request that cannot touch the key words, and left them as they were: the model's sentence is shown", () => {
    const e = switchOn(fresh());
    const ops: EditOp[] = [{ op: "volume", index: 1, level: 0 }];
    const r = applyOps(e, ops, TC);
    expect(r.edl.emphasis).toEqual(e.emphasis);
    expect(shownReply({ reply: "Muted the first cut.", ops, before: e, after: r.edl, done: r.done })).toBe("Muted the first cut.");
  });
  it("no operations, or a cut that came back the same: Nothing changed., whatever the model said", () => {
    const e = switchOn(fresh());
    expect(shownReply({ reply: "I made the captions bigger.", ops: [], before: e, after: e, done: [] })).toBe("Nothing changed.");
    // An operation that changes nothing (the volume it already has): the cut is the same, so the sentence is too.
    const half: Edl = { ...e, segments: e.segments.map((sg, i) => (i ? sg : { ...sg, volume: 0.5 })) };
    const ops: EditOp[] = [{ op: "volume", index: 1, level: 0.5 }];
    const r = applyOps(half, ops, TC);
    expect(r.done.length).toBeGreaterThan(0);
    expect(shownReply({ reply: "Turned the first cut up.", ops, before: half, after: r.edl, done: r.done })).toBe("Nothing changed.");
    // Make it again leaves the cut as it is here and is still a change: the model's sentence or Done.
    const again: EditOp[] = [{ op: "regenerate", directive: "different_clips" }];
    const g = applyOps(e, again, TC);
    expect(shownReply({ reply: "Making it again with other clips.", ops: again, before: e, after: g.edl, done: g.done, regenerate: g.regenerate })).toBe("Making it again with other clips.");
  });
});
