// One line at a time in each place on the cut as it is STORED (sentinel round 2, 2026-12-23): steps after the cut is
// shaped move lines again ("keep everything I say", clips added so every clip is in, the checks), so the guard runs
// last, just before the save, in the three functions that make a cut from a model's answer (server.ts
// lastOneAtATime). The real buildFromBrief and buildOpportunity run here with @/lib/anthropic mocked: no model is
// called. Every record is synthetic ("TEST").
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ create: vi.fn(), stretch: 0 }));
// "Keep everything I say" puts words back and so moves lines after the cut was shaped. Here it also leaves every line
// up `stretch` seconds longer, which is what makes two lines meet again (sentinel's finding, made certain).
vi.mock("./keepWords", async (orig) => {
  const real = await orig<typeof import("./keepWords")>();
  return {
    ...real,
    keepEveryWord: (...a: Parameters<typeof real.keepEveryWord>) => {
      const kept = real.keepEveryWord(...a);
      const edl = kept?.edl ?? a[0];
      return h.stretch ? { ...(kept ?? { note: "TEST every word kept" }), edl: { ...edl, text: edl.text.map((t) => ({ ...t, end: t.end + h.stretch })) } } as NonNullable<typeof kept> : kept;
    },
  };
});
vi.mock("@/lib/anthropic", async (orig) => ({ ...(await orig<Record<string, unknown>>()), anthropic: { messages: { create: (...a: unknown[]) => h.create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => undefined }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("./storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));

import { buildFromBrief, buildOpportunity, type ProjectRow } from "./server";
import { FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";
import type { AccountContext } from "./analysis";
import { captionsDrawn, linePlace } from "./lineClear";
import type { Edl, EdlText } from "./types";

type Row = Record<string, unknown>;
const OWNER = "u-test", WS = "aaaaaaaa-1111-4000-8000-000000000001", T = "2026-11-29T00:00:00.000Z";
const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER, learned: null, playbook: null };
const project: ProjectRow = { id: "p-test", user_id: OWNER, workspace_id: WS, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null, yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T };
const rows: Row[] = FIXTURE_CLIPS.map((c, i) => ({ id: c.id, project_id: project.id, user_id: OWNER, workspace_id: WS, position: c.position, fingerprint: `f${i}`, name: c.name, mime: "video/mp4", bytes: 1, duration_s: c.durationSec, width: 1080, height: 1920, recorded_at: null, source_path: null, frames: [], audio_path: null, facts: null, transcript: c.transcript, card: c.card, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T }));
function savingDb(out: Row[]) {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let written: Row | null = null;
    const data = () => (written ? [{ id: "b-test", created_at: T, edl_history: [], ...written }] : (table === "studio_clips" ? rows : out).filter((r) => filters.every((f) => f(r))));
    const q: Record<string, unknown> = {
      select: () => q, insert: (r: Row) => { written = r; out.push(r); return q; }, upsert: (r: Row) => { written = r; out.push(r); return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; }, lte: (c: string, v: number) => { filters.push((r) => (r[c] as number) <= v); return q; },
      gte: () => q, order: () => q, limit: () => q, in: () => q, is: () => q, not: () => q,
      single: async () => ({ data: data()[0] ?? null, error: null }), maybeSingle: async () => ({ data: data()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ data: data(), error: null }).then(ok, bad),
    };
    return q;
  };
  return { from } as never;
}

const HOOK = "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.";
const LINES = [
  { at: 0, end: 3, text: HOOK, role: "opening" },
  { at: 2, end: 5, text: "Every guest gets a special holiday surprise", role: "middle" },
  { at: 4.5, end: 8, text: "Call today to place your holiday order", role: "middle" },
  { at: 7, end: 10, text: "Open every day from 7am, downtown", role: "middle" },
];
const MODEL_EDL = { targetSec: { min: 8, max: 20 }, segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4.5 }, { clipId: "clip-a", in: 4.6, out: 7.8 }], text: LINES, enhance: [], cta: null, music: null, caption: "TEST caption", notes: [], emphasis: [] };

/** Pairs of lines the stored cut draws in one place at one time, as the renderer places them (lineClear.ts linePlace). */
function together(edl: Edl): string[] {
  const words = Object.fromEntries(FIXTURE_CLIPS.map((c) => [c.id, c.transcript?.words ?? null]));
  const place = linePlace(edl, captionsDrawn(edl, words));
  const out: string[] = [];
  edl.text.forEach((a: EdlText, i: number) => edl.text.slice(i + 1).forEach((b: EdlText) => {
    if (place(a) !== place(b) || Math.min(a.end, b.end) - Math.max(a.at, b.at) <= 0.005) return;
    // The documented exception for two of SOCIA's lines: under a second together (oneAtATime.ts).
    if (!a.byPerson && !b.byPerson && Math.max(a.end, b.end) - Math.min(a.at, b.at) < 1) return;
    out.push(`${a.text.slice(0, 24)} [${a.at}, ${a.end}] with ${b.text.slice(0, 24)} [${b.at}, ${b.end}] at the ${place(a)}`);
  }));
  return out;
}

describe("the cut SOCIA stores has one line at a time in each place", () => {
  beforeEach(() => {
    h.stretch = 0;
    h.create.mockReset();
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
  });
  for (const prompt of [
    "TEST a short video about the holiday gift",
    "TEST a short video about the holiday gift. Keep everything I say.",
  ]) {
    it(`from a brief: ${prompt.includes("Keep") ? "with every word kept (the step that re-timed lines after the last pass)" : "the plain case"}`, async () => {
      const saved: Row[] = [];
      await buildFromBrief(savingDb(saved), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt, reference: null });
      const edl = saved[0].edl as Edl;
      expect(edl.text.length).toBeGreaterThanOrEqual(2);
      expect(together(edl)).toEqual([]);
      for (const t of edl.text) expect(LINES.map((l) => l.text)).toContain(t.text);
    });
  }
  it("a step after the cut is shaped that leaves lines up longer (every word kept): the stored cut still has one at a time", async () => {
    h.stretch = 1.5;
    const saved: Row[] = [];
    await buildFromBrief(savingDb(saved), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: "TEST a short video about the holiday gift. Keep everything I say.", reference: null });
    const edl = saved[0].edl as Edl;
    expect(edl.text.length).toBeGreaterThanOrEqual(2);
    expect(together(edl)).toEqual([]);
    for (const t of edl.text) expect(Math.round((t.end - t.at) * 100), t.text).toBeGreaterThanOrEqual(70);
    // Parted in time, not by place: before the pass ran ahead of the checks, the finished-video repair moved the second
    // line to the middle and the third to the bottom, and three lines were up at once.
    expect(edl.text.map((t) => t.slot ?? null)).toEqual(edl.text.map(() => null));
    expect(edl.notes.join(" ")).not.toMatch(/no longer overlap/);
  });
  it("from a suggested post (buildOpportunity)", async () => {
    const saved: Row[] = [];
    await buildOpportunity(savingDb(saved), { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT });
    const edl = saved[0].edl as Edl;
    expect(edl.text.length).toBeGreaterThanOrEqual(2);
    expect(together(edl)).toEqual([]);
  });
  it("in each of the three functions that make a cut from a model's answer, the pass is after the last step that moves lines and before the save", () => {
    const src = readFileSync(join(process.cwd(), "lib/studioClips/server.ts"), "utf8");
    for (const name of ["regenerateBuild", "buildFromBrief", "buildOpportunity"]) {
      const from = src.indexOf(`export async function ${name}(`);
      // Comment lines are dropped first: a call that has been commented out is not a call (qa round 3).
      const body = src.slice(from, src.indexOf("\nexport ", from + 10)).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
      const pass = body.lastIndexOf("lastOneAtATime(edl, forEdl);"), save = body.indexOf('cutAfter("Saved the cut"');
      expect(pass, name).toBeGreaterThan(-1);
      expect(save, name).toBeGreaterThan(pass);
      // Nothing between the pass and the save changes the cut's lines: only the record of how it was decided.
      const between = body.slice(pass + "lastOneAtATime(edl, forEdl);".length, save);
      expect(/replaceCut\(|Object\.assign\(edl|edl\.text\s*=|keepWords\(|offFaces\(|finishCut\(/.test(between), name).toBe(false);
    }
  });
});
