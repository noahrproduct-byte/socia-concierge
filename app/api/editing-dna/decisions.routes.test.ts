// The three routes a customer decides through (app/api/editing-dna/preferences, preferences/[id], confirm).
// Everything behind them is a stand-in, so what is tested is the order of the checks, what each kind of caller
// gets, what a request may and may not say, and that the decision is made for the brand the server resolved. The
// decisions themselves are tested on the database (supabase/tests/editingDnaDecisions.test.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Role = "owner" | "admin" | "member";
const state = { user: { id: "viewer-1" } as { id: string } | null, role: "owner" as Role, svc: { tag: "service" } as object | null, on: true, workspace: { id: "ws-1", name: "Brand", isDefault: true } as { id: string } | null };

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => state.svc }));
vi.mock("@/lib/context", async (orig) => ({
  ...(await orig<typeof import("@/lib/context")>()),
  resolveContext: async () => ({ viewerId: "viewer-1", ownerId: "owner-1", workspace: state.workspace, role: state.role, client: {}, isOwner: state.role === "owner" }),
}));
const enabled = vi.fn(async () => state.on);
vi.mock("@/lib/editingDna/runDeps", () => ({ runDeps: (svc: unknown) => ({ svc, enabled, instagram: async () => { throw new Error("no media is loaded by these routes"); }, read: async () => { throw new Error("no file is read by these routes"); } }) }));
const ID = "11111111-2222-4333-8444-555555555555";
const PREF = {
  id: ID, userId: "owner-1", workspaceId: "ws-1", category: "pacing", name: "Cuts a minute", value: { pacing: { cutsPerMin: { min: 20, max: 30 } } }, formats: [], platforms: [], kind: "explicit", source: "Confirmed in My Editing Style",
  confidence: "confirmed", evidence: [{ kind: "measured", source: "Personal Editing DNA: the brand's own videos", ref: "TEST internal ref", note: "TEST 5 of 5" }], observations: 5, projectId: null, confirmedAt: "2026-12-03T10:00:00.000Z",
  isSynthetic: false, status: "active", version: 3, createdAt: "", updatedAt: "2026-12-03T10:00:00.000Z",
};
const ok = (over: object = {}) => ({ ok: true, data: { ...PREF, ...over } }) as unknown;
const decidePattern = vi.fn(async (..._a: unknown[]) => ok());
const addPreference = vi.fn(async (..._a: unknown[]) => ok({ source: "Added in My Editing Style" }));
const changePreference = vi.fn(async (..._a: unknown[]) => ok({ name: "TEST renamed" }));
const resetPreference = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: { preference: { ...PREF, status: "removed" }, setAside: false } }) as unknown);
const keepPreference = vi.fn(async (..._a: unknown[]) => ok());
const addRange = vi.fn(async (..._a: unknown[]) => ok({ source: "Added in My Editing Style" }));
const changeRange = vi.fn(async (..._a: unknown[]) => ok({ value: { pacing: { cutsPerMin: { min: 22, max: 28 } } }, source: "Changed in My Editing Style" }));
const keepMine = vi.fn(async (..._a: unknown[]) => ok());
const adoptDiscovered = vi.fn(async (..._a: unknown[]) => ok({ source: "Confirmed in My Editing Style" }));
const customizeOver = vi.fn(async (..._a: unknown[]) => ok({ source: "Changed in My Editing Style" }));
vi.mock("@/lib/editingDna/decisions", () => ({
  decidePattern: (...a: unknown[]) => decidePattern(...a), addPreference: (...a: unknown[]) => addPreference(...a),
  changePreference: (...a: unknown[]) => changePreference(...a), resetPreference: (...a: unknown[]) => resetPreference(...a), keepPreference: (...a: unknown[]) => keepPreference(...a),
  addRange: (...a: unknown[]) => addRange(...a), changeRange: (...a: unknown[]) => changeRange(...a),
  keepMine: (...a: unknown[]) => keepMine(...a), adoptDiscovered: (...a: unknown[]) => adoptDiscovered(...a), customizeOver: (...a: unknown[]) => customizeOver(...a),
}));
const confirmProfile = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: { confirmedAt: "2026-12-03T10:00:00.000Z", confirmedBy: "viewer-1", cost: { seconds: 9 }, version: 8 } }) as unknown);
const clearConfirmation = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: null }) as unknown);
vi.mock("@/lib/editingDna/store", () => ({ confirmProfile: (...a: unknown[]) => confirmProfile(...a), clearConfirmation: (...a: unknown[]) => clearConfirmation(...a) }));
const perUserLimit = vi.fn(async (..._a: unknown[]): Promise<Response | null> => null);
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: (...a: unknown[]) => perUserLimit(...a) }));

const { addRangeBody, changeRangeBody, customizeBody, keepMineBody, adoptDiscoveredBody } = await import("@/lib/editingDna/rangeWords");
const decide = await import("./preferences/route");
const one = await import("./preferences/[id]/route");
const confirm = await import("./confirm/route");
const req = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request("https://sociaos.com/api/editing-dna/x", { method, headers: { "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
const at = (id = ID) => ({ params: Promise.resolve({ id }) });
const STORE = { client: { tag: "service" }, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" };
const writers = [decidePattern, addPreference, changePreference, resetPreference, keepPreference, addRange, changeRange, keepMine, adoptDiscovered, customizeOver, confirmProfile, clearConfirmation];
const untouched = () => { for (const m of writers) expect(m).not.toHaveBeenCalled(); };
/** Every way in, each with a body it would accept. */
const ways: [string, (h?: Record<string, string>) => Promise<Response>][] = [
  ["confirm a pattern", (h) => decide.POST(req("POST", { confirm: "pacing.cutsPerMin" }, h))],
  ["add a range", (h) => decide.POST(req("POST", { addRange: { path: "pacing.durationSec", min: 15, max: 25 } }, h))],
  ["change a preference", (h) => one.PATCH(req("PATCH", { name: "TEST renamed" }, h), at())],
  ["change a range's numbers", (h) => one.PATCH(req("PATCH", { range: { min: 22, max: 28 } }, h), at())],
  ["reset a preference", (h) => one.DELETE(req("DELETE", undefined, h), at())],
  ["confirm the profile", (h) => confirm.POST(req("POST", undefined, h))],
  ["take the confirmation back", (h) => confirm.DELETE(req("DELETE", undefined, h))],
];

beforeEach(() => {
  Object.assign(state, { user: { id: "viewer-1" }, role: "owner", svc: { tag: "service" }, on: true, workspace: { id: "ws-1", name: "Brand", isDefault: true } });
  for (const m of [enabled, perUserLimit, ...writers]) m.mockClear();
  perUserLimit.mockResolvedValue(null);
});

describe("who may decide, the same on every route", () => {
  it.each(ways)("%s: signed out 401; switched off 404 whatever the role and wherever the request comes from; another site 403 for an account that is on; a Member 403; nothing is changed", async (_name, call) => {
    const elsewhere = { "sec-fetch-site": "cross-site" };
    state.user = null;
    expect((await call()).status).toBe(401);
    // The order the gate promises (lib/editingDna/routeGate.ts): signed out is 401 even from another site.
    expect((await call(elsewhere)).status).toBe(401);
    state.user = { id: "viewer-1" };
    state.on = false;
    for (const role of ["owner", "admin", "member"] as const) {
      state.role = role;
      // To an account the feature is off for, the route does not exist: the same answer from the app and from another site.
      for (const headers of [undefined, elsewhere]) { const res = await call(headers); expect([role, res.status, await res.json()]).toEqual([role, 404, { error: "Not found." }]); }
    }
    state.on = true;
    // Switched on: a request from another site is refused before the limit is counted and before anything is read or changed.
    state.role = "owner";
    expect((await call(elsewhere)).status).toBe(403);
    expect(perUserLimit).not.toHaveBeenCalled();
    untouched();
    state.role = "member";
    const res = await call();
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/^Only the workspace owner or an admin can (change|confirm) this brand's editing style\.$/);
    expect(perUserLimit).not.toHaveBeenCalled();
    untouched();
  });

  it.each(ways)("%s: the owner and an Admin may, within an hourly limit counted per person, before anything is changed", async (_name, call) => {
    for (const role of ["owner", "admin"] as const) { state.role = role; expect((await call()).status).toBe(200); }
    expect(perUserLimit).toHaveBeenCalledWith("viewer-1", "editing_dna_decisions", 120, "changing your editing style", "owner-1");
    for (const m of writers) m.mockClear();
    perUserLimit.mockResolvedValue(new Response(JSON.stringify({ error: "limit" }), { status: 429 }));
    expect((await call()).status).toBe(429);
    untouched();
  });
});

describe("deciding about a pattern or adding a preference", () => {
  it("one decision, made for the brand the server resolved; a confirmed or rejected value is never taken from the request", async () => {
    const yes = await decide.POST(req("POST", { confirm: "pacing.cutsPerMin" }));
    // The gate's own reader is handed on, for answering what a look saw (lib/editingDna/decisions.ts findingAt): the
    // brand's store client and nothing from the request.
    expect(decidePattern.mock.calls).toEqual([[STORE, "pacing.cutsPerMin", "confirm", expect.any(Date), STORE.client]]);
    // The very client of the store the decision is made for (the first argument), not a copy or another reader.
    expect(decidePattern.mock.calls[0][4]).toBe((decidePattern.mock.calls[0][0] as typeof STORE).client);
    expect((await yes.json()).preference).toMatchObject({ id: ID, standing: "stated", name: "Cuts a minute" });
    await decide.POST(req("POST", { reject: "pacing.opening" }));
    expect(decidePattern.mock.calls[1]).toEqual([STORE, "pacing.opening", "reject", expect.any(Date), STORE.client]);
    const value = { captions: { placement: { slot: "top" } } };
    await decide.POST(req("POST", { add: { category: "captions", name: "  TEST captions at the top ", value } }));
    expect(addPreference.mock.calls).toEqual([[STORE, { category: "captions", name: "TEST captions at the top", value }]]);
  });

  it("a ready-made style picked on a start without videos: each of its preferences is the route's own add, taken as it is", async () => {
    const { startingStyles } = await import("@/lib/editingDna/coldStart");
    for (const s of startingStyles()) {
      addPreference.mockClear();
      for (const p of s.saves) expect((await decide.POST(req("POST", { add: p.add }))).status, `${s.id} ${p.choice}`).toBe(200);
      expect(addPreference.mock.calls).toEqual(s.saves.map((p) => [STORE, p.add]));
    }
  });

  it("some of the parts of what was seen: the request names them and nothing else; a no, a value, a count or a kind cannot ride along", async () => {
    const yes = await decide.POST(req("POST", { confirm: "captions.seen", parts: ["weight", "font.category", "graphics.logo_or_watermark", "palette.main"] }));
    expect(yes.status).toBe(200);
    expect(decidePattern.mock.calls).toEqual([[STORE, "captions.seen", "confirm", expect.any(Date), STORE.client, { parts: ["weight", "font.category", "graphics.logo_or_watermark", "palette.main"] }]]);
    decidePattern.mockClear();
    for (const body of [
      { reject: "captions.seen", parts: ["weight"] }, { confirm: "captions.seen", parts: [] }, { confirm: "captions.seen", parts: "weight" }, { confirm: "captions.seen", parts: [5] },
      { confirm: "captions.seen", parts: ["weight; drop"] }, { confirm: "captions.seen", parts: ["x".repeat(61)] }, { confirm: "captions.seen", parts: Array.from({ length: 41 }, (_, i) => `p${"a".repeat(i % 5)}`) },
      { confirm: "captions.seen", parts: ["weight"], value: { captions: { seen: { weight: "bold" } } } }, { confirm: "captions.seen", parts: ["weight"], count: 9 },
      // (A kind with the parts is a body of its own since slice "kinds": see "answers for one kind of video" below.)
      { confirm: "captions.seen", parts: ["weight"], replacing: ID },
    ]) {
      const bad = await decide.POST(req("POST", body));
      expect([JSON.stringify(body), bad.status]).toEqual([JSON.stringify(body), 400]);
      expect((await bad.json()).error).toMatch(/^Send one decision: /);
    }
    untouched();
  });

  it("a range of the customer's own is asked for by what it is about and two numbers; the request carries no style value, name or kind", async () => {
    // The body is the one the screen builds (lib/editingDna/rangeWords.ts), so the screen and the route cannot name it differently.
    const res = await decide.POST(req("POST", addRangeBody("pacing.durationSec", 15, 25)));
    expect(addRange.mock.calls).toEqual([[STORE, { path: "pacing.durationSec", min: 15, max: 25 }]]);
    expect((await res.json()).preference).toMatchObject({ id: ID, standing: "stated", source: "Added in My Editing Style" });
    expect(addPreference).not.toHaveBeenCalled();
    // Numbers that are missing or are not numbers are the rule's to answer, with a sentence for a person.
    addRange.mockResolvedValueOnce({ ok: false, code: "invalid", error: "Give both numbers." });
    const odd = await decide.POST(req("POST", { addRange: { path: "pacing.durationSec", min: "15" } }));
    expect([odd.status, await odd.json()]).toEqual([400, { error: "Give both numbers." }]);
    expect(addRange.mock.calls[1]).toEqual([STORE, { path: "pacing.durationSec", min: "15" }]);
    for (const m of writers) m.mockClear();
    for (const body of [
      { addRange: { path: "pacing.durationSec", min: 15, max: 25, value: { pacing: { rhythm: "fast" } } } }, { addRange: { path: "pacing.durationSec", min: 15, max: 25, name: "TEST" } },
      { addRange: { path: "pacing.durationSec", min: 15, max: 25, kind: "observed" } }, { addRange: { path: "pacing.durationSec", min: 15, max: 25 }, workspaceId: "ws-2" },
      { addRange: { path: "pacing", min: 15, max: 25 } }, { addRange: { path: "../etc", min: 15, max: 25 } }, { addRange: { min: 15, max: 25 } }, { addRange: "pacing.durationSec" },
      { addRange: { path: "pacing.durationSec", min: 15, max: 25 }, confirm: "pacing.durationSec" },
    ]) {
      const bad = await decide.POST(req("POST", body));
      expect([JSON.stringify(body), bad.status]).toEqual([JSON.stringify(body), 400]);
      expect((await bad.json()).error).toMatch(/^Send one decision: /);
    }
    untouched();
  });

  it("the three choices where a finding conflicts with the customer's own preference: each names that preference, as the screen sends it, and nothing else rides along", async () => {
    const THEIRS = "11111111-2222-4333-8444-555555555555";
    // The bodies are the ones the screen builds, so the screen and the route cannot name a choice differently.
    // With each goes what was on screen when the person chose: the two numbers found and the version of their preference.
    const SHOWN = { found: { min: 15, max: 25 }, version: 3 };
    const kept = await decide.POST(req("POST", keepMineBody("pacing.durationSec", THEIRS, SHOWN)));
    expect([kept.status, keepMine.mock.calls]).toEqual([200, [[STORE, "pacing.durationSec", THEIRS, SHOWN]]]);
    const used = await decide.POST(req("POST", adoptDiscoveredBody("pacing.durationSec", THEIRS, SHOWN)));
    expect([used.status, adoptDiscovered.mock.calls.map((c) => [c[0], c[1], c[2], c[3] instanceof Date, c[4]])]).toEqual([200, [[STORE, "pacing.durationSec", THEIRS, true, SHOWN]]]);
    // "Use discovered style" is not the plain answer: the plain answer replaces nothing, and is still refused by its own rule where something stands in the way.
    expect(decidePattern).not.toHaveBeenCalled();
    const own = await decide.POST(req("POST", customizeBody("pacing.durationSec", THEIRS, 18, 28, SHOWN)));
    expect([own.status, customizeOver.mock.calls.map((c) => [c[0], c[1], c[2], c[3], c[4] instanceof Date, c[5]])]).toEqual([200, [[STORE, "pacing.durationSec", THEIRS, { min: 18, max: 28 }, true, SHOWN]]]);
    expect((await own.json()).preference).toMatchObject({ id: ID, source: "Changed in My Editing Style" });
    // A refusal is the rule's own sentence.
    adoptDiscovered.mockResolvedValueOnce({ ok: false, code: "invalid", error: "Your preferences have changed since this was shown. Load the page again and choose again." } as never);
    const moved = await decide.POST(req("POST", adoptDiscoveredBody("pacing.durationSec", THEIRS, SHOWN)));
    expect([moved.status, await moved.json()]).toEqual([400, { error: "Your preferences have changed since this was shown. Load the page again and choose again." }]);
    for (const m of writers) m.mockClear();
    for (const body of [
      // A choice that does not say what was on screen is not a choice the screen sends, and is refused.
      { confirm: "pacing.durationSec", replacing: THEIRS }, { keepMine: { path: "pacing.durationSec", preference: THEIRS } }, { customize: { path: "pacing.durationSec", replacing: THEIRS, min: 18, max: 28 } },
      { confirm: "pacing.durationSec", replacing: THEIRS, shown: { found: { min: 15, max: 25 } } }, { confirm: "pacing.durationSec", replacing: THEIRS, shown: { found: { min: "15", max: 25 }, version: 3 } },
      { confirm: "pacing.durationSec", replacing: THEIRS, shown: { found: { min: 15, max: 25 }, version: 0 } }, { keepMine: { path: "pacing.durationSec", preference: THEIRS, shown: { found: { min: 15, max: 25 }, version: 3, value: 1 } } },
      { confirm: "pacing.durationSec", replacing: "theirs" }, { confirm: "pacing.durationSec", replacing: THEIRS, value: { pacing: { durationSec: { min: 1, max: 2 } } } }, { confirm: "pacing.durationSec", replacing: [THEIRS] },
      { reject: "pacing.durationSec", replacing: THEIRS }, { confirm: "pacing.durationSec", replacing: THEIRS, workspaceId: "ws-2" },
      { keepMine: { path: "pacing.durationSec" } }, { keepMine: { path: "pacing.durationSec", preference: "theirs" } }, { keepMine: { path: "pacing.durationSec", preference: THEIRS, how: "customized" } }, { keepMine: "pacing.durationSec" },
      { keepMine: { path: "pacing.durationSec", preference: THEIRS }, confirm: "pacing.durationSec" },
      { customize: { path: "pacing.durationSec", min: 18, max: 28 } }, { customize: { path: "pacing.durationSec", replacing: THEIRS, min: 18, max: 28, value: { pacing: { rhythm: "fast" } } } },
      { customize: { path: "pacing.durationSec", replacing: THEIRS, min: 18, max: 28, name: "TEST" } }, { customize: { path: "pacing", replacing: THEIRS, min: 18, max: 28 } },
    ]) {
      const bad = await decide.POST(req("POST", body));
      expect([JSON.stringify(body), bad.status]).toEqual([JSON.stringify(body), 400]);
      expect((await bad.json()).error).toMatch(/^Send one decision: /);
    }
    untouched();
  });

  it("anything else is refused and nothing is changed", async () => {
    const bad: unknown[] = [
      {}, { confirm: "pacing.cutsPerMin", reject: "pacing.cutsPerMin" }, { confirm: "pacing.cutsPerMin", value: { pacing: { cutsPerMin: { min: 1, max: 2 } } } }, { confirm: { path: "pacing.cutsPerMin" } },
      { confirm: "pacing" }, { confirm: "pacing.cutsPerMin.min" }, { confirm: "../etc" }, { confirm: "" }, { confirm: 5 }, { confirm: "pacing.cutsPerMin", workspaceId: "ws-2" },
      { add: { category: "vibes", name: "TEST", value: {} } }, { add: { category: "captions", name: "", value: { captions: { style: "subtitle" } } } }, { add: { category: "captions", name: "x".repeat(121), value: { captions: { style: "subtitle" } } } },
      { add: { category: "captions", name: "TEST", value: { captions: { vibe: "clean" } } } }, { add: { category: "captions", name: "TEST", value: { captions: { style: "subtitle" } }, kind: "observed" } },
      { add: { category: "captions", name: "TEST", value: { captions: { style: "subtitle" } }, ownerId: "owner-2" } }, { add: { category: "captions", name: "TEST" } }, [], "not json", null,
    ];
    for (const body of bad) {
      const res = await decide.POST(req("POST", body));
      expect([JSON.stringify(body), res.status]).toEqual([JSON.stringify(body), 400]);
      expect((await res.json()).error).toMatch(/^Send one decision: /);
    }
    untouched();
  });
});

describe("one preference", () => {
  it("is changed or reset inside the brand the server resolved, and only a name or a value can be sent", async () => {
    const res = await one.PATCH(req("PATCH", { name: " TEST renamed ", value: { pacing: { rhythm: "fast" } } }), at());
    expect(changePreference.mock.calls).toEqual([[STORE, ID, { name: "TEST renamed", value: { pacing: { rhythm: "fast" } } }, expect.any(Date), { applyNow: false }]]);
    expect((await res.json()).preference.name).toBe("TEST renamed");
    const gone = await one.DELETE(req("DELETE"), at());
    expect(resetPreference.mock.calls).toEqual([[STORE, ID, { applyNow: false }]]);
    expect(await gone.json()).toEqual({ reset: true, setAside: false, id: ID });
    for (const m of writers) m.mockClear();
    for (const body of [{}, { kind: "explicit" }, { name: "TEST", kind: "observed" }, { name: "TEST", confidence: "high" }, { name: "TEST", workspaceId: "ws-2" }, { status: "active" }, { name: "" }, { value: { mood: {} } }, { value: "fast" }, "not json", null]) {
      const bad = await one.PATCH(req("PATCH", body), at());
      expect([JSON.stringify(body), bad.status, await bad.json()]).toEqual([JSON.stringify(body), 400, { error: "Send what to change: a name, a value, or both; or a range (two numbers) alone; or keep alone." }]);
    }
    for (const id of ["1", "not-an-id", "'; drop table editing_preferences; --"]) {
      for (const res2 of [await one.PATCH(req("PATCH", { name: "TEST" }), at(id)), await one.DELETE(req("DELETE"), at(id))]) expect([id, res2.status, await res2.json()]).toEqual([id, 404, { error: "That preference is not part of this brand." }]);
    }
    untouched();
  });
});

describe("the two numbers of one preference", () => {
  it("are changed alone, inside the brand the server resolved; nothing else can ride along", async () => {
    const res = await one.PATCH(req("PATCH", changeRangeBody(22, 28)), at());
    expect(changeRange.mock.calls).toEqual([[STORE, ID, { min: 22, max: 28 }, expect.any(Date), { applyNow: false }]]);
    expect(changePreference).not.toHaveBeenCalled();
    expect((await res.json()).preference).toMatchObject({ id: ID, source: "Changed in My Editing Style", range: { path: "pacing.cutsPerMin", min: 22, max: 28 } });
    changeRange.mockResolvedValueOnce({ ok: false, code: "invalid", error: "This preference is not a single range of numbers, so it cannot be changed here." });
    const no = await one.PATCH(req("PATCH", { range: { min: 22, max: 28 } }), at());
    expect([no.status, await no.json()]).toEqual([400, { error: "This preference is not a single range of numbers, so it cannot be changed here." }]);
    // A missing number reaches the rule, which says so in a sentence for a person.
    changeRange.mockResolvedValueOnce({ ok: false, code: "invalid", error: "Give both numbers." });
    const half = await one.PATCH(req("PATCH", { range: { min: 22 } }), at());
    expect([half.status, await half.json(), changeRange.mock.calls[2]]).toEqual([400, { error: "Give both numbers." }, [STORE, ID, { min: 22 }, expect.any(Date), { applyNow: false }]]);
    for (const m of writers) m.mockClear();
    for (const body of [
      { range: { min: 22, max: 28 }, name: "TEST" }, { range: { min: 22, max: 28 }, value: { pacing: { rhythm: "fast" } } }, { range: { min: 22, max: 28, path: "pacing.durationSec" } },
      { range: { min: 22, max: 28, kind: "explicit" } }, { range: [22, 28] }, { range: "22-28" }, { range: { min: 22, max: 28 }, workspaceId: "ws-2" },
    ]) {
      const bad = await one.PATCH(req("PATCH", body), at());
      expect([JSON.stringify(body), bad.status, await bad.json()]).toEqual([JSON.stringify(body), 400, { error: "Send what to change: a name, a value, or both; or a range (two numbers) alone; or keep alone." }]);
    }
    untouched();
  });
});

describe("staging: nothing is done to a preference a cut reads unless the request says now", () => {
  it("a removal carries nothing, or now alone; what was done is said back", async () => {
    const { removeNowBody, keepBody } = await import("@/lib/editingDna/rangeWords");
    resetPreference.mockResolvedValueOnce({ ok: true, data: { preference: PREF, setAside: true } });
    const staged = await one.DELETE(req("DELETE"), at());
    expect(resetPreference.mock.calls[0]).toEqual([STORE, ID, { applyNow: false }]);
    expect(await staged.json()).toEqual({ reset: false, setAside: true, id: ID });
    // The body the screen builds for "Remove now".
    const now = await one.DELETE(req("DELETE", removeNowBody()), at());
    expect(resetPreference.mock.calls[1]).toEqual([STORE, ID, { applyNow: true }]);
    expect(await now.json()).toEqual({ reset: true, setAside: false, id: ID });
    for (const m of writers) m.mockClear();
    for (const body of [{ now: false }, { now: "yes" }, { now: true, id: "x" }, { applyNow: true }, { workspaceId: "ws-2" }, [], "not json", 5]) {
      const bad = await one.DELETE(req("DELETE", body), at());
      expect([JSON.stringify(body), bad.status, await bad.json()]).toEqual([JSON.stringify(body), 400, { error: "Send nothing with a removal, or now alone." }]);
    }
    untouched();
    // Keeping one that was set aside: the screen's body, and nothing beside it.
    const kept = await one.PATCH(req("PATCH", keepBody()), at());
    expect(keepPreference.mock.calls).toEqual([[STORE, ID]]);
    expect((await kept.json()).preference).toMatchObject({ id: ID });
    for (const m of writers) m.mockClear();
    for (const body of [{ keep: false }, { keep: true, now: true }, { keep: true, name: "TEST" }, { keep: true, range: { min: 1, max: 2 } }]) {
      const bad = await one.PATCH(req("PATCH", body), at());
      expect([JSON.stringify(body), bad.status]).toEqual([JSON.stringify(body), 400]);
    }
    untouched();
  });

  it("a change says now only as the screen sends it, and now reaches the rule as that and nothing else", async () => {
    await one.PATCH(req("PATCH", changeRangeBody(22, 28, true)), at());
    expect(changeRange.mock.calls[0]).toEqual([STORE, ID, { min: 22, max: 28 }, expect.any(Date), { applyNow: true }]);
    await one.PATCH(req("PATCH", { name: "TEST renamed", now: true }), at());
    expect(changePreference.mock.calls[0]).toEqual([STORE, ID, { name: "TEST renamed", value: undefined }, expect.any(Date), { applyNow: true }]);
    for (const m of writers) m.mockClear();
    for (const body of [{ range: { min: 22, max: 28 }, now: false }, { range: { min: 22, max: 28 }, now: 1 }, { range: { min: 22, max: 28, now: true } }, { name: "TEST", now: "true" }, { now: true }]) {
      const bad = await one.PATCH(req("PATCH", body), at());
      expect([JSON.stringify(body), bad.status]).toEqual([JSON.stringify(body), 400]);
    }
    untouched();
  });
});

describe("confirming the profile", () => {
  it("is done for the brand the server resolved, and says only when it was confirmed", async () => {
    for (const body of [undefined, {}, "", "  ", "null"]) {
      confirmProfile.mockClear();
      const yes = await confirm.POST(req("POST", body));
      expect(confirmProfile.mock.calls, JSON.stringify(body)).toEqual([[STORE]]);
      expect(await yes.json()).toEqual({ confirmedAt: "2026-12-03T10:00:00.000Z" });
    }
    const back = await confirm.DELETE(req("DELETE"));
    expect(clearConfirmation.mock.calls).toEqual([[STORE]]);
    expect(await back.json()).toEqual({ confirmedAt: null });
  });

  it("a request that names anything is refused and nothing is written: a date, a brand, an owner, a list, words that are not JSON", async () => {
    confirmProfile.mockClear(); clearConfirmation.mockClear();
    for (const body of [{ confirmedAt: "1999-01-01T00:00:00.000Z" }, { workspaceId: "ws-2" }, { ownerId: "owner-2" }, [], "not json", 5, "\"yes\""]) {
      for (const call of [() => confirm.POST(req("POST", body)), () => confirm.DELETE(req("DELETE", body))]) {
        const res = await call();
        expect([JSON.stringify(body), res.status, await res.json()]).toEqual([JSON.stringify(body), 400, { error: "Confirming takes no fields: send nothing." }]);
      }
    }
    expect(confirmProfile).not.toHaveBeenCalled();
    expect(clearConfirmation).not.toHaveBeenCalled();
  });
});

describe("the order of the checks past the gate", () => {
  it("a request over the limit is told so before its id or its body is looked at, on every route", async () => {
    const limited = () => perUserLimit.mockResolvedValueOnce(new Response(JSON.stringify({ error: "TEST limited" }), { status: 429 }));
    const tries: [string, () => Promise<Response>][] = [
      ["decide, a body that is not a decision", () => decide.POST(req("POST", { nothing: 1 }))],
      ["decide, not JSON", () => decide.POST(req("POST", "not json"))],
      ["change, an id that is not one", () => one.PATCH(req("PATCH", { name: "TEST" }), at("not-an-id"))],
      ["change, a body that changes nothing", () => one.PATCH(req("PATCH", {}), at())],
      ["reset, an id that is not one", () => one.DELETE(req("DELETE"), at("not-an-id"))],
      ["confirm, a body that names something", () => confirm.POST(req("POST", { workspaceId: "ws-2" }))],
    ];
    for (const [name, call] of tries) { limited(); expect([name, (await call()).status]).toEqual([name, 429]); }
    untouched();
  });

  it("an id that is not one is answered before the body is read", async () => {
    const res = await one.PATCH(req("PATCH", "not json"), at("not-an-id"));
    expect([res.status, await res.json()]).toEqual([404, { error: "That preference is not part of this brand." }]);
    untouched();
  });
});

describe("what a person is told when something cannot be done", () => {
  it("a rule of the style schema is said without the field's name in front; the store's fixed sentences are passed on as they are", async () => {
    const { plain } = await import("@/lib/editingDna/routeAnswers");
    expect(plain("value: The value must describe captions only.")).toBe("The value must describe captions only.");
    expect(plain("value.captions.style: Invalid option; name: Too long")).toBe("Invalid option; Too long");
    // The sentence that names the customer's own preference quotes their words, whatever they wrote: it is passed on whole.
    for (const fixed of ["A decision about a brand's editing style is made by a person; no one was named.", 'You already have a preference of your own about this ("TEST mine: fast"). Change or remove that one first.', 'You already have a preference of your own about this ("fast; Note: big; value: x"). Change or remove that one first.', "This brand's videos do not agree on that, so there is nothing to confirm or reject."]) expect(plain(fixed)).toBe(fixed);
    addPreference.mockResolvedValueOnce({ ok: false, code: "invalid", error: "value: The value must describe captions only." });
    const res = await decide.POST(req("POST", { add: { category: "captions", name: "TEST", value: { captions: { style: "subtitle" } } } }));
    expect([res.status, await res.json()]).toEqual([400, { error: "The value must describe captions only." }]);
  });

  it("what comes back never holds an owner, a version or where a piece of evidence points", async () => {
    for (const res of [await decide.POST(req("POST", { confirm: "pacing.cutsPerMin" })), await one.PATCH(req("PATCH", { name: "TEST" }), at()), await confirm.POST(req("POST"))]) {
      expect(JSON.stringify(await res.json())).not.toMatch(/userId|owner-1|workspaceId|"version"|TEST internal ref|isSynthetic|"cost"|confirmedBy/);
    }
  });

  it("the store's own reasons are passed on as they are; anything from the database is not", async () => {
    decidePattern.mockResolvedValueOnce({ ok: false, code: "invalid", error: "This brand's videos do not agree on that, so there is nothing to confirm or reject." });
    const noUsual = await decide.POST(req("POST", { confirm: "pacing.openingShotSec" }));
    expect([noUsual.status, await noUsual.json()]).toEqual([400, { error: "This brand's videos do not agree on that, so there is nothing to confirm or reject." }]);
    decidePattern.mockResolvedValueOnce({ ok: false, code: "not_found", error: "There is no pattern for that in this brand's videos right now." });
    expect((await decide.POST(req("POST", { reject: "typography.font" }))).status).toBe(404);
    resetPreference.mockResolvedValueOnce({ ok: false, code: "not_found", error: "That preference is not part of this brand." });
    expect((await one.DELETE(req("DELETE"), at())).status).toBe(404);
    confirmProfile.mockResolvedValueOnce({ ok: false, code: "invalid", error: "SOCIA is still studying this brand's videos. The profile can be confirmed when it is ready for review." });
    expect((await confirm.POST(req("POST"))).status).toBe(400);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const [mock, call] of [
        [addPreference, () => decide.POST(req("POST", { add: { category: "captions", name: "TEST", value: { captions: { style: "subtitle" } } } }))],
        [changePreference, () => one.PATCH(req("PATCH", { name: "TEST" }), at())],
        [resetPreference, () => one.DELETE(req("DELETE"), at())],
        [confirmProfile, () => confirm.POST(req("POST"))],
        [clearConfirmation, () => confirm.DELETE(req("DELETE"))],
      ] as const) {
        for (const code of ["db", "downgrade", "no_brand"]) {
          mock.mockResolvedValueOnce({ ok: false, code, error: "SOCIA couldn't save the editing knowledge: TEST permission denied for table editing_preferences" });
          const res = await call();
          expect([code, res.status, await res.json()]).toEqual([code, 502, { error: "SOCIA couldn't save that just now. Try again in a minute." }]);
        }
      }
      expect(spy).toHaveBeenCalledTimes(15);
    } finally { spy.mockRestore(); }
  });
});

const { KINDS_OFF, KIND_BRAND_ONLY } = await import("@/lib/editingKnowledge/kindsFlag");
describe("answers for one kind of video (slice \"kinds\")", () => {
  const kindBodies = [
    { confirm: "pacing.cutsPerMin", kind: "TEST Recipes" }, { reject: "pacing.cutsPerMin", kind: "TEST Recipes" },
    { confirm: "captions.seen", kind: "TEST Recipes", parts: ["weight"] }, { confirm: "pacing.cutsPerMin", kind: "TEST talking" },
  ];
  afterEach(() => { vi.unstubAllEnvs(); });

  it("with EDITING_DNA_KINDS not exactly 1, read at the moment of use, no body that names a kind is honoured: the fixed sentence, and nothing is read or changed", async () => {
    for (const value of [undefined, "", "0", "true", "yes", "11", " 1 "]) {
      if (value === undefined) vi.stubEnv("EDITING_DNA_KINDS", undefined as unknown as string); else vi.stubEnv("EDITING_DNA_KINDS", value);
      for (const body of kindBodies) {
        const res = await decide.POST(req("POST", body));
        expect([String(value), JSON.stringify(body), res.status, await res.json()]).toEqual([String(value), JSON.stringify(body), 400, { error: KINDS_OFF }]);
      }
    }
    untouched();
  });

  it("switched on: the kind is handed on as sent, the server works out everything else; the brand is the one the server resolved", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    await decide.POST(req("POST", { confirm: "pacing.cutsPerMin", kind: "TEST Recipes" }));
    await decide.POST(req("POST", { reject: "pacing.opening", kind: "TEST Recipes" }));
    await decide.POST(req("POST", { confirm: "captions.seen", kind: "test recipes", parts: ["weight", "font.category"] }));
    expect(decidePattern.mock.calls).toEqual([
      [STORE, "pacing.cutsPerMin", "confirm", expect.any(Date), STORE.client, { kind: "TEST Recipes" }],
      [STORE, "pacing.opening", "reject", expect.any(Date), STORE.client, { kind: "TEST Recipes" }],
      [STORE, "captions.seen", "confirm", expect.any(Date), STORE.client, { kind: "test recipes", parts: ["weight", "font.category"] }],
    ]);
    // The database refusing a kind entry (the SQL not run) is the decision's own fixed sentence, passed on as it is.
    decidePattern.mockResolvedValueOnce({ ok: false, code: "invalid", error: KINDS_OFF });
    const refused = await decide.POST(req("POST", { confirm: "pacing.cutsPerMin", kind: "TEST Recipes" }));
    expect([refused.status, await refused.json()]).toEqual([400, { error: KINDS_OFF }]);
    // A kind the rows do not name is the decision's not found, said as it is.
    decidePattern.mockResolvedValueOnce({ ok: false, code: "not_found", error: "There is no kind of video by that name in this brand's videos right now." });
    const none = await decide.POST(req("POST", { confirm: "pacing.cutsPerMin", kind: "TEST never" }));
    expect([none.status, await none.json()]).toEqual([404, { error: "There is no kind of video by that name in this brand's videos right now." }]);
  });

  it("switched on or not: a kind cannot carry a value, a count, a brand or a scope of its own, and is a short string", async () => {
    for (const on of ["1", "0"]) {
      vi.stubEnv("EDITING_DNA_KINDS", on);
      for (const body of [
        { confirm: "pacing.cutsPerMin", kind: "x".repeat(401) }, { confirm: "pacing.cutsPerMin", kind: 5 }, { confirm: "pacing.cutsPerMin", kind: null }, { confirm: "pacing.cutsPerMin", kind: ["TEST"] },
        { confirm: "pacing.cutsPerMin", kind: "TEST", value: { pacing: { cutsPerMin: { min: 1, max: 2 } } } }, { confirm: "pacing.cutsPerMin", kind: "TEST", count: 9 },
        { confirm: "pacing.cutsPerMin", kind: "TEST", workspaceId: "ws-2" }, { confirm: "pacing.cutsPerMin", kind: "TEST", formats: ["kind:other"] },
        { reject: "captions.seen", kind: "TEST", parts: ["weight"] }, { confirm: "captions.seen", kind: "TEST", parts: [] }, { add: { category: "captions", name: "TEST", value: { captions: { style: "subtitle" } }, kind: "TEST" } },
      ]) {
        const res = await decide.POST(req("POST", body));
        expect([on, JSON.stringify(body), res.status]).toEqual([on, JSON.stringify(body), 400]);
        expect((await res.json()).error).toMatch(/^Send one decision: /);
      }
    }
    untouched();
  });

  it("the three choices for a conflict are for the brand as a whole: sent with a kind, they say so and nothing is changed", async () => {
    for (const on of ["1", "0"]) {
      vi.stubEnv("EDITING_DNA_KINDS", on);
      for (const body of [
        { keepMine: { path: "pacing.durationSec", preference: ID, shown: { found: null, version: 1 }, kind: "TEST Recipes" } },
        { customize: { path: "pacing.durationSec", replacing: ID, min: 18, max: 28, shown: { found: null, version: 1 }, kind: "TEST Recipes" } },
        { confirm: "pacing.durationSec", replacing: ID, shown: { found: null, version: 1 }, kind: "TEST Recipes" },
      ]) {
        const res = await decide.POST(req("POST", body));
        expect([on, res.status, await res.json()]).toEqual([on, 400, { error: KIND_BRAND_ONLY }]);
      }
    }
    untouched();
  });

  it("a Member, a visitor signed out and an account the feature is off for are turned away before a kind is even looked at", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const body = { confirm: "pacing.cutsPerMin", kind: "TEST Recipes" };
    state.role = "member";
    expect((await decide.POST(req("POST", body))).status).toBe(403);
    state.role = "owner";
    state.on = false;
    expect((await decide.POST(req("POST", body))).status).toBe(404);
    state.on = true;
    state.user = null;
    expect((await decide.POST(req("POST", body))).status).toBe(401);
    untouched();
  });
});
