import { describe, expect, it } from "vitest";
import { autoEdit, brollNotes, detectHook, dropRepeatTakes, joinContiguous, overlayBroll, paceBroll, pullHookToFront, trimSilences } from "./autoEdit";
import { THEMES, themeById } from "./index";
import type { ClipForEdl } from "../edl";
import type { Edl, TranscriptWord, EdlSegment } from "../types";
import { edlDurationSec } from "../edl";

const w = (text: string, s: number, e: number): TranscriptWord => ({ text, startMs: Math.round(s * 1000), endMs: Math.round(e * 1000), confidence: 1 });
// A talking clip: an ordinary first sentence, a long pause, then the line with the number.
const talk: TranscriptWord[] = [w("So", 0.3, 0.5), w("we", 0.5, 0.6), w("opened", 0.6, 0.9), w("in", 0.9, 1.0), w("March.", 1.0, 1.4), w("We", 3.2, 3.4), w("sell", 3.4, 3.7), w("two", 3.7, 3.9), w("hundred", 3.9, 4.3), w("a", 4.3, 4.4), w("day.", 4.4, 4.9), w("Come", 5.4, 5.6), w("early.", 5.6, 6.1), w("Every", 6.4, 6.7), w("burger", 6.7, 7.0), w("is", 7.0, 7.1), w("smashed", 7.1, 7.5), w("to", 7.5, 7.6), w("order.", 7.6, 8.1), w("Fresh", 8.5, 8.8), w("buns", 8.8, 9.1), w("every", 9.1, 9.4), w("morning.", 9.4, 10.0)];
const words = { talk: talk, broll1: null, broll2: null };
const clips: ClipForEdl[] = [
  { id: "talk", position: 0, durationSec: 12, words: talk, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: true },
  { id: "broll1", position: 1, durationSec: 12, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -30, audioLevel: "quiet", hasSpeech: false },
  { id: "broll2", position: 2, durationSec: 12, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -30, audioLevel: "quiet", hasSpeech: false },
];
const edl: Edl = {
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 20 },
  segments: [{ id: "s1", clipId: "broll1", in: 0, out: 9, role: "opener", note: "" }, { id: "s2", clipId: "talk", in: 0, out: 11, role: "body", note: "" }, { id: "s3", clipId: "broll2", in: 2, out: 10, role: "ending", note: "" }],
  text: [{ id: "t1", at: 10, end: 12, text: "Come early", role: "mid", presetId: "caption_bar" }], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
};

describe("trimSilences", () => {
  it("closes a pause longer than the threshold to a breath either side and moves later text up", () => {
    const r = trimSilences(edl, words, 0.7);
    expect(r.count).toBe(1);
    expect(r.seconds).toBeCloseTo(1.5, 1);
    const talkPieces = r.edl.segments.filter((s) => s.clipId === "talk");
    expect(talkPieces.map((s) => [s.in, s.out])).toEqual([[0, 1.55], [3.05, 11]]);
    // The line at 10 s sits before the pause (10.55 s in output time) and stays; one after it moves up.
    expect(r.edl.text[0].at).toBe(10);
    const later = trimSilences({ ...edl, text: [{ ...edl.text[0], at: 12, end: 14 }] }, words, 0.7);
    expect(later.edl.text[0].at).toBeCloseTo(10.55, 2);
    // A higher threshold leaves it.
    expect(trimSilences(edl, words, 2).count).toBe(0);
  });
});

describe("the hook", () => {
  it("finds the short line with the number, not the first sentence", () => {
    const h = detectHook(edl, words)!;
    expect(h.text).toBe("We sell two hundred a day.");
    expect(h.segmentIndex).toBe(1);
  });
  it("pulls it to the front as the opener and writes no line for it", () => {
    const out = pullHookToFront(edl, detectHook(edl, words)!);
    expect(out.segments[0]).toMatchObject({ clipId: "talk", role: "opener", purpose: "hook" });
    expect(out.segments[0].in).toBeCloseTo(3.12, 2);
    expect(out.segments.map((s) => s.clipId)).toEqual(["talk", "broll1", "talk", "talk", "broll2"]);
    // Noah's decision 3 (2026-11-29): the spoken hook is not copied onto the screen. The cut's own line is the only one.
    expect(out.text.map((t) => t.text)).toEqual(["Come early"]);
    expect(out.text.some((t) => t.role === "opening")).toBe(false);
    // The later line moved by the hook's length.
    expect(out.text[0].at).toBeGreaterThan(10);
    // An opening line the cut has stays as it is, where it is.
    const opening = { id: "o", at: 0, end: 2, text: "Our best seller", role: "opening" as const, presetId: "hook_title" as const };
    expect(pullHookToFront({ ...edl, text: [opening, ...edl.text] }, detectHook(edl, words)!).text).toEqual([opening, ...edl.text]);
    // Every piece is a usable cut.
    for (const s of out.segments) expect(s.out - s.in).toBeGreaterThanOrEqual(0.8);
  });
});

describe("a theme with a hook writes no words (2026-11-30)", () => {
  const hooked = THEMES.filter((t) => t.pacing.hook);
  it("is these themes", () => {
    expect(hooked.map((t) => t.id).sort()).toEqual(["bold-hook", "clean-minimal", "editorial", "energetic", "mograph", "retro", "socia-brand", "talking-head"]);
  });
  // The hook already first (the "alreadyFirst" branch used to write a line too) and the hook in the middle.
  const first: Edl = { ...edl, segments: [{ id: "f", clipId: "talk", in: 3.1, out: 11, role: "opener", note: "" }, edl.segments[0]], text: [] };
  for (const t of hooked) {
    it(`${t.id}: a cut with no lines gets none; a line it has survives`, () => {
      for (const start of [{ ...edl, text: [] }, first]) {
        const r = autoEdit(start, t, { clips, words });
        expect(r.edl.text, t.id).toEqual([]);
      }
      const mid = autoEdit(edl, t, { clips, words });
      expect(mid.edl.text.map((x) => x.text), t.id).toEqual(["Come early"]);
      const opening = { id: "o", at: 0, end: 2, text: "Our best seller", role: "opening" as const, presetId: "hook_title" as const };
      const own = autoEdit({ ...edl, text: [opening] }, t, { clips, words });
      expect(own.edl.text.map((x) => [x.role, x.text]), t.id).toEqual([["opening", "Our best seller"]]);
    });
  }
});

describe("B-roll", () => {
  it("paces silent shots to the theme and leaves speech alone", () => {
    const r = paceBroll(edl, words, 2.5, 6);
    expect(r.trimmed).toBe(2);
    expect(r.edl.segments[0].out).toBeCloseTo(3.25, 2);
    expect(r.edl.segments[1].out).toBe(11);
  });
  it("overlays silent shots on the speech for a talking-head theme, the voice unbroken", () => {
    const r = overlayBroll(edl, words, 3);
    expect(r.placed).toBeGreaterThan(0);
    expect(r.edl.segments.map((s) => s.clipId)).toEqual(["talk"]);
    expect(r.edl.broll![0]).toMatchObject({ clipId: "broll1", at: 2.5 });
    for (const b of r.edl.broll!) expect(b.at + (b.out - b.in)).toBeLessThanOrEqual(edlDurationSec(r.edl));
  });
});

describe("a theme's re-cut and footage that must not be seen", () => {
  const read = { kind: "advice", carrier: "words", aim: "", why: "" };
  const silent = edl.segments.find((x) => x.clipId === "broll1")!;
  const covered = (start: number, end: number, x: object = { read }) => ({ ...edl, ...x, covers: [{ id: "c", clipId: "broll1", start, end, why: "you asked not to show the notebook" }] }) as Edl;
  it("leaves a covered shot under its cover, and lays only what is in sight over the speech", () => {
    const all = overlayBroll(covered(0, 12), words, 3).edl;
    expect(all.segments.some((x) => x.clipId === "broll1")).toBe(true);
    expect((all.broll ?? []).some((b) => b.clipId === "broll1")).toBe(false);
    const to = silent.in + (silent.out - silent.in) / 2, part = overlayBroll(covered(0, to), words, 1).edl.broll!.filter((b) => b.clipId === "broll1");
    expect(part.length).toBeGreaterThan(0);
    for (const b of part) expect(b.in).toBeGreaterThanOrEqual(to);
    const full = autoEdit(covered(0, 12), themeById("talking-head")!, { clips, words }).edl;
    expect((full.broll ?? []).some((b) => b.clipId === "broll1")).toBe(false);
  });
  it("does so on a one-clip cut too, whose kind is never read but which keeps what it hides", () => {
    const full = autoEdit(covered(0, 12, { hides: ["notebook"] }), themeById("talking-head")!, { clips, words }).edl;
    expect((full.broll ?? []).some((b) => b.clipId === "broll1")).toBe(false);
  });
  it("says the camera sound is turned down where it is only turned down", () => {
    const run = (x: object) => autoEdit({ ...edl, ...x } as Edl, themeById("editorial")!, { clips, words }), read = { kind: "day", carrier: "words", aim: "", why: "" };
    const line = (x: object) => run(x).notes.find((n) => n.startsWith("Camera sound")), quiet = (x: object) => run(x).edl.segments.filter((s) => s.volume != null).map((s) => s.volume);
    expect([line({ read })?.slice(0, 28), quiet({ read }).every((v) => v! > 0)]).toEqual(["Camera sound is turned down ", true]);
    expect([line({})?.slice(0, 23), quiet({}).every((v) => v === 0)]).toEqual(["Camera sound stays off ", true]);
  });
  it("counts the footage over the speech as the saved cut has it", () => {
    const n = ["2 B-roll shots laid over the speech.", "x"], e = (x: object) => ({ ...edl, ...x }) as Edl, b = { id: "b1", clipId: "broll1", in: 0, out: 2, at: 2.5 };
    expect([brollNotes(n, e({ hides: ["notebook"], broll: [b] })), brollNotes(n, e({ hides: ["notebook"] })), brollNotes(n, e({}))]).toEqual([["1 B-roll shot laid over the speech.", "x"], ["x"], n]);
  });
  it("is as it was on a cut whose kind was not read", () => {
    const { covers: _c, ...was } = overlayBroll(covered(0, 12, {}), words, 3).edl; void _c;
    expect(was).toEqual(overlayBroll(edl, words, 3).edl);
  });
});

describe("autoEdit", () => {
  it("the Bold Hook theme captions, trims, hooks and paces; the Talking Head theme overlays", () => {
    const bold = autoEdit(edl, themeById("bold-hook")!, { clips, words });
    expect(bold.edl.captions).toEqual({ source: "transcript" });
    // Captions a person switched off stay off.
    expect(autoEdit({ ...edl, captionsOff: true }, themeById("bold-hook")!, { clips, words }).edl.captions).toBeNull();
    expect(bold.edl.segments[0].clipId).toBe("talk");
    expect(bold.notes.join(" ")).toMatch(/dead air/);
    expect(bold.notes.join(" ")).toMatch(/Opens on/);
    const th = autoEdit(edl, themeById("talking-head")!, { clips, words });
    expect(th.edl.broll?.length).toBeGreaterThan(0);
    expect(th.edl.segments.every((s) => s.clipId === "talk")).toBe(true);
  });
  it("a cut nobody talks in is left as it is apart from pacing", () => {
    const silent: Edl = { ...edl, segments: [edl.segments[0], edl.segments[2]] };
    const r = autoEdit(silent, themeById("luxury")!, { clips, words });
    expect(r.edl.captions).toBeNull();
    expect(r.edl.segments).toHaveLength(2);
    expect(r.edl.text).toEqual(silent.text);
  });
});

describe("joinContiguous", () => {
  it("joins pieces of one clip that touch and leaves pieces with a gap or a soft join alone", () => {
    const e: Edl = { ...edl, segments: [{ id: "a", clipId: "talk", in: 0, out: 2, role: "opener", note: "" }, { id: "b", clipId: "talk", in: 2, out: 4, role: "body", note: "" }, { id: "c", clipId: "talk", in: 5, out: 7, role: "body", note: "" }, { id: "d", clipId: "talk", in: 7, out: 9, role: "ending", note: "", transition: "fade" }] };
    const out = joinContiguous(e);
    expect(out.segments.map((s) => [s.id, s.in, s.out])).toEqual([["a", 0, 4], ["c", 5, 7], ["d", 7, 9]]);
    expect(joinContiguous(edl)).toBe(edl);
  });
  it("where the kind was read, a silent part and one that is heard stay two, in every theme", () => {
    const read = { kind: "food", carrier: "words", aim: "", why: "" } as Edl["read"];
    const at = (id: string, a: number, b: number, more: object = {}) => ({ id, clipId: "talk", in: a, out: b, role: "body" as const, note: "", ...more });
    const e: Edl = { ...edl, read, text: [], segments: [{ ...edl.segments[0], out: 3 }, at("a", 0.2, 3.1), at("b", 3.1, 6.2, { volume: 0 }), at("c", 6.2, 10.2)] };
    const said = (x: Edl) => talk.filter((t) => x.segments.some((s) => s.clipId === "talk" && s.volume !== 0 && (t.startMs + t.endMs) / 2000 >= s.in && (t.startMs + t.endMs) / 2000 <= s.out)).map((t) => t.text).join(" ");
    expect(joinContiguous(e).segments).toHaveLength(4);
    for (const theme of THEMES) expect([theme.id, said(autoEdit(e, theme, { clips, words }).edl)]).toEqual([theme.id, said(e)]);
    // With the kind not read they join as they always did.
    expect(joinContiguous({ ...e, read: undefined }).segments).toHaveLength(2);
  });
  it("keeps a sped-up stretch and the words after it apart, and never joins a line at the quieter level", () => {
    const read = { kind: "food", also: "", carrier: "words", aim: "T", why: "T", hide: [], quiet: [] } as unknown as Edl["read"];
    const seg = (id: string, a: number, b: number, more: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId: "talk", in: a, out: b, role: "body", note: "", ...more });
    const at = (e: Edl) => joinContiguous(e).segments.map((x) => `${x.in}-${x.out}@${x.volume ?? 1}x${x.motion?.speed?.rate ?? 1}${x.voiceTail ? "+" + x.voiceTail : ""}`);
    const fast = { ...edl, read, segments: [seg("1", 1.5, 5.9, { intent: { speed: "the wait" }, motion: { speed: { rate: 1.6, rampSec: 0 } } }), seg("2", 5.9, 9.8)] } as Edl;
    expect(at(fast)).toEqual(["1.5-5.9@1x1.6", "5.9-9.8@1x1"]);
    expect(at({ ...fast, read: undefined })).toEqual(["1.5-9.8@1x1.6"]);
    // Too short to meet on its own: one shot, at the line's level, still carrying the voice the second part had.
    expect(at({ ...edl, read, segments: [seg("1", 0.4, 0.8, { volume: 0.3 }), seg("2", 0.8, 6.04, { voiceTail: 0.5 })] } as Edl)).toEqual(["0.4-6.04@1x1+0.5"]);
  });
  it("where the kind was read, a line too short to open on is not said to open the cut", () => {
    const read = { kind: "food", carrier: "words", aim: "", why: "" } as Edl["read"], short = [w("Never", 5.6, 5.85), w("rush.", 5.85, 6.1), ...Array.from({ length: 12 }, (_, i) => w(i === 11 ? "sauce." : "slow", 6.4 + i * 0.35, 6.7 + i * 0.35))];
    const c = { ...clips[0], words: short }, e: Edl = { ...edl, read, text: [], segments: [{ ...edl.segments[0], in: 2, out: 5 }, { id: "x", clipId: "talk", in: 5.6, out: 11.2, role: "ending", note: "" }] };
    const opens = (x: Edl) => THEMES.flatMap((theme) => autoEdit(x, theme, { clips: [c, ...clips.slice(1)], words: { ...words, talk: short } }).notes.filter((n) => n.startsWith("Opens on")));
    expect(opens(e)).toEqual([]);
    // With the kind not read the note is as it was.
    expect(opens({ ...e, read: undefined }).length).toBeGreaterThan(0);
  });
  it("where the kind was read, a shot the voice runs on over stays until the voice is done", () => {
    const read = { kind: "food", carrier: "words", aim: "", why: "" } as Edl["read"], seg = (id: string, clipId: string, a: number, b: number, more: object = {}) => ({ id, clipId, in: a, out: b, role: "body" as const, note: "", ...more });
    const e: Edl = { ...edl, read, text: [], segments: [seg("a", "talk", 6.35, 7.15, { voiceTail: 2.9 }), seg("b", "broll1", 1, 8), seg("c", "broll2", 1, 8)] };
    const long = (x: Edl) => paceBroll(x, words, 1.2, 3).edl.segments.slice(1).map((s) => Math.round((s.out - s.in) * 100) / 100);
    expect(long(e)).toEqual([3.2, long({ ...e, read: undefined })[1]]);
    expect(long({ ...e, read: undefined })[0]).toBeLessThan(2.9);
  });
  it("where the kind was read, the line that opens the cut is not said again later", () => {
    const read = { kind: "food", carrier: "words", aim: "", why: "" } as Edl["read"], line = (from: number, n: number) => Array.from({ length: n }, (_, i) => w(i === n - 1 ? "two." : "word", from + i * 0.3, from + i * 0.3 + 0.26));
    const c = { ...clips[0], words: [...line(0.6, 9), ...line(5.4, 3), ...line(7, 4)] }, e: Edl = { ...edl, read, text: [], segments: [{ ...edl.segments[0], clipId: "broll1", in: 1.6, out: 5.4, volume: 0 }, { id: "x", clipId: "talk", in: 0.4, out: 8.3, role: "ending", note: "" }] };
    for (const theme of THEMES) { const out = autoEdit(e, theme, { clips: [c, ...clips.slice(1)], words: { ...words, talk: c.words } }).edl; expect([theme.id, c.words.filter((x) => out.segments.filter((s) => s.clipId === "talk" && s.volume !== 0 && (x.startMs + x.endMs) / 2000 >= s.in && (x.startMs + x.endMs) / 2000 <= s.out).length !== 1)]).toEqual([theme.id, []]); }
  });
});

describe("dropRepeatTakes", () => {
  const take = (id: string, position: number, text: string): ClipForEdl => ({ id, position, durationSec: 4, words: text.split(" ").map((t, i) => w(t, i * 0.3, i * 0.3 + 0.25)), silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: true });
  const a = take("ta", 14, "Come see this rug for yourself here at ZenRugs and Furniture.");
  const b = take("tb", 16, "Come see this rug for yourself at Zane Rugs and Furniture.");
  const c = take("tc", 13, "Come see this carpet for yourself here.");
  const three: Edl = { ...edl, segments: [{ id: "x", clipId: "broll1", in: 0, out: 3, role: "opener", note: "" }, { id: "a", clipId: "ta", in: 0, out: 3, role: "body", note: "" }, { id: "b", clipId: "tb", in: 0, out: 3, role: "body", note: "" }, { id: "c", clipId: "tc", in: 0, out: 2, role: "ending", note: "" }] };
  it("keeps one take of the line and drops the others, with the reason", () => {
    const r = dropRepeatTakes(three, { clips: [...clips, a, b, c], words: { ...words } });
    expect(r.edl.segments).toHaveLength(2);
    expect(r.dropped.length).toBe(2);
    expect(r.edl.segments[1].role).toBe("body");
  });
  it("a cut with one take of the line is left alone", () => {
    const one: Edl = { ...three, segments: three.segments.slice(0, 2) };
    expect(dropRepeatTakes(one, { clips: [...clips, a, b, c], words }).edl).toBe(one);
  });
});

describe("two acts (the owner's Osh reel)", async () => {
  const { twoActs, actOf } = await import("./autoEdit");
  const story = (subject: string, setting: string, action: string, tags: string[] = [], people: "none" | "one" | "several" | "unknown" = "none") => ({ subject, setting, action, tags, people });
  const clip = (id: string, s: ReturnType<typeof story> | undefined) => ({ id, position: Number(id.slice(1)), durationSec: 10, words: null, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: false, ...(s ? { story: s } : {}) }) as unknown as import("../edl").ClipForEdl;
  const seg = (clipId: string, len: number) => ({ id: `s${clipId}`, clipId, in: 0, out: len, role: "body" as const, note: "" });
  const base = { version: 1 as const, fps: 30 as const, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] };
  it("reads the act off a clip's card", () => {
    expect(actOf(story("a wok of vegetables", "a restaurant kitchen", "tossing over open flames", ["fire", "cooking"]))).toBe("making");
    expect(actOf(story("a bowl", "a dining table", "tea poured from a pot", ["tea", "table"]))).toBe("enjoying");
    expect(actOf(story("the room", "the dining room", "guests at tables", [], "several"))).toBe("enjoying");
    expect(actOf(story("a sign", "outside", "the camera pans", []))).toBeNull();
    expect(actOf(undefined)).toBeNull();
  });
  it("puts the making first, the enjoying second and a leak at the change, and never touches the words on screen (2026-11-26)", () => {
    const clips = [clip("c1", story("plated rice", "the table", "served", ["plate"])), clip("c2", story("flames", "the kitchen", "tossing a wok", ["fire"])), clip("c3", story("hands", "the kitchen", "folding dumplings", ["dough"])), clip("c4", story("the room", "the dining room", "guests eating", [], "several"))];
    const edl = { ...base, segments: [seg("c1", 2), seg("c2", 3.9), seg("c3", 5.5), seg("c4", 2.2)], text: [{ id: "t", at: 0, end: 2, text: "old hook", role: "opening" as const, presetId: "hook_pair" as const }] };
    const r = twoActs(edl, clips);
    expect(r.applied).toBe(true);
    expect(r.edl.segments.map((s) => s.clipId)).toEqual(["c2", "c3", "c1", "c4"]);
    expect(r.edl.segments.map((s) => s.transition ?? "cut")).toEqual(["cut", "cut", "leak", "cut"]);
    // The person's own line is still there, untouched: a theme never writes words ("We make it" used to replace it).
    expect(r.edl.text).toEqual(edl.text);
    expect(JSON.stringify(r.edl)).not.toMatch(/We make it|You enjoy it/);
  });
  it("leaves a cut alone when the footage shows only one act", () => {
    const clips = [clip("c1", story("flames", "the kitchen", "a wok", ["fire"])), clip("c2", story("hands", "the kitchen", "kneading dough", []))];
    const edl = { ...base, segments: [seg("c1", 2), seg("c2", 3)] };
    expect(twoActs(edl, clips).applied).toBe(false);
  });
});
