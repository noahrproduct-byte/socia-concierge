import { describe, expect, it } from "vitest";
import { ASPECTS } from "./studioClips/types";
import { fallbackLayout, fitMessage, isRtl, layoutTextLayer, normalizeText, wrapBalanced, wrapParagraph, type Measure } from "./textRender";
import { designedLine, PAIR_KEY_MAX, PAIR_LEAD_LONG_MAX, TEXT_PRESETS, TEXT_PRESET_IDS, charCount, clampChars, clampWords, fitLine, defaultTiming, frameScale, presetForRole, presetForLine, presetInStyle, asStepLabel, becomesStepLabel, presetOf, safeZoneFor, type TextPresetId, type TextSlot, presetInFont, readableOn } from "./textPresets";
import { CAPCUT_FONTS } from "./studioClips/style";

/** A fake canvas: every character is 0.55 em wide (emoji 1 em), whatever the face. */
const measure: Measure = (text, font) => {
  const px = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  return Array.from(text).reduce((a, ch) => a + (/\p{Extended_Pictographic}/u.test(ch) ? px : px * 0.55), 0);
};

const inside = (box: { x: number; y: number; width: number; height: number }, zone: { x: number; y: number; width: number; height: number }) =>
  box.x >= zone.x && box.y >= zone.y && box.x + box.width <= zone.x + zone.width + 0.01 && box.y + box.height <= zone.y + zone.height + 0.01;

const lay = (presetId: TextPresetId, text: string, w = 1080, h = 1920, slot?: TextSlot) => layoutTextLayer({ preset: TEXT_PRESETS[presetId], text, slot, width: w, height: h, measure });

describe("the safe zone", () => {
  it("is the brief's zone at the reference size", () => {
    expect(safeZoneFor(1080, 1920)).toEqual({ x: 60, y: 250, width: 880, height: 1190 });
  });
  it("scales with the frame", () => {
    expect(safeZoneFor(1080, 1080)).toEqual({ x: 60, y: 141, width: 880, height: 669 });
    expect(safeZoneFor(540, 960)).toEqual({ x: 30, y: 125, width: 440, height: 595 });
    expect(frameScale(1080, 1920)).toBe(1);
    expect(frameScale(1920, 1080)).toBe(1);
    expect(frameScale(540, 960)).toBe(0.5);
  });
});

describe("the CapCut look (Noah, 2026-11-06)", () => {
  it("has no web-app fonts, full-width bars, coloured buttons or accent stripes", () => {
    for (const id of TEXT_PRESET_IDS) {
      const p = TEXT_PRESETS[id];
      expect(p.font.family).not.toBe("inter");
      expect(p.box.fullWidth).toBeFalsy();
      expect(p.box.accentBar).toBeUndefined();
      if (p.box.kind === "fill") expect(["#000000", "#ffffff"]).toContain(p.box.fill);
    }
  });
  it("draws every line in the video's font; a font that was dropped falls back to the preset's", () => {
    expect(presetInFont(TEXT_PRESETS.hook_title, "tiktok").font).toEqual({ family: "tiktok", weight: 800 });
    expect(presetInFont(TEXT_PRESETS.subtitle, "bebas").font).toEqual({ family: "bebas", weight: 400 });
    expect(presetInFont(TEXT_PRESETS.subtitle, "inter").font.family).toBe("montserrat");
    expect(presetInFont(TEXT_PRESETS.subtitle, "playfair").font.family).toBe("montserrat");
    expect(presetInFont(TEXT_PRESETS.subtitle).font.family).toBe("montserrat");
  });
  it("only offers the bold fonts", () => {
    expect(CAPCUT_FONTS.map((f) => f.id)).toEqual(["montserrat", "tiktok", "anton", "poppins", "bebas"]);
  });
});

describe("presets", () => {
  it("are the six from the brief plus Hook Pair, Step Label and Chapter, each with a size range, limits and a default time", () => {
    expect(TEXT_PRESET_IDS).toEqual(["hook_pair", "step_label", "hook_title", "caption_bar", "callout_box", "lower_third", "big_stat", "subtitle", "chapter"]);
    for (const id of TEXT_PRESET_IDS) {
      const p = TEXT_PRESETS[id];
      expect(p.size.min).toBeLessThanOrEqual(p.size.max);
      expect(p.maxLines).toBeGreaterThan(0);
      expect(p.maxChars).toBeGreaterThan(0);
      expect(p.time.end).toBeGreaterThan(p.time.start);
      expect(["fade", "pop"]).toContain(p.animation);
    }
    expect(TEXT_PRESETS.hook_title.slot).toBe("top");
    expect(TEXT_PRESETS.caption_bar.slot).toBe("bottom");
    expect(TEXT_PRESETS.callout_box.slot).toBe("bottom");
    expect(TEXT_PRESETS.lower_third.align).toBe("left");
  });
  it("map old roles to the closest look", () => {
    expect(presetForRole("opening").id).toBe("hook_title");
    expect(presetForRole("cta").id).toBe("callout_box");
    expect(presetForRole("mid").id).toBe("caption_bar");
    expect(presetOf({ presetId: "big_stat", role: "mid" }).id).toBe("big_stat");
    expect(presetOf({ presetId: "nope", role: "cta" }).id).toBe("callout_box");
    expect(presetOf({}).id).toBe("caption_bar");
  });
  it("set a new line in the plain look for its role, never the Hook Pair or the boxed Label, and keep old cuts on their look (2026-11-29)", () => {
    expect(presetForLine("opening", "straight from\nTHE DECK").id).toBe("hook_title");
    expect(presetForLine("opening", "Fresh out of the oven").id).toBe("hook_title");
    expect(presetForLine("mid", "the first\ncut").id).toBe("caption_bar");
    expect(presetForLine("cta", "Book today").id).toBe("caption_bar");
    expect(presetForRole("opening").id).toBe("hook_title");
    expect(presetForRole("cta").id).toBe("callout_box");
  });
  it("draw nothing around the words when the text background is None, and leave a label's own box", () => {
    for (const id of ["hook_title", "caption_bar", "step_label", "hook_pair"] as const) {
      const p = presetInStyle(TEXT_PRESETS[id], "montserrat", "plain");
      expect(p.box.kind).toBe("shadow");
      expect(p.box.shadow).toBeUndefined();
      expect(p.box.halo).toBeUndefined();
      expect(p.box.strokeRatio).toBeUndefined();
    }
    expect(presetInStyle(TEXT_PRESETS.callout_box, "montserrat", "plain").box.kind).toBe("fill");
    expect(presetInStyle(TEXT_PRESETS.hook_title, "montserrat", "none").box.shadow).toBeDefined();
  });
  it("draw outlined looks with the clean shadow unless the video is set to the outline, and the other way round", () => {
    expect(presetInStyle(TEXT_PRESETS.hook_title, "montserrat", "none").box.kind).toBe("shadow");
    expect(presetInStyle(TEXT_PRESETS.hook_title, "montserrat", "outline").box.kind).toBe("outline");
    expect(presetInStyle(TEXT_PRESETS.hook_pair, "montserrat", "outline").box.kind).toBe("outline");
    expect(presetInStyle(TEXT_PRESETS.hook_pair, "montserrat", "none").box.kind).toBe("shadow");
    // Labels and tags keep their own boxes.
    expect(presetInStyle(TEXT_PRESETS.callout_box, "montserrat", "none").box.kind).toBe("fill");
    // The serif is never a whole video's font.
    expect(presetInStyle(TEXT_PRESETS.caption_bar, "serif", "none").font.family).toBe("montserrat");
  });
  it("count characters as people do and clamp at one", () => {
    expect(charCount("héllo 🔥")).toBe(7);
    expect(clampChars("abcdef", 3)).toBe("abc");
    expect(clampChars("ab 🔥🔥", 4)).toBe("ab 🔥");
  });
  it("shorten a line at a whole word and never leave it hanging (Noah's pizza cut, 2026-11-11)", () => {
    // Cut at a character, this came out as "when the pizza comes out looking like th".
    expect(clampWords("when the pizza comes out looking like this 🔥", 40)).toBe("when the pizza comes out looking");
    expect(clampWords("Fresh out of the oven", 40)).toBe("Fresh out of the oven");
    expect(clampWords("Supercalifragilistic", 5)).toBe("Super");
    expect(clampWords("Open late, every night of the week", 12)).toBe("Open late");
  });
  it("move a line too long for its look to the roomier Caption in the same place, shortening only past that", () => {
    // Hook Title holds 64 characters (three lines); it was 40, which sent every full-sentence hook to the Caption.
    expect(fitLine("when the pizza comes out looking like this 🔥", TEXT_PRESETS.hook_title).preset.id).toBe("hook_title");
    const hook = fitLine("when the pizza comes out of the oven looking exactly like this one 🔥", TEXT_PRESETS.hook_title);
    expect([hook.preset.id, hook.slot, hook.text, hook.shortened]).toEqual(["caption_bar", "top", "when the pizza comes out of the oven looking exactly like this one 🔥", false]);
    expect(fitLine("Fresh out of the oven", TEXT_PRESETS.hook_title)).toEqual({ text: "Fresh out of the oven", preset: TEXT_PRESETS.hook_title, shortened: false });
    const long = fitLine("word ".repeat(30), TEXT_PRESETS.hook_title);
    expect(long.shortened).toBe(true);
    expect(charCount(long.text)).toBeLessThanOrEqual(TEXT_PRESETS.caption_bar.maxChars);
    expect(long.text.endsWith("word")).toBe(true);
  });
  it("default timing fits the video", () => {
    expect(defaultTiming(TEXT_PRESETS.hook_title, 20)).toEqual({ at: 0, end: 3 });
    expect(defaultTiming(TEXT_PRESETS.caption_bar, 2)).toEqual({ at: 0, end: 2 });
    expect(defaultTiming(TEXT_PRESETS.callout_box, 20, 7.25)).toEqual({ at: 7.25, end: 10.25 });
    expect(defaultTiming(TEXT_PRESETS.callout_box, 8, 7.9)).toEqual({ at: 7.5, end: 8 });
  });
});

describe("Step Label (2026-11-11 food study)", () => {
  it("is a label, not a title, in the middle, and keeps its lighter weight in the video's font", () => {
    const l = lay("step_label", "green onions");
    expect(l.fits).toBe(true);
    // Readable on a phone since Noah's 2026-11-25 review, still well under a title.
    expect(l.lines[0].fontSize).toBeLessThanOrEqual(66);
    expect(l.lines[0].fontSize).toBeGreaterThanOrEqual(50);
    expect(TEXT_PRESETS.step_label.slot).toBe("middle");
    expect(presetInStyle(TEXT_PRESETS.step_label, "montserrat", "none").font.weight).toBe(700);
    expect(presetInStyle(TEXT_PRESETS.step_label, "anton", "none").font.weight).toBe(400);
    expect(presetInStyle(TEXT_PRESETS.hook_title, "tiktok", "none").font.weight).toBe(800);
  });
  it("turns a hook into one lowercase line, shortened only at a whole word", () => {
    expect(asStepLabel("tossed in\nTHE PAN")).toEqual({ text: "tossed in the pan", shortened: false });
    expect(asStepLabel("Salvo's margherita")).toEqual({ text: "Salvo's margherita", shortened: false });
    const long = asStepLabel("the slowest most careful hand stretched dough in the whole city");
    expect(long.shortened).toBe(true);
    expect(charCount(long.text)).toBeLessThanOrEqual(TEXT_PRESETS.step_label.maxChars);
    expect(becomesStepLabel("hook_pair")).toBe(true);
    expect(becomesStepLabel("callout_box")).toBe(false);
  });
});

describe("Hook Pair (Noah's caption taste, 2026-11-12)", () => {
  it("sets the first line in bold and the key words big in the italic serif", () => {
    const l = lay("hook_pair", "wait for the\ncheese pull");
    expect(l.fits).toBe(true);
    expect(l.lead).toBe(true);
    expect(l.lines[0].text).toBe("wait for the");
    expect(l.lines.slice(1).map((x) => x.text).join(" ")).toBe("cheese pull");
    expect(l.lines[0].font).not.toMatch(/italic/);
    for (const x of l.lines.slice(1)) expect(x.font).toMatch(/^italic 400 .*Instrument Serif/);
    expect(l.lines[1].fontSize).toBeGreaterThan(l.lines[0].fontSize);
  });
  it("sets a single line big in the serif, and puts the video's font on the bold line only", () => {
    const l = lay("hook_pair", "cheese");
    expect(l.fits).toBe(true);
    expect(l.lead).toBe(false);
    expect(l.lines[0].font).toMatch(/italic/);
    const p = presetInStyle(TEXT_PRESETS.hook_pair, "tiktok", "none");
    expect(p.font.family).toBe("serif");
    expect(p.lead?.font.family).toBe("tiktok");
  });
});

describe("wrapping", () => {
  it("keeps explicit line breaks and collapses other whitespace", () => {
    expect(normalizeText("  a   b \n\n c  ")).toEqual(["a b", "", "c"]);
    expect(normalizeText("\n\n")).toEqual([]);
  });
  it("wraps at words and never past the width", () => {
    const font = "700 40px Inter";
    const lines = wrapParagraph("we start the dough at five every morning", 300, font, measure);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(l.width).toBeLessThanOrEqual(300);
    expect(lines.map((l) => l.text).join(" ")).toBe("we start the dough at five every morning");
  });
  it("breaks a word wider than the line at characters", () => {
    const lines = wrapParagraph("supercalifragilistic", 100, "700 40px Inter", measure);
    for (const l of lines) expect(l.width).toBeLessThanOrEqual(100);
    expect(lines.map((l) => l.text).join("")).toBe("supercalifragilistic");
  });
});

describe("layout inside the safe zone", () => {
  const SIZES = ASPECTS.map((a) => [a.width, a.height] as const);
  it("puts every preset's sample inside the zone on every aspect, in every slot", () => {
    for (const [w, h] of SIZES) {
      const zone = safeZoneFor(w, h);
      for (const id of TEXT_PRESET_IDS) {
        for (const slot of ["top", "middle", "bottom"] as const) {
          const l = lay(id, TEXT_PRESETS[id].sample, w, h, slot);
          expect(l.fits, `${id} ${w}x${h} ${slot}`).toBe(true);
          expect(inside(l.box, zone), `${id} ${w}x${h} ${slot}`).toBe(true);
          for (const line of l.lines) expect(line.width).toBeLessThanOrEqual(l.box.width);
        }
      }
    }
  });
  it("holds the longest allowed line of each preset at its smallest size", () => {
    for (const [w, h] of SIZES) {
      for (const id of TEXT_PRESET_IDS) {
        const p = TEXT_PRESETS[id];
        const words = p.lead ? `12\n${"word ".repeat(Math.min(10, Math.floor((p.maxChars - 3) / 5))).trim()}` : "word ".repeat(Math.ceil(p.maxChars / 5)).trim().slice(0, p.maxChars).trim();
        const l = lay(id, words, w, h);
        expect(l.fits, `${id} ${w}x${h}: ${l.reason}`).toBe(true);
        expect(inside(l.box, safeZoneFor(w, h))).toBe(true);
      }
    }
  });
  it("uses the largest size that fits and shrinks for longer lines", () => {
    const short = lay("hook_title", "Wait");
    const long = lay("hook_title", "Supercalifragilistic");
    expect(short.fontSize).toBe(84);
    expect(long.fontSize).toBeLessThan(short.fontSize);
    expect(long.fontSize).toBeGreaterThanOrEqual(56);
  });
  it("says no when a line can't fit even at the smallest size", () => {
    const l = lay("hook_title", "x".repeat(200));
    expect(l.fits).toBe(false);
    expect(l.reason).toBe("too_long");
    expect(fitMessage(TEXT_PRESETS.hook_title, l)).toMatch(/Too long for Hook Title/);
    expect(fitMessage(TEXT_PRESETS.hook_title, lay("hook_title", "fine"))).toBeNull();
    expect(lay("hook_title", "   ").reason).toBe("empty");
  });
  it("slots are top, middle and bottom of the zone", () => {
    const zone = safeZoneFor(1080, 1920);
    const top = lay("callout_box", "Hi", 1080, 1920, "top"), mid = lay("callout_box", "Hi", 1080, 1920, "middle"), bot = lay("callout_box", "Hi", 1080, 1920, "bottom");
    expect(top.box.y).toBe(zone.y);
    expect(bot.box.y + bot.box.height).toBe(zone.y + zone.height);
    expect(mid.box.y).toBeGreaterThan(top.box.y);
    expect(mid.box.y).toBeLessThan(bot.box.y);
  });
  it("text hugs its words, with no bar across the frame; a tag sits at the left", () => {
    const line = lay("caption_bar", "Open at 7");
    expect(line.box.width).toBeLessThan(880);
    const label = lay("lower_third", "Downtown");
    expect(label.box.x).toBe(60);
    expect(label.box.width).toBeLessThan(880);
    expect(label.lines[0].text).toBe("Downtown");
  });
  it("big stat: the number leads, the subline follows", () => {
    const l = lay("big_stat", "200+\nburgers every Friday");
    expect(l.fits).toBe(true);
    expect(l.lines[0].text).toBe("200+");
    expect(l.lines[0].fontSize).toBeGreaterThan(l.lines[1].fontSize);
    expect(lay("big_stat", "1,000,000,000,000,000,000,000").fits).toBe(false);
  });
  it("emoji and Arabic lay out like any other text", () => {
    const e = lay("subtitle", "so good 🔥🔥🔥 come see");
    expect(e.fits).toBe(true);
    const ar = lay("caption_bar", "نفتح كل يوم من السابعة صباحا");
    expect(ar.fits).toBe(true);
    expect(ar.rtl).toBe(true);
    expect(isRtl("hello")).toBe(false);
  });
  it("lays out the same way relative to the frame at any resolution", () => {
    const a = lay("callout_box", "Only 20 made a day", 1080, 1920);
    const b = lay("callout_box", "Only 20 made a day", 540, 960);
    expect(b.box.x * 2).toBeCloseTo(a.box.x, -1);
    expect(b.box.y * 2).toBeCloseTo(a.box.y, -1);
    expect(b.fontSize * 2).toBeCloseTo(a.fontSize, 0);
  });
});

describe("text backgrounds (BUG-03: the Style tab's boxes draw)", () => {
  it("dark and light boxes wrap the outlined and shadowed looks, with readable text", () => {
    const dark = presetInStyle(TEXT_PRESETS.hook_title, "montserrat", "dark");
    expect(dark.box.kind).toBe("fill");
    expect(dark.color).toBe("#ffffff");
    const light = presetInStyle(TEXT_PRESETS.caption_bar, "montserrat", "light");
    expect(light.box.kind).toBe("fill");
    expect(light.color).toBe("#000000");
  });
  it("the brand colour fills the box and takes over a Label's white box; the text flips to what reads on it", () => {
    const navy = presetInStyle(TEXT_PRESETS.callout_box, "montserrat", "accent", "#1f2a6b");
    expect(navy.box.kind === "fill" && navy.box.fill).toBe("#1f2a6b");
    expect(navy.color).toBe("#ffffff");
    const yellow = presetInStyle(TEXT_PRESETS.hook_title, "montserrat", "accent", "#ffd400");
    expect(yellow.color).toBe("#000000");
    // A bad colour never reaches the canvas.
    expect(presetInStyle(TEXT_PRESETS.hook_title, "montserrat", "accent", "red").box.kind === "fill" && (presetInStyle(TEXT_PRESETS.hook_title, "montserrat", "accent", "red").box as { fill?: string }).fill).toBe("#5b4bd6");
  });
  it("the dark tag keeps its own box under every background", () => {
    expect(presetInStyle(TEXT_PRESETS.lower_third, "montserrat", "light").box).toEqual(TEXT_PRESETS.lower_third.box);
  });
  it("readableOn picks black on light fills and white on dark ones", () => {
    expect(readableOn("#ffffff")).toBe("#000000");
    expect(readableOn("#000000")).toBe("#ffffff");
    expect(readableOn("#5b4bd6")).toBe("#ffffff");
  });
});

describe("balanced lines (Noah, 2026-11-25)", () => {
  const mono: Measure = (t) => t.length * 10;
  it("never leaves one word hanging when the lines can be evened out", () => {
    const greedy = wrapParagraph("one creamy bite at a time", 210, "x", mono);
    expect(greedy.map((l) => l.text)).toEqual(["one creamy bite at a", "time"]);
    const even = wrapBalanced("one creamy bite at a time", 210, "x", mono);
    expect(even).toHaveLength(2);
    expect(even.map((l) => l.text)).toEqual(["one creamy", "bite at a time"]);
    expect(even.every((l) => l.text.includes(" "))).toBe(true);
  });
  it("leaves a line that fits alone as one line", () => {
    expect(wrapBalanced("green onions", 400, "x", mono).map((l) => l.text)).toEqual(["green onions"]);
  });
});

// Noah, 2026-12-23: the lines of the Salvo's holiday script, set as designed text the way the hand-cut Reel set them.
describe("designedLine", () => {
  const cases: [string, string | null][] = [
    ["Christmas Eve + Christmas Day", "Christmas Eve\n+ Christmas Day"],
    ["Every guest gets a special holiday surprise 🎁", "Every guest gets a special\nholiday surprise 🎁"],
    ["Pizza. Pasta. Stromboli.", "Pizza. Pasta.\nStromboli."],
    ["Made fresh in Hermitage", "Made fresh in\nHermitage"],
    ["Need catering? There's still time.", "Need catering?\nThere's still time."],
    ["Salvo's Pizza & Pasta, Hermitage", "Salvo's Pizza & Pasta,\nHermitage"],
    ["Call today to place your holiday order 📞", "Call today to place your\nholiday order 📞"],
    ["Merry Christmas from our family to yours 🎄", "Merry Christmas from our\nfamily to yours 🎄"],
    // Too long for a one-line lead: the lead wraps, the last sentence is the key.
    ["If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", "If you're in Nashville this Christmas, stop scrolling.\nWe have a gift for you."],
    ["The slice everyone in Nashville keeps coming back for, made fresh daily", "The slice everyone in Nashville keeps coming back for,\nmade fresh daily"],
    ["Wait for the cheese pull", "Wait for the\ncheese pull"],
    ["Fresh out of the oven", "Fresh out of\nthe oven"],
    ["See you at 6 🕕", "See you\nat 6 🕕"],
    ["I tried it", "I tried it"],
    ["So good 😍", "So good 😍"],
    ["We're closed Dec. 25", "We're closed\nDec. 25"],
    ["Hi, come eat with us", "Hi, come eat\nwith us"],
    ["day 1 of 30", "day 1\nof 30"],
    ["Book today", "Book today"],
    ["hot", "hot"],
    ["wait for the\ncheese pull", "wait for the\ncheese pull"],
    ["", null],
  ];
  it("breaks each line into a bold lead and its key words, and never changes a word", () => {
    for (const [line, want] of cases) {
      const got = designedLine(line);
      expect(got, line).toBe(want);
      if (got) expect(got.replace(/\n/g, " ")).toBe(line.replace(/\n/g, " ").trim());
    }
  });
  it("keeps both parts in range, and every designed line fits the frame", () => {
    for (const [line] of cases) {
      const got = designedLine(line);
      if (!got || !got.includes("\n")) continue;
      const [lead, key] = got.split("\n");
      expect(charCount(lead)).toBeLessThanOrEqual(PAIR_LEAD_LONG_MAX);
      expect(charCount(key)).toBeLessThanOrEqual(PAIR_KEY_MAX);
      expect(lay("hook_pair", got).fits, got).toBe(true);
    }
  });
  it("leaves a line too long to set this way to the plain look", () => {
    expect(designedLine("this is a very long line of words that keeps going well past what one bold lead and a key can hold")).toBeNull();
  });
});

describe("the text brief (Noah, 2026-12-23)", () => {
  const FRAMES = [[1080, 1920], [720, 1280], [1080, 1080], [1920, 1080]] as const;
  const NASHVILLE = "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.";
  const SAMPLES: Record<string, string[]> = {
    hook_pair: ["Fresh out of\nthe oven", designedLine(NASHVILLE)!, "Every guest gets a special\nholiday surprise \u{1F381}"],
    step_label: ["fresh basil", "cr\u00e8me br\u00fbl\u00e9e & jalape\u00f1o"],
    hook_title: ["Wait for the cheese pull", "The slice everyone in Nashville keeps coming back for, made fresh"],
    caption_bar: ["Open every day from 7am", "word ".repeat(16).trim(), "Call today: (615) 555-0142 \u{1F4DE}"],
    callout_box: ["Only 20 made a day", "Call today: (615) 555-0142 \u{1F4DE}"],
    lower_third: ["Hermitage, since 2007", "Salvo's Pizza & Pasta \u00b7 Hermitage, Tennessee"],
    big_stat: ["200+\nburgers every Friday", "$4.99\nlunch slice + drink, weekdays 11 to 2"],
    subtitle: ["we start the dough at 5am", "word ".repeat(16).trim()],
    chapter: ["We make it", "Before the sun comes up"],
  };

  it("sets every look, short, long and with emoji, inside the zone at four frame sizes", () => {
    for (const [w, h] of FRAMES) {
      const zone = safeZoneFor(w, h);
      for (const id of TEXT_PRESET_IDS) {
        for (const text of SAMPLES[id]) {
          const l = lay(id, text, w, h);
          expect(l.fits, `${id} ${w}x${h} "${text}": ${l.reason}`).toBe(true);
          expect(inside(l.box, zone), `${id} ${w}x${h} "${text}"`).toBe(true);
          for (const line of l.lines) expect(line.width, `${id} ${w}x${h} "${line.text}"`).toBeLessThanOrEqual(l.box.width + 0.01);
        }
      }
    }
  });
  it("centres centred words on the frame, not on the off-centre zone, and keeps a left-aligned look on the zone's edge", () => {
    for (const [w, h] of FRAMES) {
      for (const id of TEXT_PRESET_IDS) {
        const l = lay(id, SAMPLES[id][0], w, h);
        if (TEXT_PRESETS[id].align === "center") expect(Math.abs(l.box.x + l.box.width / 2 - w / 2), `${id} ${w}x${h}`).toBeLessThanOrEqual(1);
        else expect(l.box.x, `${id} ${w}x${h}`).toBe(safeZoneFor(w, h).x);
      }
    }
  });
  it("keeps a full-sentence hook in the designed look: the bold lead wraps, the key words stay on one line", () => {
    const set = designedLine(NASHVILLE)!;
    expect(set.replace("\n", " ")).toBe(NASHVILLE);
    for (const [w, h] of FRAMES) {
      const l = lay("hook_pair", set, w, h);
      expect(l.fits, `${w}x${h}: ${l.reason}`).toBe(true);
      expect(l.leadLines, `${w}x${h}`).toBeGreaterThan(1);
      expect(l.leadLines!, `${w}x${h}`).toBeLessThanOrEqual(3);
      // One line in the real face; this file's measure sets every letter 0.55 of the size wide, wider than the serif.
      expect(l.lines.length - l.leadLines!, `${w}x${h}`).toBeLessThanOrEqual(2);
      // The key words are still the biggest thing in the block.
      expect(l.fontSize, `${w}x${h}`).toBeGreaterThan(l.lines[0].fontSize);
      // No line of one hanging word.
      for (const line of l.lines.slice(0, l.leadLines)) expect(line.text.split(" ").length, line.text).toBeGreaterThan(1);
    }
  });
  it("sets a short designed line exactly as before: a one-line lead over its key words", () => {
    const l = lay("hook_pair", "Fresh out of\nthe oven");
    expect(l.leadLines).toBe(1);
    expect(l.lines[0].text).toBe("Fresh out of");
    expect(l.lines.slice(1).map((x) => x.text).join(" ")).toBe("the oven");
    expect(l.lines[0].fontSize).toBe(TEXT_PRESETS.hook_pair.lead!.size.max);
  });
  it("holds a caption and a subtitle at their full 80 characters at every frame size", () => {
    const full = "word ".repeat(16).trim();
    expect(charCount(full)).toBe(79);
    for (const [w, h] of FRAMES) for (const id of ["caption_bar", "subtitle"] as const) expect(lay(id, full, w, h).fits, `${id} ${w}x${h}`).toBe(true);
  });
  it("counts letter spacing in a line's width", () => {
    const text = "Made fresh each day";
    const at = (letterSpacing: number) => layoutTextLayer({ preset: { ...TEXT_PRESETS.chapter, letterSpacing }, text, width: 1080, height: 1920, measure });
    const plain = at(0), spaced = at(0.12);
    expect(plain.fits && spaced.fits).toBe(true);
    // The same words at the same size are wider with spacing, so they take a smaller size (or more lines) to fit.
    expect(spaced.fontSize / spaced.lines.length).toBeLessThan(plain.fontSize / plain.lines.length);
    for (const line of spaced.lines) expect(line.width).toBeLessThanOrEqual(spaced.box.width + 0.01);
  });
  it("has no accent colour in any look: every word is white, or black on the white label", () => {
    for (const id of TEXT_PRESET_IDS) {
      const p = TEXT_PRESETS[id];
      expect(["#ffffff", "#000000"], id).toContain(p.color.toLowerCase());
      if (p.lead) expect(p.lead.color.toLowerCase(), id).toBe("#ffffff");
    }
  });
  it("says a look with a lead is too long without a misleading character count", () => {
    const l = lay("hook_pair", `${"word ".repeat(30).trim()}\n${"key ".repeat(20).trim()}`);
    expect(l.fits).toBe(false);
    expect(fitMessage(TEXT_PRESETS.hook_pair, l)).toBe("Too long for Hook Pair. Use fewer or shorter words.");
  });
});

describe("three balanced lines (2026-12-23)", () => {
  it("leaves no line of one hanging word when the words take three lines", () => {
    const font = "800 72px Montserrat";
    // Greedy, at this width: "If you're in Nashville / this Christmas, stop / scrolling."
    expect(wrapParagraph("If you're in Nashville this Christmas, stop scrolling.", 1000, font, measure).map((l) => l.text).at(-1)).toBe("scrolling.");
    const lines = wrapBalanced("If you're in Nashville this Christmas, stop scrolling.", 1000, font, measure);
    expect(lines.length).toBe(3);
    for (const l of lines) { expect(l.text.split(" ").length).toBeGreaterThan(1); expect(l.width).toBeLessThanOrEqual(1000); }
    expect(lines.map((l) => l.text).join(" ")).toBe("If you're in Nashville this Christmas, stop scrolling.");
  });
});

describe("a line never vanishes (qa round 1, 2026-12-23)", () => {
  // Capitals in a heavy face: every letter 0.95 of the size wide.
  const wide: Measure = (text, font) => Array.from(text).length * Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16) * 0.95;
  const FRAMES = [[1080, 1920], [720, 1280], [1080, 1080], [1920, 1080]] as const;
  it("draws a look's full length of capitals as a Caption on more lines, inside the zone, every letter kept", () => {
    for (const [w, h] of FRAMES) {
      for (const id of ["hook_title", "caption_bar", "subtitle", "step_label", "callout_box"] as const) {
        for (const text of ["W".repeat(TEXT_PRESETS[id].maxChars), "WWWW ".repeat(20).slice(0, TEXT_PRESETS[id].maxChars).trim()]) {
          const own = layoutTextLayer({ preset: TEXT_PRESETS[id], text, width: w, height: h, measure: wide });
          if (own.fits) continue;
          const { layout } = fallbackLayout(TEXT_PRESETS.caption_bar, { text, slot: TEXT_PRESETS[id].slot, width: w, height: h, measure: wide });
          expect(layout.fits, `${id} ${w}x${h} ${text.length}: ${layout.reason}`).toBe(true);
          expect(inside(layout.box, safeZoneFor(w, h)), `${id} ${w}x${h}`).toBe(true);
          expect(layout.lines.map((l) => l.text).join("").replace(/ /g, ""), `${id} ${w}x${h}`).toBe(text.replace(/ /g, ""));
        }
      }
    }
  });
  it("uses the Caption as it is when the words fit it, and puts a designed line's two parts on one run", () => {
    const { preset, layout } = fallbackLayout(TEXT_PRESETS.caption_bar, { text: "Fresh out of\nthe oven", width: 1080, height: 1920, measure });
    expect(preset).toBe(TEXT_PRESETS.caption_bar);
    expect(layout.fits).toBe(true);
    expect(layout.lines.map((l) => l.text).join(" ")).toBe("Fresh out of the oven");
  });
});

describe("two balanced lines are set exactly as before (qa round 1, 2026-12-23)", () => {
  // The rule as it was before three-line balancing (git 7081fc47).
  const old = (text: string, maxWidth: number, font: string) => {
    const greedy = wrapParagraph(text, maxWidth, font, measure);
    if (greedy.length < 2 || greedy.some((l) => l.broke)) return greedy;
    let lo = Math.max(...text.split(" ").filter(Boolean).map((w) => measure(w, font)));
    let hi = maxWidth, best = greedy;
    for (let i = 0; i < 12 && hi - lo > 1; i++) {
      const mid = (lo + hi) / 2;
      const tryLines = wrapParagraph(text, mid, font, measure);
      if (tryLines.length === greedy.length && !tryLines.some((l) => l.broke)) { best = tryLines; hi = mid; } else lo = mid;
    }
    return best;
  };
  it("on every two-line case of many strings and widths", () => {
    const texts = ["gift for you and your whole family tod", "Open every day from 7am, downtown", "one creamy bite at a time", "Wait for the cheese pull", "the cleanest fade in town", "Call today to place your holiday order", "we start the dough at 5am every single morning", "a b c d e f g h i j k l m n o p"];
    let two = 0;
    for (const text of texts) for (const px of [34, 40, 50, 56, 72]) for (let width = 300; width <= 1100; width += 47) {
      const font = `800 ${px}px Montserrat`;
      if (wrapParagraph(text, width, font, measure).length !== 2) continue;
      two++;
      expect(wrapBalanced(text, width, font, measure).map((l) => l.text), `${text} @${px} in ${width}`).toEqual(old(text, width, font).map((l) => l.text));
    }
    expect(two).toBeGreaterThan(40);
  });
});

describe("sentinel round 1 (2026-12-23)", () => {
  it("a stored short hook keeps a one-line lead when its words fit one line, however small", () => {
    // 25 characters at the lead's 58 px: under the 60 px a longer lead needs to stay on one line.
    const narrow: Measure = (text, font) => Array.from(text).length * Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16) * 0.55;
    const l = layoutTextLayer({ preset: TEXT_PRESETS.hook_pair, text: "The best mozzarella today\nis ours", width: 1080, height: 1920, measure: narrow });
    expect(l.fits).toBe(true);
    expect(l.leadLines).toBe(1);
    expect(l.lines[0].text).toBe("The best mozzarella today");
  });
  it("under a wrapped lead the key words are clearly bigger than the lead", () => {
    for (const text of [
      "If you're in Nashville this Christmas, stop scrolling.\nWe have a gift for you.",
      "Every single guest who walks in gets a special holiday\nsurprise from all of us",
      "We're closed Dec. 25 and back the morning after with fresh\ndough and hot coffee for you",
      "The slice everyone in Nashville keeps coming back for,\nmade fresh daily",
    ]) {
      for (const [w, h] of [[1080, 1920], [720, 1280], [1080, 1080], [1920, 1080]] as const) {
        const l = layoutTextLayer({ preset: TEXT_PRESETS.hook_pair, text, width: w, height: h, measure });
        if (!l.fits || (l.leadLines ?? 1) < 2) continue;
        const leadPx = l.lines[0].fontSize, keyPx = l.lines[l.leadLines!].fontSize;
        expect(keyPx, `${text.slice(0, 24)} ${w}x${h}: lead ${leadPx}, key ${keyPx}`).toBeGreaterThan(leadPx);
      }
    }
  });
});

