// What a person changed on a cut by hand, kept as evidence (lib/editingDna/feedbackStore.ts), on the real migrations
// (PGlite; the feedback migration is run twice). The cut is saved through the editor's own save
// (lib/studioClips/server.ts saveBuildEdl) with real rows for the project, its clips and the cut, and the real
// account switch. Everything is synthetic ("TEST").
//   O    an owner on the account list, with brands W1 and W2
//   A    an owner who is not on the list, with brand WA
// Which saves reach the recorder at all is the route's (app/api/studio/builds/[id]/route.feedback.test.ts).

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

vi.mock("@/lib/studioClips/storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));

import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { saveBuildEdl } from "@/lib/studioClips/server";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { FEEDBACK_KINDS, type FeedbackKind } from "@/lib/editingDna/feedback";
import { NOTE_EDIT_TIMEOUT_MS, listFeedback, noteEdit, type EditArgs } from "@/lib/editingDna/feedbackStore";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const id = (a: string, n: number) => `${a}-7777-4000-8000-${String(n).padStart(12, "0")}`;
const PROJ: Record<string, string> = { [W.W1]: id("aaaaaaaa", 1), [W.W2]: id("aaaaaaaa", 2), [W.WA]: id("aaaaaaaa", 3) };
const BUILD: Record<string, string> = { [W.W1]: id("bbbbbbbb", 1), [W.W2]: id("bbbbbbbb", 2), [W.WA]: id("bbbbbbbb", 3) };
const OWN_CUT = id("bbbbbbbb", 9);
const ORDER_CUT = id("bbbbbbbb", 8);
const OWNER: Record<string, string> = { [W.W1]: U.O, [W.W2]: U.O, [W.WA]: U.A };
const clipIds = (ws: string) => [`${ws.slice(0, 8)}-${ws.slice(9, 13)}-4000-8000-0000000000c1`, `${ws.slice(0, 8)}-${ws.slice(9, 13)}-4000-8000-0000000000c2`];

/** The cut SOCIA made for a brand: two shots, captions, the default look. */
function firstCut(ws: string): Edl {
  const [a, b] = clipIds(ws);
  const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c, i) => ({
    id: [a, b][i], position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
    medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
  }));
  const { edl } = validateEdl({ segments: [{ clipId: a, in: 0.4, out: 4.6 }, { clipId: b, in: 1, out: 4.5 }], text: [], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  return edl;
}
/** The test database is slower than production under load: where a test needs the recorder to finish, it is given time. */
const PATIENT = { timeoutMs: 60_000 };
const stored = async (build: string): Promise<Edl> => (await db.query<{ edl: Edl }>(`select edl from public.studio_builds where id = $1`, [build])).rows[0].edl;
type Kept = { build_id: string; kind: string; path: string | null; from_value: { v: unknown }; to_value: { v: unknown }; changes: number; net: boolean; cut_round: number; cut_by: string; user_id: string; workspace_id: string };
const rows = async (build?: string) => (await db.query<Kept>(
  `select build_id, kind, path, from_value, to_value, changes, net, cut_round, cut_by, user_id, workspace_id from public.editing_dna_feedback ${build ? "where build_id = $1" : ""} order by cut_round, kind`, build ? [build] : [])).rows;
const brief = (rs: Kept[]) => rs.map((r) => [r.kind, r.from_value.v, r.to_value.v, r.changes, r.net]);
/** A hand save through the editor's own save, as the route makes it: the person changes the stored cut and saves, and the editor names what they changed by hand (every listed thing, unless a test says which). */
async function save(ws: string, change: (e: Edl) => void, build: string = BUILD[ws], kinds: readonly FeedbackKind[] = FEEDBACK_KINDS) {
  const edited = await stored(build);
  change(edited);
  const noted: unknown[] = [];
  const saved = await saveBuildEdl(svc, OWNER[ws], ws, build, edited, async (s) => { noted.push(await noteEdit(svc, { ownerId: OWNER[ws], wsId: ws, buildId: build, kinds, ...s }, PATIENT)); });
  return { saved, noted: noted[0] as Awaited<ReturnType<typeof noteEdit>> };
}
/** A cut like the first one with one thing set, for steps handed to the recorder directly. */
const withFont = (ws: string, font: string): Edl => { const e = firstCut(ws); (e.style as { font: string }).font = font; return e; };
const T = (sec: number) => new Date(Date.UTC(2026, 11, 3, 10, 0, sec)).toISOString();

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["editing-dna-feedback.sql"] }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`);
  for (const ws of Object.keys(PROJ)) {
    const owner = OWNER[ws];
    await db.query(`insert into public.studio_projects (id, user_id, workspace_id, created_by, title, status, yield) values ($1, $2, $3, $2, 'TEST project', 'ready', '{}'::jsonb)`, [PROJ[ws], owner, ws]);
    for (const [i, cid] of clipIds(ws).entries()) {
      const c = FIXTURE_CLIPS[i];
      await db.query(`insert into public.studio_clips (id, project_id, user_id, workspace_id, position, fingerprint, name, mime, bytes, duration_s, width, height, frames, transcript, card, status)
        values ($1, $2, $3, $4, $5, $6, $7, 'video/mp4', 1, $8, 1080, 1920, '[]'::jsonb, $9::jsonb, $10::jsonb, 'ready')`,
      [cid, PROJ[ws], owner, ws, c.position, `f-${cid}`, c.name, c.durationSec, c.transcript ? JSON.stringify(c.transcript) : null, JSON.stringify(c.card)]);
    }
    await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, 0, $5::jsonb, '[]'::jsonb)`, [BUILD[ws], PROJ[ws], owner, ws, JSON.stringify(firstCut(ws))]);
  }
  // The person's own edit of the same clips in W1 (the editor's own-cut index), and one more cut of SOCIA's in W1 for the order tests.
  await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide, model) values ($1, $2, $3, $4, -1, $5::jsonb, '[]'::jsonb, 'manual')`, [OWN_CUT, PROJ[W.W1], U.O, W.W1, JSON.stringify(firstCut(W.W1))]);
  await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, 1, $5::jsonb, '[]'::jsonb)`, [ORDER_CUT, PROJ[W.W1], U.O, W.W1, JSON.stringify(firstCut(W.W1))]);
}, 180_000);
beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("recording is only for a brand Personal Editing DNA is switched on for", () => {
  const args = (over: Partial<EditArgs> = {}): EditArgs => ({ ownerId: U.O, wsId: W.W1, buildId: BUILD[W.W1], cutBy: "socia", kinds: ["font"], before: firstCut(W.W1), after: withFont(W.W1, "anton"), savedAt: T(0), ...over });
  /** A client that may read only the account switch's two tables. */
  const switchOnly = () => ({ rpc: svc.rpc.bind(svc), from: (table: string) => { if (table === "editing_dna_feedback") throw new Error("TEST the feedback table must not be touched"); return svc.from(table); } });
  /** A client that must not be used at all. */
  const untouched = { rpc: () => { throw new Error("TEST nothing may be read"); }, from: () => { throw new Error("TEST nothing may be read"); } };

  it("with the server's setting off nothing at all is read or written, listed or not", async () => {
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("EDITING_KNOWLEDGE", value);
      expect(await noteEdit(untouched, args()), value).toEqual({ outcome: "off", steps: 0 });
    }
    // Not even the server's own access is made.
    const make = vi.fn(() => svc);
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    expect((await noteEdit(make, args())).outcome).toBe("off");
    expect(make).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hanging = (): any => { const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? () => new Promise(() => {}) : () => q) }); return { rpc: () => q, from: () => q }; };

  it("a save is never kept waiting on the recorder: a database that does not answer is 'late' within the limit, for a listed or an unlisted account", async () => {
    for (const who of [args(), args({ ownerId: U.A, wsId: W.WA, buildId: BUILD[W.WA] })]) {
      const started = Date.now();
      expect(await noteEdit(hanging(), who, { timeoutMs: 60 })).toEqual({ outcome: "late", steps: 0 });
      expect(Date.now() - started).toBeLessThan(1000);
    }
    const make = vi.fn(() => hanging());
    expect((await noteEdit(make, args(), { timeoutMs: 40 })).outcome).toBe("late");
    expect(make).toHaveBeenCalledTimes(1);
    expect(await rows()).toEqual([]);
  });

  it("left to itself the limit is 1.5 seconds, the same as a cut's own knowledge: no answer before that, 'late' at it", async () => {
    expect(NOTE_EDIT_TIMEOUT_MS).toBe(1500);
    vi.useFakeTimers();
    try {
      let answer: unknown = "waiting";
      void noteEdit(hanging(), args()).then((a) => { answer = a; });
      await vi.advanceTimersByTimeAsync(1499);
      expect(answer).toBe("waiting");
      await vi.advanceTimersByTimeAsync(1);
      expect(answer).toEqual({ outcome: "late", steps: 0 });
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it("an account that is not on the list, no brand, no cut, no server access: nothing is recorded and the feedback table is not touched", async () => {
    expect((await noteEdit(switchOnly(), args({ ownerId: U.A, wsId: W.WA, buildId: BUILD[W.WA], before: firstCut(W.WA), after: withFont(W.WA, "anton") }))).outcome).toBe("off");
    // The listed owner named with someone else's brand, and the other way round.
    expect((await noteEdit(switchOnly(), args({ wsId: W.WA }))).outcome).toBe("off");
    expect((await noteEdit(switchOnly(), args({ ownerId: U.A }))).outcome).toBe("off");
    for (const over of [{ wsId: null }, { wsId: undefined }, { ownerId: "" }, { buildId: "" }]) expect((await noteEdit(untouched, args(over))).outcome, JSON.stringify(over)).toBe("off");
    expect((await noteEdit(null, args())).outcome).toBe("off");
    expect(await rows()).toEqual([]);
    // And a real hand save in the unlisted brand saves the cut and records nothing.
    const r = await save(W.WA, (e) => { e.style!.font = "anton"; });
    expect([r.noted.outcome, (await stored(BUILD[W.WA])).style!.font, (await rows()).length]).toEqual(["off", "anton", 0]);
  });

  it("a step with no time of its own is not written on a guess", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const savedAt of [null, undefined, "", "not a time"]) expect(await noteEdit(svc, args({ savedAt }), PATIENT), String(savedAt)).toEqual({ outcome: "failed", steps: 0 });
    } finally { spy.mockRestore(); }
    expect(await rows()).toEqual([]);
  });
});

describe("what a hand save records, through the editor's own save", () => {
  it("the first change to a thing is kept with the state it had, who made the cut and which making it is; nobody is named", async () => {
    const r = await save(W.W1, (e) => { e.style!.font = "anton"; });
    expect(r.noted).toEqual({ outcome: "recorded", steps: 1 });
    expect((await stored(BUILD[W.W1])).style!.font).toBe("anton");
    expect(await rows(BUILD[W.W1])).toEqual([{ build_id: BUILD[W.W1], kind: "font", path: "typography.font", from_value: { v: DEFAULT_STYLE.font }, to_value: { v: "anton" }, changes: 1, net: true, cut_round: 0, cut_by: "socia", user_id: U.O, workspace_id: W.W1 }]);
    // The table has no column that names a person.
    const cols = (await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'editing_dna_feedback'`)).rows.map((c) => c.column_name).sort();
    expect(cols).toEqual(["build_id", "changes", "created_at", "cut_by", "cut_round", "from_at", "from_value", "id", "kind", "net", "path", "to_at", "to_value", "updated_at", "user_id", "version", "workspace_id"]);
  });

  it("changed again, only where it is now moves; several things in one save are one row each; a save that changes none of them records nothing", async () => {
    const again = await save(W.W1, (e) => { e.style!.font = "playfair"; e.style!.captions.position = "top"; e.segments[1].transition = "fade"; });
    expect(again.noted).toEqual({ outcome: "recorded", steps: 3 });
    expect(brief(await rows(BUILD[W.W1]))).toEqual([
      ["caption_position", DEFAULT_STYLE.captions.position, "top", 1, true],
      ["font", DEFAULT_STYLE.font, "playfair", 2, true],
      ["transitions", { cut: 1 }, { fade: 1 }, 1, true],
    ]);
    const none = await save(W.W1, (e) => { e.caption = "TEST another caption"; });
    expect(none.noted).toEqual({ outcome: "nothing", steps: 0 });
    expect((await stored(BUILD[W.W1])).caption).toBe("TEST another caption");
    expect((await rows(BUILD[W.W1])).length).toBe(3);
  });

  it("put back where it started, the row stays and says so, and a reader is not given it: in the end the person did not change it", async () => {
    const back = await save(W.W1, (e) => { e.style!.font = DEFAULT_STYLE.font; });
    expect(back.noted).toEqual({ outcome: "recorded", steps: 1 });
    expect(brief(await rows(BUILD[W.W1])).find((r) => r[0] === "font")).toEqual(["font", DEFAULT_STYLE.font, DEFAULT_STYLE.font, 3, false]);
    const list = await listFeedback(svc, { ownerId: U.O, wsId: W.W1 });
    expect(list.ok && list.data.map((r) => r.kind).sort()).toEqual(["caption_position", "transitions"]);
    // Changed once more, it is a change again, from where it first started.
    await save(W.W1, (e) => { e.style!.font = "anton"; });
    expect(brief(await rows(BUILD[W.W1])).find((r) => r[0] === "font")).toEqual(["font", DEFAULT_STYLE.font, "anton", 4, true]);
    await save(W.W1, (e) => { e.style!.font = DEFAULT_STYLE.font; });
  });

  it("only a thing the editor names as changed by hand is recorded: everything else that differs in the same save is left out, and a save that names nothing records nothing", async () => {
    const before = firstCut(W.W2);
    const after = firstCut(W.W2);
    after.style!.font = "anton"; after.style!.captions.position = "top"; after.style!.textBox = "dark"; after.segments[1].transition = "fade";
    const note = (kinds: EditArgs["kinds"], at: number) => noteEdit(svc, { ownerId: U.O, wsId: W.W2, buildId: BUILD[W.W2], cutBy: "socia", kinds, before, after, savedAt: T(at) }, PATIENT);
    for (const none of [[], null, undefined, ["mood"], "font", { font: true }] as never[]) expect(await note(none, 1), JSON.stringify(none)).toEqual({ outcome: "nothing", steps: 0 });
    // Named, but not changed by this save: nothing to write for it.
    expect(await note(["caption_size", "length"], 1)).toEqual({ outcome: "nothing", steps: 0 });
    expect(await rows(BUILD[W.W2])).toEqual([]);
    expect(await note(["caption_position", "caption_size", "mood" as never], 2)).toEqual({ outcome: "recorded", steps: 1 });
    expect(brief(await rows(BUILD[W.W2]))).toEqual([["caption_position", DEFAULT_STYLE.captions.position, "top", 1, true]]);
    expect(await note(["font", "transitions"], 3)).toEqual({ outcome: "recorded", steps: 2 });
    expect((await rows(BUILD[W.W2])).map((r) => r.kind)).toEqual(["caption_position", "font", "transitions"]);
    await db.query(`delete from public.editing_dna_feedback where build_id = $1`, [BUILD[W.W2]]);
  });

  it("a change to a cut SOCIA has made again is a change to that making: earlier records stay as they were", async () => {
    await db.query(`update public.studio_builds set regenerations = 1, edl = $2::jsonb where id = $1`, [BUILD[W.W1], JSON.stringify(firstCut(W.W1))]);
    const r = await save(W.W1, (e) => { e.style!.captions.position = "middle"; });
    expect(r.noted).toEqual({ outcome: "recorded", steps: 1 });
    expect((await rows(BUILD[W.W1])).filter((x) => x.net).map((x) => [x.cut_round, x.kind, x.from_value.v, x.to_value.v])).toEqual([
      [0, "caption_position", DEFAULT_STYLE.captions.position, "top"], [0, "transitions", { cut: 1 }, { fade: 1 }],
      [1, "caption_position", DEFAULT_STYLE.captions.position, "middle"],
    ]);
  });

  it("a change to the person's own edit says the cut was theirs", async () => {
    const r = await save(W.W1, (e) => { e.style!.textBox = "dark"; }, OWN_CUT);
    expect(r.noted.outcome).toBe("recorded");
    expect((await rows(OWN_CUT)).map((x) => [x.kind, x.cut_by, x.to_value.v])).toEqual([["text_background", "person", "dark"]]);
  });
});

describe("recorders that run together or out of order end at the same true row", () => {
  const step = (from: string, to: string, at: string, over: Partial<EditArgs> = {}) =>
    noteEdit(svc, { ownerId: U.O, wsId: W.W1, buildId: ORDER_CUT, cutBy: "socia", kinds: ["font"], before: withFont(W.W1, from), after: withFont(W.W1, to), savedAt: at, ...over }, PATIENT);
  const font = async (round = 0) => brief((await rows(ORDER_CUT)).filter((r) => r.cut_round === round)).find((r) => r[0] === "font");
  const clear = () => db.query(`delete from public.editing_dna_feedback where build_id = $1`, [ORDER_CUT]);

  it("an earlier save recorded after a later one: the row is as if they had been recorded in order", async () => {
    // Saved: montserrat to anton, then anton to playfair. Recorded the other way round.
    expect((await step("anton", "playfair", T(2))).outcome).toBe("recorded");
    expect((await step("montserrat", "anton", T(1))).outcome).toBe("recorded");
    expect(await font()).toEqual(["font", "montserrat", "playfair", 2, true]);
    await clear();
    // Saved: montserrat to anton, then back to montserrat. Recorded the other way round: in the end, not changed,
    // and never a row that says the font is anton.
    await step("anton", "montserrat", T(2));
    await step("montserrat", "anton", T(1));
    expect(await font()).toEqual(["font", "montserrat", "montserrat", 2, false]);
    await clear();
    // Three saves, the middle one last.
    await step("montserrat", "anton", T(1));
    await step("playfair", "inter", T(3));
    await step("anton", "playfair", T(2));
    expect(await font()).toEqual(["font", "montserrat", "inter", 3, true]);
    await clear();
  });

  it("four saves recorded in each of the 24 orders, one after another and all at once: the same row every time", async () => {
    const saves: [string, string, string][] = [["montserrat", "anton", T(1)], ["anton", "playfair", T(2)], ["playfair", "montserrat", T(3)], ["montserrat", "inter", T(4)]];
    const orders = (xs: number[]): number[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest])));
    const all = orders([0, 1, 2, 3]);
    expect(all.length).toBe(24);
    for (const order of all) {
      for (const i of order) expect((await step(...saves[i])).outcome).toBe("recorded");
      expect(await font(), order.join("")).toEqual(["font", "montserrat", "inter", 4, true]);
      await clear();
      // The test database has one connection, so "at once" here is the four started together and interleaved.
      await Promise.all(order.map((i) => step(...saves[i])));
      expect(await font(), `together ${order.join("")}`).toEqual(["font", "montserrat", "inter", 4, true]);
      await clear();
    }
  }, 120_000);

  it("two steps with the same time: the one recorded first stands at that end, and the other still counts", async () => {
    await step("montserrat", "anton", T(5));
    await step("montserrat", "playfair", T(5));
    expect(await font()).toEqual(["font", "montserrat", "anton", 2, true]);
    // A later step still moves where it is now; an earlier one still moves where it started.
    await step("anton", "inter", T(6));
    await step("bebas", "montserrat", T(4));
    expect(await font()).toEqual(["font", "bebas", "inter", 4, true]);
    // A step at exactly the start's time, or the end's, moves neither.
    await step("lato", "lato2", T(4));
    await step("lato3", "lato4", T(6));
    expect(await font()).toEqual(["font", "bebas", "inter", 6, true]);
    await clear();
  });

  it("two saves that started from the same cut (two people at once): where it started, and where the later save left it", async () => {
    await Promise.all([step("montserrat", "anton", T(1)), step("montserrat", "playfair", T(2))]);
    expect(await font()).toEqual(["font", "montserrat", "playfair", 2, true]);
    await clear();
  });

  it("a row changes only by a step: its cut, its making, its thing and who made the cut cannot be rewritten, and it cannot be moved to another brand", async () => {
    await step("montserrat", "anton", T(1));
    // A step for the same cut that claims another maker and another path merges its states and nothing else.
    await svc.from("editing_dna_feedback").upsert({ workspace_id: W.W1, user_id: U.O, build_id: ORDER_CUT, cut_round: 0, cut_by: "person", kind: "font", path: "x.y.z", from_value: { v: "anton" }, from_at: T(2), to_value: { v: "inter" }, to_at: T(2) }, { onConflict: "build_id,cut_round,kind" });
    expect((await rows(ORDER_CUT)).map((r) => [r.kind, r.path, r.cut_by, r.from_value.v, r.to_value.v, r.changes])).toEqual([["font", "typography.font", "socia", "montserrat", "inter", 2]]);
    // Another brand's recorder naming this cut: refused, and the row is as it was.
    const other = await svc.from("editing_dna_feedback").upsert({ workspace_id: W.WA, user_id: U.A, build_id: ORDER_CUT, cut_round: 0, cut_by: "socia", kind: "font", path: null, from_value: { v: "a" }, from_at: T(9), to_value: { v: "b" }, to_at: T(9) }, { onConflict: "build_id,cut_round,kind" });
    expect(other.error?.message).toMatch(/names a cut of its own brand/);
    // The same owner's other brand naming this cut: refused too.
    const sibling = await svc.from("editing_dna_feedback").upsert({ workspace_id: W.W2, user_id: U.O, build_id: ORDER_CUT, cut_round: 0, cut_by: "socia", kind: "font", path: null, from_value: { v: "a" }, from_at: T(9), to_value: { v: "b" }, to_at: T(9) }, { onConflict: "build_id,cut_round,kind" });
    expect(sibling.error?.message).toMatch(/names a cut of its own brand/);
    // A plain update that tries to set the states by hand is not a step.
    await expect(db.query(`update public.editing_dna_feedback set to_value = '{"v":"x"}', to_at = $2 where build_id = $1`, [ORDER_CUT, T(50)])).rejects.toThrow(/carries the time of one save/);
    expect((await rows(ORDER_CUT)).map((r) => [r.from_value.v, r.to_value.v, r.changes])).toEqual([["montserrat", "inter", 2]]);
    await clear();
  });
});

describe("recording never gets in the way of the save", () => {
  it("when the record cannot be written the cut is saved all the same, and the reason goes to the server log only", async () => {
    const failing = { rpc: svc.rpc.bind(svc), from: (table: string) => {
      if (table !== "editing_dna_feedback") return svc.from(table);
      const gone = { data: null, error: { message: "TEST relation editing_dna_feedback does not exist" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(gone).then(ok) : () => q) });
      return q;
    } };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const edited = await stored(BUILD[W.W2]); edited.style!.font = "anton";
      let noted: unknown = null;
      const saved = await saveBuildEdl(svc, U.O, W.W2, BUILD[W.W2], edited, async (s) => { noted = await noteEdit(failing, { ownerId: U.O, wsId: W.W2, buildId: BUILD[W.W2], kinds: FEEDBACK_KINDS, ...s }, PATIENT); });
      expect(noted).toEqual({ outcome: "failed", steps: 0 });
      expect([saved.edl.style!.font, (await stored(BUILD[W.W2])).style!.font]).toEqual(["anton", "anton"]);
      expect(String(spy.mock.calls[0])).toContain("TEST relation editing_dna_feedback does not exist");
      // A follow-up that throws outright does not undo or fail the save either.
      const next = await stored(BUILD[W.W2]); next.style!.font = "playfair";
      const again = await saveBuildEdl(svc, U.O, W.W2, BUILD[W.W2], next, () => { throw new Error("TEST the follow-up blew up"); });
      expect([again.edl.style!.font, (await stored(BUILD[W.W2])).style!.font]).toEqual(["playfair", "playfair"]);
    } finally { spy.mockRestore(); }
    expect(await rows(BUILD[W.W2])).toEqual([]);
  });

  it("a save with nothing to tell afterwards is saved as before and records nothing: SOCIA's own saves are made this way", async () => {
    const edited = await stored(BUILD[W.W2]); edited.style!.captions.position = "top";
    const saved = await saveBuildEdl(svc, U.O, W.W2, BUILD[W.W2], edited);
    expect([saved.edl.style!.captions.position, (await stored(BUILD[W.W2])).style!.captions.position]).toEqual(["top", "top"]);
    expect(await rows(BUILD[W.W2])).toEqual([]);
  });

  it("the save tells its own time, the one the cut was written with", async () => {
    const edited = await stored(BUILD[W.W2]); edited.style!.captions.position = "bottom";
    let told: { savedAt?: string; before?: unknown } = {};
    // Every reading of the clock inside the save comes out a second later than the last, so a time read twice
    // (once for the cut, once for the follow-up) would differ.
    const real = Date.prototype.toISOString;
    let reads = 0;
    const spy = vi.spyOn(Date.prototype, "toISOString").mockImplementation(function (this: Date) { reads += 1; return real.call(new Date(Date.UTC(2026, 11, 3, 12, 0, reads))); });
    try { await saveBuildEdl(svc, U.O, W.W2, BUILD[W.W2], edited, (s) => { told = s; }); } finally { spy.mockRestore(); }
    expect(reads).toBeGreaterThan(0);
    const at = (await db.query<{ updated_at: string }>(`select updated_at from public.studio_builds where id = $1`, [BUILD[W.W2]])).rows[0].updated_at;
    expect(new Date(told.savedAt!).getTime()).toBe(new Date(at).getTime());
    expect((told.before as Edl).style!.captions.position).toBe("top");
  });

  it("a save the database refuses is a failed save: it is not followed up and nothing is recorded", async () => {
    const refusing = { rpc: svc.rpc.bind(svc), storage: svc.storage, from: (table: string) => {
      const real = svc.from(table);
      if (table !== "studio_builds") return real;
      const refusedWrite = { data: null, error: { message: "TEST the cut could not be written" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(refusedWrite).then(ok) : () => q) });
      return new Proxy(real, { get: (t, k) => (k === "update" ? () => q : Reflect.get(t, k).bind(t)) });
    } };
    const was = (await stored(BUILD[W.W2])).style!.font;
    const edited = await stored(BUILD[W.W2]); edited.style!.font = was === "anton" ? "playfair" : "anton";
    const called = vi.fn();
    await expect(saveBuildEdl(refusing as never, U.O, W.W2, BUILD[W.W2], edited, called)).rejects.toMatchObject({ message: "TEST the cut could not be written" });
    expect(called).not.toHaveBeenCalled();
    expect((await stored(BUILD[W.W2])).style!.font).toBe(was);
    expect(await rows(BUILD[W.W2])).toEqual([]);
  });

  it("a save that fails records nothing: the follow-up is told only of a save that happened", async () => {
    const called = vi.fn();
    await expect(saveBuildEdl(svc, U.O, W.W2, id("bbbbbbbb", 404), firstCut(W.W2), called)).rejects.toThrow("does not exist");
    // Another brand's cut asked for from W2 is not found either.
    await expect(saveBuildEdl(svc, U.O, W.W2, BUILD[W.W1], firstCut(W.W1), called)).rejects.toThrow("does not exist");
    expect(called).not.toHaveBeenCalled();
  });
});

describe("what is kept is the brand's own, and the server's only", () => {
  it("a brand reads its own records and no other's, newest first, within the limit", async () => {
    const w1 = await listFeedback(svc, { ownerId: U.O, wsId: W.W1 });
    expect(w1.ok && w1.data.map((r) => r.buildId).every((b) => b === BUILD[W.W1] || b === OWN_CUT)).toBe(true);
    expect(w1.ok && w1.data.length).toBe(4);
    expect(w1.ok && w1.data[0]).toMatchObject({ kind: "text_background", cutBy: "person", from: DEFAULT_STYLE.textBox, to: "dark", changes: 1, path: "typography.background" });
    expect(w1.ok && Object.keys(w1.data[0]).sort()).toEqual(["buildId", "changes", "createdAt", "cutBy", "cutRound", "firstAt", "from", "id", "kind", "lastAt", "path", "to", "updatedAt"]);
    for (const other of [{ ownerId: U.O, wsId: W.W2 }, { ownerId: U.A, wsId: W.WA }, { ownerId: U.A, wsId: W.W1 }, { ownerId: U.O, wsId: W.WA }]) {
      const r = await listFeedback(svc, other);
      expect(r.ok && r.data, JSON.stringify(other)).toEqual([]);
    }
    const two = await listFeedback(svc, { ownerId: U.O, wsId: W.W1 }, 2);
    expect(two.ok && two.data.length).toBe(2);
  });

  it("no signed-in or signed-out session can read or write the table, whoever they are, and neither role holds any privilege on it", async () => {
    const kept = (await rows()).length;
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }, { role: "authenticated" as const, uid: U.M }, { role: "authenticated" as const, uid: U.A }]) {
      const read = await refused(db, who, `select * from public.editing_dna_feedback`);
      expect([JSON.stringify(who), read.refused]).toEqual([JSON.stringify(who), true]);
      const write = await refused(db, who, `insert into public.editing_dna_feedback (workspace_id, user_id, build_id, cut_by, kind, from_value, from_at, to_value, to_at) values ($1, $2, $3, 'socia', 'font', '{"v":"a"}', now(), '{"v":"b"}', now())`, [W.W1, U.O, BUILD[W.W1]]);
      expect([JSON.stringify(who), write.refused]).toEqual([JSON.stringify(who), true]);
      expect((await refused(db, who, `delete from public.editing_dna_feedback`)).refused).toBe(true);
    }
    // Refused by privilege, before row level security is even asked: neither role holds one on the table or on its trigger function.
    const granted = (await db.query<{ grantee: string; privilege_type: string }>(`select grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = 'editing_dna_feedback' and grantee in ('anon', 'authenticated', 'PUBLIC')`)).rows;
    expect(granted).toEqual([]);
    const may = (await db.query<{ anon: boolean; authed: boolean }>(`select has_function_privilege('anon', 'public.socia_dna_feedback_merge()', 'execute') as anon, has_function_privilege('authenticated', 'public.socia_dna_feedback_merge()', 'execute') as authed`)).rows[0];
    expect(may).toEqual({ anon: false, authed: false });
    const rls = (await db.query<{ on: boolean; policies: string }>(`select c.relrowsecurity as on, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'editing_dna_feedback')::text as policies from pg_class c where c.oid = 'public.editing_dna_feedback'::regclass`)).rows[0];
    expect(rls).toEqual({ on: true, policies: "0" });
    expect((await rows()).length).toBe(kept);
  });

  it("the database refuses a row for the wrong owner, another brand's cut, an unknown kind, states that are not boxed, and a step with two times", async () => {
    const insert = (cols: Record<string, unknown>) => {
      const row = { workspace_id: W.W1, user_id: U.O, build_id: BUILD[W.W1], cut_round: 5, cut_by: "socia", kind: "font", from_value: '{"v":"a"}', from_at: T(1), to_value: '{"v":"b"}', to_at: T(1), ...cols };
      const keys = Object.keys(row);
      return db.query(`insert into public.editing_dna_feedback (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row));
    };
    await expect(insert({ user_id: U.A })).rejects.toThrow(/names a cut of its own brand|names a brand and the owner of that brand/);
    await expect(insert({ build_id: BUILD[W.W2] })).rejects.toThrow(/names a cut of its own brand/);
    await expect(insert({ build_id: BUILD[W.WA] })).rejects.toThrow(/names a cut of its own brand/);
    // A cut filed under this brand's workspace but held by another account is not this brand's cut either.
    const STRAY = id("bbbbbbbb", 7);
    await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, 7, $5::jsonb, '[]'::jsonb)`, [STRAY, PROJ[W.W1], U.A, W.W1, JSON.stringify(firstCut(W.W1))]);
    await expect(insert({ build_id: STRAY })).rejects.toThrow(/names a cut of its own brand/);
    await db.query(`delete from public.studio_builds where id = $1`, [STRAY]);
    await expect(insert({ kind: "mood" })).rejects.toThrow();
    await expect(insert({ cut_by: "robot" })).rejects.toThrow();
    await expect(insert({ from_value: '"a"' })).rejects.toThrow();
    await expect(insert({ cut_round: -1 })).rejects.toThrow();
    await expect(insert({ to_at: T(2) })).rejects.toThrow(/carries the time of one save/);
    // A first step always counts once, whatever it claims.
    await insert({ changes: 40 });
    expect((await db.query<{ changes: number }>(`select changes from public.editing_dna_feedback where cut_round = 5`)).rows).toEqual([{ changes: 1 }]);
    await expect(insert({})).rejects.toThrow(/editing_dna_feedback_one_per_thing/);
    await db.query(`delete from public.editing_dna_feedback where cut_round = 5`);
  });

  it("deleting a cut takes its records with it, and no other cut's", async () => {
    expect((await rows(OWN_CUT)).length).toBe(1);
    const others = (await rows(BUILD[W.W1])).length;
    await db.query(`delete from public.studio_builds where id = $1`, [OWN_CUT]);
    expect(await rows(OWN_CUT)).toEqual([]);
    expect((await rows(BUILD[W.W1])).length).toBe(others);
  });
});
