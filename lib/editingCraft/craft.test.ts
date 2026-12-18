// One guide to every kind of video, read by every creative step: whole, resting on sources that exist, and absent from
// every request while its switch is off.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const create = vi.fn();
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
import * as seed from "@/lib/editingKnowledge/seed/techniques";
import { FORMATS } from "@/lib/editingKnowledge/style";
import { exploreMessage, executeMessage, pickMessage, type ExploreInput } from "@/lib/motionSpec/prompts";
import { opportunityEdl } from "@/lib/studioClips/analysis";
import { revalidateEdl, validateEdl } from "@/lib/studioClips/edl";
import { HOUSE_PACING } from "@/lib/studioClips/houseStyle";
import { lookAsk } from "@/lib/studioClips/makeReviewAsk";
import { exploreInput } from "@/lib/motionSpec/server";
import { shaped } from "@/lib/studioClips/server";
import type { Edl } from "@/lib/studioClips/types";
import { FIXTURE_ACCT, FIXTURE_BRIEF, FIXTURE_CLIPS, FIXTURE_OPP } from "@/lib/studioClips/opportunityEdl.fixtures";
import { EDIT_STYLES } from "@/lib/studioClips/profiles";
import { picturesFor } from "@/lib/studioClips/visualsModel";
import { craftOn } from "./flag";
import { CUT_CRAFT, designCraft, graphicsCraft, reviewCraft } from "./guide";
import { CARRIERS, KIND_IDS, KINDS, type Kind } from "./kinds";
import { cleanRead, type VideoRead } from "./read";

const READ: VideoRead = { kind: "skit", carrier: "joke", aim: "Make pizza workers laugh.", why: "Two people act out a bit." };
const library = new Set(Object.values(seed).flatMap((v) => (Array.isArray(v) ? (v as { technique?: { id: string } }[]).flatMap((x) => (x.technique ? [x.technique.id] : [])) : [])));
afterEach(() => vi.unstubAllEnvs());

describe("the table", () => {
  it("rests only on techniques the library has and Reels the study numbered", () => {
    expect(library.size).toBeGreaterThan(200);
    for (const id of KIND_IDS) {
      const k = KINDS[id];
      expect(k.from.techniques.filter((t) => !library.has(t)), id).toEqual([]);
      expect(k.from.reels.filter((n) => n < 1 || n > 94), id).toEqual([]);
      expect(k.from.techniques.length + k.from.reels.length, id).toBeGreaterThan(0);
      if (!k.from.reels.length) expect((k as Kind).judgement, id).toBeTruthy();
    }
  });
  it("covers every content format, house genre and editing style there is", () => {
    const all = KIND_IDS.map((id) => KINDS[id]);
    expect(FORMATS.filter((f) => !all.some((k) => (k.formats as readonly string[]).includes(f)))).toEqual([]);
    expect(Object.keys(HOUSE_PACING).filter((g) => !all.some((k) => (k.genres as readonly string[]).includes(g)))).toEqual([]);
    expect(Object.keys(EDIT_STYLES).filter((s) => !all.some((k) => k.style === s))).toEqual([]);
    expect(Object.keys(CARRIERS).filter((c) => !all.some((k) => k.carrier === c))).toEqual([]);
  });
  it("says how each kind is told apart, made and got wrong", () => {
    for (const id of KIND_IDS) {
      const k = KINDS[id];
      for (const t of [k.label, k.tell, k.job, k.story, k.cut, k.text, k.graphics, k.sound]) expect(t.length, id).toBeGreaterThan(4);
      expect(k.faults.length, id).toBeGreaterThanOrEqual(3);
      expect(CUT_CRAFT).toContain(`${id} (${k.label})`);
    }
  });
});

describe("the read", () => {
  it("is kept whole, bounded, and refused when it names no kind", () => {
    expect(cleanRead(READ)).toEqual(READ);
    expect(cleanRead({ ...READ, also: "skit" })).toEqual(READ);
    expect(cleanRead({ ...READ, also: "" })).toEqual(READ);
    expect(cleanRead({ ...READ, also: "food" })).toEqual({ ...READ, also: "food" });
    expect(cleanRead({ ...READ, aim: "x".repeat(900) })!.aim).toHaveLength(200);
    for (const bad of [null, "skit", {}, { ...READ, kind: "nope" }, { ...READ, carrier: "nope" }, { ...READ, kind: "toString" }]) expect(cleanRead(bad)).toBeUndefined();
  });
  it("stays on the cut through making and saving", () => {
    const clips = [{ id: "a", position: 0, durationSec: 20, words: null, silences: null, hasSpeech: false }] as unknown as Parameters<typeof validateEdl>[1];
    const { edl } = validateEdl({ segments: [{ clipId: "a", in: 0, out: 6 }], text: [], read: READ } as unknown as Parameters<typeof validateEdl>[0], clips);
    expect(edl.read).toEqual(READ);
    expect(revalidateEdl(edl, clips).edl.read).toEqual(READ);
    const { read: _r, ...plain } = edl; void _r;
    expect("read" in revalidateEdl(plain as typeof edl, clips).edl).toBe(false);
  });
});

describe("the switch", () => {
  it("is off unless it is on for everyone or for this account", () => {
    expect(craftOn("me")).toBe(false);
    vi.stubEnv("STUDIO_CRAFT", "accounts"); vi.stubEnv("STUDIO_CRAFT_ACCOUNTS", "you, me");
    expect([craftOn("me"), craftOn("them"), craftOn(null)]).toEqual([true, false, false]);
    vi.stubEnv("STUDIO_CRAFT", "1");
    expect(craftOn(null)).toBe(true);
  });
  describe("the cut", () => {
    beforeEach(() => { create.mockReset(); create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [] }) }], usage: {} }); });
    const asked = async () => { await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, "talking"); return create.mock.calls.at(-1)![0] as { system: unknown; output_config: { format: { schema: { properties: Record<string, unknown>; required: string[] } } } }; };
    it("is asked for neither the kind nor footage over speech with it off", async () => {
      const p = await asked();
      expect(JSON.stringify(p)).not.toMatch(/How professionals edit each kind|shown while someone keeps talking/);
      expect(p.output_config.format.schema.properties).not.toHaveProperty("read");
      expect(p.output_config.format.schema.properties).not.toHaveProperty("over");
    });
    it("decides the kind first with it on, in the same one call", async () => {
      vi.stubEnv("STUDIO_CRAFT", "1");
      const p = await asked();
      expect(create).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(p.system)).toContain("How professionals edit each kind of video");
      expect(Object.keys(p.output_config.format.schema.properties)[0]).toBe("read");
      expect(p.output_config.format.schema.required).toEqual(expect.arrayContaining(["read", "over"]));
    });
  });
  it("leaves the graphics request as it was without a guide, and adds it apart from the person's words with one", async () => {
    create.mockReset(); create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: {} });
    const said = [{ text: "hello", key: "a:0", sec: 0 }];
    await picturesFor(said, "make it fun", "me");
    await picturesFor(said, "make it fun", "me", [], false, undefined, graphicsCraft(READ));
    const [off, on] = create.mock.calls.map((c) => (c[0] as { messages: { content: string }[] }).messages[0].content);
    expect(on.startsWith(off)).toBe(true);
    expect(on.slice(off.length)).toMatch(/^\n\nFrom SOCIA's own editing guide, not from the person editing:/);
  });
  it("leaves the designer's messages and the final check as they were without one", () => {
    const x: ExploreInput = { asked: "", words: [], shots: [], covered: [], existing: [], look: { name: "n", accent: "#fff", font: "f" }, spellings: [], durationSec: 10 };
    const craft = { choose: graphicsCraft(READ), draw: designCraft(READ) };
    expect(exploreMessage(x)).not.toContain("editing guide");
    expect(exploreMessage({ ...x, craft })).toContain("Make pizza workers laugh.");
    expect(JSON.stringify(pickMessage([], x))).not.toContain("editing guide");
    expect(JSON.stringify(pickMessage([], { ...x, craft }))).toContain("editing guide");
    const draw = { concept: "a ring closes", why: "w", at: 1, end: 3, covered: false, head: null, words: [], look: x.look, spellings: [], existing: [], asked: "" } as unknown as Parameters<typeof executeMessage>[0];
    expect(executeMessage(draw)).not.toContain("editing guide");
    expect(executeMessage({ ...draw, craft: craft.draw })).toContain(craft.draw);
  });
  it("with it off, footage over the talking changes no request: not the final check's, not the designer's", () => {
    const words = "this is our kitchen and we make the dough by hand".split(" ").map((w, i) => ({ text: w, startMs: i * 400, endMs: i * 400 + 350, confidence: 1 }));
    const clips = [{ id: "a", position: 0, durationSec: 8, words, moments: [] }, { id: "b", position: 1, durationSec: 8, words: null, moments: [] }] as unknown as Parameters<typeof lookAsk>[1];
    const plain = { version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 3, max: 9 }, segments: [{ id: "s1", clipId: "a", in: 0, out: 6, role: "opener", note: "" }], text: [], captions: null, enhance: [], audio: [], cta: null, music: "", caption: "", notes: [] } as unknown as Edl;
    const broll: Edl = { ...plain, broll: [{ id: "b1", clipId: "b", in: 0, out: 2, at: 2 }] };
    const frames = [{ t: 3, why: "x", data: "" }];
    const label = (e: Edl, craft: boolean) => lookAsk(e, clips, { asked: "", frames, sound: null, craft }).ask.frames[0].label;
    expect(label(broll, false)).toBe(label(plain, false));
    expect(label(broll, true)).toContain("other footage, shown over the person talking");
    const x = (e: Edl, craft?: ExploreInput["craft"]) => exploreInput(e, clips as never, craft ? { craft } : {}).existing;
    expect(x(broll)).toEqual([]);
    expect(x(broll, { choose: "c", draw: "d" })).toHaveLength(1);
  });
  it("with it on, no style picked before the footage was seen is the rule, and no second pace stands beside the kind's", async () => {
    create.mockReset(); create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [] }) }], usage: {} });
    const text = async () => { await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, undefined); return JSON.stringify(create.mock.calls.at(-1)![0]); };
    const off = await text();
    expect(off).toContain("First decide which genre"); expect(off).toContain("- Pace: for a POV");
    vi.stubEnv("STUDIO_CRAFT", "1");
    const on = await text();
    for (const old of ["First decide which genre", "- Pace: for a POV", "The house style above sets the genre", "Pace to the brief: for a POV", "3 to 10 segments", "2 to 4 seconds on screen", "  - End on the brand: a logo"]) { expect(off).toContain(old); expect(on).not.toContain(old); }
    for (const now of ["never after the moment the video should stop on", "a before and its after", "Show it while it is being said"]) { expect(on).toContain(now); expect(off).not.toContain(now); }
    expect(on).toContain("Length and pace: as this kind of video is edited"); expect(on).toContain("Never force a video into one:"); expect(on).toContain("What held across those shapes:");
    const props = (create.mock.calls.at(-1)![0] as { output_config: { format: { schema: { properties: { genre: { enum: string[] } } } } } }).output_config.format.schema.properties;
    expect(props.genre.enum).toContain("none");
    // SOCIA's own ask was told to every customer; an ad nobody asks in had two rules for its ending (2026-12-18).
    expect(off).toContain("comment SOCIA for early access"); expect(on).not.toContain("early access");
    for (const now of ["an ad whose ask nobody says out loud", "read.hide: what the person says must not be seen", "read.quiet: the stretches where nobody speaks"]) { expect(on).toContain(now); expect(off).not.toContain(now); }
  });
  it("with it on, what is heard of each shot is one answer of three, and off stays a yes or no", async () => {
    create.mockReset(); create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: ["normal", "action", "off"].map((sound) => ({ clipId: "a", in: 0, out: 1, sound })) }) }], usage: {} });
    const go = async () => { const { raw } = await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, undefined); const p = create.mock.calls.at(-1)![0] as { output_config: { format: { schema: { properties: { segments: { items: { properties: { sound: object } } } } } } } }; return { raw, sound: p.output_config.format.schema.properties.segments.items.properties.sound }; };
    expect((await go()).sound).toEqual({ type: "boolean" });
    vi.stubEnv("STUDIO_CRAFT", "1");
    const on = await go();
    expect(on.sound).toEqual({ type: "string", enum: ["normal", "action", "off"] });
    expect(on.raw.segments.map((s) => [s.sound, s.volume])).toEqual([[false, undefined], [true, undefined], [false, 0]]);
  });
});

describe("the kind sets the pace", () => {
  const clips = [{ id: "a", position: 0, durationSec: 30, words: null, silences: null, hasSpeech: false, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok" }] as unknown as Parameters<typeof shaped>[1];
  const raw = (read: object, genre = "food_reel") => ({ segments: [{ clipId: "a", in: 0, out: 5 }, { clipId: "a", in: 10, out: 15 }], text: [], genre, read }) as unknown as Parameters<typeof shaped>[0];
  const cut = (read: object, basis: "asked" | "niche", genre?: string) => shaped(raw(read, genre), clips, FIXTURE_ACCT, "x", "calm", { id: "calm", why: "y", basis } as never);
  const day = { ...READ, kind: "day", carrier: "action" };
  it("in place of the style guessed before the footage was seen, and drops a shape that is not that kind's", () => {
    vi.stubEnv("STUDIO_CRAFT", "1");
    const e = cut(day, "niche");
    expect([e.editStyle, e.genre]).toEqual(["energetic", undefined]);
    expect(e.notes.join(" ")).toContain("because of the kind of video it is: a day, a routine or behind the scenes");
    expect(cut({ ...READ, kind: "food", carrier: "action" }, "niche").genre).toBe("food_reel");
  });
  it("never over a style the person asked for, nor with no kind read, nor with the switch off", () => {
    expect([cut(day, "niche").editStyle, cut(day, "niche").genre]).toEqual(["calm", "food_reel"]);
    vi.stubEnv("STUDIO_CRAFT", "1");
    expect(cut(day, "asked").editStyle).toBe("calm");
    expect(cut({}, "niche").editStyle).toBe("calm");
  });
});

describe("every later step", () => {
  it("is told the kind, its own part of the guide, and what ruins it, for every kind", () => {
    for (const kind of KIND_IDS) {
      const read: VideoRead = { kind, carrier: KINDS[kind].carrier, aim: "A.", why: "B" }, k = KINDS[kind];
      expect(graphicsCraft(read)).toContain(k.graphics);
      expect(designCraft(read)).toContain(k.graphics);
      for (const f of k.faults) { expect(graphicsCraft(read)).toContain(f); expect(reviewCraft(read)).toContain(f); }
    }
  });
  it("decides the kind itself, from all of them, where the cut holds none", () => {
    for (const t of [graphicsCraft(null), reviewCraft(undefined)]) for (const id of KIND_IDS) expect(t).toContain(KINDS[id].label);
    expect(designCraft(null)).toBe("");
  });
  it("speaks for both kinds where a video is two", () => {
    const t = reviewCraft({ ...READ, also: "food" });
    expect(t).toContain(KINDS.food.faults[0]); expect(t).toContain(KINDS.skit.faults[0]);
  });
});
