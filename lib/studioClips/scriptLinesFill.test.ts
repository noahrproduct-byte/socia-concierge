import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fillScriptLines } from "./scriptLinesFill";
import { edlDurationSec } from "./edl";
import type { Edl, EdlText } from "./types";

const script = readFileSync(join(__dirname, "../assistant/fixtures/salvo-holiday-script.txt"), "utf8");
const line = (id: string, at: number, end: number, text: string, more: Partial<EdlText> = {}): EdlText => ({ id, at, end, text, role: "mid", presetId: "hook_pair", designed: true, ...more });
// The cut the real remake came back with on 2026-12-23 (build b2eae52a): 9 shots, 37.1 s, 7 of the script's 9 lines.
const cuts = [0, 4, 5.6, 9.6, 14.1, 18.9, 22.1, 27.1, 32.1, 37.1];
const remake = (text: EdlText[]): Edl => ({ segments: cuts.slice(0, -1).map((at, i) => ({ id: `s${i + 1}`, clipId: `c${i % 6}`, in: 0, out: r(cuts[i + 1] - at) })), text, cta: "Call today to place your holiday order" } as unknown as Edl);
const r = (n: number) => Math.round(n * 100) / 100;
const seven = [
  line("t1", 0, 4, "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", { role: "opening", presetId: "caption_bar", designed: undefined }),
  line("t2", 4, 8.38, "Christmas Eve\n+ Christmas Day"),
  line("t3", 8.8, 11.18, "Every guest gets a special holiday surprise 🎁"),
  line("t4", 11.6, 14.38, "Pizza. Pasta. Stromboli."),
  line("t5", 14.55, 17.28, "Made fresh in Hermitage"),
  line("t6", 17.28, 23.19, "Need catering? There's still time."),
  line("t7", 24.28, 26.33, "Salvo's Pizza & Pasta, Hermitage"),
];
const overlaps = (text: EdlText[]) => text.flatMap((a, i) => text.slice(i + 1).filter((b) => a.at < b.end - 0.01 && b.at < a.end - 0.01).map((b) => `${a.id}/${b.id}`));

describe("a script's missing lines are put on the cut", () => {
  it("puts the two lines the real remake lacked on the last beat, in the script's order, none up together", () => {
    const edl = remake(seven);
    expect(edlDurationSec(edl)).toBeCloseTo(37.1, 1);
    const out = fillScriptLines(edl, script);
    expect(out.added).toEqual(["Call today to place your holiday order 📞", "Merry Christmas from our family to yours 🎄"]);
    expect(out.left).toEqual([]);
    expect(out.edl.text).toHaveLength(9);
    const last = out.edl.text.slice(-3);
    expect(last.map((t) => t.text)).toEqual(["Salvo's Pizza & Pasta, Hermitage", "Call today to place your holiday order 📞", "Merry Christmas from our family to yours 🎄"]);
    expect(last[0].at).toBeGreaterThanOrEqual(30);
    expect(last[2].end).toBeCloseTo(37.1, 1);
    for (const t of last) expect(t.end - t.at).toBeGreaterThanOrEqual(1.5);
    expect(last[2].role).toBe("cta");
    expect(overlaps(out.edl.text)).toEqual([]);
    // Beats that had all their lines are exactly as they were.
    expect(out.edl.text.slice(0, 6)).toEqual(seven.slice(0, 6));
    // The lines are set the way the cut's other lines are.
    expect(last[1]).toMatchObject({ presetId: "hook_pair", designed: true });
  });

  it("leaves a cut that has every line exactly as it is", () => {
    const all = [...seven.slice(0, 6), line("t7", 30.4, 32.5, "Salvo's Pizza & Pasta, Hermitage"), line("t8", 32.6, 34.8, "Call today to place your holiday order"), line("t9", 34.9, 37.1, "MERRY CHRISTMAS from our family\nto yours")];
    const edl = remake(all);
    const out = fillScriptLines(edl, script);
    expect(out.edl).toBe(edl);
    expect(out.added).toEqual([]);
  });

  it("puts a missing middle line beside the line already in its beat", () => {
    const text = [...seven.slice(0, 4), ...seven.slice(5)]; // "Made fresh in Hermitage" is gone from beat 3
    const out = fillScriptLines(remake(text), script);
    expect(out.added).toContain("Made fresh in Hermitage");
    const at = (words: string) => out.edl.text.find((t) => t.text.startsWith(words))!;
    expect(at("Pizza. Pasta.").end).toBeLessThanOrEqual(at("Made fresh").at);
    expect(at("Made fresh").at).toBeGreaterThanOrEqual(12);
    expect(at("Made fresh").end).toBeLessThanOrEqual(23);
    expect(overlaps(out.edl.text.filter((t) => /Pizza\. Pasta|Made fresh/.test(t.text)))).toEqual([]);
  });

  it("never moves a line the person timed themselves", () => {
    const mine = line("t7", 24.28, 26.33, "Salvo's Pizza & Pasta, Hermitage", { byPerson: true });
    const out = fillScriptLines(remake([...seven.slice(0, 6), mine]), script);
    expect(out.edl.text.find((t) => t.id === "t7")).toEqual(mine);
    expect(out.added).toHaveLength(2);
  });

  it("says which lines there was no room for", () => {
    const filler = Array.from({ length: 5 }, (_, i) => line(`x${i}`, 26.4 + i * 0.5, 26.8 + i * 0.5, `Extra ${i}`));
    const out = fillScriptLines(remake([...seven, ...filler]), script);
    expect(out.edl.text.length).toBeLessThanOrEqual(12);
    expect(out.added.length + out.left.length).toBe(2);
    expect(out.left.length).toBeGreaterThan(0);
  });

  it("does nothing for text that is not a timed script", () => {
    const edl = remake(seven);
    expect(fillScriptLines(edl, "Make a 20 second video about our pizza.").edl).toBe(edl);
    expect(fillScriptLines(edl, null).edl).toBe(edl);
  });
});
