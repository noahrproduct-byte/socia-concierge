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
/** The first plan's job as the strategy route runs it: the research starts after it. */
const planJob = (status: "queued" | "running" | "done" | "failed", min = 1, scanAfter = true) => ({ ...job(status, min), scanAfter });

/** A brand that finished everything, seen by its owner. */
const done = (): SetupFacts => ({
  brandName: "Salvo's Pizza",
  accounts: [{ platform: "instagram", handle: "salvoshermitage", synced: true, connectedAt: ago(60) }],
  brandRead: true, strategy: true,
  insights: { ...job("done", 30), found: 4, platforms: ["instagram"] },
  welcomeInsights: false,
  scan: { ...job("done", 50), size: "full", phase: "done", counts: counts({ reelsRead: 120, accountsRead: 18 }) },
  playbookFresh: true, niche: "Food & Restaurant", fullScanAllowed: null,
  preferences: prefs(), prefsKey: KEY,
  note: job("done", 5),
  aiAvailable: true, aiOver: false,
  plan: { building: false, slots: [] }, firstPlanJob: { ...job("done", 240) },
  canStart: true, spent: { insights: false, scan: false, note: false },
});
/** The owner's POST by default (it starts what is missing); `posting: false` is a GET. */
const view = (f: Partial<SetupFacts>, started: Started = {}, posting = true) => setupView({ ...done(), ...f }, NOW, started, posting);
const stepOf = (f: Partial<SetupFacts>, id: SetupStepId, started: Started = {}, posting = true) => view(f, started, posting).steps.find((s) => s.id === id)!;
const everyFacts = (): Partial<SetupFacts>[] => [
  {}, { accounts: [] }, { note: null }, { insights: null }, { preferences: null }, { plan: null, strategy: false },
  { plan: null, firstPlanJob: planJob("running", 2), scan: null, playbookFresh: false, note: null },
  { plan: null, firstPlanJob: planJob("running", 2, false), scan: null, playbookFresh: false, note: null },
  { plan: { building: true, slots: [{ state: "reviewing", writingAt: null }] } },
  { note: null, brandRead: false, strategy: false, preferences: null, accounts: [{ platform: "instagram", handle: "a", synced: false, connectedAt: ago(2) }] },
  { accounts: [{ platform: "tiktok", handle: "t", synced: true, connectedAt: null }], insights: null, note: null },
  { accounts: [{ platform: "instagram", handle: "a", synced: false, connectedAt: ago(60) }], note: null, preferences: null, insights: null },
  { insights: null, welcomeInsights: true }, { insights: { ...job("done"), found: 0, platforms: [] } },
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
      for (const s of setupView(facts, NOW, {}, true).steps.filter((x) => x.state === "waiting")) {
        if (s.reason === "upstream") continue;
        expect(s.reason, s.id).toBe("starting");
        const starts = { content: todo.content, preferences: todo.preferences, manager: todo.manager } as Record<string, boolean>;
        expect(starts[s.id], `${s.id} says starting`).toBe(true);
      }
    }
  });

  it("a GET never says starting: what a POST would start is none, not started yet", () => {
    for (const f of everyFacts()) {
      const steps = setupView({ ...done(), ...f }, NOW).steps;
      expect(steps.some((s) => s.reason === "starting"), JSON.stringify(f)).toBe(false);
    }
    expect(stepOf({ note: null }, "manager", {}, false)).toEqual({ id: "manager", state: "none", detail: "Not started yet", reason: "not_started", progress: null });
    expect(stepOf({ preferences: null }, "preferences", {}, false)).toMatchObject({ state: "none", reason: "not_started", detail: "Not started yet" });
    // The note doesn't wait for preferences nothing is working out.
    expect(stepOf({ note: null, preferences: null }, "manager", {}, false)).toMatchObject({ state: "none", reason: "not_started" });
    // Behind an account being read, the findings and preferences wait in a GET too: the daily run starts them for
    // every brand, whether or not a welcome POSTs again.
    const reading = [{ platform: "instagram" as const, handle: "a", synced: false, connectedAt: ago(2) }];
    expect(stepOf({ accounts: reading, insights: null }, "content", {}, false)).toMatchObject({ state: "waiting", reason: "upstream", detail: "Waiting for your accounts to be read" });
    expect(stepOf({ accounts: reading, preferences: null }, "preferences", {}, false)).toEqual({ id: "preferences", state: "waiting", detail: "Waiting for your posts to be read", reason: "upstream", progress: null });
    expect(stepOf({ note: null, firstPlanJob: planJob("running", 2), plan: null }, "manager", {}, false)).toMatchObject({ state: "none", reason: "not_started" });
    // The research onboarding starts after the first plan still waits in a GET: something else starts it.
    expect(stepOf({ scan: null, playbookFresh: false, firstPlanJob: planJob("running", 2), plan: null }, "trends", {}, false)).toMatchObject({ state: "waiting", reason: "upstream", detail: "Starts after your first plan" });
    for (const f of everyFacts()) for (const s of view(f, {}, false).steps) if (s.reason === "upstream") expect(["trends", "content", "preferences"]).toContain(s.id);
  });

  it("preferences wait only for an Instagram read, and a failed read is never named as being read", () => {
    // A Facebook-only brand (the daily run never visits it): a Page still being read gives preferences nothing to
    // wait for, so the owner's POST works them out now.
    const page = [{ platform: "facebook" as const, handle: "p", synced: false, connectedAt: ago(2) }];
    expect(stepOf({ accounts: page, preferences: null }, "preferences", {}, true)).toMatchObject({ state: "waiting", reason: "starting" });
    expect(whatToStart({ ...done(), accounts: page, preferences: null }, NOW).preferences).toBe(true);
    expect(stepOf({ accounts: page, preferences: null }, "preferences", {}, false)).toMatchObject({ state: "none", reason: "not_started" });
    // An Instagram account being read beside a Page whose read failed: only Instagram is being read.
    const mixed = [
      { platform: "instagram" as const, handle: "a", synced: false, connectedAt: ago(2) },
      { platform: "facebook" as const, handle: "p", synced: false, connectedAt: ago(2), syncFailed: true },
    ];
    expect(stepOf({ accounts: mixed }, "presence", {}, true)).toMatchObject({ state: "running", detail: "Reading your Instagram account" });
  });

  it("after an account that was being read stops being read, promises nothing a POST can't start", () => {
    const stuck = [{ platform: "instagram" as const, handle: "a", synced: false, connectedAt: ago(60) }];
    const f: SetupFacts = { ...done(), accounts: stuck, insights: null, note: null, preferences: null, brandRead: false, strategy: false };
    expect(stepOf(f, "presence")).toMatchObject({ state: "none", reason: "not_read" });
    expect(stepOf(f, "content")).toMatchObject({ state: "none", reason: "not_read" });
    expect(whatToStart(f, NOW).content).toBe(false);
    // The preferences are still worked out (from the answers), and POST does start them.
    expect(stepOf(f, "preferences")).toMatchObject({ state: "waiting", reason: "starting" });
    expect(whatToStart(f, NOW).preferences).toBe(true);
    // Nothing saved to write a note from: not promised.
    expect(stepOf(f, "manager", { preferences: "refused" })).toMatchObject({ state: "none", reason: "no_basis" });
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
    const f: Partial<SetupFacts> = { accounts: [], brandRead: false, strategy: false, insights: null, note: null, preferences: null, plan: null };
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

  it("presence: a Facebook Page whose read failed is not read, not running, and nothing waits behind it", () => {
    const failed = [{ platform: "facebook" as const, handle: "salvo", synced: false, connectedAt: ago(1), syncFailed: true }];
    expect(stepOf({ accounts: failed }, "presence")).toEqual({ id: "presence", state: "none", detail: "Facebook couldn't be read; reconnect it", reason: "not_read", progress: null });
    expect(stepOf({ accounts: failed, preferences: null }, "preferences").reason).not.toBe("upstream");
  });

  it("brand: done with the brand read or a strategy saved, otherwise none: never running on a guess", () => {
    expect(stepOf({ strategy: false }, "brand")).toMatchObject({ state: "done", detail: "Brand read from your accounts" });
    expect(stepOf({ brandRead: false }, "brand")).toMatchObject({ state: "done", detail: "Strategy saved" });
    expect(stepOf({ brandRead: false, strategy: false, plan: null }, "brand")).toMatchObject({ state: "none", reason: "not_read" });
    for (const f of everyFacts()) expect(view(f).steps[1].state).not.toBe("running");
  });

  it("content: done with the findings, running while read, starting only when the owner's POST starts it", () => {
    expect(stepOf({}, "content")).toMatchObject({ state: "done", detail: "4 findings from your posts" });
    expect(stepOf({ insights: { ...done().insights!, found: 0 } }, "content").detail).toBe("Nothing stood out yet");
    // A run from before runs named their platforms still counts.
    expect(stepOf({ insights: { ...done().insights!, platforms: null } }, "content").state).toBe("done");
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

  it("content: never done having read nothing, nothing to read on TikTok or Facebook alone, and one welcome run", () => {
    const readNothing = { ...job("done"), found: 0, platforms: [] as string[] };
    expect(stepOf({ insights: readNothing }, "content")).toMatchObject({ state: "waiting", reason: "starting", detail: "Reading your posts again" });
    expect(stepOf({ insights: readNothing, welcomeInsights: true }, "content")).toMatchObject({ state: "none", reason: "failed" });
    expect(whatToStart({ ...done(), insights: readNothing, welcomeInsights: true }, NOW).content).toBe(false);
    for (const platform of ["tiktok", "facebook"] as const) {
      const f: SetupFacts = { ...done(), accounts: [{ platform, handle: "t", synced: true, connectedAt: null }], insights: readNothing };
      expect(stepOf(f, "content")).toEqual({ id: "content", state: "none", detail: "SOCIA reads Instagram and YouTube posts for this", reason: "unsupported_platform", progress: null });
      expect(whatToStart(f, NOW).content).toBe(false);
    }
    // TikTok read, Instagram not: there is nothing for the run to read yet.
    const mixed: SetupFacts = { ...done(), insights: null, accounts: [{ platform: "tiktok", handle: "t", synced: true, connectedAt: null }, { platform: "instagram", handle: "a", synced: false, connectedAt: ago(60) }] };
    expect(stepOf(mixed, "content")).toMatchObject({ state: "none", reason: "not_read" });
    expect(whatToStart(mixed, NOW).content).toBe(false);
    // The welcome's own run, past its 10-minute counter, is never started again.
    expect(whatToStart({ ...done(), insights: job("failed"), welcomeInsights: true }, NOW).content).toBe(false);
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
    expect(stepOf({ preferences: null }, "preferences", { preferences: "refused" })).toMatchObject({ state: "none", reason: "not_started", detail: "Couldn't be saved just now" });
    // A refused save is tried again by the next POST.
    expect(whatToStart({ ...done(), preferences: null }, NOW).preferences).toBe(true);
    // What they rest on changed: the owner's POST works them out again, and the saved reading stays done meanwhile,
    // and stays done when that refresh is refused.
    expect(stepOf({ prefsKey: "41:x" }, "preferences")).toMatchObject({ state: "done" });
    expect(whatToStart({ ...done(), prefsKey: "41:x" }, NOW).preferences).toBe(true);
    expect(stepOf({ prefsKey: "41:x" }, "preferences", { preferences: "refused" })).toMatchObject({ state: "done" });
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
    // The preferences need no wait: the same POST works them out just before the note.
    expect(stepOf({ note: null, preferences: null }, "manager")).toMatchObject({ state: "waiting", reason: "starting" });
    // It waits on no other step: only the welcome's POSTs start it, so a wait could outlast the welcome and strand it.
    const reading = [{ platform: "instagram" as const, handle: "a", synced: false, connectedAt: ago(2) }];
    for (const f of [{ plan: null, firstPlanJob: planJob("running", 2) }, { accounts: reading }]) {
      expect(stepOf({ ...f, note: null }, "manager")).toMatchObject({ state: "waiting", reason: "starting" });
      expect(whatToStart({ ...done(), ...f, note: null }, NOW).manager).toBe(true);
    }
    for (const f of everyFacts()) expect(view(f).steps.find((s) => s.id === "manager")!.reason, JSON.stringify(f)).not.toBe("upstream");
    // With nothing to write from yet, while the first plan is still being written: no_basis, which is true.
    expect(stepOf({ note: null, plan: null, firstPlanJob: planJob("running", 2), brandRead: false, strategy: false, preferences: prefs([], null) }, "manager")).toMatchObject({ state: "none", reason: "no_basis" });
    expect(stepOf({ note: null, accounts: reading, spent: { insights: false, scan: false, note: true } }, "manager")).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ note: null }, "manager", { manager: "started" })).toMatchObject({ state: "running" });
    for (const status of ["queued", "running", "failed"] as const) expect(stepOf({ note: job(status) }, "manager").state).not.toBe("done");
  });

  it("workspace: running only while SOCIA writes a day or the first plan, your turn while the plan waits for the person", () => {
    expect(stepOf({}, "workspace")).toEqual({ id: "workspace", state: "done", detail: "Your weekly plan is ready", reason: null, progress: null });
    const slot = (state: string, min: number | null = null) => ({ state, writingAt: min == null ? null : ago(min) });
    const building = (...slots: { state: string; writingAt: string | null }[]) => ({ plan: { building: true, slots } });
    expect(stepOf(building(slot("done"), slot("writing", 1), slot("waiting")), "workspace")).toMatchObject({ state: "running", detail: "Writing your plan's posts" });
    expect(stepOf(building(slot("writing", 6), slot("failed")), "workspace"), "past 330 s").toMatchObject({ state: "none", reason: "failed" });
    expect(stepOf(building(slot("done"), slot("reviewing"), slot("waiting")), "workspace")).toEqual({ id: "workspace", state: "none", detail: "Your plan is waiting for you", reason: "your_turn", progress: null });
    // A day accepted long ago whose write died, or a plan from before days kept their start: not running.
    expect(stepOf(building(slot("writing", 30), slot("reviewing")), "workspace")).toMatchObject({ state: "none", reason: "your_turn" });
    expect(stepOf(building(slot("writing")), "workspace")).toMatchObject({ state: "none", reason: "failed" });
    expect(stepOf(building(slot("writing", 30), slot("failed")), "workspace")).toMatchObject({ state: "none", reason: "failed", detail: "Your plan stopped before it finished" });
    // The first plan: its plans row is saved only at the end, so its job row says it is being written.
    expect(stepOf({ plan: null, firstPlanJob: planJob("running", 2) }, "workspace")).toMatchObject({ state: "running", detail: "Writing your first weekly plan" });
    expect(stepOf({ plan: null, firstPlanJob: planJob("running", 2, false) }, "workspace", {}, false)).toMatchObject({ state: "running" });
    // The routes end at 300 s: past 330 s the job's "running" is dead.
    expect(stepOf({ plan: null, firstPlanJob: planJob("running", 5) }, "workspace").state).toBe("running");
    expect(stepOf({ plan: null, firstPlanJob: planJob("running", 6) }, "workspace")).toMatchObject({ state: "none", reason: "no_plan" });
    expect(stepOf({ plan: null, firstPlanJob: job("failed", 2) }, "workspace")).toMatchObject({ state: "none", reason: "no_plan" });
    expect(stepOf({ plan: null, strategy: false }, "workspace")).toEqual({ id: "workspace", state: "none", detail: "No weekly plan yet", reason: "no_plan", progress: null });
  });

  it("trends: waits behind the first plan only while it is being written by the route that starts the research after it", () => {
    const f: Partial<SetupFacts> = { scan: null, playbookFresh: false, plan: null };
    expect(stepOf({ ...f, firstPlanJob: planJob("running", 2) }, "trends")).toMatchObject({ state: "waiting", reason: "upstream" });
    // /api/onboarding/initialize writes the plan but starts its research on its own: nothing waits.
    expect(stepOf({ ...f, firstPlanJob: planJob("running", 2, false) }, "trends")).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ ...f, firstPlanJob: planJob("done", 2) }, "trends")).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ ...f, firstPlanJob: planJob("running", 6) }, "trends")).toMatchObject({ state: "none", reason: "not_started" });
    expect(stepOf({ ...f, firstPlanJob: planJob("running", 2), niche: null }, "trends")).toMatchObject({ state: "none", reason: "no_niche" });
    expect(stepOf({ firstPlanJob: planJob("running", 2) }, "trends").state).toBe("done");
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
    expect(whatToStart(missing, NOW).manager).toBe(true);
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
