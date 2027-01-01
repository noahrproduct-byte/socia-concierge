import { describe, expect, it } from "vitest";
import { SETUP_STEPS, setupName, setupView, whatToStart, type SetupFacts, type SetupStepId, type Started } from "./welcomeSetup";
import { buildPreferences, preferencesKey } from "./preferences";
import type { ScanCounts } from "./nicheScan/plan";
import type { IgMediaItem } from "./instagramSync";

const NOW = new Date("2027-01-01T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const counts = (c: Partial<ScanCounts> = {}): ScanCounts => ({ accounts: 0, accountsRead: 0, reelsRead: 0, proven: 0, toWatch: 0, watched: 0, patterns: 0, ...c } as ScanCounts);
const GROWTH = { main_goal: "followers" as const };
const KEY = preferencesKey({ mediaCount: 40, growth: GROWTH });
const prefs = (media: IgMediaItem[] = [], growth: typeof GROWTH | null = GROWTH) => buildPreferences({ media, growth, tz: "UTC", now: NOW, key: KEY });
const flat = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, media_type: i % 2 ? "VIDEO" : "IMAGE", like_count: 50, timestamp: ago(60 * (i + 1) * 24), caption: "x" }) as IgMediaItem);
const job = (status: "queued" | "running" | "done" | "failed", min = 1) => ({ status, createdAt: ago(min), startedAt: ago(min), finishedAt: status === "done" || status === "failed" ? ago(min) : null });

/** A brand that finished everything, seen by its owner. */
const done = (): SetupFacts => ({
  brandName: "Salvo's Pizza",
  accounts: [{ platform: "instagram", handle: "salvoshermitage", synced: true, connectedAt: ago(60) }],
  brandRead: true, strategy: true,
  insights: { ...job("done", 30), found: 4 },
  scan: { ...job("done", 50), size: "full", phase: "done", counts: counts({ reelsRead: 120, accountsRead: 18 }) },
  playbookFresh: true, niche: "Food & Restaurant", fullScanAllowed: null,
  preferences: prefs(), prefsKey: KEY,
  note: job("done", 5),
  aiAvailable: true, aiOver: false,
  plan: { building: false }, firstPlanGiven: true, firstPlanStarted: false,
  canStart: true, spent: { insights: false, scan: false, note: false },
});
const view = (f: Partial<SetupFacts>, started: Started = {}) => setupView({ ...done(), ...f }, NOW, started);
const stepOf = (f: Partial<SetupFacts>, id: SetupStepId, started: Started = {}) => view(f, started).steps.find((s) => s.id === id)!;
const everyFacts = (): Partial<SetupFacts>[] => [
  {}, { accounts: [] }, { note: null }, { insights: null }, { preferences: null }, { plan: null, firstPlanGiven: false, strategy: false },
  { canStart: false, note: null, preferences: null, insights: null }, { spent: { insights: true, scan: true, note: true }, note: null, insights: null },
  { accounts: [{ platform: "instagram", handle: "a", synced: false, connectedAt: ago(2) }], note: null, preferences: null, insights: null },
];

describe("the welcome's setup steps", () => {
  it("lists the seven steps in order, and is ready only when none is running or waiting", () => {
    const v = view({});
    expect(v.steps.map((s) => s.id)).toEqual([...SETUP_STEPS]);
    expect(v.steps.every((s) => s.state === "done" && s.reason === null)).toBe(true);
    expect(v.ready).toBe(true);
    expect(view({ note: null }).ready).toBe(false);
    // A step that can't happen now doesn't hold the welcome up.
    expect(view({ note: job("failed") }).ready).toBe(true);
  });

  it("gives every step a machine reason unless done, and a plain sentence-case detail without em dashes", () => {
    for (const f of everyFacts()) for (const s of view(f).steps) {
      if (s.state !== "done") expect(s.reason, `${s.id} ${s.state}`).not.toBeNull();
      if (s.detail) expect(s.detail, s.id).toMatch(/^[A-Z0-9@]/);
      expect(s.detail ?? "", s.id).not.toMatch(/—/);
    }
  });

  it("says waiting only when a step before it is running or the owner's POST would start it now", () => {
    for (const f of everyFacts()) {
      const facts = { ...done(), ...f };
      const todo = whatToStart(facts, NOW);
      for (const s of setupView(facts, NOW).steps.filter((x) => x.state === "waiting")) {
        if (s.reason === "upstream") continue;
        expect(s.reason, s.id).toBe("starting");
        const starts = { content: todo.content, preferences: todo.preferences, manager: todo.manager } as Record<string, boolean>;
        expect(starts[s.id], `${s.id} says starting`).toBe(true);
      }
    }
  });
});

describe("the name", () => {
  it("is the brand's name, else the first connected handle with @, else nothing", () => {
    expect(setupName({ brandName: " Salvo's Pizza ", accounts: [] })).toBe("Salvo's Pizza");
    const accounts = [
      { platform: "youtube" as const, handle: "@salvotube", synced: true, connectedAt: null },
      { platform: "instagram" as const, handle: null, synced: true, connectedAt: null },
    ];
    expect(setupName({ brandName: "", accounts })).toBe("@salvotube");
    expect(setupName({ brandName: null, accounts: [{ ...accounts[1], handle: "salvoshermitage" }, accounts[0]] })).toBe("@salvoshermitage");
    expect(view({ brandName: null, accounts: [] }).name).toBeNull();
  });
});

describe("with no account connected", () => {
  it("says so with reason no_account, and starts nothing that needs one", () => {
    const f: Partial<SetupFacts> = { accounts: [], brandRead: false, strategy: false, insights: null, note: null, preferences: null, plan: null, firstPlanGiven: false };
    expect(stepOf(f, "presence")).toEqual({ id: "presence", state: "none", detail: "No account connected yet", reason: "no_account", progress: null });
    expect(stepOf(f, "brand")).toMatchObject({ state: "none", reason: "no_account" });
    expect(stepOf(f, "content")).toMatchObject({ state: "none", reason: "no_account" });
    expect(whatToStart({ ...done(), ...f }, NOW)).toMatchObject({ preferences: true, content: false, fullScan: false });
  });
});

describe("each step", () => {
  it("presence: done once an account has been read, running just after connecting, not_read when it never was", () => {
    expect(stepOf({}, "presence")).toMatchObject({ state: "done", detail: "Instagram connected" });
    const two = [{ platform: "instagram" as const, handle: "a", synced: true, connectedAt: null }, { platform: "youtube" as const, handle: "b", synced: true, connectedAt: null }];
    expect(stepOf({ accounts: two }, "presence").detail).toBe("Instagram and YouTube connected");
    const fresh = [{ platform: "instagram" as const, handle: "a", synced: false, connectedAt: ago(2) }];
    expect(stepOf({ accounts: fresh }, "presence")).toMatchObject({ state: "running", reason: "reading", detail: "Reading your Instagram account" });
    expect(stepOf({ accounts: [{ ...fresh[0], connectedAt: ago(60) }] }, "presence")).toMatchObject({ state: "none", reason: "not_read", detail: "Instagram is connected but hasn't been read yet" });
  });

  it("brand: done with the brand read or a strategy, running while the first plan writes the strategy", () => {
    expect(stepOf({ strategy: false }, "brand")).toMatchObject({ state: "done", detail: "Brand read from your accounts" });
    expect(stepOf({ brandRead: false }, "brand")).toMatchObject({ state: "done", detail: "Strategy saved" });
    expect(stepOf({ brandRead: false, strategy: false, plan: null, firstPlanGiven: false, firstPlanStarted: true }, "brand")).toMatchObject({ state: "running" });
    expect(stepOf({ brandRead: false, strategy: false }, "brand")).toMatchObject({ state: "none", reason: "not_read" });
  });

  it("content: done with the findings, running while read, starting only when the owner's POST starts it", () => {
    expect(stepOf({}, "content")).toMatchObject({ state: "done", detail: "4 findings from your posts" });
    expect(stepOf({ insights: { ...done().insights!, found: 0 } }, "content").detail).toBe("Nothing stood out yet");
    expect(stepOf({ insights: job("running") }, "content")).toMatchObject({ state: "running" });
    expect(stepOf({ insights: null }, "content")).toMatchObject({ state: "waiting", reason: "starting" });
    expect(stepOf({ insights: job("failed") }, "content")).toMatchObject({ state: "waiting", detail: "Reading your posts again" });
    expect(stepOf({ insights: job("running", 60) }, "content", {})).toMatchObject({ state: "waiting", reason: "starting" });
    expect(stepOf({ insights: null }, "content", { content: "started" })).toMatchObject({ state: "running" });
    expect(stepOf({ insights: null }, "content", { content: "refused" })).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ insights: null, canStart: false }, "content")).toMatchObject({ state: "none", reason: "not_owner", detail: "Your brand's owner starts this" });
    expect(stepOf({ insights: job("failed"), canStart: false }, "content")).toMatchObject({ state: "none", reason: "failed" });
    expect(stepOf({ insights: null, spent: { insights: true, scan: false, note: false } }, "content")).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ insights: null, accounts: [{ platform: "instagram", handle: "a", synced: false, connectedAt: ago(2) }] }, "content")).toMatchObject({ state: "waiting", reason: "upstream" });
  });

  it("trends: the scan's own phase and count while it runs, done when it finished, none when it stopped; never waiting", () => {
    const running = { ...job("running"), size: "full" as const };
    expect(stepOf({ scan: { ...running, phase: "read", counts: counts({ accounts: 12 }) } }, "trends")).toEqual({ id: "trends", state: "running", detail: "Reading their recent Reels and Shorts", reason: "reading", progress: null });
    expect(stepOf({ scan: { ...running, phase: "watch", counts: counts({ toWatch: 12, watched: 5 }) } }, "trends")).toMatchObject({ state: "running", progress: { done: 5, total: 12 } });
    expect(stepOf({}, "trends")).toMatchObject({ state: "done", detail: "120 Reels read from 18 accounts" });
    expect(stepOf({ scan: { ...done().scan!, size: "lite" } }, "trends").detail).toBe("120 Reels read from 18 accounts, in the smaller scan");
    expect(stepOf({ scan: { ...running, status: "failed", phase: "watch", counts: null } }, "trends")).toMatchObject({ state: "none", reason: "failed" });
    expect(stepOf({ scan: { ...running, createdAt: ago(7 * 60), startedAt: ago(7 * 60), phase: "watch", counts: null } }, "trends")).toMatchObject({ state: "none" });
    expect(stepOf({ scan: null, playbookFresh: true }, "trends")).toMatchObject({ state: "done" });
    expect(stepOf({ scan: null, playbookFresh: false }, "trends")).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ scan: null, playbookFresh: false, niche: null }, "trends")).toMatchObject({ state: "none", reason: "no_niche" });
    expect(stepOf({}, "trends", { trends: "started" })).toMatchObject({ state: "running", detail: "Finding accounts in your niche" });
  });

  it("preferences: done when saved with something in it; too_few_posts only when there are too few; none for a non-owner", () => {
    expect(stepOf({}, "preferences")).toMatchObject({ state: "done", detail: "From your answers; too few posts to measure yet" });
    expect(stepOf({ preferences: prefs([], null) }, "preferences")).toMatchObject({ state: "none", reason: "too_few_posts", detail: "Too few posts to learn from yet" });
    // Enough posts, nothing leads, no answers: not "too few".
    expect(stepOf({ preferences: prefs(flat(12), null) }, "preferences")).toMatchObject({ state: "none", reason: "no_pattern", detail: "No clear pattern in your posts yet" });
    expect(stepOf({ preferences: prefs(flat(12)) }, "preferences")).toMatchObject({ state: "done", detail: "From your answers; no clear pattern in your posts yet" });
    expect(stepOf({ preferences: null }, "preferences")).toMatchObject({ state: "waiting", reason: "starting" });
    expect(stepOf({ preferences: null, canStart: false }, "preferences")).toMatchObject({ state: "none", reason: "not_owner", detail: "Your brand's owner starts this" });
    expect(stepOf({ preferences: null }, "preferences", { preferences: "refused" })).toMatchObject({ state: "none", reason: "not_started" });
    // What they rest on changed: worked out again by the owner; for anyone else, shown as saved.
    expect(stepOf({ prefsKey: "41:x" }, "preferences")).toMatchObject({ state: "waiting", reason: "starting" });
    expect(stepOf({ prefsKey: "41:x", canStart: false }, "preferences")).toMatchObject({ state: "done" });
  });

  it("manager: done with its first note, running while written, none on failure, for a non-owner, or when its start is used up", () => {
    expect(stepOf({}, "manager")).toMatchObject({ state: "done" });
    expect(stepOf({ note: job("running") }, "manager")).toMatchObject({ state: "running" });
    expect(stepOf({ note: job("failed") }, "manager")).toMatchObject({ state: "none", reason: "failed", detail: "Its first note couldn't be written just now" });
    expect(stepOf({ note: job("running", 30) }, "manager").state).toBe("none");
    expect(stepOf({ note: null }, "manager")).toMatchObject({ state: "waiting", reason: "starting" });
    expect(stepOf({ note: null, canStart: false }, "manager")).toMatchObject({ state: "none", reason: "not_owner", detail: "Your brand's owner starts this" });
    expect(stepOf({ note: null, spent: { insights: false, scan: false, note: true } }, "manager")).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ note: null }, "manager", { manager: "refused" })).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ note: null, aiAvailable: false }, "manager")).toMatchObject({ state: "none", reason: "no_ai" });
    expect(stepOf({ note: null, aiOver: true }, "manager")).toMatchObject({ state: "none", reason: "ai_used_up" });
    expect(stepOf({ note: null, brandRead: false, strategy: false, preferences: prefs([], null) }, "manager")).toMatchObject({ state: "none", reason: "no_basis" });
    expect(stepOf({ note: null, preferences: null }, "manager")).toMatchObject({ state: "waiting", reason: "upstream", detail: "Waiting for your preferences" });
    expect(stepOf({ note: null }, "manager", { manager: "started" })).toMatchObject({ state: "running" });
    for (const status of ["queued", "running", "failed"] as const) expect(stepOf({ note: job(status) }, "manager").state).not.toBe("done");
  });

  it("workspace: done with a plan, running while made, otherwise none: never waiting on work nobody is doing", () => {
    expect(stepOf({}, "workspace")).toMatchObject({ state: "done" });
    expect(stepOf({ plan: { building: true } }, "workspace")).toMatchObject({ state: "running" });
    expect(stepOf({ plan: null, firstPlanGiven: false, firstPlanStarted: true }, "workspace")).toMatchObject({ state: "running" });
    expect(stepOf({ plan: null, firstPlanGiven: false, strategy: false }, "workspace")).toMatchObject({ state: "none", reason: "no_plan", detail: "No weekly plan yet" });
    expect(stepOf({ plan: null, firstPlanGiven: true }, "workspace")).toMatchObject({ state: "none", reason: "no_plan" });
  });
});

describe("what POST starts", () => {
  it("nothing for a brand that has everything, and nothing for anyone but the owner", () => {
    expect(whatToStart(done(), NOW)).toEqual({ preferences: false, content: false, fullScan: false, manager: false });
    expect(whatToStart({ ...done(), canStart: false, insights: null, preferences: null, note: null }, NOW)).toEqual({ preferences: false, content: false, fullScan: false, manager: false });
  });
  it("each missing piece, and then nothing once it is there or running", () => {
    const missing: SetupFacts = { ...done(), insights: null, preferences: null, note: null };
    expect(whatToStart(missing, NOW)).toMatchObject({ preferences: true, content: true });
    // The note waits for the preferences first, so it rests on them.
    expect(whatToStart(missing, NOW).manager).toBe(false);
    expect(whatToStart({ ...missing, preferences: prefs() }, NOW).manager).toBe(true);
    const after: SetupFacts = { ...missing, preferences: prefs(), insights: job("running", 0), note: job("running", 0) };
    expect(whatToStart(after, NOW)).toEqual({ preferences: false, content: false, fullScan: false, manager: false });
  });
  it("a full scan on an upgrade, whether the small scan finished or is still running, once", () => {
    const lite = { ...done().scan!, size: "lite" as const };
    expect(whatToStart({ ...done(), scan: lite, fullScanAllowed: true }, NOW).fullScan).toBe(true);
    expect(whatToStart({ ...done(), scan: { ...lite, ...job("running") }, fullScanAllowed: true }, NOW).fullScan, "still running").toBe(true);
    expect(whatToStart({ ...done(), scan: lite, fullScanAllowed: false }, NOW).fullScan).toBe(false);
    expect(whatToStart({ ...done(), scan: lite, fullScanAllowed: null }, NOW).fullScan).toBe(false);
    expect(whatToStart({ ...done(), fullScanAllowed: true }, NOW).fullScan, "the latest is full").toBe(false);
    expect(whatToStart({ ...done(), scan: { ...lite, ...job("failed") }, fullScanAllowed: true }, NOW).fullScan, "the latest failed").toBe(false);
    expect(whatToStart({ ...done(), scan: lite, fullScanAllowed: true, spent: { insights: false, scan: true, note: false } }, NOW).fullScan, "its start used").toBe(false);
  });
  it("never a second note for a brand that had one, even a failed one", () => {
    expect(whatToStart({ ...done(), note: job("failed", 60) }, NOW).manager).toBe(false);
  });
});
