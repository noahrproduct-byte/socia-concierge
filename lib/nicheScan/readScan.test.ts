// What the niche card is told about the weekly refresh (lib/backgroundAi): the switch as it is now, never a
// copy of it, then a "not in use" note that opening the brand clears. A refresh by hand doesn't hide it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Q } from "../backgroundAi/fakeDb.test-util";

let db: ReturnType<typeof fakeDb>;
vi.mock("../supabase/service", () => ({ createServiceClient: () => db }));
let switchOn: boolean | Error = true;
let note: { since: string } | null = null;
vi.mock("../backgroundAi/load", async (orig) => ({
  ...(await orig<typeof import("../backgroundAi/load")>()),
  automaticAiOn: async () => { if (switchOn instanceof Error) throw switchOn; return switchOn; },
  pauseFor: async () => note,
}));

const { readScan } = await import("./run");
const { pausedLineFor } = await import("./cardLines");

const PLAYBOOK = { v: 1, niche: "pizza", builtAt: "2026-11-20T10:00:00Z", formats: [], texts: [], hooks: [], ctas: [], avoid: [], notes: [], scanned: { reels: 3, accounts: 2, studied: 1 } };
const ctx = { viewerId: "u1", ownerId: "u1", workspace: null, role: "owner", isOwner: true } as never;
let playbookAt = "2026-11-20T10:00:00Z";

beforeEach(() => {
  switchOn = true;
  note = null;
  playbookAt = "2026-11-20T10:00:00Z";
  db = fakeDb((q: Q) => (q.table === "niche_trends" && q.single ? { data: { data: PLAYBOOK, updated_at: playbookAt }, error: null } : undefined));
  Object.assign(ctx as object, { client: db });
});

describe("the niche card's pause state", () => {
  it("says the switch is off whenever it is off, note or not, and nothing when it is on", async () => {
    switchOn = false;
    expect((await readScan(ctx, { continueRun: false })).paused).toBe("switched_off");
    note = { since: "2026-12-01T00:00:00Z" };
    expect((await readScan(ctx, { continueRun: false })).paused).toBe("switched_off");
    switchOn = true;
    note = null;
    expect((await readScan(ctx, { continueRun: false })).paused).toBeNull();
  });

  it("shows 'not in use' while the last run's note stands, and never guesses an unread switch", async () => {
    note = { since: "2026-12-01T00:00:00Z" };
    expect((await readScan(ctx, { continueRun: false })).paused).toBe("inactive");
    switchOn = new Error("down");
    expect((await readScan(ctx, { continueRun: false })).paused).toBe("inactive");
    note = null;
    expect((await readScan(ctx, { continueRun: false })).paused).toBeNull();
  });

  it("keeps the off line after a refresh by hand, with that refresh's date in the card's own format", async () => {
    switchOn = false;
    playbookAt = "2026-12-06T09:00:00Z";
    const view = await readScan(ctx, { continueRun: false });
    expect(view.paused).toBe("switched_off");
    const day = new Date(playbookAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    expect(pausedLineFor(view)).toBe(`Automatic updates are off for this brand, so this updates only when you ask. Last updated ${day}.`);
    expect(pausedLineFor({ ...view, paused: null })).toBeNull();
  });
});
