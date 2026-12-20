// Make it again with the craft guide on (regenerateBuild, the model's answer stood in for): what the person types for
// the new version is heard by every step, and what they said not to show stays unseen. Third review, 2026-12-18.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { soundAnswer } from "@/lib/editingCraft/read";
import type { AccountContext, EdlVariant } from "./analysis";
import { technicalFindings } from "./finishedReview";
import { hidesOf } from "./oneClip";
import { edlDurationSec } from "./edl";
import type { Edl, TranscriptWord } from "./types";

let answer: object = {}, variant: EdlVariant | undefined;
vi.mock("./analysis", async (real) => ({ ...(await real<typeof import("./analysis")>()), opportunityEdl: async (_o: unknown, _c: unknown, _a: unknown, v?: EdlVariant) => { variant = v; return { raw: soundAnswer(structuredClone(answer) as { segments: object[] }), model: "TEST" }; } }));
const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const say = (line: string, at: number): TranscriptWord[] => line.split(" ").map((text, i) => ({ text, startMs: Math.round((at + i * 0.31) * 1000), endMs: Math.round((at + i * 0.31 + 0.27) * 1000), confidence: 1 }));
const words = [...say("We make the sauce here every single morning before anyone is up.", 0.2), ...say("And then it goes straight over the noodles for you.", 10)];
const clip = {
  id: "clip-a", project_id: "proj-1", user_id: OWNER, position: 0, name: "a", duration_s: 14, frames: [], status: "ready", source_path: `${OWNER}/proj-1/clip-a/source.mp4`, purged_at: null, facts: null, created_at: "2026-12-01", transcript: { text: "", words },
  card: { subject: "noodles", action: "pouring", setting: "kitchen", people: "one", moments: [{ start: 4, end: 10, label: "pouring the sauce by the notebook", strength: "strong" }], speech: { present: true, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: true, model: "x", createdAt: "x" },
};
let row: Record<string, unknown>, more: object[] = [];
const project = { id: "proj-1", user_id: OWNER, title: "t", status: "ready", yield: null, created_at: "2026-12-01", updated_at: "2026-12-01" };
const db = () => ({
  from(table: string) {
    let upd: Record<string, unknown> | null = null;
    const q: Record<string, unknown> = {};
    for (const op of ["select", "eq", "in", "order", "limit", "is", "or", "gte", "lte", "not", "neq", "maybeSingle", "single"]) q[op] = () => q;
    q.update = (v: Record<string, unknown>) => { upd = v; return q; };
    q.then = (res: (v: unknown) => unknown) => {
      if (upd && table === "studio_builds") row = { ...row, ...upd };
      return Promise.resolve({ data: table === "studio_builds" ? [row] : table === "studio_clips" ? [clip, ...more] : table === "studio_projects" ? [project] : [], error: null }).then(res);
    };
    return q;
  },
  storage: { from: () => ({ list: async () => ({ data: [], error: null }), createSignedUrls: async (p: string[]) => ({ data: p.map((x) => ({ path: x, signedUrl: `https://signed/${x}` })), error: null }) }) },
});
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db() }));
const { regenerateBuild, saveBuildEdl } = await import("./server");

const read = (x: object = {}) => ({ kind: "food", also: "", carrier: "action", aim: "TEST", why: "TEST", hide: [], quiet: [], ...x });
const raw = (r: object) => ({ read: r, targetSec: { min: 10, max: 20 }, segments: [{ clipId: "clip-a", in: 0.1, out: 13.2, role: "opener", note: "" }], text: [], enhance: [], notes: [], caption: "", emphasis: [] });
const again = async (ask?: string) => { await regenerateBuild(db() as never, { ownerId: OWNER, wsId: null, buildId: "b-1", directive: "asked" as never, acct: { ownerId: OWNER, niche: null, brandName: null } as unknown as AccountContext, ...(ask ? { ask } : {}) }); return row.edl as Edl; };
beforeEach(async () => {
  vi.stubEnv("STUDIO_CRAFT", "1"); more = []; variant = undefined; answer = raw(read());
  const { validateEdl } = await import("./edl"), { toClipForEdl } = await import("./server");
  row = { id: "b-1", project_id: "proj-1", user_id: OWNER, workspace_id: null, opportunity_idx: -2, regenerations: 0, edl: { ...validateEdl(raw(read()) as never, [toClipForEdl(clip as never)]).edl, brief: { prompt: "Make a Reel. Don't show the notebook.", reference: null, referenceName: null } }, edl_history: [], guide: {}, caption: null, render_path: null, created_at: "2026-12-15", updated_at: "2026-12-15" };
});
afterEach(() => vi.unstubAllEnvs());

describe("made again", () => {
  it("a silent pour stays, and goes when they type that every pause should", async () => {
    const whole = edlDurationSec(await again("more energy"));
    expect(whole).toBeGreaterThan(12);
    answer = raw(read({ pauses: "out" }));
    expect(edlDurationSec(await again("get rid of every silence"))).toBeLessThan(whole - 4);
    answer = raw(read());
    for (const ask of ["don't cut out every pause", "I hate jump cuts"]) expect([ask, edlDurationSec(await again(ask))]).toEqual([ask, whole]);
  });
  it("what the brief said not to show stays covered in the main picture, until they ask to see it", async () => {
    const covered = (e: Edl) => (e.covers ?? []).some((c) => c.start <= 4 && c.end >= 10);
    const first = await again("make it faster");
    expect([hidesOf(first), covered(first), variant?.hides]).toEqual([["notebook"], true, ["notebook"]]);
    answer = raw(read({ show: ["notebook"] }));
    const seen = await again("show the notebook again");
    expect([hidesOf(seen), seen.covers]).toEqual([[], undefined]);
    // The brief still says it; the model reading it again does not bring it back.
    answer = raw(read({ hide: ["notebook"] }));
    const later = await again("faster");
    expect([hidesOf(later), later.covers, variant?.hides]).toEqual([[], undefined, []]);
  });
  it("something only the model had read as hidden, and they asked to see, stays seen when the brief is read again", async () => {
    answer = raw(read({ hide: ["sauce"] }));
    row = { ...row, edl: { ...(row.edl as Edl), brief: { prompt: "Make a Reel. Keep our recipe private.", reference: null, referenceName: null }, hides: ["sauce"] } };
    const covered = (e: Edl) => (e.covers ?? []).length > 0;
    expect(covered(await again("slower"))).toBe(true);
    answer = raw(read({ show: ["sauce"] }));
    expect(hidesOf(await again("people can see the sauce now"))).toEqual([]);
    answer = raw(read({ hide: ["sauce"] }));
    const later = await again("faster");
    expect([hidesOf(later), covered(later)]).toEqual([[], false]);
    expect(hidesOf(await again("hide the sauce"))).toEqual(["sauce"]);
  });
  it("SOCIA's own repair covers what is hidden now, never what the first request said and they took back", async () => {
    const clips = [{ id: "clip-a", position: 0, durationSec: 14, words, card: clip.card as never }];
    const shown = (e: Edl) => technicalFindings(e, clips).some((f) => f.id.startsWith("footage-shown"));
    const bare = (e: Edl): Edl => { const { covers: _c, ...rest } = e; void _c; return rest; };
    expect(shown(bare(await again("faster")))).toBe(true);
    answer = raw(read({ show: ["notebook"] }));
    expect(shown(await again("show the notebook again"))).toBe(false);
  });
  it("what they asked to see is hidden again when they say so, by name or not", async () => {
    answer = raw(read({ show: ["notebook"] }));
    expect(hidesOf(await again("show the notebook again"))).toEqual([]);
    answer = raw(read({ hide: ["again notebook"] }));
    const e = await again("no, hide it again");
    expect([hidesOf(e), (e.covers ?? []).length > 0]).toEqual([["notebook"], true]);
  });
  it("a shot chosen to play silent and the line right after it in the same take each keep their own sound", async () => {
    const heard = async (a: string, b: string) => { answer = { ...raw(read()), segments: [{ clipId: "clip-a", in: 0.1, out: 4, role: "opener", note: "", sound: a }, { clipId: "clip-a", in: 4.2, out: 13.2, role: "close", note: "", sound: b }] }; return (await again("faster")).segments.map((x) => [x.in < 4 ? "first" : "second", x.volume === 0]); };
    const first = await heard("off", "normal"), second = await heard("normal", "off");
    for (const [who, silent] of first) expect([who, silent]).toEqual([who, who === "first"]);
    for (const [who, silent] of second) expect([who, silent]).toEqual([who, who === "second"]);
    expect([new Set(first.map((x) => x[0])).size, new Set(second.map((x) => x[0])).size]).toEqual([2, 2]);
  });
  it("a shot ends with its sentence, not on the first word of the next one", async () => {
    answer = { ...raw(read()), segments: [{ clipId: "clip-a", in: 0.1, out: 4, role: "opener", note: "" }, { clipId: "clip-a", in: 9.2, out: 13.2, role: "close", note: "" }] };
    const last = words.filter((w) => w.endMs < 5000).at(-1)!;
    expect((await again("faster")).segments[0].out).toBeLessThan(last.endMs / 1000 + 0.6);
  });
  it("what the model reads in other words is covered too", async () => {
    answer = raw(read({ hide: ["sauce"] }));
    expect(hidesOf(await again("keep the recipe secret"))).toEqual(["notebook", "sauce"]);
  });
  it("a theme's footage over the talking is left out when this request hides it, through the make screen's save", async () => {
    const broll = [{ id: "b1", clipId: "clip-a", in: 4.5, out: 7.5, at: 2.5 }, { id: "b2", clipId: "clip-a", in: 10.5, out: 12.5, at: 8 }];
    const save = async (x: object) => { await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...(row.edl as Edl), broll } as Edl, undefined, "make", undefined, x); return row.edl as Edl; };
    row = { ...row, edl: { ...(row.edl as Edl), brief: { ...(row.edl as Edl).brief!, prompt: "Make a Reel." } } };
    expect((await save({ asked: "Make a Reel." })).broll).toHaveLength(2);
    const e = await save({ asked: "Make a Reel. Don't show the notebook.", unseen: { hide: ["notebook"], show: [] } });
    expect([hidesOf(e), (e.covers ?? []).length > 0, e.broll!.map((b) => b.in)]).toEqual([["notebook"], true, [10.5]]);
  });
  it("a voice that ran on over a shot is heard whole, and alone, after Autopilot moves the shots", async () => {
    more = [{ ...clip, id: "clip-b", position: 1, name: "b", transcript: null, card: { ...clip.card, speech: { present: false, summary: "", hookLine: null } } }];
    const seg = (id: string, clipId: string, a: number, b: number, x: object = {}) => ({ id, clipId, in: a, out: b, role: "body" as const, note: "", ...x });
    const lead = seg("s1", "clip-a", 0.1, 2.02, { voiceTail: 2 }), quiet = seg("s2", "clip-b", 2, 6), other = seg("s3", "clip-a", 9.9, 13.2);
    const line = words.filter((w) => w.startMs < 5000);
    for (const segments of [[quiet, other, lead], [lead, other, quiet]]) {
      row = { ...row, edl: { ...(row.edl as Edl), segments: [lead, quiet, other] } };
      await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...(row.edl as Edl), segments } as Edl, undefined, undefined, undefined, { moved: true });
      const cut = (row.edl as Edl).segments, shot = cut.find((s) => s.clipId === "clip-a" && s.in < 5)!;
      expect([cut.length, shot.voiceTail, line.every((w) => (w.startMs + w.endMs) / 2000 <= shot.out)]).toEqual([3, undefined, true]);
    }
  });
  it("Autopilot's own last step keeps the voice, the notes and the closing ask right in the new order", async () => {
    const { finishCut } = await import("@/lib/autopilot/create");
    more = [{ ...clip, id: "clip-b", position: 1, name: "b", transcript: null, card: { ...clip.card, speech: { present: false, summary: "", hookLine: null } } }];
    const seg = (id: string, clipId: string, a: number, b: number, x: object = {}) => ({ id, clipId, in: a, out: b, role: "body" as const, note: "", ...x });
    const finish = async (segments: object[], beats: [string, number, number, string?][]) => {
      const total = edlDurationSec({ segments } as Edl);
      row = { ...row, edl: { ...(row.edl as Edl), segments, text: [{ id: "t1", at: total - 2.5, end: total - 0.2, text: "Book a table", role: "cta" }], notes: ["SOCIA checked the cut before showing it: Clip 1 finishes its sentence over the next shot."] } };
      const svc = { ...db(), from: (t: string) => { const q = db().from(t); q.maybeSingle = async () => ({ data: t === "studio_builds" ? row : null, error: null }); return q; } };
      await finishCut(svc as never, OWNER, null, "b-1", beats.map(([clipId, start, end, role = "step"]) => ({ role, clipId, start, end, label: "x" })) as never, [{ id: "clip-a", fingerprint: "fa" }, { id: "clip-b", fingerprint: "fb" }], new Map([["A", { fingerprint: "fa" }], ["B", { fingerprint: "fb" }]]) as never, false, "process" as never);
      return row.edl as Edl;
    };
    const e = await finish([seg("s1", "clip-a", 0.1, 2.02, { voiceTail: 2 }), seg("s2", "clip-b", 2, 6), seg("s3", "clip-a", 9.9, 13.2)], [["B", 2, 6], ["A", 9, 14], ["A", 0, 3]]);
    const last = e.segments.at(-1)!, ask = e.text.find((t) => t.role === "cta")!;
    expect([e.segments.map((s) => s.clipId), last.voiceTail, last.out >= words.filter((w) => w.startMs < 5000).at(-1)!.endMs / 1000 - 0.15]).toEqual([["clip-b", "clip-a", "clip-a"], undefined, true]);
    expect(e.notes.filter((n) => n.includes("over the next shot"))).toEqual([]);
    expect(edlDurationSec(e) - ask.end).toBeLessThan(0.6);
    // A process video opens on a short look at the result, a copy of its last shot: it carries no voice of its own, no note says
    // one runs on, and the ask still comes up to the end.
    const teased = await finish([seg("s1", "clip-a", 0.1, 2.02, { voiceTail: 2 }), seg("s2", "clip-b", 2, 6)], [["B", 2, 6], ["A", 0, 5, "payoff"]]);
    expect(teased.segments.map((s) => [s.clipId, s.voiceTail])).toEqual([["clip-a", undefined], ["clip-b", undefined], ["clip-a", undefined]]);
    expect(teased.notes.filter((n) => n.includes("over the next shot"))).toEqual([]);
    // What the opening is stays written on it, so no later edit takes the moment itself for a repeat.
    expect(teased.segments.map((s) => s.tease)).toEqual([true, undefined, undefined]);
    expect(edlDurationSec(teased) - teased.text.find((t) => t.role === "cta")!.end).toBeLessThan(0.6);
    // Two parts of one take that now sit side by side play through as one shot.
    const joined = await finish([seg("s1", "clip-a", 0.1, 4.4), seg("s2", "clip-b", 2, 6), seg("s3", "clip-a", 5.4, 9)], [["B", 2, 6], ["A", 0, 4.5], ["A", 5, 9]]);
    expect(joined.segments.map((s) => s.clipId)).toEqual(["clip-b", "clip-a"]);
  });
  it("footage over the talking follows its words when Autopilot moves the shots of SOCIA's own cut", async () => {
    more = [{ ...clip, id: "clip-b", position: 1, name: "b", transcript: null, card: { ...clip.card, speech: { present: false, summary: "", hookLine: null } } }];
    const seg = (id: string, clipId: string, a: number, b: number) => ({ id, clipId, in: a, out: b, role: "body" as const, note: "" });
    const made = { ...(row.edl as Edl), segments: [seg("s1", "clip-a", 0.1, 4.3), seg("s2", "clip-a", 9.9, 13.2)], broll: [{ id: "b1", clipId: "clip-b", in: 1, out: 3, at: 1.4, said: "every single morning" }] } as Edl;
    // The plan's order: a silent shot first, so every word comes three seconds later.
    const ordered = { ...made, segments: [seg("s0", "clip-b", 6, 9), ...made.segments] };
    const at = async (x?: object) => { row = { ...row, edl: made }; await saveBuildEdl(db() as never, OWNER, null, "b-1", ordered, undefined, undefined, undefined, x); return (row.edl as Edl).broll?.[0]?.at ?? null; };
    const said = 3 + words.find((w) => w.text === "every")!.startMs / 1000 - 0.1;
    expect(Math.abs((await at({ moved: true }))! - said)).toBeLessThan(0.3);
    // A person's own move leaves footage at its time, as before.
    expect(await at()).toBe(1.4);
  });
});
