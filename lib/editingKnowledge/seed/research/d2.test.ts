// Phase 4 research D2's entries: valid, sourced, staged, combinable, honest about support, and every evaluation line
// keyed by its checks (../../research/checks-d2.ts).

import { describe, expect, it } from "vitest";
import { techniqueInput, TECHNIQUE_CATEGORIES, EVALUATION_BASES } from "../../types";
import { combinationIssues } from "../../combinations";
import { deriveSupport, isCapabilityId, supportClaimIssue, SUPPORT_LEVELS } from "../../capabilities";
import { SEED_TECHNIQUES } from "../techniques";
import { RESEARCH_TECHNIQUES } from "./index";
import { HELD_BACK } from "../heldBack";
import { d2Checks } from "../../research/checks-d2";
import { CHECK_TOOLS } from "../../techniqueChecks";
import { RESEARCH_D2 } from "./d2";

const mine = RESEARCH_D2.map((s) => s.technique);
// SOCIA's own seed entries: since the integration step the seed also holds the research entries (./index.ts), which
// this file's own checks read before the merge.
const researchIds = new Set(RESEARCH_TECHNIQUES.map((s) => s.technique.id));
const seed = SEED_TECHNIQUES.map((s) => s.technique).filter((t) => !researchIds.has(t.id));
const held = HELD_BACK.map((s) => s.technique);
const combos = mine.filter((t) => t.combination);
const plain = mine.filter((t) => !t.combination);
const D2_CATEGORIES = ["social_editing", "platform", "formats", "conversion", "reference_analysis"];

/** The research file's sources (opened pages only), by address. */
const OPENED = new Set([
  "https://creators.instagram.com/original-content-guidelines/",
  "https://creators.instagram.com/blog/instagram-recommendations-eligibility-tips-creators",
  "https://creators.facebook.com/reels-best-practices-tips-tricks",
  "https://creators.instagram.com/blog/tips-for-improving-your-reach",
  "https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads",
  "https://developers.facebook.com/blog/post/2024/11/07/unlock-the-power-of-reel-ads/",
  "https://www.socialmediatoday.com/news/meta-shares-reels-tips-for-marketers/806808/",
  "https://ads.tiktok.com/resources/help/article/creative-best-practices?lang=en",
  "https://ads.tiktok.com/help/article/video-ads-specifications?lang=en",
  "https://ads.tiktok.com/business/en-US/blog/creative-best-practices-top-performing-ads",
  "https://support.google.com/youtube/answer/15424877?hl=en",
  "https://support.google.com/google-ads/answer/16041697?hl=en",
  "https://blog.youtube/inside-youtube/engaged-views-youtube-explained/",
  "https://www.orbitmedia.com/blog/customer-testimonial-videos/",
  "https://courses.lumenlearning.com/sunycorning1020elec201819/chapter/how-to-analyze-a-film/",
  "https://www.copyright.gov/help/faq/faq-protect.html",
  "https://www.adobe.com/express/learn/blog/guide-instagram-reels",
  "https://blog.adobe.com/en/publish/2026/08/07/how-letwins-italy-s-top-tiktok-creators-edit-viral-videos-in-adobe-premiere",
]);
/** Advertising pages: every note citing one says it is ads guidance or names the ad research. */
const ADS_PAGES = new Set([
  "https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads",
  "https://developers.facebook.com/blog/post/2024/11/07/unlock-the-power-of-reel-ads/",
  "https://ads.tiktok.com/resources/help/article/creative-best-practices?lang=en",
  "https://ads.tiktok.com/help/article/video-ads-specifications?lang=en",
  "https://ads.tiktok.com/business/en-US/blog/creative-best-practices-top-performing-ads",
  "https://support.google.com/google-ads/answer/16041697?hl=en",
]);
const SMT = "https://www.socialmediatoday.com/news/meta-shares-reels-tips-for-marketers/806808/";

describe("research D2 entries", () => {
  it("holds 31 staged techniques and 5 combinations, in the five D2 categories", () => {
    expect(plain.length).toBe(31);
    expect(combos.map((t) => t.id)).toEqual(["native-talking-head-pack", "proof-to-ask-pack", "product-in-use-pack", "reference-adaptation-pack", "cross-posting-pack"]);
    const by = (c: string) => plain.filter((t) => t.category === c).length;
    expect(Object.fromEntries(D2_CATEGORIES.map((c) => [c, by(c)]))).toEqual({ social_editing: 8, platform: 8, formats: 4, conversion: 6, reference_analysis: 5 });
    for (const t of mine) {
      expect(TECHNIQUE_CATEGORIES, t.id).toContain(t.category);
      expect(D2_CATEGORIES, t.id).toContain(t.category);
    }
  });

  it("every entry parses against the technique input schema", () => {
    for (const t of mine) {
      const r = techniqueInput.safeParse(t);
      expect(r.success ? "" : `${t.id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`).toBe("");
    }
  });

  it("ids are unique and collide with nothing in the seed or the held-back list", () => {
    const ids = mine.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const taken = new Set([...seed, ...held].map((t) => t.id));
    for (const id of ids) expect(taken.has(id), id).toBe(false);
    for (const s of RESEARCH_D2) expect(s.seedVersion).toBe(1);
  });

  it("every technique is staged; a combination has no reach of its own", () => {
    for (const t of plain) expect(t.reach, t.id).toBe("staged");
    for (const t of combos) expect(t.reach, t.id).toBeUndefined();
  });

  it("every technique cites only pages the research opened, with the date read; ads pages and the news report say what they are", () => {
    for (const t of plain) {
      expect(t.evidence.length, t.id).toBeGreaterThan(0);
      for (const e of t.evidence) {
        expect(e.url, `${t.id}: ${e.source}`).toBeTruthy();
        expect(OPENED.has(e.url!), `${t.id}: ${e.url}`).toBe(true);
        expect(e.ref).toBe(e.url);
        expect([e.title, e.publisher].every(Boolean), `${t.id}: ${e.url}`).toBe(true);
        expect(e.observedAt).toBe("2026-12-07T00:00:00.000Z");
        if (ADS_PAGES.has(e.url!)) expect(e.note, `${t.id}: ${e.url}`).toMatch(/advertising guidance|ads/);
        if (e.url === SMT) expect(e.note, t.id).toMatch(/Social Media Today's report/);
      }
      expect(t.isSynthetic ?? false).toBe(false);
    }
  });

  it("a combination's support is said plainly to be SOCIA's synthesis of its sourced members", () => {
    for (const t of combos) {
      expect(t.evidence.length).toBe(1);
      expect(t.evidence[0]).toMatchObject({ kind: "hypothesis", source: "SOCIA's synthesis of its sourced members (Phase 4 research D2)" });
      expect(t.evidenceClass).toBe("hypothesis");
    }
  });

  it("combinations hold together over the seed and these entries, and no member is an editor rule", () => {
    // This file's own entries (the seed's own hooks now name partners from other workstreams; the whole seed is checked in
    // ../techniques.test.ts).
    expect(combinationIssues([...seed, ...mine]).filter((i) => mine.some((t) => i.startsWith(`${t.id}:`)))).toEqual([]);
    const all = new Map([...seed, ...mine].map((t) => [t.id, t]));
    for (const t of combos) for (const m of t.combination!.members) expect(all.get(m.id)?.reach, `${t.id}: ${m.id}`).not.toBe("editor_rule");
  });

  it("related and conflicting ids exist in the seed or in this file", () => {
    const known = new Set([...seed, ...mine].map((t) => t.id));
    for (const t of mine) for (const id of [...(t.related ?? []), ...(t.conflicts ?? [])]) expect(known.has(id), `${t.id} -> ${id}`).toBe(true);
  });

  it("capabilities are in the map, and no stated support claims more than the map derives", () => {
    for (const t of mine) {
      for (const c of t.capabilities ?? []) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
      if (!t.support) continue;
      expect(SUPPORT_LEVELS).toContain(t.support.level);
      expect(supportClaimIssue(t, t.support.level), t.id).toBeNull();
      const rank = (l: string) => (l === "fully_executable" ? 2 : l === "partially_executable" ? 1 : 0);
      expect(rank(t.support.level), t.id).toBeLessThanOrEqual(rank(deriveSupport(t).level));
    }
  });

  it("knowledge kinds follow the evidence: no synthesis is an established principle, confidence is never confirmed", () => {
    expect(plain.filter((t) => t.kind === "established_principle").map((t) => t.id)).toEqual(["reference-shot-log", "separate-structure-from-expression"]);
    for (const t of mine) {
      expect(t.kind, t.id).toBeTruthy();
      expect(t.confidence).not.toBe("confirmed");
    }
    for (const t of combos) expect(t.kind).toBe("hypothesis");
  });

  it("the unresolved figures are recorded with both values, not chosen", () => {
    const text = (id: string) => JSON.stringify(mine.find((t) => t.id === id));
    expect(text("safe-zone-by-platform-ui")).toMatch(/35%/);
    expect(text("safe-zone-by-platform-ui")).toMatch(/40% bottom/);
    expect(text("safe-zone-by-platform-ui")).toMatch(/do not agree/);
    expect(text("first-seconds-by-platform")).toMatch(/Unresolved: 3, 5 or 6 s/);
    for (const id of ["measure-what-the-platform-counts", "loop-or-clean-end", "first-frame-and-cover"]) {
      expect(text(id), id).toMatch(/Aug 24 2026/);
      expect(text(id), id).toMatch(/2025-03-31/);
    }
  });

  it("every evaluation line has one basis, and the user-facing text has no em dash", () => {
    for (const t of plain) {
      expect(t.evaluation?.length, t.id).toBeGreaterThan(0);
      expect(t.evaluationBasis?.length, t.id).toBe(t.evaluation!.length);
      for (const b of t.evaluationBasis!) expect(EVALUATION_BASES).toContain(b);
    }
    expect(JSON.stringify(mine)).not.toContain("—");
  });

  it("every evaluation line is keyed by the D2 checks, and nothing else is", () => {
    // The real tools of ../../techniqueChecks.ts (since the integration step).
    const checks = d2Checks(CHECK_TOOLS);
    expect(Object.keys(checks).sort()).toEqual(plain.map((t) => t.id).sort());
    for (const t of plain) expect(Object.keys(checks[t.id]).sort(), t.id).toEqual([...t.evaluation!].sort());
    // A line with a software basis is the only kind a measured check may stand for.
    const measuredIds = new Set(["native-sound-and-captions", "length-targets-by-platform", "aspect-and-resolution-floor", "offer-and-link-handoff", "dont-interrupt-the-payoff"]);
    for (const id of measuredIds) expect(plain.find((t) => t.id === id)!.evaluationBasis).toContain("software");
  });
});
