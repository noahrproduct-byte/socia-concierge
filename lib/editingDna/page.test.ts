// Who gets the My editing style page, and what a failed load shows (./page.ts). The gate's own decision is tested on
// the real database (supabase/tests/editingDnaGate.test.ts); here it is a stand-in, so what is tested is what the page
// does with each answer, and that nothing of a brand's profile is read for anyone the gate turned away.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const access = { value: { state: "off" } as unknown };
vi.mock("./routeGate", () => ({ dnaAccess: async () => access.value }));
const getProfile = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: null }) as unknown);
const listVideos = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: [] }) as unknown);
const listSetAside = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: [] }) as unknown);
const listKept = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: [] }) as unknown);
const listPreferences = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: [] }) as unknown);
const TOO_MANY_VIDEOS = "TEST more videos than are read at once";
vi.mock("./store", () => ({ TOO_MANY_VIDEOS, getProfile: (...a: unknown[]) => getProfile(...a), listVideos: (...a: unknown[]) => listVideos(...a), listSetAside: (...a: unknown[]) => listSetAside(...a), listKept: (...a: unknown[]) => listKept(...a) }));
vi.mock("@/lib/editingKnowledge/store", () => ({ listPreferences: (...a: unknown[]) => listPreferences(...a) }));

// Whether the brand's saved video settings speak of captions: the real question of when to ask, a stand-in for the read.
const savedCaptionsFor = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: false }) as unknown);
vi.mock("./savedStyleLoad", async (orig) => ({ ...(await orig<Record<string, unknown>>()), savedCaptionsFor: (...a: unknown[]) => savedCaptionsFor(...a) }));

const svcMade = vi.fn(() => ({ tag: "service" }) as object | null);
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => svcMade() }));
const enabled = vi.fn(async (..._a: unknown[]) => true);
vi.mock("./runDeps", () => ({ runDeps: (svc: unknown) => ({ svc, enabled: (...a: unknown[]) => enabled(...a) }) }));

const { editingStylePage, editingStyleLinked } = await import("./page");
const { SAYS } = await import("./supportLevel");
const STORE = { client: { tag: "service" }, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" };
const OK = { state: "ok", ctx: {}, brand: { ownerId: "owner-1", wsId: "ws-1" }, deps: {}, store: STORE };
const prefRow = (value: unknown) => ({
  id: "33333333-3333-4333-8333-333333333333", workspaceId: "ws-1", category: "captions", name: "TEST row", kind: "explicit", confidence: "confirmed", status: "active",
  value, formats: [], platforms: [], projectId: null, source: "Confirmed in My Editing Style", evidence: [], updatedAt: "2026-12-06T10:00:00.000Z", createdAt: "2026-12-06T10:00:00.000Z", version: 1,
});
const nothingRead = () => { for (const m of [getProfile, listVideos, listPreferences]) expect(m).not.toHaveBeenCalled(); };

beforeEach(() => { for (const m of [getProfile, listVideos, listPreferences]) m.mockClear(); });

describe("the My editing style page", () => {
  it("anyone the gate turns away is shown nothing of the profile, and nothing is read for them", async () => {
    for (const [state, show] of [["signed_out", "sign_in"], ["off", "not_found"], ["member", "member"]] as const) {
      access.value = { state, ctx: {} };
      expect(await editingStylePage()).toEqual({ show });
    }
    nothingRead();
  });

  it("the owner or an Admin gets the profile, read for the brand the gate resolved and nothing else", async () => {
    access.value = OK;
    const page = await editingStylePage();
    // The video rows are read once: the reader of what a look saw is handed the same rows (./seenFindingsLoad.ts).
    for (const m of [getProfile, listVideos, listPreferences]) expect(m.mock.calls).toEqual([[STORE]]);
    expect(page).toMatchObject({ show: "screen", view: { run: { status: "none" }, confirmedAt: null, videos: [], preferences: [], counts: { counted: 0 }, seen: null } });
  });

  it("every date on the screen is said in one time zone: the reader's own as their browser last reported it, or UTC, and reading it never fails the page", async () => {
    const asked: unknown[][] = [];
    const clientSaying = (answer: () => unknown) => ({ from: (t: string) => ({ select: (c: string) => ({ eq: (k: string, v: string) => ({ maybeSingle: async () => { asked.push([t, c, k, v]); return answer(); } }) }) }) });
    const zoneWith = async (answer: () => unknown, viewerId: string | undefined = "viewer-1") => {
      access.value = { ...OK, store: { ...STORE, viewerId, client: clientSaying(answer) } };
      const page = await editingStylePage();
      return page.show === "screen" ? page.timeZone : page.show;
    };
    expect(await zoneWith(() => ({ data: { brand_detail: { timezone: "America/Chicago" } } }))).toBe("America/Chicago");
    // The reader's own row, not the owner's: an Admin reads dates in their own zone.
    expect(asked).toEqual([["profiles", "brand_detail", "user_id", "viewer-1"]]);
    expect(await zoneWith(() => ({ data: { brand_detail: { timezone: "Not/AZone" } } }))).toBe("UTC");
    expect(await zoneWith(() => ({ data: { brand_detail: {} } }))).toBe("UTC");
    expect(await zoneWith(() => ({ data: null }))).toBe("UTC");
    expect(await zoneWith(() => { throw new Error("TEST profiles could not be read"); })).toBe("UTC");
    asked.length = 0;
    expect(await zoneWith(() => ({ data: { brand_detail: { timezone: "America/Chicago" } } }), "")).toBe("UTC");
    expect(asked).toEqual([]);
    // A stand-in with no database at all (the other tests here) still gets the screen.
    access.value = OK;
    expect(await editingStylePage()).toMatchObject({ show: "screen", timeZone: "UTC" });
  });

  it("the saved video settings are read only for a profile that holds something about the captions as seen, and a profile for which they cannot be read is not shown in part", async () => {
    access.value = OK;
    savedCaptionsFor.mockClear();
    // Nothing about the captions as seen: not asked.
    listPreferences.mockResolvedValueOnce({ ok: true, data: [prefRow({ captions: { placement: { slot: "top" } } })] });
    expect((await editingStylePage()).show).toBe("screen");
    expect(savedCaptionsFor).not.toHaveBeenCalled();
    // An answer about the captions as seen: asked once, for the brand the gate resolved; the row is then told the truth.
    const seenRow = prefRow({ captions: { seen: { position: "top" } } });
    listPreferences.mockResolvedValueOnce({ ok: true, data: [seenRow] });
    savedCaptionsFor.mockResolvedValueOnce({ ok: true, data: true });
    const told = await editingStylePage();
    expect(savedCaptionsFor.mock.calls).toEqual([[STORE]]);
    expect(told.show === "screen" && told.view.preferences[0].level).toMatchObject({ level: "saved", says: SAYS.savedByStyle });
    listPreferences.mockResolvedValueOnce({ ok: true, data: [seenRow] });
    const free = await editingStylePage();
    expect(free.show === "screen" && free.view.preferences[0].level?.level).toBe("partly");
    // It cannot be read: the page does not guess. The reason goes to the log only.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      listPreferences.mockResolvedValueOnce({ ok: true, data: [seenRow] });
      savedCaptionsFor.mockResolvedValueOnce({ ok: false, error: "TEST workspaces could not be read" });
      expect(await editingStylePage()).toEqual({ show: "not_loaded" });
      expect(String(spy.mock.calls[0])).toContain("TEST workspaces");
    } finally { spy.mockRestore(); }
  });

  it("a brand with more videos than are read at once is told that, not told to load the page again", async () => {
    access.value = OK;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      listVideos.mockResolvedValueOnce({ ok: false, code: "db", error: TOO_MANY_VIDEOS });
      expect(await editingStylePage()).toEqual({ show: "too_many" });
      // Only that one failure: any other failure of the videos, and that failure of anything else, is a failed load.
      listVideos.mockResolvedValueOnce({ ok: false, code: "db", error: "TEST something else" });
      expect(await editingStylePage()).toEqual({ show: "not_loaded" });
      getProfile.mockResolvedValueOnce({ ok: false, code: "db", error: TOO_MANY_VIDEOS });
      expect(await editingStylePage()).toEqual({ show: "not_loaded" });
    } finally { spy.mockRestore(); }
  });

  it("a load that fails is that and no more, whichever part failed: the reason goes to the log only", async () => {
    access.value = OK;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const m of [getProfile, listVideos, listPreferences]) {
        m.mockResolvedValueOnce({ ok: false, code: "db", error: "TEST relation editing_dna_videos does not exist" });
        expect(await editingStylePage()).toEqual({ show: "not_loaded" });
      }
      expect(spy).toHaveBeenCalledTimes(3);
      expect(String(spy.mock.calls[0])).toContain("TEST relation");
    } finally { spy.mockRestore(); }
  });
});

describe("whether Settings links to the page", () => {
  const owner = { ownerId: "owner-1", workspace: { id: "ws-1" }, role: "owner" } as never;
  beforeEach(() => { svcMade.mockClear(); enabled.mockClear(); enabled.mockResolvedValue(true); svcMade.mockReturnValue({ tag: "service" }); vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("with the server's setting off: no, with nothing read and no server access made", async () => {
    for (const value of ["", "0", "true"]) { vi.stubEnv("EDITING_KNOWLEDGE", value); expect(await editingStyleLinked(owner), value).toBe(false); }
    expect(svcMade).not.toHaveBeenCalled();
    expect(enabled).not.toHaveBeenCalled();
  });

  it("only for the brand's owner or an Admin, on a brand the switch is on for, asked for the brand the server resolved", async () => {
    expect(await editingStyleLinked(owner)).toBe(true);
    expect(enabled.mock.calls).toEqual([[{ ownerId: "owner-1", wsId: "ws-1" }]]);
    expect(await editingStyleLinked({ ownerId: "owner-1", workspace: { id: "ws-1" }, role: "admin" } as never)).toBe(true);
    enabled.mockClear();
    expect(await editingStyleLinked({ ownerId: "owner-1", workspace: { id: "ws-1" }, role: "member" } as never)).toBe(false);
    expect(await editingStyleLinked({ ownerId: "owner-1", workspace: null, role: "owner" } as never)).toBe(false);
    expect(enabled).not.toHaveBeenCalled();
    enabled.mockResolvedValue(false);
    expect(await editingStyleLinked(owner)).toBe(false);
  });

  it("never holds Settings up: a switch that fails, cannot be reached, or does not answer in time is no link", async () => {
    enabled.mockRejectedValueOnce(new Error("TEST the list could not be read"));
    expect(await editingStyleLinked(owner)).toBe(false);
    svcMade.mockReturnValueOnce(null);
    expect(await editingStyleLinked(owner)).toBe(false);
    svcMade.mockImplementationOnce(() => { throw new Error("TEST no access"); });
    expect(await editingStyleLinked(owner)).toBe(false);
    enabled.mockImplementationOnce(() => new Promise(() => {}));
    const started = Date.now();
    expect(await editingStyleLinked(owner, { timeoutMs: 50 })).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("left to itself the wait is 1.5 seconds, the same as a cut's own knowledge: no answer before that, no link at it", async () => {
    vi.useFakeTimers();
    try {
      enabled.mockImplementationOnce(() => new Promise(() => {}));
      let answer: boolean | "waiting" = "waiting";
      void editingStyleLinked(owner).then((a) => { answer = a; });
      await vi.advanceTimersByTimeAsync(1499);
      expect(answer).toBe("waiting");
      await vi.advanceTimersByTimeAsync(1);
      expect(answer).toBe(false);
      // An answer that comes in time is the answer, and the wait is not left running.
      expect(await editingStyleLinked(owner)).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
