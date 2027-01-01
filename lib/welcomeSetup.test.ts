import { describe, expect, it } from "vitest";
import { SETUP_STEPS, setupName, setupView, whatToStart, type SetupFacts, type SetupStepId } from "./welcomeSetup";
import { buildPreferences } from "./preferences";
import type { ScanCounts } from "./nicheScan/plan";

const NOW = new Date("2027-01-01T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const counts = (c: Partial<ScanCounts> = {}): ScanCounts => ({ accounts: 0, accountsRead: 0, reelsRead: 0, proven: 0, toWatch: 0, watched: 0, patterns: 0, ...c } as ScanCounts);
const prefs = (growth = { main_goal: "followers" as const }) => buildPreferences({ media: [], growth, tz: "UTC", now: NOW });

/** A brand that finished everything. */
const done = (): SetupFacts => ({
  brandName: "Salvo's Pizza",
  accounts: [{ platform: "instagram", handle: "salvoshermitage", synced: true, connectedAt: ago(60) }],
  brandRead: true, strategy: true,
  insights: { status: "done", createdAt: ago(30), startedAt: ago(30), finishedAt: ago(29), found: 4 },
  scan: { status: "done", createdAt: ago(50), startedAt: ago(50), finishedAt: ago(40), size: "full", phase: "done", counts: counts({ reelsRead: 120, accountsRead: 18 }) },
  playbookFresh: true, niche: "Food & Restaurant", fullScanAllowed: null,
  preferences: prefs(), postsNow: 0,
  note: { status: "done", createdAt: ago(5), startedAt: ago(5), finishedAt: ago(4) },
  aiAvailable: true, aiOver: false,
  plan: { building: false }, firstPlanGiven: true, firstPlanStarted: false,
});
const view = (f: Partial<SetupFacts>, started = {}) => setupView({ ...done(), ...f }, NOW, started);
const stepOf = (f: Partial<SetupFacts>, id: SetupStepId, started = {}) => view(f, started).steps.find((s) => s.id === id)!;

describe("the welcome's setup steps", () => {
  it("lists the seven steps in order, and is ready only when none is running or waiting", () => {
    const v = view({});
    expect(v.steps.map((s) => s.id)).toEqual([...SETUP_STEPS]);
    expect(v.steps.every((s) => s.state === "done")).toBe(true);
    expect(v.ready).toBe(true);
    expect(view({ note: null }).ready).toBe(false);
    // A step that can't happen now doesn't hold the welcome up.
    expect(view({ note: { status: "failed", createdAt: ago(5), startedAt: ago(5), finishedAt: ago(4) } }).ready).toBe(true);
  });

  it("gives every detail in plain sentence case, without em dashes", () => {
    for (const s of view({ accounts: [], brandName: null, note: null, plan: null, firstPlanGiven: false, strategy: false, brandRead: false, scan: null, playbookFresh: false, insights: null }).steps) {
      if (s.detail) expect(s.detail, s.id).toMatch(/^[A-Z0-9@]/);
      expect(s.detail ?? "", s.id).not.toMatch(/[—]/);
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
  it("says so on every step that needs one, and starts nothing that needs one", () => {
    const f: Partial<SetupFacts> = { accounts: [], brandRead: false, strategy: false, insights: null, note: null, preferences: null, plan: null, firstPlanGiven: false };
    expect(stepOf(f, "presence")).toEqual({ id: "presence", state: "none", detail: "No account connected yet", progress: null });
    expect(stepOf(f, "brand")).toMatchObject({ state: "none", detail: "No account connected yet" });
    expect(stepOf(f, "content")).toMatchObject({ state: "none", detail: "No account connected yet" });
    expect(stepOf(f, "preferences")).toMatchObject({ state: "waiting" });
    const todo = whatToStart({ ...done(), ...f }, NOW);
    expect(todo).toMatchObject({ preferences: true, content: false, fullScan: false });
  });
});

describe("each step", () => {
  it("presence: done once an account has been read, running just after connecting, none when it never was", () => {
    expect(stepOf({}, "presence")).toMatchObject({ state: "done", detail: "Instagram connected" });
    const two = [{ platform: "instagram" as const, handle: "a", synced: true, connectedAt: null }, { platform: "youtube" as const, handle: "b", synced: true, connectedAt: null }];
    expect(stepOf({ accounts: two }, "presence").detail).toBe("Instagram and YouTube connected");
    const fresh = [{ platform: "instagram" as const, handle: "a", synced: false, connectedAt: ago(2) }];
    expect(stepOf({ accounts: fresh }, "presence")).toMatchObject({ state: "running", detail: "Reading your Instagram account" });
    expect(stepOf({ accounts: [{ ...fresh[0], connectedAt: ago(60) }] }, "presence")).toMatchObject({ state: "none", detail: "Instagram is connected but hasn't been read yet" });
  });

  it("brand: done with the brand read or a strategy, running while the first plan writes the strategy", () => {
    expect(stepOf({ strategy: false }, "brand")).toMatchObject({ state: "done", detail: "Brand read from your accounts" });
    expect(stepOf({ brandRead: false }, "brand")).toMatchObject({ state: "done", detail: "Strategy saved" });
    expect(stepOf({ brandRead: false, strategy: false, plan: null, firstPlanGiven: false, firstPlanStarted: true }, "brand")).toMatchObject({ state: "running" });
    expect(stepOf({ brandRead: false, strategy: false }, "brand")).toMatchObject({ state: "none", detail: "Not read yet" });
  });

  it("content: done with the findings, running while read, none when the read stopped, waiting until it starts", () => {
    expect(stepOf({}, "content")).toMatchObject({ state: "done", detail: "4 findings from your posts" });
    expect(stepOf({ insights: { ...done().insights!, found: 0 } }, "content").detail).toBe("Nothing stood out yet");
    expect(stepOf({ insights: { status: "running", createdAt: ago(1), startedAt: ago(1), finishedAt: null } }, "content")).toMatchObject({ state: "running" });
    expect(stepOf({ insights: { status: "running", createdAt: ago(60), startedAt: ago(60), finishedAt: null } }, "content")).toMatchObject({ state: "none" });
    expect(stepOf({ insights: { status: "failed", createdAt: ago(3), startedAt: ago(3), finishedAt: ago(2) } }, "content")).toMatchObject({ state: "none", detail: "Your posts couldn't be read just now" });
    expect(stepOf({ insights: null }, "content")).toMatchObject({ state: "waiting" });
    expect(stepOf({ insights: null }, "content", { content: true })).toMatchObject({ state: "running" });
  });

  it("trends: the scan's own phase and count while it runs, done when it finished, none when it stopped", () => {
    const running = { status: "running" as const, createdAt: ago(3), startedAt: ago(1), finishedAt: null, size: "full" as const };
    expect(stepOf({ scan: { ...running, phase: "read", counts: counts({ accounts: 12 }) } }, "trends")).toEqual({ id: "trends", state: "running", detail: "Reading their recent Reels and Shorts", progress: null });
    expect(stepOf({ scan: { ...running, phase: "watch", counts: counts({ toWatch: 12, watched: 5 }) } }, "trends")).toMatchObject({ state: "running", progress: { done: 5, total: 12 } });
    expect(stepOf({}, "trends")).toMatchObject({ state: "done", detail: "120 Reels read from 18 accounts" });
    expect(stepOf({ scan: { ...done().scan!, size: "lite" } }, "trends").detail).toBe("120 Reels read from 18 accounts, in the smaller scan");
    expect(stepOf({ scan: { ...running, status: "failed", phase: "watch", counts: null } }, "trends")).toMatchObject({ state: "none", detail: "The research stopped before it finished" });
    expect(stepOf({ scan: { ...running, createdAt: ago(7 * 60), startedAt: ago(7 * 60), phase: "watch", counts: null } }, "trends")).toMatchObject({ state: "none" });
    expect(stepOf({ scan: null, playbookFresh: true }, "trends")).toMatchObject({ state: "done" });
    expect(stepOf({ scan: null, playbookFresh: false }, "trends")).toMatchObject({ state: "none", detail: "Not started yet" });
    expect(stepOf({ scan: null, playbookFresh: false, niche: null }, "trends")).toMatchObject({ state: "none", detail: "No niche saved yet" });
    expect(stepOf({}, "trends", { trends: true })).toMatchObject({ state: "running", detail: "Finding accounts in your niche" });
  });

  it("preferences: done when saved with something in it, none when there was nothing to go on, waiting until worked out", () => {
    expect(stepOf({}, "preferences")).toMatchObject({ state: "done", detail: "From your answers; too few posts to measure yet" });
    expect(stepOf({ preferences: buildPreferences({ media: [], growth: null, tz: "UTC", now: NOW }) }, "preferences")).toMatchObject({ state: "none", detail: "Too few posts to learn from yet" });
    expect(stepOf({ preferences: null }, "preferences")).toMatchObject({ state: "waiting" });
    // Saved from fewer posts than SOCIA holds now: worked out again, so not done.
    expect(stepOf({ postsNow: 20 }, "preferences")).toMatchObject({ state: "waiting" });
  });

  it("manager: done with its first note, running while written, none on failure or when it can't be written", () => {
    expect(stepOf({}, "manager")).toMatchObject({ state: "done" });
    expect(stepOf({ note: { status: "running", createdAt: ago(1), startedAt: ago(1), finishedAt: null } }, "manager")).toMatchObject({ state: "running" });
    expect(stepOf({ note: { status: "failed", createdAt: ago(1), startedAt: ago(1), finishedAt: ago(1) } }, "manager")).toMatchObject({ state: "none", detail: "Its first note couldn't be written just now" });
    expect(stepOf({ note: { status: "running", createdAt: ago(30), startedAt: ago(30), finishedAt: null } }, "manager").state).toBe("none");
    expect(stepOf({ note: null }, "manager")).toMatchObject({ state: "waiting", detail: "Waiting to start" });
    expect(stepOf({ note: null, aiAvailable: false }, "manager")).toMatchObject({ state: "none", detail: "SOCIA's AI isn't available right now" });
    expect(stepOf({ note: null, aiOver: true }, "manager")).toMatchObject({ state: "none", detail: "This month's AI is used up" });
    expect(stepOf({ note: null, brandRead: false, strategy: false, preferences: buildPreferences({ media: [], growth: null, tz: "UTC", now: NOW }) }, "manager")).toMatchObject({ state: "none" });
    expect(stepOf({ note: null }, "manager", { manager: true })).toMatchObject({ state: "running" });
    // It is never called done on the strength of anything but its own finished job.
    for (const status of ["queued", "running", "failed"] as const) expect(stepOf({ note: { status, createdAt: ago(1), startedAt: null, finishedAt: null } }, "manager").state).not.toBe("done");
  });

  it("workspace: done with a plan, running while made, waiting for the strategy step, none when nothing will write one", () => {
    expect(stepOf({}, "workspace")).toMatchObject({ state: "done" });
    expect(stepOf({ plan: { building: true } }, "workspace")).toMatchObject({ state: "running" });
    expect(stepOf({ plan: null, firstPlanGiven: false, firstPlanStarted: true }, "workspace")).toMatchObject({ state: "running" });
    expect(stepOf({ plan: null, firstPlanGiven: false, strategy: false }, "workspace")).toMatchObject({ state: "waiting", detail: "Starts after your strategy" });
    expect(stepOf({ plan: null, firstPlanGiven: true }, "workspace")).toMatchObject({ state: "none", detail: "No weekly plan yet" });
    expect(stepOf({ plan: null, firstPlanGiven: false }, "workspace")).toMatchObject({ state: "none" });
  });
});

describe("what POST starts", () => {
  it("nothing for a brand that has everything", () => {
    expect(whatToStart(done(), NOW)).toEqual({ preferences: false, content: false, fullScan: false, manager: false });
  });
  it("each missing piece, and then nothing once it is there or running", () => {
    const missing: SetupFacts = { ...done(), insights: null, preferences: null, note: null };
    expect(whatToStart(missing, NOW)).toMatchObject({ preferences: true, content: true });
    // The note waits for the preferences first, so it rests on them.
    expect(whatToStart(missing, NOW).manager).toBe(false);
    expect(whatToStart({ ...missing, preferences: prefs() }, NOW).manager).toBe(true);
    const after: SetupFacts = { ...missing, preferences: prefs(), insights: { status: "running", createdAt: ago(0), startedAt: ago(0), finishedAt: null }, note: { status: "running", createdAt: ago(0), startedAt: ago(0), finishedAt: null } };
    expect(whatToStart(after, NOW)).toEqual({ preferences: false, content: false, fullScan: false, manager: false });
  });
  it("a full scan only after a small one, when the plan now includes the full one", () => {
    const lite = { ...done().scan!, size: "lite" as const };
    expect(whatToStart({ ...done(), scan: lite, fullScanAllowed: true }, NOW).fullScan).toBe(true);
    expect(whatToStart({ ...done(), scan: lite, fullScanAllowed: false }, NOW).fullScan).toBe(false);
    expect(whatToStart({ ...done(), scan: lite, fullScanAllowed: null }, NOW).fullScan).toBe(false);
    expect(whatToStart({ ...done(), fullScanAllowed: true }, NOW).fullScan, "the last one was full").toBe(false);
    expect(whatToStart({ ...done(), scan: { ...lite, status: "running" }, fullScanAllowed: true }, NOW).fullScan, "one is running").toBe(false);
    expect(whatToStart({ ...done(), scan: null, fullScanAllowed: true }, NOW).fullScan, "no scan at all").toBe(false);
  });
  it("never a second note for a brand that had one, even a failed one", () => {
    expect(whatToStart({ ...done(), note: { status: "failed", createdAt: ago(60), startedAt: ago(60), finishedAt: ago(60) } }, NOW).manager).toBe(false);
  });
});
