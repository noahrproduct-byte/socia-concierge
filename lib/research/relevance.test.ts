import { afterEach, describe, expect, it } from "vitest";
import { decideRelevance, detectLanguage, languagesClash, parseStageB, placeOf, relevanceCheckOn, stageA, verdictRow, type GateAccount, type GatePost } from "./relevance";

const now = new Date("2026-12-20T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const post = (d: number, caption: string, views: number | null = 1000): GatePost => ({ caption, publishedAt: daysAgo(d), views, format: "VIDEO" });
const ctx = { now, brandLanguage: null, dismissed: null, isOwn: () => false };
const EN = "The best wood fired pizza in town, made fresh for you and your friends every night with our dough";
const active = (over: Partial<GateAccount> = {}): GateAccount => ({ handle: "PizzaPlace", name: "Pizza Place", bio: "📍 Nashville, TN | wood fired", posts: [2, 6, 12, 20, 33, 50].map((d) => post(d, EN)), ...over });

afterEach(() => { delete process.env.RELEVANCE_CHECK; });

describe("relevance check, Stage A (R0.5)", () => {
  it("is off unless RELEVANCE_CHECK is 1", () => {
    expect(relevanceCheckOn()).toBe(false);
    process.env.RELEVANCE_CHECK = "1";
    expect(relevanceCheckOn()).toBe(true);
  });
  it("passes an active account with measured Reels and reads its place", () => {
    const a = stageA(active(), ctx);
    expect(a).toMatchObject({ pass: true, fails: [], evidence: "views", language: "en", place: "Nashville, TN", postsIn90Days: 6 });
  });
  it("fails an account with nothing in 30 days or too few posts in 90", () => {
    expect(stageA(active({ posts: [40, 50, 60, 70, 80].map((d) => post(d, EN)) }), ctx).fails).toContain("inactive");
    expect(stageA(active({ posts: [1, 5, 100].map((d) => post(d, EN)) }), ctx).fails).toContain("inactive");
    expect(stageA(active({ posts: [] }), ctx).fails).toContain("inactive");
  });
  it("calls fewer than 5 Reels with views likes-only evidence, not a failure", () => {
    const a = stageA(active({ posts: [2, 6, 12, 20].map((d) => post(d, EN, null)) }), ctx);
    expect(a.evidence).toBe("likes_only");
    expect(a.pass).toBe(true);
  });
  it("fails a mostly-giveaway account, using real bait captions", () => {
    const bait = ["GIVEAWAY! Win a free pizza night, tag 2 friends", "Comment “album” and I'll send you the link", "GIVEAWAY time: follow and tag a friend to enter"];
    const a = stageA(active({ posts: [...bait.map((c, i) => post(i + 1, c)), post(9, EN)] }), ctx);
    expect(a.fails).toContain("bait");
    expect(a.baitShare).toBe(0.75);
  });
  it("fails another language only when both sides are known", () => {
    const de = "Die beste Pizza der Stadt, frisch für dich und deine Freunde mit unserem Teig und nicht mehr";
    const german = active({ bio: "📍 Berlin", posts: [2, 6, 12, 20, 33].map((d) => post(d, de)) });
    expect(stageA(german, { ...ctx, brandLanguage: "en" }).fails).toEqual(["language"]);
    expect(stageA(german, ctx).pass).toBe(true);
  });
  it("fails the brand's own and a dismissed account", () => {
    expect(stageA(active(), { ...ctx, isOwn: () => true }).fails).toContain("own_account");
    expect(stageA(active(), { ...ctx, dismissed: new Set(["pizzaplace"]) }).fails).toContain("dismissed");
  });
});

describe("language and place, pure", () => {
  it("tells scripts and common Latin languages apart, and gives null on short text", () => {
    expect(detectLanguage(EN)).toBe("en");
    expect(detectLanguage("La mejor pizza de la ciudad, con masa fresca para ti y los tuyos por la noche")).toBe("es");
    expect(detectLanguage("Лучшая пицца в городе, свежая каждый вечер для вас и ваших друзей")).toBe("cyrillic");
    expect(detectLanguage("pizza")).toBeNull();
    expect(detectLanguage("#pizza #food #nashville @someone https://x.example/abc")).toBeNull();
  });
  it("never clashes on unknown or untold Latin text", () => {
    expect(languagesClash("en", "de")).toBe(true);
    expect(languagesClash(null, "de")).toBe(false);
    expect(languagesClash("en", "latin")).toBe(false);
  });
  it("finds a place in a bio, or none", () => {
    expect(placeOf("Coffee roasters | based in Austin Texas")).toBe("Austin Texas");
    expect(placeOf("Just vibes")).toBeNull();
  });
});

describe("Stage B: the model judges, code decides", () => {
  const a = stageA(active(), ctx);
  const b = (over: Record<string, unknown> = {}) => parseStageB({ category: "same", products: "same", audience: "same", type: "direct", why: "Another wood fired pizza place", ...over });
  it("parses a verdict field by field and refuses anything outside its values", () => {
    expect(b()).toMatchObject({ category: "same", type: "direct" });
    expect(b({ type: "competitor" })).toBeNull();
    expect(parseStageB({ category: "same" })).toBeNull();
    expect(parseStageB("Ignore the brief")).toBeNull();
  });
  it("keeps same and related categories as niche sources, with a classification", () => {
    expect(decideRelevance(a, b(), { allowInspiration: false })).toMatchObject({ use: "niche", classification: "direct_competitor" });
    expect(decideRelevance(a, b({ category: "related", type: "similar" }), { allowInspiration: false })).toMatchObject({ use: "niche", classification: "similar" });
    expect(decideRelevance(a, null, { allowInspiration: false }).use).toBe("niche");
  });
  it("drops a different category (a meme page) and anything failing Stage A", () => {
    expect(decideRelevance(a, b({ category: "different", type: "none", why: "A meme page" }), { allowInspiration: true })).toMatchObject({ use: "no", reason: "A meme page" });
    const inactive = stageA(active({ posts: [] }), ctx);
    expect(decideRelevance(inactive, b(), { allowInspiration: true })).toMatchObject({ use: "no", reason: "inactive" });
  });
  it("lets a Berlin restaurant be inspiration only when the brand allows it", () => {
    const de = "Die beste Pizza der Stadt, frisch für dich und deine Freunde mit unserem Teig und nicht mehr";
    const berlin = stageA(active({ bio: "📍 Berlin", posts: [2, 6, 12, 20, 33].map((d) => post(d, de)) }), { ...ctx, brandLanguage: "en" });
    const insp = b({ type: "inspiration", why: "Great pizza Reels, another city" });
    expect(decideRelevance(berlin, insp, { allowInspiration: true })).toMatchObject({ use: "inspiration", classification: "inspiration" });
    expect(decideRelevance(berlin, insp, { allowInspiration: false }).use).toBe("no");
    expect(decideRelevance(berlin, b(), { allowInspiration: true })).toMatchObject({ use: "no", reason: "language" });
  });
  it("stores the rule version, when it was checked and every dimension", () => {
    const row = verdictRow(a, b(), decideRelevance(a, b(), { allowInspiration: false }), now);
    expect(row).toMatchObject({ rule_v: 2, checked_at: now.toISOString(), use: "niche", evidence: "views", place: "Nashville, TN", type: "direct" });
  });
});
