import { describe, expect, it } from "vitest";
import {
  alignmentToWords, approvedLines, cleanLine, fitScript, wholeParagraphs, LINE_MAX, linesToVoice, mergeVoiceover, needsVoiceover, ownsVoicePath, pickDefaultVoice,
  placeLines, sanitizeVoiceover, speakingEndSec, trimToWords, voiceKey, voicePath, voiceSpans, wordBudget, LINE_GAP, MAX_LINES, UNDER_VOICEOVER, VOICE_WPS,
} from "./voiceover";
import { duckLevel, DUCK } from "./musicDuck";
import { captionsForEdl } from "./timeline";
import type { Edl, TranscriptWord, Voiceover } from "./types";

const edl = (over: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
  segments: [{ id: "s1", clipId: "a", in: 0, out: 5, role: "opener", note: "pizza on the peel" }, { id: "s2", clipId: "b", in: 0, out: 5, role: "body", note: "the first cut" }, { id: "s3", clipId: "a", in: 6, out: 10, role: "ending", note: "slices boxed" }],
  ...over,
});
const say = (text: string, from = 0): TranscriptWord[] => text.split(" ").map((t, i) => ({ text: t, startMs: (from + i * 0.4) * 1000, endMs: (from + i * 0.4 + 0.35) * 1000, confidence: 1 }));
const vo = (over: Partial<Voiceover> = {}): Voiceover => ({
  on: true, voiceId: "voiceA1", voiceName: "Ava", volume: 1,
  lines: [
    { id: "v1", at: 0.2, text: "Fresh from the deck", path: "u/p/voice/b-v1-x.mp3", dur: 1.6, words: [{ text: "Fresh", start: 0, end: 0.4 }, { text: "from", start: 0.4, end: 0.6 }, { text: "the", start: 0.6, end: 0.7 }, { text: "deck", start: 0.7, end: 1.2 }], voiced: { text: "Fresh from the deck", voiceId: "voiceA1" } },
    { id: "v2", at: 6, text: "Every slice cut by hand", path: "u/p/voice/b-v2-y.mp3", dur: 2, words: [], voiced: { text: "Every slice cut by hand", voiceId: "voiceA1" } },
  ],
  ...over,
});

describe("which cuts get a voice", () => {
  it("never when someone already talks, or the brief says no", () => {
    expect(needsVoiceover(edl({ editStyle: "demo" }), { a: say("this is how we make the dough every single morning before we open", 0), b: say("and then it goes in the oven for ninety seconds at high heat", 0) }))
      .toEqual({ need: false, why: "someone already talks in it" });
    expect(needsVoiceover(edl({ editStyle: "demo" }), {}, "A quick demo, no voiceover please").need).toBe(false);
    expect(needsVoiceover(edl(), {}, "without narration, just music").need).toBe(false);
  });
  it("when the brief asks for one, and not for a demo or a how-to on its own", () => {
    expect(needsVoiceover(edl(), {}, "add a voiceover that walks through the steps")).toEqual({ need: true, why: "you asked for a voiceover" });
    expect(needsVoiceover(edl({ editStyle: "demo" }), {}).need).toBe(false);
    expect(needsVoiceover(edl(), {}, "show how we make our pizza dough").need).toBe(false);
  });
  it("only when the person asks: the Add a voiceover option, or a prompt that asks (Noah, 2026-11-12)", () => {
    expect(needsVoiceover(edl(), {}, "how we make our dough from scratch")).toEqual({ need: false, why: "you didn't ask for one; turn on Add a voiceover, or write one in the editor" });
    expect(needsVoiceover(edl(), {}, "anything at all", true)).toEqual({ need: true, why: "you turned on Add a voiceover" });
    expect(needsVoiceover(edl(), {}, "add a voiceover about our dough").need).toBe(true);
    // The option wins over a "music only" prompt; someone talking still wins over the option.
    expect(needsVoiceover(edl(), {}, "music only", true).need).toBe(true);
    expect(needsVoiceover(edl(), { a: say("hello and welcome to the shop today we make pizza", 0) }, null, true).need).toBe(false);
  });
});

describe("the script", () => {
  it("tidies a model's line: no dashes, no wrapping quotes", () => {
    expect(cleanLine("“Fresh from the deck — every night”")).toBe("Fresh from the deck, every night");
  });
  it("trims at a whole word and never ends on a small word", () => {
    expect(trimToWords("Pulled from the deck and boxed hot", 5)).toBe("Pulled from the deck");
    expect(trimToWords("Pulled from the deck and boxed hot", 3)).toBe("Pulled");
    expect(trimToWords("Pulled hot", 5)).toBe("Pulled hot");
  });
  it("never leaves half a thought: back to the last comma or stop, never on a word like 'around'", () => {
    // Build 9d78cf7f (2026-11-12) said "Find us all around" and lost "Nashville".
    expect(trimToWords("Find us all around Nashville", 4)).toBe("Find us");
    expect(trimToWords("Salvo's Pizza, family owned and local", 5)).toBe("Salvo's Pizza");
    expect(trimToWords("Fresh dough. Baked in the deck every morning", 6)).toBe("Fresh dough.");
  });
  it("finishes the voice before the ending card", () => {
    expect(speakingEndSec({ endCard: { cta: "ORDER NOW", site: "", location: "" } }, 13)).toBeCloseTo(13 - 1.7);
    expect(speakingEndSec({}, 13)).toBe(13);
  });
  it("fits each line into the time before the next one, first on the opening shot", () => {
    const lines = fitScript({ lines: [{ at: 4.8, text: "Then the wheel goes through, eight clean slices, still steaming, every single time we make one" }, { at: 1.2, text: "Straight off the deck" }, { at: 12.5, text: "Come tonight" }] }, 14);
    expect(lines.map((l) => l.id)).toEqual(["v1", "v2", "v3"]);
    expect(lines[0]).toMatchObject({ at: 0.3, text: "Straight off the deck" });
    const room = Math.floor((12.5 - LINE_GAP - 4.8) * VOICE_WPS);
    expect(lines[1].text.split(" ").length).toBeLessThanOrEqual(room);
    expect(lines[1].text.startsWith("Then the wheel goes through")).toBe(true);
    expect(lines[2].text).toBe("Come tonight");
    // Too long for the 0.95 s left: trimmed to "Come", one word, and dropped.
    expect(fitScript({ lines: [{ at: 0, text: "Fresh dough" }, { at: 12.5, text: "Come by tonight" }] }, 14).map((l) => l.text)).toEqual(["Fresh dough"]);
  });
  it("drops lines with no room, too close to the last, or too short, and caps the count", () => {
    const close = fitScript({ lines: [{ at: 0, text: "Fresh dough" }, { at: 0.4, text: "Right here" }, { at: 3, text: "Hot" }] }, 10);
    expect(close.map((l) => l.text)).toEqual(["Fresh dough"]);
    const many = fitScript({ lines: Array.from({ length: 20 }, (_, i) => ({ at: i * 2, text: "one more great line" })) }, 40);
    expect(many.length).toBeLessThanOrEqual(MAX_LINES);
    expect(fitScript(null, 10)).toEqual([]);
    expect(fitScript({ lines: [{ at: 0, text: "x y" }] }, 1)).toEqual([]);
  });
  it("leaves room in the word budget", () => {
    expect(wordBudget(14)).toBe(Math.floor((14 - 0.6) * VOICE_WPS * 0.85));
    expect(wordBudget(0)).toBe(0);
  });
});

describe("voiced lines", () => {
  it("turns ElevenLabs' character timings into words", () => {
    const chars = "Hi there".split("");
    const words = alignmentToWords({ characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.1), character_end_times_seconds: chars.map((_, i) => i * 0.1 + 0.1) });
    expect(words).toEqual([{ text: "Hi", start: 0, end: 0.2 }, { text: "there", start: 0.3, end: 0.8 }]);
    expect(alignmentToWords(null)).toEqual([]);
  });
  it("waits for the line before to finish, and says how far the voice runs past the end", () => {
    const { lines, overrunSec } = placeLines([{ id: "v1", at: 0, text: "a b", dur: 3 }, { id: "v2", at: 2, text: "c d", dur: 2 }], 4);
    expect(lines[1].at).toBe(3 + LINE_GAP);
    expect(overrunSec).toBe(1.25);
    expect(placeLines([{ id: "v1", at: 0, text: "a b", dur: 1 }], 4).overrunSec).toBe(0);
  });
  it("voices only lines whose words or voice changed", () => {
    const v = vo();
    expect(linesToVoice(v)).toEqual([]);
    expect(linesToVoice({ ...v, lines: [{ ...v.lines[0], text: "Fresh off the deck" }, v.lines[1]] }).map((l) => l.id)).toEqual(["v1"]);
    expect(linesToVoice({ ...v, voiceId: "voiceB2" }).map((l) => l.id)).toEqual(["v1", "v2"]);
  });
  it("names the audio by its words and voice, inside the cut's own folder", () => {
    expect(voiceKey("hi", "a")).toBe(voiceKey("hi", "a"));
    expect(voiceKey("hi", "a")).not.toBe(voiceKey("hi", "b"));
    const p = voicePath("u", "p", "b", { id: "v1", text: "hi" }, "a");
    expect(p.startsWith("u/p/voice/b-v1-")).toBe(true);
    expect(ownsVoicePath("u", "p", "b")(p)).toBe(true);
    expect(ownsVoicePath("u", "p", "b")("u/p/voice/other-v1-x.mp3")).toBe(false);
    expect(ownsVoicePath("u", "p", "b")("u/p/voice/b-../../x.mp3")).toBe(false);
  });
});

describe("the sound under the voice", () => {
  it("knows where the voice speaks, and nothing when it's off", () => {
    expect(voiceSpans(vo(), 10)).toEqual([{ start: 0.2, end: 1.8 }, { start: 6, end: 8 }]);
    expect(voiceSpans(vo({ on: false }), 10)).toEqual([]);
    // A line that starts after the end of a cut plays no part.
    expect(voiceSpans(vo(), 5)).toEqual([{ start: 0.2, end: 1.8 }]);
  });
  it("dips the music and the clips' sound to the voiceover level under it, full away from it", () => {
    const spans = voiceSpans(vo(), 10);
    expect(duckLevel(1, spans, UNDER_VOICEOVER)).toBe(UNDER_VOICEOVER);
    expect(duckLevel(4, spans, UNDER_VOICEOVER)).toBe(1);
    expect(duckLevel(1, spans)).toBe(DUCK.under);
  });
  it("captions the voice's words on the cut while it is on", () => {
    const cut = edl({ captions: { source: "transcript" }, voiceover: vo() });
    expect(captionsForEdl(cut, {}).map((c) => c.text.trim())).toEqual(["Fresh", "from", "the", "deck"]);
    expect(captionsForEdl(cut, {})[0].startMs).toBe(200);
    expect(captionsForEdl({ ...cut, voiceover: vo({ on: false }) }, {})).toEqual([]);
  });
});

describe("saving", () => {
  const ok = ownsVoicePath("u", "p", "b");
  it("keeps a stored voiceover bounded and drops paths that aren't this cut's", () => {
    const s = sanitizeVoiceover({ ...vo(), lines: [{ ...vo().lines[0], path: "u/p/voice/b-v1-x.mp3" }, { ...vo().lines[1], path: "someone/else.mp3" }] }, ok)!;
    expect(s.lines[0].path).toBe("u/p/voice/b-v1-x.mp3");
    expect(s.lines[1].path).toBeUndefined();
    expect(s.lines[1].words).toBeUndefined();
    expect(sanitizeVoiceover({ voiceId: "bad id!", lines: [] }, ok)).toBeUndefined();
    expect(sanitizeVoiceover({ ...vo(), volume: 9 }, ok)!.volume).toBe(1.5);
  });
  it("takes the person's switch and level from a save, never their lines or audio", () => {
    const stored = vo();
    const m = mergeVoiceover(stored, { on: false, volume: 0.6, lines: [{ id: "v1", at: 0, text: "anything", path: "x.mp3" }] })!;
    expect(m.on).toBe(false);
    expect(m.volume).toBe(0.6);
    expect(m.lines).toBe(stored.lines);
    expect(mergeVoiceover(undefined, { on: true })).toBeUndefined();
  });
  it("starts each style in the voice whose description fits it", () => {
    const voices = [{ id: "1", name: "Bram", description: "deep, narration", preview: null }, { id: "2", name: "Ava", description: "warm, friendly", preview: null }, { id: "3", name: "Zed", description: "upbeat, energetic", preview: null }];
    expect(pickDefaultVoice(voices, "process")?.id).toBe("2");
    expect(pickDefaultVoice(voices, "energetic")?.id).toBe("3");
    expect(pickDefaultVoice([], "demo")).toBeNull();
  });
});

// 2026-12-23: an approved script is read word for word. Its third line (28 words over a 10 second beat) used to be
// cut back to a comma to fit its shot.
describe("an approved script", () => {
  const said = [
    "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.",
    "Visit us on Christmas Eve or Christmas Day, and every guest gets a special holiday surprise.",
    "It's our thank you for spending part of your holiday with the Salvo's family. Pizza, pasta, stromboli, all made fresh here in Hermitage.",
    "Hosting this year? Let us do the cooking while you make the memories.",
    "Call Salvo's today to place your holiday order, or come give us a try. Merry Christmas from our family to yours.",
  ];
  const script = said.join("\n\n");
  const all = (ls: { text: string }[]) => ls.map((l) => l.text).join(" ").replace(/\s+/g, " ");

  it("keeps every word of the model's lines when they say the script exactly, however long a line is", () => {
    const raw = { lines: said.map((text, i) => ({ at: [0, 4, 13, 23, 31][i], text })) };
    const lines = approvedLines(script, raw, 38);
    expect(lines.map((l) => l.text)).toEqual(said);
    expect(lines.map((l) => l.at)).toEqual([0, 4, 13, 23, 31]);
    // The same lines through the ordinary fit lose words: that is the difference.
    expect(all(fitScript(raw, 38)).length).toBeLessThan(script.length);
  });

  it("uses the model's own split of a long paragraph", () => {
    const raw = { lines: [{ at: 0, text: said[0] }, { at: 4, text: said[1] }, { at: 13, text: "It's our thank you for spending part of your holiday with the Salvo's family." }, { at: 18.5, text: "Pizza, pasta, stromboli, all made fresh here in Hermitage." }, { at: 23, text: said[3] }, { at: 31, text: said[4] }] };
    const lines = approvedLines(script, raw, 38);
    expect(lines).toHaveLength(6);
    expect(all(lines)).toBe(said.join(" "));
  });

  it("falls back to the script's own paragraphs when the model changed, dropped or added a word", () => {
    for (const raw of [
      { lines: said.map((text, i) => ({ at: i * 7, text: i === 2 ? "It's our thank you. Pizza, pasta, stromboli." : text })) },
      { lines: said.slice(0, 4).map((text, i) => ({ at: i * 7, text })) },
      { lines: said.map((text, i) => ({ at: i * 7, text: i === 0 ? `Hey Nashville! ${text}` : text })) },
      null,
      { lines: [] },
    ]) {
      const lines = approvedLines(script, raw, 38);
      expect(lines.map((l) => l.text)).toEqual(said);
      expect(lines[0].at).toBe(0);
      for (let i = 1; i < lines.length; i++) expect(lines[i].at).toBeGreaterThan(lines[i - 1].at);
      expect(lines.at(-1)!.at).toBeLessThan(38);
    }
  });

  it("splits a one-paragraph script at its sentences, and never makes more than the most lines", () => {
    expect(approvedLines("Fresh dough every morning. Come by tonight. We are open late.", null, 12).map((l) => l.text)).toEqual(["Fresh dough every morning.", "Come by tonight.", "We are open late."]);
    const long = Array.from({ length: 12 }, (_, i) => `This is sentence number ${i + 1}.`).join("\n\n");
    const lines = approvedLines(long, null, 60);
    expect(lines).toHaveLength(MAX_LINES);
    expect(all(lines)).toBe(long.replace(/\n\n/g, " "));
    const many = approvedLines(long, { lines: long.split("\n\n").map((text, i) => ({ at: i * 4, text })) }, 60);
    expect(many).toHaveLength(MAX_LINES);
    expect(all(many)).toBe(long.replace(/\n\n/g, " "));
  });

  it("a line that runs into the next waits for it, and what runs past the end is reported", () => {
    const placed = placeLines(approvedLines(script, { lines: said.map((text, i) => ({ at: [0, 4, 13, 23, 31][i], text })) }, 38), 38);
    expect(placed.lines.map((l) => l.text)).toEqual(said);
    for (let i = 1; i < placed.lines.length; i++) expect(placed.lines[i].at).toBeGreaterThanOrEqual(placed.lines[i - 1].at);
    expect(placed.overrunSec).toBeGreaterThanOrEqual(0);
  });

  // qa and sentinel, 2026-12-23: the sentence split lost everything before a full stop with no space after it.
  it("never loses a word around a figure, a web address, an abbreviation or a quote", () => {
    const tightly = (t: string) => t.replace(/['"\u2018\u2019\u201c\u201d\s]/g, "");
    for (const one of [
      "Slices are $4.99 today. Come see us.",
      "Our pie is only $9.99 today. Come by.",
      "We open at 11 a.m. every day. Come in.",
      "Visit Salvo's at 4.30 p.m. today! Bring a friend.",
      "Order at salvos.com tonight. See you.",
      "Order at sociaos.com now. See you soon.",
      "Our 2.0 menu is here.",
      "Wait...for it. Fresh pie.",
      'He said "hi." Then we ate.',
      "'Tis the season. Come eat.",
      "Is it 50% off? Yes! Today only.",
      "No full stop at the end",
    ]) {
      for (const raw of [null, { lines: [] }, { lines: [{ at: 0, text: "Something else entirely." }] }]) {
        const lines = approvedLines(one, raw, 12);
        expect(tightly(all(lines)), one).toBe(tightly(one));
        expect(lines[0].at).toBe(0);
      }
    }
    expect(approvedLines("Slices are $4.99 today. Come see us.", null, 12).map((l) => l.text)).toEqual(["Slices are $4.99 today.", "Come see us."]);
  });

  it("does not take a model answer that changes a price, a percentage or a figure", () => {
    for (const [script, changed] of [
      ["Get it for $15 today. Come by.", "Get it for 15 today. Come by."],
      ["It is 50% off this week. Come by.", "It is 50 off this week. Come by."],
      ["Open until 9 tonight. Come by.", "Open until 10 tonight. Come by."],
      ["Fresh pasta daily. Come by.", "fresh pasta daily. Come by."],
      ["We're open. Come by.", "Were open. Come by."],
    ] as const) {
      const lines = approvedLines(script, { lines: [{ at: 0, text: changed }] }, 12);
      expect(all(lines), script).toBe(script);
    }
    // Only spacing and the style of quote marks may differ.
    expect(approvedLines("Salvo's is open. Come by.", { lines: [{ at: 0, text: "Salvo\u2019s is open." }, { at: 3, text: "Come by." }] }, 12).map((l) => l.at)).toEqual([0, 3]);
  });

  it("keeps a long line whole by splitting it, so a later save cannot shorten it", () => {
    const long = Array.from({ length: 9 }, (_, i) => `This is a fairly long sentence number ${i + 1} about the pizza we make here.`).join(" ");
    expect(long.length).toBeGreaterThan(LINE_MAX);
    for (const raw of [null, { lines: [{ at: 0, text: long }] }]) {
      const lines = approvedLines(long, raw, 40);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.length).toBeLessThanOrEqual(MAX_LINES);
      for (const l of lines) expect(l.text.length).toBeLessThanOrEqual(LINE_MAX);
      expect(all(lines)).toBe(long);
      const saved = sanitizeVoiceover({ on: true, voiceId: "voice1234", voiceName: "Voice", volume: 1, lines }, () => true)!;
      expect(all(saved.lines)).toBe(long);
    }
  });

  it("many short lines join their neighbours, never past the longest a line can be", () => {
    const parts = Array.from({ length: 20 }, (_, i) => `Short line ${i + 1} here.`);
    const lines = approvedLines(parts.join("\n\n"), null, 60);
    expect(lines).toHaveLength(MAX_LINES);
    expect(all(lines)).toBe(parts.join(" "));
    for (const l of lines) expect(l.text.length).toBeLessThanOrEqual(LINE_MAX);
  });
});

describe("the script's words that fit a voiceover", () => {
  it("keeps whole paragraphs and says how many were left out", () => {
    const paras = Array.from({ length: 6 }, (_, i) => `Paragraph ${i + 1}: ${"word ".repeat(30).trim()}.`);
    const text = paras.join("\n\n");
    const fit = wholeParagraphs(text, 800);
    expect(fit.text.length).toBeLessThanOrEqual(800);
    expect(fit.left).toBeGreaterThan(0);
    expect(fit.text).toBe(paras.slice(0, paras.length - fit.left).join("\n\n"));
    expect(wholeParagraphs("Short. Lines.", 800)).toEqual({ text: "Short. Lines.", left: 0 });
    expect(wholeParagraphs("", 800)).toEqual({ text: "", left: 0 });
  });
  it("takes the whole sentences of a first paragraph that is too long alone, never part of a word", () => {
    const one = Array.from({ length: 30 }, (_, i) => `Sentence ${i + 1} is about the oven and the dough.`).join(" ");
    const fit = wholeParagraphs(one, 800);
    expect(fit.left).toBe(1);
    expect(fit.text.length).toBeLessThanOrEqual(800);
    expect(fit.text.endsWith("dough.")).toBe(true);
    expect(one.startsWith(fit.text)).toBe(true);
  });
});
