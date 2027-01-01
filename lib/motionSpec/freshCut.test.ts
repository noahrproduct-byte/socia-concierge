// A video fresh from Make gets its designs the first time it opens in the editor (build 0f98c75c, 2026-12-15: the make
// screen's own save counted as a change, so no video made there was ever designed). The real save and player data over
// an in-memory row; no model is called.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateEdl } from "@/lib/studioClips/edl";
import type { Edl } from "@/lib/studioClips/types";
import { hidesOf, withHides } from "@/lib/studioClips/oneClip";
import { designsSeen } from "./carry";
import { afterChange, CutChanged, isMakeSave, motionDue, runAfterSave, runOf, savedBy, type SavedBy } from "./run";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const clip = { id: "clip-a", project_id: "proj-1", user_id: OWNER, position: 0, name: "a", duration_s: 8, frames: [], status: "ready", source_path: `${OWNER}/proj-1/clip-a/source.mp4`, purged_at: null, card: null, transcript: null, facts: null, created_at: "2026-12-01" };
let row: Record<string, unknown>;
let talking: Record<string, unknown> | null = null, more: Record<string, unknown>[] = [];

function db() {
  return {
    from(table: string) {
      let upd: Record<string, unknown> | null = null;
      const q: Record<string, unknown> = {};
      for (const op of ["select", "eq", "in", "order", "limit", "is", "maybeSingle", "single"]) q[op] = () => q;
      q.update = (v: Record<string, unknown>) => { upd = v; return q; };
      q.then = (res: (v: unknown) => unknown) => {
        if (upd && table === "studio_builds") row = { ...row, ...upd };
        return Promise.resolve({ data: table === "studio_builds" ? [row] : table === "studio_clips" ? [talking ?? clip, ...more] : [], error: null }).then(res);
      };
      return q;
    },
    storage: { from: () => ({ list: async () => ({ data: [], error: null }), createSignedUrls: async (p: string[]) => ({ data: p.map((x) => ({ path: x, signedUrl: `https://signed/${x}` })), error: null }) }) },
  };
}
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db() }));
const { buildPlayerData, saveBuildEdl, markMotionRun, markQc, settleReview, writeMotionScenes } = await import("@/lib/studioClips/server");

const made = () => validateEdl({ segments: [{ clipId: "clip-a", in: 0, out: 4 }] }, [{ id: "clip-a", position: 0, durationSec: 8, words: null, silences: null }] as never).edl;
const stored = (extra: Record<string, unknown> = {}) => { row = { id: "b-1", project_id: "proj-1", user_id: OWNER, workspace_id: null, opportunity_idx: 1000, edl: made(), edl_history: [], guide: {}, caption: null, render_path: null, created_at: "2026-12-15", updated_at: "2026-12-15", ...extra }; };
const open = async () => (await buildPlayerData(db() as never, OWNER, null, "b-1", true))!;
const save = async (by?: SavedBy, change: Partial<Edl> = {}) => { const d = await open(); await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...d.build.edl!, ...change }, undefined, by); };

beforeEach(() => { vi.stubEnv("STUDIO_RENDERED_REVIEW", "1"); vi.stubEnv("STUDIO_MOTION_SPEC", "1"); stored(); });
afterEach(() => vi.unstubAllEnvs());

describe("the designs on a video fresh from Make", () => {
  it("SOCIA's own save after making it leaves the design due", async () => {
    await save("make");
    const d = await open();
    expect(d.build.historyLength).toBe(1);
    expect(d.motionDesign).toBe(true);
  });
  it("made again before it was opened, and SOCIA's own colour step in the editor: still due", async () => {
    await save("make"); await save("make"); await save("socia");
    expect((await open()).motionDesign).toBe(true);
  });
  it("any save of the person's ends it, for good", async () => {
    await save("make"); await save(undefined, { caption: "Mine" });
    expect((await open()).motionDesign).toBeUndefined();
    await save("socia"); await save("make");
    expect((await open()).motionDesign).toBeUndefined();
  });
  it("music or a voiceover the person changes ends it too; Make's own and SOCIA's keep it due (sentinel)", async () => {
    await save("make");
    const kept = row.edl as Edl;
    expect(runOf(afterChange(kept, "make"))?.state).toBe("fresh");
    expect(runOf(afterChange(kept, "socia"))?.state).toBe("fresh");
    row = { ...row, edl: { ...afterChange(kept, undefined), soundtrack: { trackId: "t", name: "Song", path: "p", musicVolume: 1, originalVolume: 1 } } };
    expect((await open()).motionDesign).toBeUndefined();
    const done = { ...kept, motionRun: { state: "done", at: "x" } } as Edl;
    expect(afterChange(done, undefined)).toBe(done);
  });
  it("every route that writes those says whose change it is", () => {
    const src = (f: string) => readFileSync(f, "utf8");
    expect(src("app/api/studio/builds/[id]/music/[trackId]/route.ts").match(/afterChange\(row\.edl/g)).toHaveLength(2);
    expect(src("app/api/studio/builds/[id]/voiceover/route.ts").match(/afterChange\(row\.edl/g)).toHaveLength(2);
    expect(src("lib/voiceover/server.ts")).toContain("afterChange(fresh, args.by)");
  });
  it("a video made before this (one save in its history, nothing recorded) never starts, whoever saves it now", async () => {
    stored({ edl_history: [made()] });
    expect((await open()).motionDesign).toBeUndefined();
    await save("socia"); await save("make");
    expect((await open()).motionDesign).toBeUndefined();
  });
  it("once: started, finished or failed, no later save makes it due again", async () => {
    await save("make");
    await markMotionRun(db() as never, OWNER, null, "b-1", { state: "done", at: "2026-12-15T10:00:00Z" });
    await save("make");
    expect((await open()).motionDesign).toBeUndefined();
    expect(runOf(row.edl as Edl)?.state).toBe("done");
  });
  it("not on a video the automatic check has seen, nor on the person's own cut", async () => {
    stored({ edl: { ...made(), qc: { v: 1, at: "x", looked: { frames: 1, sound: false }, safe: [], held: [] } } });
    await save("make");
    expect((await open()).motionDesign).toBeUndefined();
    stored({ opportunity_idx: -1 });
    await save("make");
    expect(runOf(row.edl as Edl)).toBeUndefined();
    expect((await open()).motionDesign).toBeUndefined();
  });
  it("with the designs off nothing is recorded, so turning them on later starts nothing", async () => {
    vi.stubEnv("STUDIO_MOTION_SPEC", "");
    await save("make");
    expect(runOf(row.edl as Edl)).toBeUndefined();
    vi.stubEnv("STUDIO_MOTION_SPEC", "1");
    expect((await open()).motionDesign).toBeUndefined();
  });
  it("a record in the cut the browser sends is never taken", async () => {
    stored({ edl_history: [made()] });
    await save(undefined, { motionRun: { state: "fresh", at: "x" } } as never);
    expect(runOf(row.edl as Edl)).toBeUndefined();
  });
});

describe("SOCIA's corrections after watching the video it made", () => {
  const correct = async (change: Partial<Edl> = { caption: "Corrected" }) => saveBuildEdl(db() as never, OWNER, null, "b-1", { ...(await open()).build.edl!, ...change }, undefined, "make", "mine");
  beforeEach(() => { vi.stubEnv("STUDIO_MAKE_REVIEW", "1"); });
  it("are saved over its own cut, again and again, and the designs stay due", async () => {
    await save("make"); await correct(); await correct({ caption: "Twice" });
    expect((row.edl as Edl).caption).toBe("Twice");
    expect((await open()).motionDesign).toBe(true);
  });
  it("never go over what somebody changed meanwhile: the cut, its music or its voice", async () => {
    await save("make"); await save(undefined, { caption: "Typed by hand" });
    await expect(correct()).rejects.toBeInstanceOf(CutChanged);
    expect((row.edl as Edl).caption).toBe("Typed by hand");
    stored(); await save("make");
    row = { ...row, edl: { ...afterChange(row.edl as Edl, undefined), soundtrack: { trackId: "t", name: "Song", path: "p", musicVolume: 1, originalVolume: 1 } } };
    await expect(correct()).rejects.toBeInstanceOf(CutChanged);
    stored(); await save("make"); await save("socia");
    await expect(correct()).rejects.toBeInstanceOf(CutChanged);
  });
  it("making the video again is the person's own ask, and always saves", async () => {
    await save("make"); await save(undefined, { caption: "Mine" }); await save("make", { caption: "Again" });
    expect((row.edl as Edl).caption).toBe("Again");
    await correct();
    expect((row.edl as Edl).caption).toBe("Corrected");
  });
  it("the mark is the server's: never taken from the browser, and not written with the check off", async () => {
    await save(undefined, { makeSaved: true } as never);
    expect(isMakeSave(row.edl as Edl)).toBe(false);
    vi.stubEnv("STUDIO_MAKE_REVIEW", ""); await save("make");
    expect(isMakeSave(row.edl as Edl)).toBe(false);
  });
  it("the make screen says so on its corrections alone", () => {
    const src = readFileSync("components/studio/QuickEdit.tsx", "utf8");
    expect(src.match(/over: "mine"/g)).toHaveLength(1);
    expect(src).toContain('JSON.stringify({ edl: e, by: "make", over: "mine", seen: designsSeen(last) })');
  });
});

describe("designs made inside Make (STUDIO_CRAFT)", () => {
  const design = (id: string, atSec = 1, reviewed = true) => ({ id, kind: "line", text: id, atSec, dur: 2, motion: { v: 1, why: id, ...(reviewed ? { reviewed: true } : {}) } });
  const at = (state: string, scenes: object[] = [], extra: object = {}) => ({ ...made(), scenes, motionRun: { state, at: "x", ...extra } });
  const again = async (opts: { none?: boolean; over?: "mine"; change?: Partial<Edl>; asked?: string; unseen?: { hide: string[]; show: string[] } } = {}) => saveBuildEdl(db() as never, OWNER, null, "b-1", { ...made(), ...opts.change }, undefined, "make", opts.over, { noDesigns: opts.none, asked: opts.asked, unseen: opts.unseen });
  const shown = () => ((row.edl as Edl).scenes ?? []).filter((s) => s.motion).map((s) => s.text);
  beforeEach(() => { vi.stubEnv("STUDIO_CRAFT", "1"); vi.stubEnv("STUDIO_MAKE_REVIEW", "1"); });

  it("None is recorded with the cut, and SOCIA's correction, a colour step or opening the editor never undoes it", async () => {
    await again({ none: true });
    expect(runOf(row.edl as Edl)?.state).toBe("skipped");
    await again({ over: "mine" });
    expect(runOf(row.edl as Edl)?.state).toBe("skipped");
    await save("socia");
    expect((await open()).motionDesign).toBeUndefined();
    expect(motionDue(row.edl as Edl)).toBeNull();
  });
  it("None, then made again with SOCIA deciding: designed, as it never was", async () => {
    await again({ none: true }); await again();
    expect((await open()).motionDesign).toBe(true);
  });
  it("a paid design comes back with the same footage, also after a version with None", async () => {
    stored({ edl: at("done", [design("paid")]) });
    await again();
    expect(shown()).toEqual(["paid"]);
    await again({ none: true });
    expect(shown()).toEqual([]);
    await again({ none: true }); await again();
    expect(shown()).toEqual(["paid"]);
    expect(runOf(row.edl as Edl)?.state).toBe("done");
  });
  it("and does so whether or not SOCIA checks finished videos", async () => {
    vi.stubEnv("STUDIO_MAKE_REVIEW", "");
    stored({ edl: at("done", [design("paid")]) });
    await again();
    expect(shown()).toEqual(["paid"]);
  });
  it("one its review took off, or the person deleted, never comes back", async () => {
    stored({ edl: at("done"), edl_history: [made(), at("designed", [design("rejected", 1, false)])] });
    await again();
    expect(shown()).toEqual([]);
  });
  it("one whose review never ran comes back and is still due it", async () => {
    stored({ edl: at("designed", [design("paid", 1, false)]) });
    await again();
    expect(shown()).toEqual(["paid"]);
    expect(motionDue(row.edl as Edl)).toBe("review");
  });
  it("one with no place in the new cut is counted, and a frame of another shape takes none", async () => {
    stored({ edl: at("done", [design("paid")]) });
    await again({ change: { width: 1920, height: 1080 } });
    expect(shown()).toEqual([]);
    expect(runOf(row.edl as Edl)).toMatchObject({ state: "done", lost: 1 });
  });
  it("a design the browser sends is never taken for a stored one", async () => {
    await again({ change: { scenes: [design("forged")] as never } });
    expect(shown()).toEqual([]);
  });
  it("is not offered where the editor's own switch for designs is off", async () => {
    expect((await open()).designFirst).toBe(true);
    vi.stubEnv("STUDIO_RENDERED_REVIEW", "");
    expect((await open()).designFirst).toBeUndefined();
  });
  // What the independent review of 2026-12-18 found, each as it happened.
  const write = (madeOn: Edl, designs: object[], state: "designed" | "done" = "designed", more: object = {}) => writeMotionScenes(db() as never, OWNER, null, "b-1", madeOn, designs as never, { state, at: "y" }, {}, { clips: [{ id: "clip-a", words: null, durationSec: 8 }], ...(state === "designed" ? { made: designs as never } : {}), ...more });
  it("None, checked, then made again with SOCIA deciding: the earlier check does not stop the design", async () => {
    await again({ none: true });
    await markQc(db() as never, OWNER, null, "b-1", { v: 1, at: "x", looked: { frames: 1, sound: false }, safe: [], held: [] } as never);
    await again();
    expect((await open()).motionDesign).toBe(true);
  });
  it("a design finished after None was chosen is put aside, not shown, and comes back when graphics do", async () => {
    await again();
    const madeOn = row.edl as Edl;
    await markMotionRun(db() as never, OWNER, null, "b-1", { state: "running", at: new Date().toISOString() });
    await again({ none: true });
    expect(await write(madeOn, [design("late", 1, false)])).toBeNull();
    expect([shown(), runOf(row.edl as Edl)?.state, (await open()).motionDesign]).toEqual([[], "skipped", undefined]);
    await again();
    expect([shown(), motionDue(row.edl as Edl)]).toEqual([["late"], "review"]);
  });
  it("made again while its design is being made: the design goes on the new cut where it fits, and waits where it doesn't", async () => {
    const line = [{ id: "t1", role: "opening", text: "New line", at: 0, end: 1 }] as never;
    for (const fits of [true, false]) {
      stored(); await again();
      const madeOn = row.edl as Edl;
      await markMotionRun(db() as never, OWNER, null, "b-1", { state: "running", at: new Date().toISOString() });
      await again({ change: { text: line, ...(fits ? {} : { width: 1920, height: 1080 }) } });
      expect((await open()).motionDesign).toBe(true); // it waits for the one under way
      const out = await write(madeOn, [design("late", 1, false)]);
      expect([Boolean(out), shown(), motionDue(row.edl as Edl)]).toEqual(fits ? [true, ["late"], "review"] : [false, [], null]);
      if (!fits) { expect(runOf(row.edl as Edl)).toMatchObject({ state: "done", lost: 1 }); await again(); expect(shown()).toEqual(["late"]); }
    }
  });
  it("never goes over a cut the person changed while it was being made", async () => {
    await again();
    const madeOn = row.edl as Edl;
    await markMotionRun(db() as never, OWNER, null, "b-1", { state: "running", at: new Date().toISOString() });
    await save(undefined, { segments: [{ ...madeOn.segments[0], out: 3.5 }] });
    expect(await write(madeOn, [design("late", 1, false)])).toBeNull();
    expect(shown()).toEqual([]);
  });
  it("a review that ends after None was chosen still counts: what it removed is gone, the rest is not reviewed again", async () => {
    stored({ edl: at("designed", [design("good", 0.5, false), design("bad", 2.2, false)].map((d, i) => ({ ...d, dur: 1 + i * 0.1 }))) });
    const madeOn = row.edl as Edl, was = madeOn.scenes!;
    await again({ none: true });
    await write(madeOn, [], "done", { was, now: [{ ...was[0], motion: { ...was[0].motion!, reviewed: true } }, null] });
    await again();
    expect([shown(), motionDue(row.edl as Edl)]).toEqual([["good"], null]);
  });
  it("comes back when the frame's shape does, and the remake that lost it says so", async () => {
    stored({ edl: at("done", [design("paid")]) });
    await again({ change: { width: 1080, height: 1080 } });
    expect([shown(), runOf(row.edl as Edl)?.lost]).toEqual([[], 1]);
    await again();
    expect([shown(), runOf(row.edl as Edl)?.lost]).toEqual([["paid"], undefined]);
  });
  it("one SOCIA's correction took off comes back if the correction is taken back, and not with a remake", async () => {
    for (const undone of [true, false]) {
      stored(); await again();
      const was = { ...(row.edl as Edl), scenes: [design("paid")] as never, motionRun: { state: "done", at: "x" } } as Edl;
      row = { ...row, edl: was };
      const { scenes: _s, ...bare } = was; void _s;
      await again({ over: "mine", change: { ...bare, scenes: [] } });
      expect(shown()).toEqual([]);
      if (undone) await again({ over: "mine", change: was }); else await again();
      expect(shown()).toEqual(undone ? ["paid"] : []);
      if (undone) { await again(); expect(shown()).toEqual(["paid"]); }
    }
  });
  it("a failed design is remembered through None, and never started again", async () => {
    await again();
    await markMotionRun(db() as never, OWNER, null, "b-1", { state: "done", at: "x", failed: true });
    await again({ none: true }); await again();
    expect(runOf(row.edl as Edl)).toMatchObject({ state: "done", failed: true });
    expect((await open()).motionDesign).toBeUndefined();
  });
  it("footage the person says not to show when making it again is kept off the talking", async () => {
    const say = "good morning this is our little shop and we make the dough here every single day for you".split(" ").map((text, i) => ({ text, startMs: i * 400, endMs: i * 400 + 350, confidence: 1 }));
    const dough = { ...clip, id: "clip-b", position: 1, name: "b", card: { subject: "dough", action: "kneading", setting: "kitchen", people: "one", moments: [{ start: 0, end: 8, label: "kneading the dough", strength: "strong" }], speech: { present: false, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: true, model: "x", createdAt: "x" } };
    talking = { ...clip, transcript: { text: say.map((w) => w.text).join(" "), words: say } }; more = [dough];
    const edl = { ...made(), segments: [{ id: "s1", clipId: "clip-a", in: 0, out: 7.5, role: "opener", note: "" }], broll: [{ clipId: "clip-b", in: 1, out: 3, at: 3.2, said: "we make the dough here" }] } as unknown as Edl;
    const overs = () => ((row.edl as Edl).broll ?? []).map((b) => b.clipId);
    stored({ edl });
    await again({ change: edl });
    expect(overs()).toEqual(["clip-b"]);
    await again({ change: edl, asked: "Make it shorter and don't show the dough." });
    expect(overs()).toEqual([]);
    talking = null; more = [];
  });
  // The second independent review of 2026-12-18: each sequence as it went wrong.
  it("a design that landed after a dropped connection is not taken off by SOCIA's next correction", async () => {
    await again();
    const onScreen = structuredClone(row.edl as Edl); // what the make screen carries on with: made before the design landed
    await markMotionRun(db() as never, OWNER, null, "b-1", { state: "running", at: new Date().toISOString() });
    await write(row.edl as Edl, [design("late", 1, false)]);
    expect(shown()).toEqual(["late"]);
    await again({ over: "mine", change: { ...onScreen, caption: "Corrected" } });
    expect([shown(), motionDue(row.edl as Edl)]).toEqual([["late"], "review"]);
    await again();
    expect(shown()).toEqual(["late"]);
  });
  it("a correction that only shortens the footage under a design puts it aside, counts it, and a remake brings it back", async () => {
    stored({ edl: at("done", [design("paid")], { }) }); row = { ...row, edl: { ...(row.edl as Edl), makeSaved: true } };
    const was = row.edl as Edl;
    await again({ over: "mine", change: { ...was, segments: [{ ...was.segments[0], out: 2.5 }] } });
    expect([shown(), runOf(row.edl as Edl)?.lost]).toEqual([[], 1]);
    await again();
    expect([shown(), runOf(row.edl as Edl)?.lost]).toEqual([["paid"], undefined]);
  });
  it("a shot the person trims keeps its design for the next make; one they delete is gone for good", async () => {
    for (const deleted of [false, true]) {
      stored({ edl: at("done", [design("paid")]) });
      const was = row.edl as Edl;
      await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...was, ...(deleted ? { scenes: [] } : { segments: [{ ...was.segments[0], out: 2.5 }] }) });
      expect(shown()).toEqual([]);
      await again();
      expect(shown()).toEqual(deleted ? [] : ["paid"]);
    }
  });
  it("a trim before a design moves the design with its footage, in the person's own save too", async () => {
    stored({ edl: at("done", [design("paid")]) });
    const was = row.edl as Edl;
    await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...was, segments: [{ ...was.segments[0], in: 0.5 }], scenes: [{ ...was.scenes![0], atSec: 0.5 }] });
    expect((row.edl as Edl).scenes!.map((s) => [s.text, s.atSec])).toEqual([["paid", 0.5]]);
  });
  it("made again after a small change by hand, a video that was never designed is", async () => {
    await again(); await save(undefined, { caption: "Mine" });
    expect((await open()).motionDesign).toBeUndefined();
    await again();
    expect((await open()).motionDesign).toBe(true);
  });
  it("a review that fails is over only for the designs it was for", async () => {
    const a = design("a", 0.5, false), b = design("b", 2, false);
    stored({ edl: at("designed", [{ ...a, dur: 1 }], { shelf: [{ from: made(), scenes: [b], due: true }] }) });
    await settleReview(db() as never, OWNER, null, "b-1", (row.edl as Edl).scenes!, "y");
    expect([runOf(row.edl as Edl)?.state, runOf(row.edl as Edl)?.shelf?.[0].due]).toEqual(["done", true]);
    // And one put aside by None while its review ran is not due another.
    stored({ edl: at("designed", [{ ...a, dur: 1 }]) });
    const looked = (row.edl as Edl).scenes!;
    await again({ none: true });
    await settleReview(db() as never, OWNER, null, "b-1", looked, "y");
    await again();
    expect([shown(), motionDue(row.edl as Edl)]).toEqual([["a"], null]);
  });
  it("what the person said not to show is remembered by the next make, until they ask to see it", async () => {
    const asks = async (asked: string) => { await again({ asked }); return hidesOf(row.edl as Edl); };
    stored();
    expect(await asks("Don\u2019t show the dough")).toEqual(["dough"]);
    expect(await asks("faster")).toEqual(["dough"]);
    await save(undefined, { caption: "Mine", hides: [] } as never);
    expect(hidesOf(row.edl as Edl)).toEqual(["dough"]);
    expect(await asks("ok, show the dough again")).toEqual([]);
  });
  // The third independent review of 2026-12-18: each sequence as it went wrong.
  it("what the brief asked to hide and they asked to see since stays seen", async () => {
    const edl = { ...made(), brief: { prompt: "Make it fun. Don't show the dough.", reference: null, referenceName: null } } as unknown as Edl;
    stored({ edl });
    const asks = async (asked?: string) => { await again({ change: edl, ...(asked ? { asked } : {}) }); return hidesOf(row.edl as Edl); };
    expect(await asks()).toEqual(["dough"]);
    expect(await asks("ok, show the dough again")).toEqual([]);
    expect(await asks("faster")).toEqual([]);
    expect(await asks("never show the dough")).toEqual(["dough"]);
  });
  it("what they ask not to see when making it again is covered where it plays, and uncovered when they ask for it back", async () => {
    more = []; talking = { ...clip, card: { subject: "desk", action: "writing", setting: "office", people: "one", moments: [{ start: 1, end: 3, label: "writing in a notebook", strength: "strong" }, { start: 5, end: 7, label: "the window", strength: "strong" }], speech: { present: false, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: true, model: "x", createdAt: "x" } };
    stored();
    const covers = () => ((row.edl as Edl).covers ?? []).map((c) => [c.start, c.end]);
    await again({ asked: "leave out the notebook", unseen: { hide: ["notebook"], show: [] } });
    expect(covers()).toEqual([[1, 3]]);
    await again({ change: row.edl as Edl, asked: "don't cut out the window", unseen: { hide: [], show: [] } });
    expect(covers()).toEqual([[1, 3]]);
    await again({ change: row.edl as Edl, asked: "people can see the notebook now", unseen: { hide: [], show: ["notebook"] } });
    expect(covers()).toEqual([]);
    talking = null;
  });
  // The fourth independent review of 2026-12-18.
  it("what they asked to hide is covered in every version made after it, each made from the screen's first cut", async () => {
    more = []; const moment = (label: string, start: number, end: number) => ({ start, end, label, strength: "strong" });
    talking = { ...clip, card: { subject: "desk", action: "writing", setting: "office", people: "one", moments: [moment("writing in a notebook", 1, 3), moment("dough beside the notebook", 5, 7)], speech: { present: false, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", note: "" } } };
    stored();
    const covers = async (asked: string, hide: string[] = [], show: string[] = []) => { await again({ asked, unseen: { hide, show } }); return ((row.edl as Edl).covers ?? []).map((c) => [c.start, c.end]); };
    for (const asked of ["leave out the notebook", "leave out the notebook", "faster"]) expect([asked, await covers(asked, asked === "faster" ? [] : ["notebook"])]).toEqual([asked, [[1, 3], [5, 7]]]);
    // One thing seen again leaves what else is hidden covered, where both are in the picture.
    expect(await covers("hide the dough", ["dough"])).toEqual([[1, 3], [5, 7]]);
    expect(await covers("show the notebook again", [], ["notebook"])).toEqual([[5, 7]]);
    expect(hidesOf(row.edl as Edl)).toEqual(["dough"]);
    // The text this video was last made from, sent again as it was, never hides what they asked to see since (in the
    // editor); typed again after other words, it is a new ask, and does.
    const first = "Don't show the notebook. Keep it short.";
    stored();
    expect(await covers(first, ["notebook"])).toEqual([[1, 3], [5, 7]]);
    row.edl = withHides(row.edl as Edl, [], ["notebook"]);
    expect(await covers(first, ["notebook"])).toEqual([]);
    expect(await covers("show the notebook again", [], ["notebook"])).toEqual([]);
    expect(await covers(first, ["notebook"])).toEqual([[1, 3], [5, 7]]);
    await covers("hide the dough, show the notebook", ["dough"], ["notebook"]);
    // The model's reading was lost: what they typed is never guessed at, and what was hidden stays hidden.
    await again({ asked: "take out the notebook and slice it" });
    expect(hidesOf(row.edl as Edl)).toEqual(["dough"]);
    talking = null;
  });
  it("a design a screen never had is not taken off by its save, whatever the cut's record said when it opened", async () => {
    const opened: [string, Edl][] = [
      ["no record yet", stored() as never ?? made()],
      ["skipped", at("skipped") as unknown as Edl],
      ["on the shelf", at("done", [], { shelf: [{ from: { segments: made().segments }, scenes: [design("paid")] }] }) as unknown as Edl],
    ];
    for (const [why, tab] of opened) for (const by of [undefined, "socia"] as const) {
      stored({ edl: at("done", [design("paid")]) });
      const seen = designsSeen(tab);
      await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...structuredClone(tab), caption: "Mine" }, undefined, by, undefined, { seen });
      expect([why, by, shown(), (row.edl as Edl).caption]).toEqual([why, by, ["paid"], "Mine"]);
    }
  });
  it("a kind of video sent by the browser is never taken", async () => {
    stored();
    await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...made(), read: { kind: "food", carrier: "action", aim: "", why: "" } } as Edl);
    expect((row.edl as Edl).read).toBeUndefined();
  });
  it("the editor says every design it has shown, and the make screen shows what went wrong with them beside the video", () => {
    const editor = readFileSync("components/studio/ClipBuilder.tsx", "utf8"), make = readFileSync("components/studio/QuickEdit.tsx", "utf8");
    expect(editor).toContain("for (const k of designsSeen(edl)) designsShown.current.add(k);");
    expect(editor).toContain("seen: [...new Set([...designsShown.current, ...designsSeen(body)])]");
    expect(make).toContain("designs: designed ? designWarnings(designed, animated) : []");
    expect(make).toMatch(/result\.designs\.map\(/);
  });
  it("a design that landed while another tab was open survives that tab's save, the person's or SOCIA's", async () => {
    for (const by of [undefined, "socia"] as const) {
      stored(); await again();
      await markMotionRun(db() as never, OWNER, null, "b-1", { state: "running", at: new Date().toISOString() });
      const otherTab = structuredClone(row.edl as Edl);
      await write(row.edl as Edl, [design("paid", 1, false)]);
      await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...otherTab, caption: "Mine" }, undefined, by);
      expect([by, shown(), (row.edl as Edl).caption]).toEqual([by, ["paid"], "Mine"]);
      // Taken off in a tab that has seen it, it is gone: an undo goes back to a cut from before, and says what it has seen.
      await saveBuildEdl(db() as never, OWNER, null, "b-1", otherTab, undefined, undefined, undefined, { seen: designsSeen(row.edl as Edl) });
      expect(shown()).toEqual([]);
      await again();
      expect(shown()).toEqual([]);
    }
  });
  it("a review cut off long ago keeps its start through None and back, so nothing waits for it", async () => {
    const long = new Date(Date.now() - 3600_000).toISOString();
    stored({ edl: { ...at("designed", [design("a", 1, false)]), motionRun: { state: "designed", at: long } } as Edl });
    await again({ none: true }); await again();
    expect(runOf(row.edl as Edl)).toMatchObject({ state: "designed", at: long });
  });
  it("what is put aside stays off the history", async () => {
    stored({ edl: at("done", [design("paid")]) });
    await again({ none: true }); await again({ none: true });
    expect(runOf(row.edl as Edl)?.shelf).toHaveLength(1);
    expect((row.edl_history as Edl[]).some((e) => runOf(e)?.shelf)).toBe(false);
  });
  it("with the switch off, None and stored designs change nothing about a save", async () => {
    vi.stubEnv("STUDIO_CRAFT", "");
    await again({ none: true });
    expect(runOf(row.edl as Edl)?.state).toBe("fresh");
    stored({ edl: at("done", [design("paid")]) });
    await again();
    expect(shown()).toEqual([]);
  });
});

describe("who saved (run.ts)", () => {
  it("anything unnamed is the person's", () => {
    expect([savedBy("make"), savedBy("socia"), savedBy("person"), savedBy(undefined), savedBy({})]).toEqual(["make", "socia", undefined, undefined, undefined]);
    expect(runAfterSave({ state: "running", at: "x" }, undefined, false, "y")).toEqual({ state: "running", at: "x" });
    expect(motionDue({ motionRun: { state: "fresh", at: "x" } } as never)).toBe("design");
  });
  it("only the make screen says \"make\", and the editor names only its own steps", () => {
    const at = (f: string) => readFileSync(new URL(`../../components/studio/${f}`, import.meta.url), "utf8");
    expect(at("QuickEdit.tsx").match(/by: "make"|by=make/g)).toHaveLength(6); // its save, the corrections it makes after watching the video, its music in and out, its voiceover on and off
    expect(at("ClipBuilder.tsx")).not.toContain('by: "make"');
    expect(at("ClipBuilder.tsx")).toContain('...(opts.own === false && !ask ? { by: "socia" } : {})'); // a change the person asked SOCIA for is their change: no design is due on it afterwards
  });
});
