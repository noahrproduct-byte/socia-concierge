import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fillScriptLines, linesCheckDone, scriptLineNotes, scriptLinesMissing, scriptLinesPut } from "./scriptLinesFill";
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
const find = (edl: Edl, words: string) => edl.text.find((t) => t.text.startsWith(words))!;

describe("a script's missing lines are put on the cut", () => {
  it("puts the two lines the real remake lacked on the last beat, in the script's order, in time nothing else is on", () => {
    const edl = remake(seven, { cta: "Call today to place your holiday order" });
    expect(edlDurationSec(edl)).toBeCloseTo(37.1, 1);
    expect(scriptLinesMissing(edl, script)).toEqual([CALL, MERRY]);
    const out = fillScriptLines(edl, script);
    expect(out.added).toEqual([CALL, MERRY]);
    expect(out.left).toEqual([]);
    expect(out.reworded).toEqual([]);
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
    expect(out).toMatchObject({ added: [], left: [], reworded: [] });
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
    const end = fillScriptLines(cut([line("t3", 20.5, 24, "Open late"), line("t2", 6, 19, long.slice(0, 40), { byPerson: true })]), two, { done: [long] });
    expect(end.added).toEqual(["Open late"]);
    const put = end.edl.text.find((t) => t.id.startsWith("ts"))!;
    expect(put.at).toBeGreaterThanOrEqual(0);
    expect(put.end).toBeLessThanOrEqual(5);
    expect(end.edl.text.find((t) => t.id === "t3")).toMatchObject({ at: 20.5, end: 24 });
    const start = fillScriptLines(cut([line("t1", 0, 4, "Open late")]), two, { done: [long] });
    expect(start.added).toEqual(["Open late"]);
    expect(start.edl.text.find((t) => t.id.startsWith("ts"))!.at).toBeGreaterThanOrEqual(20);
  });

  it("takes two lines merged into one layer during their beat as both on", () => {
    const merged = [...seven.slice(0, 3), line("t4", 11.6, 17.28, "Pizza. Pasta. Stromboli.\nMade fresh in Hermitage"), ...seven.slice(5), line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)];
    const edl = remake(merged);
    expect(scriptLinesMissing(edl, script)).toEqual([]);
    expect(fillScriptLines(edl, script).edl).toBe(edl);
  });

  it("puts the script's words back on a line of SOCIA's that says it in other words, in the same time", () => {
    const text = [...seven.slice(0, 5), line("t6", 17.28, 23.19, "Need catering? Still time!"), seven[6], line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)];
    const out = fillScriptLines(remake(text), script);
    expect(out.reworded).toEqual(["Need catering? There's still time."]);
    expect(out.added).toEqual([]);
    expect(out.edl.text).toHaveLength(9);
    expect(out.edl.text.find((t) => t.id === "t6")).toMatchObject({ at: 17.28, end: 23.19, text: "Need catering? There's still time." });
  });

  it("never rewords the person's own line", () => {
    const mine = line("t6", 17.28, 23.19, "Need catering? Still time!", { byPerson: true });
    const out = fillScriptLines(remake([...seven.slice(0, 5), mine, seven[6], line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)]), script);
    expect(out.reworded).toEqual([]);
    expect(out.edl.text.find((t) => t.id === "t6") ?? mine).toEqual(mine);
    expect(together(out.edl.text)).toEqual([]);
  });
});

describe("the request check's verdict", () => {
  const item = (ask: string, met: boolean, fix = ""): CheckItem => ({ ask, met, fix, why: "", from: "plan" });
  const done = item(`Beat 5 (31 to 38 s of the script): the text "${CALL}" is on screen, word for word, long enough to read`, true);
  const open = item("The closing lines are on screen in beat 5", false, `add the line "Merry Christmas from our family to yours" over the last shot`);

  it("names the lines it judged done, and not one it also found not done", () => {
    expect(linesCheckDone([done, open], script)).toEqual([CALL]);
    expect(linesCheckDone([done, item(`"${CALL}" comes after the name`, false)], script)).toEqual([]);
    expect(linesCheckDone([], script)).toEqual([]);
    expect(linesCheckDone([open], script)).toEqual([]);
  });

  it("does not read a short line into a verdict about a longer line that holds its words", () => {
    const pair = `1. 0 to 5s\nFilm: A pizza.\nOn screen: "Christmas Eve"\n\n2. 5 to 10s\nFilm: A box.\nOn screen: "Christmas Eve + Christmas Day"\n`;
    expect(linesCheckDone([item('the text "Christmas Eve + Christmas Day" is on screen', true)], pair)).toEqual(["Christmas Eve + Christmas Day"]);
    expect(linesCheckDone([item('the text "Christmas Eve" is on screen', true), item('the text "Christmas Eve + Christmas Day" is on screen', false)], pair)).toEqual(["Christmas Eve"]);
  });

  it("leaves alone a line the check judged done, and puts on the rest", () => {
    const out = fillScriptLines(remake(seven), script, { done: linesCheckDone([done, open], script) });
    expect(out.added).toEqual([MERRY]);
    expect(out.left).toEqual([]);
  });

  it("puts a line on all the same when it sits only in the closing-ask note, which is never drawn", () => {
    const out = fillScriptLines(remake(seven, { cta: "Call today to place your holiday order" }), script, { done: [CALL] });
    expect(out.added).toEqual([CALL, MERRY]);
  });
});

describe("the make screen's step", () => {
  const guide = `${SCRIPT_GUIDE_MARK} Put every line on.`;
  const checked = (edl: Edl, items: CheckItem[] = []) => ({ edl, changed: false, items, notes: ["checked"] });

  it("puts the lines on and says so, calling the script the person's own when they wrote it", () => {
    const c = checked(remake(seven));
    const put = scriptLinesPut(c, { prompt: script, expanded: null, guide });
    expect(put.checked).not.toBe(c);
    expect(put.checked).toMatchObject({ changed: true, notes: ["checked"] });
    expect(put.checked.edl.text).toHaveLength(9);
    expect(put.notes(put.checked.edl)).toEqual([`Put on 2 lines of your script that the cut was missing: \u201c${CALL}\u201d, \u201c${MERRY}\u201d.`]);
  });

  it("says \u201cthe script\u201d when the script is SOCIA's fuller version of what the person typed", () => {
    const put = scriptLinesPut(checked(remake(seven)), { prompt: "Make our holiday video.", expanded: script, guide });
    expect(put.notes(put.checked.edl)[0]).toMatch(/^Put on 2 lines of the script that the cut was missing/);
  });

  it("names a line that was put on and is gone from the final cut, and one there was no room for", () => {
    const put = scriptLinesPut(checked(remake(seven)), { prompt: script, guide });
    const final = { ...put.checked.edl, text: put.checked.edl.text.filter((t) => !t.text.startsWith("Merry")) };
    expect(put.notes(final)).toEqual([
      `Put on a line of your script that the cut was missing: \u201c${CALL}\u201d.`,
      `Not on screen from your script: \u201c${MERRY}\u201d. SOCIA found no free moment for it. Add it in the editor, under Words.`,
    ]);
  });

  it("does nothing on a cut that does not follow a script, or that has every line: the same object, nothing said", () => {
    const c = checked(remake(seven));
    const off = scriptLinesPut(c, { prompt: script, guide: "Make it warm." });
    expect(off.checked).toBe(c);
    expect(off.notes(c.edl)).toEqual([]);
    const none = scriptLinesPut(c, null);
    expect(none.checked).toBe(c);
    const full = checked(remake([...seven, line("t8", 30, 33, CALL), line("t9", 33.2, 37, MERRY)]));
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
      expect([...out.added, ...out.reworded, ...out.left].sort(), `run ${run}`).toEqual([...before].sort());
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
      expect(again.reworded).toEqual([]);
    }
    // The generator really exercises all three outcomes.
    expect(addedAll).toBeGreaterThan(1000);
    expect(leftAll).toBeGreaterThan(50);
    expect(moved).toBeGreaterThan(50);
  });
});
