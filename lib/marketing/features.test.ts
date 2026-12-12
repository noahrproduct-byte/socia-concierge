import { describe, expect, it } from "vitest";
import { CATEGORIES, FEATURES, MENU_GROUPS, featureBySlug, gateStatus, planSentence, statusLabel } from "./features";
import { FEATURE_MIN_PLAN } from "@/lib/plans";

// The features registry feeds the menu, the directory and every feature page,
// so its consistency with lib/plans.ts is what keeps the public site honest.

const text = (f: (typeof FEATURES)[number]) =>
  [f.name, f.summary, f.planNote ?? "", ...(f.points ?? []), ...(f.page ? [f.page.headline, f.page.intro, ...f.page.steps, ...f.page.benefits.flatMap((b) => [b.title, b.text]), ...f.page.useCases.flatMap((u) => [u.who, u.text]), ...f.page.faqs.flatMap((q) => [q.q, q.a]), f.page.seoTitle, f.page.seoDescription] : [])].join("\n");

describe("marketing features registry", () => {
  it("has unique slugs and only real related links and categories", () => {
    const slugs = FEATURES.map((f) => f.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const cats = new Set(CATEGORIES.map((c) => c.id));
    for (const f of FEATURES) {
      expect(f.categories.length, f.slug).toBeGreaterThan(0);
      for (const c of f.categories) expect(cats.has(c), `${f.slug} category ${c}`).toBe(true);
      for (const r of f.related) expect(featureBySlug(r), `${f.slug} related ${r}`).toBeTruthy();
      expect(f.related).not.toContain(f.slug);
    }
  });

  it("lists Noah's menu items, every one a real feature", () => {
    expect(MENU_GROUPS.map((g) => g.title)).toEqual(["Strategy & Intelligence", "Content Creation", "Management & Growth"]);
    expect(MENU_GROUPS.flatMap((g) => g.slugs)).toHaveLength(19);
    for (const s of MENU_GROUPS.flatMap((g) => g.slugs)) expect(featureBySlug(s), s).toBeTruthy();
  });

  it("never sells a feature the plan table hasn't built", () => {
    for (const f of FEATURES) {
      if (f.gate) expect(FEATURE_MIN_PLAN[f.gate], f.slug).toBeTruthy();
      if (gateStatus(f) === "coming_soon") expect(f.status, f.slug).toBe("coming_soon");
    }
  });

  it("keeps unverified features out of 'available' (Noah, 2026-12-12)", () => {
    expect(featureBySlug("socia-autopilot")?.status).toBe("beta");
    expect(featureBySlug("live-stream-clips")?.status).toBe("beta");
    expect(featureBySlug("contacts")?.status).toBe("beta");
    expect(planSentence(featureBySlug("socia-autopilot")!)).toMatch(/^In beta/);
    expect(featureBySlug("editing-dna")?.status).toBe("coming_soon");
    expect(featureBySlug("developer-api")?.status).toBe("coming_soon");
    expect(statusLabel(featureBySlug("editing-dna")!)).toBe("Coming soon");
    expect(planSentence(featureBySlug("developer-api")!)).toMatch(/^Not available yet/);
  });

  it("labels plan-limited features with the plan from lib/plans.ts", () => {
    expect(statusLabel(featureBySlug("trend-discovery")!)).toBe("Starter and up");
    expect(statusLabel(featureBySlug("social-media-inbox")!)).toBe("Growth and up");
    expect(statusLabel(featureBySlug("social-media-scheduling")!)).toBeNull();
    expect(planSentence(featureBySlug("social-media-scheduling")!)).toContain("every plan");
  });

  it("gives every priority feature a full page and every other feature three points", () => {
    for (const s of ["ai-video-editor", "weekly-content-planner", "guided-creation", "trend-discovery", "competitor-intelligence", "analytics-reporting", "social-media-scheduling", "ask-socia"]) {
      const p = featureBySlug(s)?.page;
      expect(p, s).toBeTruthy();
      expect(p!.benefits.length).toBeGreaterThanOrEqual(3);
      expect(p!.steps.length).toBeGreaterThanOrEqual(3);
      expect(p!.faqs.length).toBeGreaterThanOrEqual(3);
      expect(p!.seoTitle.length, s).toBeLessThanOrEqual(65);
      expect(p!.seoDescription.length, s).toBeLessThanOrEqual(160);
    }
    for (const f of FEATURES.filter((x) => !x.page)) expect(f.points?.length, f.slug).toBe(3);
  });

  it("keeps the copy plain: no em dashes, no invented proof", () => {
    for (const f of FEATURES) {
      const t = text(f);
      expect(t, f.slug).not.toMatch(/—/);
      expect(t, f.slug).not.toMatch(/\b\d+(\.\d+)?%|\b\d+x\b|guarantee|trusted by|customers love/i);
    }
  });
});
