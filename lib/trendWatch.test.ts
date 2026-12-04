import { describe, expect, it, vi, beforeEach } from "vitest";
import { formatKey, formatLines, pickToWatch, sanitizeWatch, watchInput, WATCH_SYSTEM } from "./trendWatch";
import { rankNiche, withJudgments } from "./trendNiche";
import type { FeedReel } from "./discoverFeed";

const hits: string[] = [];
let limited = new Set<string>();
vi.mock("@/lib/oauth/runtime", () => ({
  rateHit: async (key: string) => { hits.push(key); return [...limited].some((p) => key.startsWith(p)) ? "limited" : "ok"; },
}));
const server = await import("./trendWatchServer");

const NOW = new Date("2026-12-03T12:00:00Z");
const DAY = 86_400_000;
let n = 0;
const reel = (handle: string, over: Partial<FeedReel> = {}): FeedReel & { trend: { status: "emerging" | "rising" | "trending" | "saturated" | "declining" } } => {
  n++;
  return {
    url: `https://www.instagram.com/reel/TW${n}abcd/`, platform: "instagram", accountName: handle, accountHandle: handle, accountAvatar: null,
    title: "Pizza", thumb: null, publishedAt: new Date(NOW.getTime() - DAY).toISOString(), views: 50_000, likes: 1, comments: 1, multiplier: 3,
    basis: "views", format: "Reel", id: `W${n}`, proven: true, line: null, structures: [], topics: [], source: "trending",
    trend: { status: "emerging" }, ...over,
  } as never;
};
const code = (r: { url: string }) => /reel\/([^/]+)/.exec(r.url)![1];

describe("What SOCIA saw", () => {
  it("keeps only what the frames show, bounded, and needs a format", () => {
    const w = sanitizeWatch({ format: "Camcorder REC overlay", opening: "A plate — alone on a counter", editing: "One shot", on_screen: ["REC", "REC", "a", "b", "c"], people: "nobody" })!;
    expect(w).toEqual({ format: "Camcorder REC overlay", opening: "A plate, alone on a counter", editing: "One shot", onScreen: ["REC", "a", "b"], people: "unclear" });
    expect(sanitizeWatch({ format: "", opening: "x" })).toBeNull();
    expect(sanitizeWatch({ format: "x" })).toBeNull();
    expect(formatKey("Camcorder: REC overlay!")).toBe("camcorder rec overlay");
  });
  it("gives the model only frames of the video: no sound, no caption, no cover", () => {
    expect(WATCH_SYSTEM).toMatch(/You never hear it, and you are not given its caption or cover/);
    expect(WATCH_SYSTEM).toMatch(/Never guess the sound, music, speech/);
    const text = watchInput(["0.5 s", "2 s"], ["Camcorder REC overlay"]);
    expect(text).toBe('Images, in order: a frame at 0.5 s, a frame at 2 s.\nKnown formats: "Camcorder REC overlay"');
  });
});

describe("Which Reels are worth paying to watch", () => {
  it("early ones first, one per account, new hooks and topics before repeats, nothing already watched", () => {
    const a = reel("a", { structures: ["POV"], trend: { status: "trending" } } as never);
    const b = reel("b", { structures: ["POV"] });
    const c = reel("c", { structures: ["Question"], trend: { status: "rising" } } as never);
    const a2 = reel("a", { structures: ["Listicle"] });
    const done = reel("d", { structures: ["How to"] });
    const out = pickToWatch([a, b, c, a2, done], new Set([code(done)]), new Set(), 3);
    expect(out.map((r) => r.accountHandle)).toEqual(["b", "a", "c"]);
    expect(out[1].url).toBe(a2.url);
    expect(pickToWatch([a, b], new Set(), new Set(), 0)).toEqual([]);
    // A hook already covered by a watched Reel waits until new ones are taken.
    expect(pickToWatch([b, c], new Set(), new Set(["h:pov"]), 1).map((r) => r.accountHandle)).toEqual(["c"]);
  });
});

describe("Formats in the niche", () => {
  it("counts only this week's watched Reels and says it's what SOCIA watched", () => {
    const mk = (h: string, f: string, days = 1) => ({ url: `https://www.instagram.com/reel/F${h}${f.length}${days}x/`, accountHandle: h, accountName: h, publishedAt: new Date(NOW.getTime() - days * DAY).toISOString(), format: f });
    const lines = formatLines([mk("a", "Camcorder REC overlay"), mk("b", "camcorder rec overlay"), mk("c", "Talking head"), mk("d", "Camcorder REC overlay", 12)], NOW);
    expect(lines.get("camcorder rec overlay")).toBe("2 of the 3 Reels SOCIA watched from your niche this week use this format, from 2 accounts");
    expect(lines.has("talking head")).toBe(false);
  });
  it("puts what SOCIA saw on the card, from the shared watch", () => {
    const r = reel("pizzeria", { multiplier: 3 });
    const store = withJudgments(null, "p", { [code(r)]: { niche: true, why: "Pizza", adapt: "Yours", at: NOW.toISOString() } });
    const watches = new Map([[code(r), { format: "Camcorder REC overlay", opening: "A plate on a counter", editing: "One shot", onScreen: [], people: "no people" as const }]]);
    const out = rankNiche([r], new Map(), { store, profile: "p", terms: [], nicheHandles: new Set(), watches }, NOW);
    expect(out.reels[0].trend.watch).toMatchObject({ format: "Camcorder REC overlay", formatLine: null });
    expect(out.niche).toHaveLength(1);
  });
});

describe("Cost protection", () => {
  beforeEach(() => { hits.length = 0; limited = new Set(); });
  it("checks the brand, then the account, then SOCIA's day, and stops at the first refusal", async () => {
    expect(await server.reserveWatch("o1", "ws1", "auto", NOW)).toBe(true);
    expect(hits).toEqual(["tw:auto:b:o1:ws1:2026-12-03", "tw:auto:a:o1:2026-12-03", "tw:global:2026-12-03"]);
    hits.length = 0;
    limited = new Set(["tw:auto:b:"]);
    expect(await server.reserveWatch("o1", "ws1", "auto", NOW)).toBe(false);
    expect(hits).toHaveLength(1);
    hits.length = 0;
    expect(await server.reserveWatch("o1", "ws1", "manual", NOW)).toBe(true);
    expect(hits).toEqual(["tw:man:a:o1:2026-12-03", "tw:global:2026-12-03"]);
  });
  it("never watches a Reel again once done, while being watched, out of tries or failed recently", () => {
    const at = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
    expect(server.notNow(undefined, NOW)).toBe(false);
    expect(server.notNow({ status: "ok", attempts: 1, claimed_at: at(500) }, NOW)).toBe(true);
    expect(server.notNow({ status: "pending", attempts: 1, claimed_at: at(0.1) }, NOW)).toBe(true);
    expect(server.notNow({ status: "pending", attempts: 1, claimed_at: at(1) }, NOW)).toBe(false);
    expect(server.notNow({ status: "failed", attempts: 1, claimed_at: at(2) }, NOW)).toBe(true);
    expect(server.notNow({ status: "failed", attempts: 1, claimed_at: at(7) }, NOW)).toBe(false);
    expect(server.notNow({ status: "failed", attempts: 2, claimed_at: at(70) }, NOW)).toBe(true);
    // A second try that never finished is final too: no third paid try.
    expect(server.notNow({ status: "pending", attempts: 2, claimed_at: at(5) }, NOW)).toBe(true);
  });
  it("counts what every try cost, and each running watch at its estimate, against SOCIA's day", () => {
    expect(server.spendOf([{ status: "ok", cost_micros: 20_000 }, { status: "failed", cost_micros: 45_000 }, { status: "pending", cost_micros: 25_000 }])).toBeCloseTo(0.02 + 0.045 + 0.025 + 0.03);
  });
  it("serves this week's brands first, the one waiting longest first, and skips dormant and just-served brands", () => {
    const h = (x: number | null) => (x == null ? null : new Date(NOW.getTime() - x * 3_600_000).toISOString());
    const row = (b: string, seenH: number | null, autoH: number | null) => ({ owner_id: "o", brand_key: b, seen_at: h(seenH), refreshed_at: null, auto_at: h(autoH) });
    const out = server.autoOrder([
      row("dormant", 24 * 40, null), row("monthOld", 24 * 20, null), row("busyServed", 1, 6), row("quietWaiting", 30, 30),
      row("justServed", 1, 2), row("never", null, null), row("neverServed", 50, null),
    ], NOW);
    expect(out.map((r) => r.brand_key)).toEqual(["neverServed", "quietWaiting", "busyServed", "monthOld"]);
  });
  it("is off until the customer turns it on, and the brand key is the workspace", () => {
    expect(server.brandKeyOf({ workspace: null })).toBe("default");
    expect(server.brandKeyOf({ workspace: { id: "ws9" } as never })).toBe("ws9");
  });
});
