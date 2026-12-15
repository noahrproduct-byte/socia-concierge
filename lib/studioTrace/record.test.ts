// The step record (lib/studioTrace/record.ts): what it keeps, and that it never changes, slows or fails a video.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], updates: [] as unknown[], error: null as { code?: string; message?: string } | null, configured: true, hang: false, yt: {} as Record<string, { data?: unknown[]; error?: unknown }>, email: "owner@x.test", asked: 0 }));
vi.mock("../supabase/service", () => ({
  serviceConfigured: () => db.configured,
  createServiceClient: () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: { email: db.email } }, error: null }) } },
    from: (t: string) => ({
      // Only the questions of ./youtube.ts select: one table's answer each.
      select: () => { const q: Record<string, unknown> = { limit: async () => { db.asked++; return { data: [], error: null, ...db.yt[t] }; } }; for (const k of ["eq", "contains"]) q[k] = () => q; return q; },
      insert: async (rows: Record<string, unknown>[]) => { if (db.hang) await new Promise(() => {}); if (!db.error) db.rows.push(...rows); return { error: db.error }; },
      update: (v: unknown) => ({ eq: async (_c: string, run: string) => { db.updates.push([v, run]); return { error: null }; } }),
    }),
  }),
}));
const background = vi.hoisted(() => ({ jobs: [] as (() => Promise<unknown>)[] }));
vi.mock("../background", () => ({ scheduleBackground: (_l: string, fn: () => Promise<unknown>) => { background.jobs.push(fn); return true; } }));

type Mod = typeof import("./record");
let m: Mod;
const WHO = { ownerId: "owner", wsId: "ws", projectId: "project" };
const EDL = { version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 4, role: "opener", note: "" }], text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] } as never;
const answer = () => ({ model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "thinking", thinking: "Because the door opens first." }, { type: "text", text: "{\"ok\":true}" }], usage: { input_tokens: 1000, output_tokens: 200, output_tokens_details: { thinking_tokens: 80 } } });
const PARAMS = { model: "claude-opus-5-5", system: [{ type: "text", text: "You cut videos." }], messages: [{ role: "user", content: [{ type: "text", text: "Open at six" }, { type: "image", source: { data: "AAAA" } }] }] };
const settle = async () => { for (const j of background.jobs.splice(0)) await j(); };

beforeEach(async () => {
  Object.assign(db, { rows: [], updates: [], error: null, configured: true, hang: false, yt: {}, email: "owner@x.test", asked: 0 });
  background.jobs = [];
  vi.unstubAllEnvs(); vi.resetModules();
  vi.spyOn(console, "error").mockClear().mockImplementation(() => {});
  m = await import("./record");
});

describe("a Claude call while a video is made", () => {
  it("is kept with its prompt, answer, reasoning, tokens, cost and task, and no picture", async () => {
    await m.runSteps("cut", WHO, async () => { const r = await m.watchCall(PARAMS, async () => answer()); m.nameCall(r, "studio_edl"); return "build"; }, (b) => b);
    await settle();
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ stage: "cut", seq: 1, kind: "ai", name: "studio_edl", user_id: "owner", workspace_id: "ws", project_id: "project", instructions: "You cut videos.", input: "Open at six\n[picture]", output: "{\"ok\":true}", reasoning: "Because the door opens first.", input_tokens: 1000, output_tokens: 200, thinking_tokens: 80, error: null });
    expect(db.rows[0].cost_micros).toBeGreaterThan(0);
    expect(JSON.stringify(db.rows)).not.toContain("AAAA");
    // The steps were kept before the video had an id, and are given it once it is saved.
    expect(db.updates).toEqual([[{ build_id: "build" }, db.rows[0].run_id]]);
  });

  it("asks only for the reasoning summary, and changes nothing else of the request", async () => {
    const sent: unknown[] = [];
    await m.runSteps("cut", WHO, () => m.watchCall(PARAMS, async (p) => { sent.push(p); return answer(); }));
    expect(sent).toEqual([{ ...PARAMS, thinking: { type: "adaptive", display: "summarized" } }]);
    for (const p of [{ ...PARAMS, thinking: { type: "disabled" } }, { ...PARAMS, model: "claude-haiku-4-5" }, { ...PARAMS, model: "claude-opus-4-8" }]) expect(m.withReasoning(p)).toBe(p);
  });

  it("outside a recorded video, or with recording off, is sent untouched and leaves nothing", async () => {
    const seen: unknown[] = [];
    const call = () => m.watchCall(PARAMS, async (p) => { seen.push(p); return answer(); });
    await call();
    vi.stubEnv("STUDIO_STEP_RECORD", "0"); await m.runSteps("cut", WHO, call); vi.unstubAllEnvs();
    db.configured = false; await m.runSteps("cut", WHO, call);
    expect(seen).toHaveLength(3);
    for (const p of seen) expect(p).toBe(PARAMS);
    await settle();
    expect(db.rows).toEqual([]);
  });

  it("that fails is kept with why, and still fails", async () => {
    await expect(m.runSteps("cut", WHO, () => m.watchCall(PARAMS, async () => { throw new Error("529 Overloaded"); }))).rejects.toThrow("529 Overloaded");
    await settle();
    expect(db.rows.map((r) => [r.kind, r.name, r.error])).toEqual([["ai", "Claude call", "529 Overloaded"], ["code", "Stopped", "529 Overloaded"]]);
    expect(db.updates).toEqual([]);
  });

  it("run side by side keep the order they started in", async () => {
    await m.runSteps("motion_design", { ...WHO, buildId: "b" }, () => Promise.all([30, 1].map(async (ms, i) => { const r = await m.watchCall(PARAMS, async () => { await new Promise((d) => setTimeout(d, ms)); return answer(); }); m.nameCall(r, `call ${i + 1}`); })));
    await settle();
    expect([...db.rows].sort((a, b) => Number(a.seq) - Number(b.seq)).map((r) => r.name)).toEqual(["call 1", "call 2"]);
    expect(db.rows.every((r) => r.build_id === "b")).toBe(true);
    expect(db.updates).toEqual([]);
  });
});

describe("an account that uses YouTube: people are not to read what its channel gave SOCIA", () => {
  const SAID = "your last Short did 3.1x your median";
  // Every way words get in: what a call is given and answers, a shot's note given to a later step, a decision, text on screen, an error.
  const everyWay = async () => {
    const edl = { ...(EDL as object), notes: [SAID], text: [{ id: "t", at: 0, end: 1, role: "mid", text: SAID }], endCard: { cta: SAID } } as never;
    await m.runSteps("cut", WHO, async () => {
      const r = await m.watchCall({ ...PARAMS, system: SAID, messages: [{ role: "user", content: SAID }] }, async () => ({ ...answer(), content: [{ type: "thinking", thinking: SAID }, { type: "text", text: SAID }] }));
      m.nameCall(r, "studio_edl");
      m.cutAfter("Saved the cut", edl, { why: SAID });
      m.noteStep("Picked the editing style", { why: SAID });
    });
    await m.runSteps("motion_design", { ...WHO, buildId: "b" }, () => m.watchCall({ ...PARAMS, messages: [{ role: "user", content: `Shot 1 note: ${SAID}` }] }, async () => { throw new Error(`Unexpected token in "${SAID}"`); })).catch(() => {});
    await m.withSteps("check", async () => { m.recordFor({ ...WHO, buildId: "b" }); m.cutReceived(edl, { why: SAID }); return new Response(JSON.stringify({ error: SAID }), { status: 500 }); })();
    await settle();
  };

  it.each([
    ["connected", { youtube_connections: { data: [{}] } }], ["posted to before, since disconnected", { post_destinations: { data: [{}] } }],
    ["linked to an Autopilot video", { autopilot_opportunities: { data: [{}] } }], ["linked to a planned video", { plans: { data: [{}] } }],
    ["that can't be looked up", { youtube_connections: { error: { code: "500" } } }],
  ])("a channel %s: no words are kept in any step of any run; the time, cost and shape of the cut are", async (_w, yt) => {
    db.yt = yt;
    await everyWay();
    expect(db.rows).toHaveLength(7);
    expect(JSON.stringify(db.rows)).not.toMatch(/3\.1|median/);
    expect(db.rows.find((r) => r.name === "studio_edl")).toMatchObject({ instructions: null, input: null, output: null, reasoning: null, detail: { withheld: "youtube" }, input_tokens: 1000 });
    expect(db.rows.find((r) => r.name === "Saved the cut")).toMatchObject({ detail: null, cut: { sec: 4, shots: [{ clip: "c1" }], lines: [{ at: 0, end: 1 }] } });
  });
  it("with no channel, the words are kept, and it is asked once a run; a column not made yet holds none", async () => {
    db.yt = { autopilot_opportunities: { error: { code: "42703" } } };
    await everyWay();
    expect(db.rows.filter((r) => JSON.stringify(r).includes(SAID))).toHaveLength(7);
    expect(db.asked).toBe(3 * 4);
  });
  it("an admin's own account is kept whole; nobody else's is, also where no admin is listed", async () => {
    db.yt = { youtube_connections: { data: [{}] } };
    await everyWay();
    vi.stubEnv("ADMIN_EMAILS", "boss@x.test");
    await everyWay();
    expect(JSON.stringify(db.rows)).not.toContain(SAID);
    db.rows = [];
    vi.stubEnv("ADMIN_EMAILS", "Owner@x.test");
    await everyWay();
    expect(JSON.stringify(db.rows)).toContain(SAID);
  });
});

describe("the record never reaches the video", () => {
  it("what led up to a call is sent before it, so a run the server cuts off still shows it", async () => {
    let before = 0;
    await m.runSteps("cut", WHO, async () => { m.noteStep("Picked the editing style", { id: "talking" }); await m.watchCall(PARAMS, async () => { await new Promise((d) => setTimeout(d, 5)); before = db.rows.length; return answer(); }); });
    expect(before).toBe(1);
    expect(db.rows[0]).toMatchObject({ seq: 1, name: "Picked the editing style", detail: { id: "talking" } });
  });

  it("a database that never answers does not hold the video up", async () => {
    db.hang = true;
    expect(await m.runSteps("cut", WHO, async () => { m.cutAfter("Set the pace", EDL); await m.watchCall(PARAMS, async () => answer()); return "done"; })).toBe("done");
  });

  it("a table not made yet is quiet, and stops being tried", async () => {
    db.error = { code: "PGRST205", message: "not found" };
    await m.runSteps("cut", WHO, async () => { m.cutAfter("Set the pace", EDL); }); await settle();
    expect(m.recordingOn()).toBe(false);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("hands back the very same cut, recorded or not, even one it can't read", async () => {
    const broken = { segments: [{}], text: null } as never;
    expect(m.cutAfter("x", EDL)).toBe(EDL);
    await m.runSteps("cut", WHO, async () => { expect(m.cutAfter("x", EDL)).toBe(EDL); expect(m.cutAfter("y", broken)).toBe(broken); m.pauseSteps(true); m.cutAfter("trial", EDL); m.pauseSteps(false); });
    await settle();
    expect(db.rows.map((r) => r.name)).toEqual(["x", "y"]);
    expect(db.rows[0].cut).toMatchObject({ sec: 4, shots: [{ clip: "c1", in: 0, out: 4 }] });
  });

  it("long texts are cut short, and NUL characters, which Postgres refuses, are dropped", async () => {
    await m.runSteps("cut", WHO, async () => { await m.watchCall({ ...PARAMS, system: `a\u0000b${"x".repeat(m.TEXT_MAX)}` }, async () => answer()); m.noteStep("n", { t: "a\u0000b" }); });
    await settle();
    const [ai, note] = db.rows as { instructions: string; detail: unknown }[];
    expect(ai.instructions.startsWith("abx")).toBe(true);
    expect(ai.instructions.length).toBeLessThan(m.TEXT_MAX + 60);
    expect(note.detail).toEqual({ t: "ab" });
  });
});

describe("what could lose or spoil a record", () => {
  it("half an emoji, left by cutting a long text short, never reaches the database", async () => {
    await m.runSteps("cut", WHO, async () => { m.cutAfter("x", { ...(EDL as object), text: [{ id: "t", at: 0, end: 1, role: "mid", text: `${"a".repeat(159)}😀` }] } as never); await m.watchCall({ ...PARAMS, system: `${"x".repeat(m.TEXT_MAX - 1)}😀` }, async () => answer()); });
    await settle();
    expect(db.rows).toHaveLength(2);
    expect(JSON.stringify(db.rows)).not.toMatch(/\\ud[89a-f]/i);
  });
  it("a call the video stopped waiting for is still kept, with its cost, and named", async () => {
    let finishCall = () => {};
    await m.runSteps("cut", WHO, async () => {
      void m.watchCall(PARAMS, () => new Promise((r) => { finishCall = () => r(answer()); })).then((r) => m.nameCall(r, "studio_review"));
      return "b";
    }, (b) => b);
    const ending = settle();
    finishCall();
    await ending;
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ name: "studio_review", build_id: "b", input_tokens: 1000 });
  });
  it("the key of a signed link is left out", async () => {
    await m.runSteps("cut", WHO, () => m.watchCall(PARAMS, async () => { throw new Error("could not read https://x.test/a.jpg?token=SECRET123&w=2"); })).catch(() => {});
    await settle();
    expect(JSON.stringify(db.rows)).not.toContain("SECRET123");
  });
});

describe("a route that takes part in making a video", () => {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  it("leaves nothing when it never said whose video it is", async () => {
    await m.withSteps("check", async () => { m.cutReceived(EDL); await m.watchCall(PARAMS, async () => answer()); return json({ error: "No" }, 403); })();
    await settle();
    expect(db.rows).toEqual([]);
  });
  it("answers exactly what it answered before, and keeps why it stopped", async () => {
    const res = await m.withSteps("check", async (n: number) => { m.recordFor({ ...WHO, buildId: "b" }); m.cutReceived(EDL); return json({ error: `No room ${n}` }, 503); })(7);
    expect([res.status, await res.json()]).toEqual([503, { error: "No room 7" }]);
    await settle();
    expect(db.rows.map((r) => [r.kind, r.name, r.error, r.build_id])).toEqual([["browser", "Cut sent by the browser", null, "b"], ["code", "Stopped", "No room 7", "b"]]);
  });
  it("every step of making a video is wired to the record", () => {
    const at = (p: string) => readFileSync(`${process.cwd()}/app/api/studio/${p}/route.ts`, "utf8");
    for (const [p, stage] of Object.entries({ "builds/[id]/visuals": "visuals", "builds/[id]/instruct": "instruct", "builds/[id]/check": "check", "builds/[id]/rendered-review": "auto_check", "builds/[id]/motion": "motion_design", "builds/[id]/regenerate": "remake", "builds/[id]/voiceover": "voiceover", "projects/[id]/brief": "cut", "projects/[id]/brief/enhance": "prompt", "projects/[id]/opportunities/[idx]": "cut" })) {
      expect(at(p), p).toContain(`export const POST = withSteps("${stage}"`);
      expect(at(p), p).toMatch(/\brecordFor\(\{ ownerId: ctx\.ownerId/);
    }
    // Autopilot finishes the cut (order, music, ending) after it is built: that is inside the run too.
    const autopilot = readFileSync(`${process.cwd()}/lib/autopilot/create.ts`, "utf8");
    expect(autopilot).toMatch(/runSteps\("cut", \{[^}]*\}, async \(\) => \{[\s\S]*?buildFromBrief\([\s\S]*?await finishCut\([\s\S]*?\}, \(b\) => b\.id\);/);
    expect(autopilot).toMatch(/const saved = await saveBuildEdl\([\s\S]*?cutAfter\([^;]*saved\.edl\);/);
    expect(at("projects/[id]/understand")).toContain('runSteps("watch"');
    expect(at("builds/[id]")).toContain('runSteps("save"');
  });
});
