import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fillScriptLines, linesCheckWants, scriptLineNotes, scriptLinesMissing, scriptLinesPut } from "./scriptLinesFill";
import { edlDurationSec } from "./edl";
import { cardTime } from "./lineClear";
import { minReadSec } from "./pacing";
import type { CheckItem } from "./requestCheck";
import { SCRIPT_GUIDE_MARK } from "@/lib/assistant/editorBrief";
import type { Edl, EdlText } from "./types";

const script = readFileSync(join(__dirname, "../assistant/fixtures/salvo-holiday-script.txt"), "utf8");
const line = (id: string, at: number, end: number, text: string, more: Partial<EdlText> = {}): EdlText => ({ id, at, end, text, role: "mid", presetId: "hook_pair", designed: true, ...more });
const r = (n: number) => Math.round(n * 100) / 100;
const cutOf = (cuts: number[], text: EdlText[], more: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 8, max: 45 }, captions: null, enhance: [], audio: [], music: null, caption: "", notes: [], segments: cuts.slice(0, -1).map((at, i) => ({ id: `s${i + 1}`, clipId: `c${i % 6}`, in: 0, out: r(cuts[i + 1] - at) })), text, cta: null, ...more } as unknown as Edl);
// The cut the real remake came back with on 2026-12-23 (build b2eae52a): 9 shots, 37.1 s, 7 of the script's 9 lines.
const remake = (text: EdlText[], more: Partial<Edl> = {}) => cutOf([0, 4, 5.6, 9.6, 14.1, 18.9, 22.1, 27.1, 32.1, 37.1], text, more);
const seven = [
  line("t1", 0, 4, "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", { role: "opening", presetId: "caption_bar", designed: undefined }),
  line("t2", 4, 8.38, "Christmas Eve\n+ Christmas Day"),
  line("t3", 8.8, 11.18, "Every guest gets a special holiday surprise 🎁"),
  line("t4", 11.6, 14.38, "Pizza. Pasta. Stromboli."),
  line("t5", 14.55, 17.28, "Made fresh in Hermitage"),
  line("t6", 17.28, 23.19, "Need catering? There's still time."),
  line("t7", 24.28, 26.33, "Salvo's Pizza & Pasta, Hermitage"),
];
const CALL = "Call today to place your holiday order 📞", MERRY = "Merry Christmas from our family to yours 🎄";
// The cut the live make came back with on 2026-12-24: 35.8 s, 8 of 9 lines, 1.8 s between the last beat's two lines.
const live = [
  line("t1", 0, 4.1, "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", { role: "opening" }),
  line("t2", 5.6, 8.9, "Christmas Eve + Christmas Day"),
  line("t3", 8.9, 12.6, "Every guest gets a special holiday surprise 🎁"),
  line("t4", 12.9, 17.1, "Pizza. Pasta. Stromboli."),
  line("t5", 17.8, 21.1, "Made fresh in Hermitage"),
  line("t6", 22.1, 28.2, "Need catering? There's still time."),
  line("t7", 29.5, 31.6, "Salvo's Pizza & Pasta, Hermitage"),
  line("t8", 33.4, 35.8, MERRY),
];
const liveCut = (text: EdlText[]) => cutOf([0, 4.1, 5.2, 12.5, 14.9, 17.2, 21.2, 25.2, 29.3, 35.8], text);
/** Pairs of lines that share a moment, whatever their place on the frame. */
const together = (text: EdlText[]) => text.flatMap((a, i) => text.slice(i + 1).filter((b) => Math.round(a.at * 100) < Math.round(b.end * 100) && Math.round(b.at * 100) < Math.round(a.end * 100)).map((b) => `${a.id}/${b.id}`));
const len = (t: EdlText) => r(t.end - t.at);
const item = (ask: string, met: boolean, from: CheckItem["from"] = "plan"): CheckItem => ({ ask, met, fix: "", why: "", from });
/** The request check's item for a line of the script, as the route words it (editorBrief.ts scriptChecksFor). */
const planned = (l: string, met = false) => item(`Beat 5 (31 to 38 s of the script): the text "${l}" is on screen, word for word, long enough to read`, met);
const NOT = (l: string, own = true) => `Not on screen from ${own ? "your" : "the"} script: ${l}. You can add ${l.includes(", ") ? "them" : "it"} in the editor, under Words.`;
const PUT = (l: string, n = 1) => `Put on ${n === 1 ? "a line" : `${n} lines`} of your script that the cut was missing: ${l}.`;
const CLOSE = (l: string) => `Left alone, because a line close to it is already on screen: ${l}.`;
const q = (l: string) => `\u201c${l}\u201d`;
const find = (edl: Edl, words: string) => edl.text.find((t) => t.text.startsWith(words))!;

describe("a script's missing lines are put on the cut", () => {
  it("puts the two lines the real remake lacked on the last beat, in the script's order, in time nothing else is on", () => {
    const edl = remake(seven, { cta: "Call today to place your holiday order" });
    expect(edlDurationSec(edl)).toBeCloseTo(37.1, 1);
    expect(scriptLinesMissing(edl, script)).toEqual([CALL, MERRY]);
    const out = fillScriptLines(edl, script);
    expect(out.added).toEqual([CALL, MERRY]);
    expect(out.left).toEqual([]);
    expect(out.edl.text.map((t) => t.text).slice(-3)).toEqual(["Salvo's Pizza & Pasta, Hermitage", CALL, MERRY]);
    const [, call, merry] = out.edl.text.slice(-3);
    expect(call.at).toBeGreaterThanOrEqual(26.33);
    expect(merry.end).toBeLessThanOrEqual(37.1);
    for (const t of [call, merry]) expect(len(t)).toBeGreaterThanOrEqual(minReadSec(t.text));
    expect(together(out.edl.text)).toEqual([]);
    // Every line that was on is exactly as it was.
    expect(out.edl.text.slice(0, 7)).toEqual(seven);
    // The lines are set the way the cut's other lines are.
    expect(call).toMatchObject({ presetId: "hook_pair", designed: true, role: "mid" });
    expect(scriptLinesMissing(out.edl, script)).toEqual([]);
  });

  it("makes room in the live make's last beat: its lines of SOCIA's share the beat with the missing one", () => {
    const edl = liveCut(live);
    expect(scriptLinesMissing(edl, script)).toEqual([CALL]);
    const out = fillScriptLines(edl, script);
    expect(out.added).toEqual([CALL]);
    const last = out.edl.text.slice(-3);
    expect(last.map((t) => t.text)).toEqual(["Salvo's Pizza & Pasta, Hermitage", CALL, MERRY]);
    for (const t of last) expect(len(t)).toBeGreaterThanOrEqual(r(minReadSec(t.text) * 0.75));
    expect(last[0].at).toBeGreaterThanOrEqual(29.2);
    expect(last[2].end).toBeLessThanOrEqual(35.8);
    expect(together(out.edl.text)).toEqual([]);
    // The other beats' lines did not move.
    expect(out.edl.text.slice(0, 6)).toEqual(live.slice(0, 6));
  });

  it("leaves a cut that has every line exactly as it is, the same object", () => {
    const all = [...seven.slice(0, 6), line("t7", 30.4, 32.5, "Salvo's Pizza & Pasta, Hermitage"), line("t8", 32.6, 34.8, "Call today to place your holiday order"), line("t9", 34.9, 37.1, "MERRY CHRISTMAS from our family\nto yours")];
    const edl = remake(all);
    const out = fillScriptLines(edl, script);
    expect(out.edl).toBe(edl);
    expect(out).toMatchObject({ added: [], left: [], rest: [] });
  });

  it("puts a missing middle line after the line before it in its beat", () => {
    // "Made fresh in Hermitage" is gone from beat 3 (13 to 23 s)
    const text = [...seven.slice(0, 4), ...seven.slice(5), line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)];
    const out = fillScriptLines(remake(text), script);
    expect(out.added).toEqual(["Made fresh in Hermitage"]);
    const made = find(out.edl, "Made fresh");
    expect(find(out.edl, "Pizza. Pasta.").end).toBeLessThanOrEqual(made.at);
    expect(made.end).toBeLessThanOrEqual(find(out.edl, "Need catering").at);
    expect(len(made)).toBeGreaterThanOrEqual(minReadSec(made.text));
    expect(together(out.edl.text)).toEqual([]);
  });

  it("never moves or covers a line the person timed themselves", () => {
    const mine = line("t7", 31, 34, "Salvo's Pizza & Pasta, Hermitage", { byPerson: true });
    const out = fillScriptLines(remake([...seven.slice(0, 6), mine]), script);
    expect(out.edl.text.find((t) => t.id === "t7")).toEqual(mine);
    expect(together(out.edl.text)).toEqual([]);
    expect([...out.added, ...out.left].sort()).toEqual([CALL, MERRY].sort());
    for (const t of out.edl.text.filter((x) => x.id.startsWith("ts"))) expect(len(t)).toBeGreaterThanOrEqual(1);
  });

  it("names a line when the person's own line fills its whole beat", () => {
    const mine = line("p1", 26.5, 37.1, "Our family thanks you", { byPerson: true });
    const edl = remake([...seven, mine]);
    const out = fillScriptLines(edl, script);
    expect(out.edl).toBe(edl);
    expect(out.added).toEqual([]);
    expect(out.left).toEqual([CALL, MERRY]);
  });

  it("keeps clear of any other text in any place, and of graphics", () => {
    const other = line("x1", 31, 33, "Order online", { presetId: "caption_bar", designed: undefined, slot: "bottom" });
    const out = fillScriptLines(remake([...seven, other]), script, { busy: [{ at: 34.5, end: 36 }] });
    expect(together(out.edl.text)).toEqual([]);
    for (const t of out.edl.text.filter((x) => x.id.startsWith("ts"))) {
      expect(t.end <= 34.5 || t.at >= 36).toBe(true);
      expect(len(t)).toBeGreaterThanOrEqual(1);
    }
    expect(out.edl.text.find((t) => t.id === "x1")).toEqual(other);
    expect([...out.added, ...out.left].sort()).toEqual([CALL, MERRY].sort());
  });

  it("puts no line on past the ending card", () => {
    const edl = remake(seven, { endCard: { location: "", cta: "Order now", site: "" } } as Partial<Edl>);
    const until = cardTime(edl);
    expect(until).toBeLessThan(37.1);
    const out = fillScriptLines(edl, script);
    expect(out.added.length).toBeGreaterThan(0);
    for (const t of out.edl.text.filter((x) => x.id.startsWith("ts"))) expect(t.end).toBeLessThanOrEqual(until);
  });

  it("holds at most twelve text layers and names what did not go on", () => {
    const filler = Array.from({ length: 5 }, (_, i) => line(`x${i}`, 26.4 + i * 0.5, 26.8 + i * 0.5, `Extra ${i}`));
    const out = fillScriptLines(remake([...seven, ...filler]), script);
    expect(out.edl.text.length).toBeLessThanOrEqual(12);
    expect(out.added).toEqual([]);
    expect(out.left).toEqual([CALL, MERRY]);
  });

  it("does nothing for text that is not a timed script", () => {
    const edl = remake(seven);
    expect(fillScriptLines(edl, "Make a 20 second video about our pizza.").edl).toBe(edl);
    expect(fillScriptLines(edl, null).edl).toBe(edl);
    expect(scriptLinesMissing(edl, "Make a 20 second video.")).toEqual([]);
  });
});

describe("which lines count as on the cut", () => {
  const long = "Every single guest who walks through our doors on Christmas Eve or on Christmas Day gets a warm slice of our house pizza on us, a hot drink, and a small holiday gift to take home to the family";
  const two = `1. 0 to 5s\nFilm: A pizza.\nOn screen: "Open late"\n\n2. 5 to 20s\nFilm: A box.\nOn screen: "${long}"\n\n3. 20 to 25s\nFilm: The door.\nOn screen: "Open late"\n`;
  const cut = (text: EdlText[]) => cutOf([0, 5, 20, 25], text);

  it("puts a line too long for the screen on once: stored shortened, it is the same line the next time", () => {
    const first = fillScriptLines(cut([line("t1", 0, 4, "Open late"), line("t3", 20.5, 24, "Open late")]), two);
    expect(first.added).toEqual([long]);
    const put = first.edl.text.find((t) => t.id.startsWith("ts"))!;
    expect(put.shortened).toBe(true);
    expect(put.text.length).toBeLessThan(long.length);
    const again = fillScriptLines(first.edl, two);
    expect(again.edl).toBe(first.edl);
    expect(again.added).toEqual([]);
    expect(scriptLineNotes(first.edl, two, first, { own: true }).join(" ")).toContain("Too long for the screen, so shortened");
  });

  it("looks for a line the script uses twice once per use, and gives the one layer to the beat it is in", () => {
    const end = fillScriptLines(cut([line("t3", 20.5, 24, "Open late"), line("t2", 6, 19, long.slice(0, 40), { byPerson: true })]), two, { wanted: ["Open late"] });
    expect(end.added).toEqual(["Open late"]);
    const put = end.edl.text.find((t) => t.id.startsWith("ts"))!;
    expect(put.at).toBeGreaterThanOrEqual(0);
    expect(put.end).toBeLessThanOrEqual(5);
    expect(end.edl.text.find((t) => t.id === "t3")).toMatchObject({ at: 20.5, end: 24 });
    const start = fillScriptLines(cut([line("t1", 0, 4, "Open late")]), two, { wanted: ["Open late"] });
    expect(start.added).toEqual(["Open late"]);
    expect(start.edl.text.find((t) => t.id.startsWith("ts"))!.at).toBeGreaterThanOrEqual(20);
  });

  it("takes two lines merged into one layer during their beat as both on", () => {
    const merged = [...seven.slice(0, 3), line("t4", 11.6, 17.28, "Pizza. Pasta. Stromboli.\nMade fresh in Hermitage"), ...seven.slice(5), line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)];
    const edl = remake(merged);
    expect(scriptLinesMissing(edl, script)).toEqual([]);
    expect(fillScriptLines(edl, script).edl).toBe(edl);
  });

  const NEED = "Need catering? There's still time.";
  it("changes no words: a line close to the script's is left alone, whoever wrote it, and the result says so", () => {
    for (const more of [{}, { byPerson: true as const }]) {
      const edl = remake([...seven.slice(0, 5), line("t6", 17.28, 23.19, "Need catering? Still time!", more), seven[6], line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)]);
      const out = fillScriptLines(edl, script);
      expect(out.edl).toBe(edl);
      expect(out).toMatchObject({ added: [], left: [], rest: [NEED] });
      expect(scriptLinesMissing(edl, script)).toEqual([]);
      expect(scriptLineNotes(edl, script, out, { own: true })).toEqual([CLOSE(q(NEED))]);
    }
  });

  it("never changes the words of any line already on the cut, over a line close to the script's or not", () => {
    const text = [...seven.slice(0, 5), line("t6", 17.28, 23.19, "Need catering? Still time!"), line("t7", 25, 25.5, "Salvo's Pizza and Pasta"), line("p1", 27, 29, "Large salad is $9 today", { byPerson: true })];
    const out = fillScriptLines(remake(text), script);
    for (const t of text) expect(out.edl.text.find((x) => x.id === t.id)?.text).toBe(t.text);
    expect(together(out.edl.text)).toEqual([]);
  });

  it("matches whole words: a short line is not on the cut because its letters sit inside another word or a longer line", () => {
    const sale = `1. 0 to 5s\nFilm: A box.\nOn screen: "Sale"\n\n2. 5 to 10s\nFilm: A pizza.\nOn screen: "Fresh pizza daily"\n`;
    expect(scriptLinesMissing(cutOf([0, 5, 10], [line("t1", 1, 4, "Wholesale pizza boxes"), line("t2", 6, 9, "Fresh pizza daily")]), sale)).toEqual(["Sale"]);
    const eve = `1. 0 to 5s\nFilm: A tree.\nOn screen: "Christmas Eve"\n\n2. 5 to 10s\nFilm: A box.\nOn screen: "Christmas Eve + Christmas Day"\n`;
    const edl = cutOf([0, 5, 10], [line("t2", 6, 9, "Christmas Eve + Christmas Day")]);
    expect(scriptLinesMissing(edl, eve)).toEqual(["Christmas Eve"]);
    const out = fillScriptLines(edl, eve);
    expect(out.added).toEqual(["Christmas Eve"]);
    expect(out.edl.text.find((t) => t.id.startsWith("ts"))!.end).toBeLessThanOrEqual(5);
  });

  it("names a short line that found no room beside the longer line that holds its words, and does the same on a second run", () => {
    const eve = `1. 0 to 5s\nFilm: A tree.\nOn screen: "Christmas Eve + Christmas Day"\nOn screen: "Christmas Eve"\n\n2. 5 to 10s\nFilm: A box.\nOn screen: "Bye now"\n`;
    const out = fillScriptLines(cutOf([0, 5, 10], [line("p", 2.4, 5, "our own words", { byPerson: true }), line("t2", 6, 9, "Bye now")]), eve);
    expect(out.added).toEqual(["Christmas Eve + Christmas Day"]);
    expect(out.left).toEqual(["Christmas Eve"]);
    expect(scriptLineNotes(out.edl, eve, out, { own: true })).toEqual([PUT(q("Christmas Eve + Christmas Day")), NOT(q("Christmas Eve"))]);
    const again = fillScriptLines(out.edl, eve);
    expect(again.edl).toBe(out.edl);
    expect(again.left).toEqual(["Christmas Eve"]);
  });

  it("says both things about a line the script uses twice when one use went on and one did not", () => {
    const twice = `1. 0 to 5s\nFilm: A pizza.\nOn screen: "Open late"\n\n2. 5 to 10s\nFilm: The door.\nOn screen: "Open late"\n`;
    const out = fillScriptLines(cutOf([0, 5, 10], [line("p", 5, 10, "Our own closing words", { byPerson: true })]), twice);
    expect(out).toMatchObject({ added: ["Open late"], left: ["Open late"] });
    expect(scriptLineNotes(out.edl, twice, out, { own: true })).toEqual([PUT(q("Open late")), NOT(q("Open late"))]);
  });

  it("looks for and names a line that is only emoji", () => {
    const trees = `1. 0 to 5s\nFilm: A tree.\nOn screen: "🎄🎄🎄"\n\n2. 5 to 10s\nFilm: A box.\nOn screen: "Bye now"\n`;
    expect(scriptLinesMissing(cutOf([0, 5, 10], [line("t2", 6, 9, "Bye now")]), trees)).toEqual(["🎄🎄🎄"]);
    expect(scriptLinesMissing(cutOf([0, 5, 10], [line("t1", 1, 4, "🎄🎄🎄"), line("t2", 6, 9, "Bye now")]), trees)).toEqual([]);
  });
});

describe("the request check's verdict", () => {
  it("lets a line go on when the check still lists it, done or not, and nothing when the check did not run", () => {
    expect(linesCheckWants([planned(CALL, true), planned(MERRY)], script)).toEqual([CALL, MERRY]);
    expect(linesCheckWants([planned(MERRY)], script)).toEqual([MERRY]);
    expect(linesCheckWants([], script)).toEqual([]);
    expect(linesCheckWants([item("The video is about 38 seconds", true, "request")], script)).toEqual([]);
  });

  it("holds a line back when an ask of the person's own is about it, in whole or in two words of it", () => {
    const typed = [item('say "Call now" instead of "Call today"', true, "request"), item("leave out the Merry Christmas line", true, "request")];
    expect(linesCheckWants([...typed, planned(CALL, true), planned(MERRY, true)], script)).toEqual([]);
    expect(linesCheckWants([item(`leave out "${MERRY}"`, true, "request"), planned(MERRY), planned(CALL)], script)).toEqual([CALL]);
    expect(linesCheckWants([item('say "Call now" instead of "Call today"', false, "request"), planned(CALL)], script)).toEqual([]);
    // Their own ask for the whole line, not yet done, wants it on.
    expect(linesCheckWants([item(`end on the words "${MERRY}"`, false, "request")], script)).toEqual([MERRY]);
  });

  it("puts on only what may go on, and names the rest", () => {
    const out = fillScriptLines(remake(seven), script, { wanted: [MERRY] });
    expect(out).toMatchObject({ added: [MERRY], left: [], rest: [CALL] });
    expect(scriptLineNotes(out.edl, script, out, { own: true })).toEqual([PUT(q(MERRY)), NOT(q(CALL))]);
  });
});

describe("the make screen's step", () => {
  const guide = `${SCRIPT_GUIDE_MARK} Put every line on.`;
  const checked = (edl: Edl, items: CheckItem[] = []) => ({ edl, changed: false, items, notes: ["checked"] });

  it("puts the lines on and says so, calling the script the person's own when they wrote it", () => {
    const c = checked(remake(seven), [planned(CALL), planned(MERRY, true)]);
    const put = scriptLinesPut(c, { prompt: script, expanded: null, guide });
    expect(put.checked).not.toBe(c);
    expect(put.checked).toMatchObject({ changed: true, notes: ["checked"] });
    expect(put.checked.edl.text).toHaveLength(9);
    expect(put.notes(put.checked.edl)).toEqual([PUT(`${q(CALL)}, ${q(MERRY)}`, 2)]);
  });

  it("says \u201cthe script\u201d when the script is SOCIA's fuller version of what the person typed", () => {
    const put = scriptLinesPut(checked(remake(seven), [planned(CALL), planned(MERRY)]), { prompt: "Make our holiday video.", expanded: script, guide });
    expect(put.notes(put.checked.edl)[0]).toMatch(/^Put on 2 lines of the script that the cut was missing/);
  });

  it("names a line that was put on and is gone from the final cut", () => {
    const put = scriptLinesPut(checked(remake(seven), [planned(CALL), planned(MERRY)]), { prompt: script, guide });
    const final = { ...put.checked.edl, text: put.checked.edl.text.filter((t) => !t.text.startsWith("Merry")) };
    expect(put.notes(final)).toEqual([PUT(q(CALL)), NOT(q(MERRY))]);
  });

  it("keeps what the person typed: a line they reworded stays reworded, and a line they left out stays out", () => {
    const text = [...seven, line("t8", 30, 33, "Call now to place your holiday order")];
    const typed = [item('say "Call now" instead of "Call today"', true, "request"), item("leave out the Merry Christmas line", true, "request")];
    for (const items of [typed, [...typed, planned(CALL, true), planned(MERRY, true)]]) {
      const c = checked(remake(text), items);
      const put = scriptLinesPut(c, { prompt: script, guide });
      expect(put.checked).toBe(c);
      expect(put.notes(c.edl)).toEqual([CLOSE(q(CALL)), NOT(q(MERRY))]);
    }
  });

  it("puts nothing on when the check did not run, and still names what is not on screen", () => {
    const c = checked(remake(seven));
    const put = scriptLinesPut(c, { prompt: script, guide });
    expect(put.checked).toBe(c);
    expect(put.notes(c.edl)).toEqual([NOT(`${q(CALL)}, ${q(MERRY)}`)]);
  });

  it("does nothing on a cut that does not follow a script, or that has every line: the same object, nothing said", () => {
    const c = checked(remake(seven), [planned(CALL), planned(MERRY)]);
    const off = scriptLinesPut(c, { prompt: script, guide: "Make it warm." });
    expect(off.checked).toBe(c);
    expect(off.notes(c.edl)).toEqual([]);
    expect(scriptLinesPut(c, null).checked).toBe(c);
    const full = checked(remake([...seven, line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)]), [planned(CALL), planned(MERRY)]);
    const same = scriptLinesPut(full, { prompt: script, guide });
    expect(same.checked).toBe(full);
    expect(same.notes(full.edl)).toEqual([]);
  });

  it("is wired into the check route before the lines are parted and the cut repaired, and the notes read the final cut", () => {
    const src = readFileSync(join(__dirname, "../../app/api/studio/builds/[id]/check/route.ts"), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    const at = (s: string) => { const i = src.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    expect(at("scriptLinesPut(checked, data.build.edl?.brief")).toBeLessThan(at("linesOneAtATime(lined.edl"));
    expect(at("linesOneAtATime(lined.edl")).toBeLessThan(at("finishedRepair(parted"));
    expect(at("checkedAnswer(lined, parted, repaired)")).toBeLessThan(at("lines.notes(out.edl)"));
  });
});

describe("over many cuts", () => {
  // A small fixed generator: the same cuts every run.
  let seed = 20261224;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const scriptLines = [seven[0].text, "Christmas Eve + Christmas Day", seven[2].text, seven[3].text, seven[4].text, seven[5].text, seven[6].text, CALL, MERRY];

  it("an added line never shares a moment with other text or a graphic, is never up under a second, and nothing of the person's moves", () => {
    let addedAll = 0, leftAll = 0, moved = 0;
    for (let run = 0; run < 3000; run++) {
      const total = r(20 + rnd() * 25);
      const cuts = [0, r(total / 3), r((2 * total) / 3), total];
      const k = total / 38;
      const text: EdlText[] = [];
      // Some of the script's lines, somewhere near their beat; some lines of the person's; some other text.
      scriptLines.forEach((t, i) => {
        if (rnd() < 0.45) return;
        const at = r(Math.max(0, Math.min(total - 1.5, (i * 4 + rnd() * 3) * k)));
        text.push(line(`t${i}`, at, r(Math.min(total, at + 1 + rnd() * 3)), t, rnd() < 0.2 ? { byPerson: true } : {}));
      });
      for (let j = 0; j < Math.floor(rnd() * 3); j++) { const at = r(rnd() * (total - 2)); text.push(line(`x${j}`, at, r(at + 0.8 + rnd() * 4), `Other words ${j}`, rnd() < 0.5 ? { byPerson: true } : {})); }
      const busy = rnd() < 0.4 ? [{ at: r(rnd() * (total - 3)), end: 0 }].map((b) => ({ at: b.at, end: r(b.at + 1 + rnd() * 2) })) : [];
      const edl = cutOf(cuts, text);
      const before = scriptLinesMissing(edl, script);
      const out = fillScriptLines(edl, script, { busy });
      const news = out.edl.text.filter((t) => t.id.startsWith("ts"));
      addedAll += out.added.length; leftAll += out.left.length;
      // Every missing line is answered for once: put on, reworded, or named.
      expect([...out.added, ...out.left].sort(), `run ${run}`).toEqual([...before].sort());
      expect(news).toHaveLength(out.added.length);
      expect(out.edl.text.length).toBeLessThanOrEqual(Math.max(12, edl.text.length));
      const c = (n: number) => Math.round(n * 100);
      for (const n of news) {
        expect(c(n.end) - c(n.at), `run ${run} ${n.text}`).toBeGreaterThanOrEqual(100);
        expect(c(n.at)).toBeGreaterThanOrEqual(0);
        // The cut's length as the cut's own text is held to (edl.ts), which rounds to a tenth.
        expect(c(n.end)).toBeLessThanOrEqual(c(edlDurationSec(edl)));
        for (const o of out.edl.text) if (o !== n) expect(c(n.at) >= c(o.end) || c(o.at) >= c(n.end), `run ${run}: ${n.text} over ${o.text}`).toBe(true);
        for (const b of busy) expect(c(n.at) >= c(b.end) || c(b.at) >= c(n.end), `run ${run}: ${n.text} over a graphic`).toBe(true);
      }
      // Lines that were on: the person's are exactly as they were; SOCIA's keep their words (unless reworded back to
      // the script's) and, when one makes way, it still has a second and shares no moment with a line that was not
      // already over it.
      for (const o of edl.text) {
        const now = out.edl.text.find((t) => t.id === o.id)!;
        expect(now, `run ${run}: ${o.id} gone`).toBeTruthy();
        if (o.byPerson) { expect(now).toEqual(o); continue; }
        if (now.at !== o.at || now.end !== o.end) {
          moved++;
          expect(c(now.end) - c(now.at)).toBeGreaterThanOrEqual(100);
          expect(o.id.startsWith("t")).toBe(true);
          for (const p of out.edl.text) if (p !== now) expect(c(now.at) >= c(p.end) || c(p.at) >= c(now.end), `run ${run}: moved ${now.text} over ${p.text}`).toBe(true);
          for (const b of busy) expect(c(now.at) >= c(b.end) || c(b.at) >= c(now.end), `run ${run}: moved ${now.text} over a graphic`).toBe(true);
        }
      }
      // Run again on its own answer: nothing more is added.
      const again = fillScriptLines(out.edl, script, { busy });
      expect(again.added, `run ${run} again`).toEqual([]);
      expect(again.edl, `run ${run} again`).toBe(out.edl);
      for (const o of edl.text) expect(out.edl.text.find((t) => t.id === o.id)?.text).toBe(o.text);
    }
    // The generator really exercises all three outcomes.
    expect(addedAll).toBeGreaterThan(1000);
    expect(leftAll).toBeGreaterThan(50);
    expect(moved).toBeGreaterThan(50);
  }, 60_000);
});
