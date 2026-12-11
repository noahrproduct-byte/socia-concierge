// Library 2's seed: every entry is valid and cited, the hooks are structured
// and combinable, Noah's five decisions are there as principles, every
// capability named is in the capability map, and the generated SQL is exactly
// what the seed produces (drift test).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DETAIL_FIELDS, partnerId, techniqueInput } from "../types";
import { detailRow } from "../store";
import { combinationIssues, oneSidedAllowed } from "../combinations";
import { isCapabilityId, canExecute } from "../capabilities";
import { SEED_TECHNIQUES } from "./techniques";
import { RESEARCH_TECHNIQUES } from "./research/index";
import { HELD_BACK, HELD_BACK_REASONS } from "./heldBack";
import { SEED_DETAIL_FIELDS, seedRow, seedSql } from "./sql";

const all = SEED_TECHNIQUES.map((s) => s.technique);
const ids = new Set(all.map((t) => t.id));
/** The Phase 4 research entries (./research/index.ts), and SOCIA's own entries (every other one). */
const researchIds = new Set(RESEARCH_TECHNIQUES.map((s) => s.technique.id));
const research = all.filter((t) => researchIds.has(t.id));
const own = all.filter((t) => !researchIds.has(t.id));
const NOAH = "Noah, product decision 2026-11-29";
const held = HELD_BACK.map((s) => s.technique);
/** The entries describing the rules the editor applies (2026-12-07): in the seed, and held back. */
const RULES_REVIEWED = "2026-12-07T00:00:00.000Z";
/** The research entries in the seed after the integration step merged duplicates (./research/index.ts), and of them the combinations. */
const RESEARCH_COUNT = 207;
const RESEARCH_COMBINATIONS = 36;
const rules = [...all, ...held].filter((t) => t.reviewedAt === RULES_REVIEWED);

describe("Library 2 seed", () => {
  it("holds 63 entries of SOCIA's own with unique ids and positive seed versions: the first 25, the 9 rules of 2026-12-07 sent as text, 24 editor rules, 2 combinations and 3 staged", () => {
    expect(own.length).toBe(63);
    expect(own.filter((t) => t.reach === "staged").map((t) => t.id)).toEqual(["no-setup-opening", "slow-push-or-hold", "one-hue-one-accent"]);
    expect(own.filter((t) => t.reviewedAt === RULES_REVIEWED && t.reach !== "editor_rule" && t.reach !== "staged" && !t.combination).map((t) => t.id)).toEqual([
      "one-take-skit", "food-reel-two-second-beat", "food-reel-text-led", "product-a-or-b", "talking-head-one-take",
      "two-act-story", "screen-demo-zoom-fade", "demo-steps-held", "two-text-moments-at-most",
    ]);
    // The combinations (Phase 4): held apart by retrieval as groups, never sent as text.
    expect(own.filter((t) => t.combination).map((t) => t.id)).toEqual(["hero-shot-with-action-sound", "hero-shot-with-premise-line"]);
    // The editor rules (18 moved from heldBack.ts on branch ws-rules, 6 of Phase 4): all of 2026-12-07, none scoped to a format or a platform.
    const editorRules = all.filter((t) => t.reach === "editor_rule");
    expect(editorRules.length).toBe(24);
    for (const t of editorRules) expect([t.reviewedAt, t.formats ?? [], t.platforms ?? []], t.id).toEqual([RULES_REVIEWED, [], []]);
    // Every other entry of SOCIA's own is sent as text, as before: none names a reach.
    for (const t of own.filter((x) => x.reach !== "editor_rule" && x.reach !== "staged")) expect(t.reach, t.id).toBeUndefined();
    expect(ids.size).toBe(all.length);
    for (const s of SEED_TECHNIQUES) expect(Number.isInteger(s.seedVersion) && s.seedVersion >= 1).toBe(true);
  });

  it("holds the Phase 4 research after SOCIA's own: every technique staged, every combination with no reach, none reviewed by a person", () => {
    expect(all.slice(own.length).map((t) => t.id)).toEqual(research.map((t) => t.id));
    expect([research.length, research.filter((t) => t.combination).length]).toEqual([RESEARCH_COUNT, RESEARCH_COMBINATIONS]);
    for (const t of research) {
      expect(t.combination ? t.reach : t.reach, t.id).toBe(t.combination ? undefined : "staged");
      expect(t.reviewedAt, t.id).toBeNull();
      expect(t.confidence, t.id).not.toBe("confirmed");
    }
    // A combination is held apart until its members are eligible: a member that is an editor rule never is.
    const editorRule = new Set(all.filter((t) => t.reach === "editor_rule").map((t) => t.id));
    for (const t of research.filter((x) => x.combination)) for (const m of t.combination!.members) expect(editorRule.has(m.id), `${t.id}: ${m.id}`).toBe(false);
  });

  it("every entry validates against the technique schema", () => {
    for (const t of all) {
      const r = techniqueInput.safeParse(t);
      expect(r.success ? "" : `${t.id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`).toBe("");
    }
  });

  it("every entry cites a source with a reference, and none is synthetic", () => {
    for (const t of all) {
      expect(t.evidence.length, t.id).toBeGreaterThan(0);
      for (const e of t.evidence) expect(e.ref?.trim(), `${t.id}: ${e.source}`).toBeTruthy();
      expect(t.isSynthetic ?? false).toBe(false);
    }
  });

  it("use and avoid cases make creative techniques situational, not universal rules", () => {
    for (const t of all) {
      expect(t.useCases.length, t.id).toBeGreaterThan(0);
      // A principle about how SOCIA treats its own editor may hold everywhere; a creative technique says when not to use it.
      const universal = t.evidenceClass === "professional_principle" && ["fundamentals", "timeline", "captions", "composition"].includes(t.category);
      if (!universal) expect(t.avoidCases.length, t.id).toBeGreaterThan(0);
    }
  });

  it("related, conflicting and combinable techniques exist, and conflicts are mutual", () => {
    for (const t of all) {
      for (const r of [...(t.related ?? []), ...(t.conflicts ?? []), ...(t.hook?.combinesWith ?? []).map(partnerId), ...(t.combination?.members ?? []).map((m) => m.id)]) {
        expect(ids.has(r), `${t.id} -> ${r}`).toBe(true);
        expect(r).not.toBe(t.id);
      }
      for (const c of t.conflicts ?? []) {
        const other = all.find((o) => o.id === c)!;
        // A staged entry may name a text entry or an editor rule one-sidedly (combinations.ts oneSidedAllowed); the
        // reverse is added when staged knowledge is released. Otherwise conflicts are mutual.
        if (oneSidedAllowed(t, other)) continue;
        expect(other.conflicts ?? [], `${c} should list ${t.id} as a conflict`).toContain(t.id);
      }
    }
  });

  it("names only capabilities the capability map defines", () => {
    for (const t of all) for (const c of t.capabilities ?? []) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
  });

  it("hooks are structured (brief 7): each hook technique has parts, timing and what it combines with", () => {
    const hooks = all.filter((t) => t.category.endsWith("_hooks"));
    expect(hooks.length).toBeGreaterThanOrEqual(5);
    for (const t of hooks.filter((h) => h.hook)) {
      const parts = ["openingFootage", "spoken", "text", "camera", "sound"].filter((k) => t.hook![k as keyof typeof t.hook]);
      expect(parts.length, t.id).toBeGreaterThan(0);
      expect(t.hook!.timing, t.id).toBeTruthy();
      expect(t.hook!.combinesWith?.length, t.id).toBeGreaterThan(0);
      expect(t.hook!.payoff, t.id).toBeTruthy();
    }
    // Visual, spoken, text and audio hooks are all represented.
    for (const c of ["visual_hooks", "spoken_hooks", "text_hooks", "audio_hooks"]) expect(hooks.some((h) => h.category === c), c).toBe(true);
    // HookStyle vocabulary (lib/studio.ts) is used where it maps.
    expect(all.flatMap((t) => t.style?.hooks?.styles ?? [])).toEqual(expect.arrayContaining(["direct", "curiosity", "story"]));
  });

  it("carries Noah's five decisions of 2026-11-29 as product principles", () => {
    const byNoah = all.filter((t) => t.evidence.some((e) => e.source === NOAH));
    expect(byNoah.map((t) => t.id).sort()).toEqual([
      "caption-style-independent", "clean-default-text", "ending-follows-brand", "no-automatic-opening-headline", "structured-font-matching",
    ]);
    for (const t of byNoah) {
      expect(t.evidenceClass).toBe("professional_principle");
      expect(t.confidence).toBe("high");
    }
    const clean = all.find((t) => t.id === "clean-default-text")!;
    expect(clean.style?.typography).toMatchObject({ color: "#ffffff", background: { kind: "none" }, italic: false, underline: false });
    expect(clean.style?.typography?.font?.category).toBe("sans");
  });

  it("includes the brief's Product Reveal example as given", () => {
    const t = all.find((x) => x.id === "product-reveal")!;
    expect(t).toMatchObject({ category: "storytelling", purpose: "Build anticipation before revealing the finished product." });
    expect(t.useCases).toEqual(["Food preparation", "Product transformations", "Manufacturing", "Before-and-after content"]);
    expect(t.evaluation).toEqual(["Clear anticipation", "Satisfying payoff", "Appropriate pacing"]);
  });

  it("uses no em dashes", () => {
    expect(JSON.stringify([...all, ...held])).not.toContain("—");
  });
});

// ---------------------------------------------------------------------------
// Sources that resolve (roadmap item 4a: every entry cites a source in the repository)
// ---------------------------------------------------------------------------

const PATH = /\b(?:lib|docs|components|app|supabase|scripts)\/[\w./-]+\.(?:ts|tsx|md|json|sql|mjs)\b/g;
// A web address is not a repository path (a GitHub URL holds "docs/...md"): a published source's ref is its URL, read apart.
const pathsOf = (e: { source: string; ref?: string; url?: string }) => Array.from(new Set(`${e.source} ${e.url ? "" : e.ref ?? ""}`.match(PATH) ?? []));
const exists = (p: string) => existsSync(join(process.cwd(), p));
/**
 * Files the first 25 entries cite that are not in the repository, as their entries say (Chapter 1 is on an unmerged
 * branch; the plans and team files were never committed). This list only shrinks: a new entry may cite none of them.
 */
const NOT_IN_REPO = [
  "docs/plans/editor-control-brief.md", "docs/plans/personalized-editor/phase-02-brief.md", "docs/team/decisions.md",
  "docs/team/projects/P23.md", "docs/video-editing/chapter-01-fundamentals/audit.md",
  "docs/video-editing/chapter-01-fundamentals/creative.md", "docs/video-editing/chapter-01-fundamentals/rules.md",
];
/**
 * Entries of the first 25 whose every source is outside the repository: five cite only Chapter 1 (PR #440, not
 * merged) and one the Phase 2 brief's example (never committed). Found 2026-12-07; this list only shrinks (when
 * Chapter 1 merges, the five resolve). Every entry added since cites a file in the repository.
 */
const NO_SOURCE_IN_REPO = ["captions-vs-onscreen-text", "change-one-element", "sentence-whole-picture-over-voice", "shot-needs-a-reason", "per-line-text-box", "product-reveal"];

/** Published pages the research record gives no title for (it names the publisher and the address only): cited without one, never given one. */
const UNTITLED = [
  "https://www.bps.org.uk/research-digest/most-comprehensive-review-date-finds-average-persons-reading-speed-slower",
  "https://www.adobe.com/learn/express/web/font-pairing-guide",
  "https://nofilmschool.com/2018/08/editing-eye-trace-mind-rule-six-incorrect",
];

describe("every cited source resolves", () => {
  const everything = [...all, ...held];

  it("each file an entry cites exists, except the ones known not to be in the repository", () => {
    const missing = new Set<string>();
    for (const t of everything) for (const e of t.evidence) for (const p of pathsOf(e)) if (!exists(p)) missing.add(p);
    expect(Array.from(missing).sort()).toEqual(NOT_IN_REPO);
  });

  it("each entry of SOCIA's own has a source in the repository (a file that exists) or a recorded decision of the owner's, except six of the first 25", () => {
    const without = everything.filter((t) => !researchIds.has(t.id) && !t.evidence.some((e) => e.source === NOAH || pathsOf(e).some(exists))).map((t) => t.id);
    expect(without).toEqual(NO_SOURCE_IN_REPO);
  });

  it("each published source a seed or held-back entry cites is one a committed research file records, with its publisher, and each research entry has one, a marked book, or SOCIA's synthesis of members that do", () => {
    // The research record: what each workstream opened, committed in docs/video-editing/professional/research/.
    const dir = join(process.cwd(), "docs", "video-editing", "professional", "research");
    const record = readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    const recorded = (url: string) => record.includes(url) || record.includes(url.replace(/^https?:\/\/(www\.)?/, ""));
    for (const t of everything) {
      for (const e of t.evidence) {
        if (!e.url) continue;
        expect(recorded(e.url), `${t.id}: ${e.url} is not in the research record`).toBe(true);
        expect([Boolean(e.publisher), Boolean(e.title) || UNTITLED.includes(e.url), e.ref], `${t.id}: ${e.url}`).toEqual([true, true, e.url]);
      }
    }
    for (const t of research) {
      const ok = t.evidence.some((e) => e.url && e.publisher)
        || t.evidence.some((e) => !e.url && pathsOf(e).some(exists))
        || t.evidence.some((e) => /^Book, cited for its well-known stated principle/.test(e.ref ?? "") || /^Book, cited for its well-known stated principle/.test(e.source))
        || (Boolean(t.combination) && t.evidence.every((e) => /^SOCIA's synthesis of its sourced members/.test(e.source) || /^SOCIA's synthesis of its sourced members/.test(e.note) || Boolean(e.url)));
      expect(ok, t.id).toBe(true);
    }
  });

  it("the entries of 2026-12-07 cite files in the repository, each as file:lines (RULE NAME): the lines exist and the name is in the file", () => {
    expect(rules.length).toBe(28 + 6 + 2 + 14);
    for (const t of rules) {
      // A published source added at the Phase 4 integration step is checked against the research record (above).
      for (const e of t.evidence.filter((x) => !x.url)) {
        for (const p of pathsOf(e)) expect(exists(p), `${t.id}: ${p}`).toBe(true);
        const m = /^([\w./-]+\.(?:ts|md)):([\d,-]+) \(([^,)]+)/.exec(e.ref ?? "");
        if (!m) { expect(e.ref, `${t.id}: a ref without lines must point at a section of a document`).toMatch(/^docs\/[\w./-]+\.md "/); continue; }
        const [, file, lines, name] = m;
        const text = readFileSync(join(process.cwd(), file), "utf8");
        const count = text.split("\n").length;
        for (const n of lines.split(/[,-]/).map(Number)) expect(n >= 1 && n <= count, `${t.id}: ${file}:${n} (the file has ${count} lines)`).toBe(true);
        expect(text.includes(name.split(" ")[0]), `${t.id}: "${name}" is not in ${file}`).toBe(true);
      }
    }
  });

  it("a cited house style number is the number in the file (HOUSE_PACING), so a change there fails here", () => {
    const house = readFileSync(join(process.cwd(), "lib/studioClips/houseStyle.ts"), "utf8");
    for (const [genre, len] of [["one_take_skit", "[7, 12]"], ["food_reel", "[7, 14]"], ["food_reel_text_led", "[10, 32]"], ["product_ab", "[15, 22]"], ["talking_head_reel", "[40, 45]"], ["saas_demo", "[45, 125]"], ["two_act_story", "[18, 24]"], ["sports_montage", "[30, 40]"]]) {
      expect(house).toMatch(new RegExp(`${genre}: \\{[^}]*lengthSec: \\${len.replace("]", "\\]")}`));
    }
    const dur = (id: string) => [...all, ...held].find((t) => t.id === id)!.style!.pacing!.durationSec;
    expect([dur("one-take-skit"), dur("food-reel-two-second-beat"), dur("food-reel-text-led"), dur("product-a-or-b"), dur("talking-head-one-take"), dur("screen-demo-zoom-fade"), dur("two-act-story"), dur("sports-montage-build")])
      .toEqual([{ min: 7, max: 12 }, { min: 7, max: 14 }, { min: 10, max: 32 }, { min: 15, max: 22 }, { min: 40, max: 45 }, { min: 45, max: 125 }, { min: 18, max: 24 }, { min: 30, max: 40 }]);
  });
});

// ---------------------------------------------------------------------------
// The held-back rules: as valid as the seed, and not in it
// ---------------------------------------------------------------------------

describe("seed/heldBack.ts", () => {
  it("holds 12 entries, each with its reason, valid, cited, executable, with an id the seed does not use", () => {
    expect(held.map((t) => t.id)).toEqual([
      "cuts-on-the-beat", "cuts-land-on-musical-moments", "music-ducks-under-speech", "music-levels-by-speech", "music-starts-on-lift",
      "caption-motion-in-emphasis-out", "even-speech-level", "inspect-the-render", "text-clear-of-the-face", "grade-only-to-fix",
      "native-text-voice", "filming-direction-names-spot-and-camera",
    ]);
    for (const t of held) expect(HELD_BACK_REASONS[t.id], t.id).toBeTruthy();
    for (const t of held) {
      const r = techniqueInput.safeParse(t);
      expect(r.success ? "" : `${t.id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`).toBe("");
      expect(ids.has(t.id), t.id).toBe(false);
      expect(t.avoidCases.length, t.id).toBeGreaterThan(0);
      expect(canExecute(t).missing.map((g) => g.id), t.id).toEqual([]);
      for (const c of t.capabilities ?? []) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
    }
    expect(new Set(held.map((t) => t.id)).size).toBe(held.length);
  });

  it("links only to entries that exist, and conflicts are mutual", () => {
    const known = new Set([...ids, ...held.map((t) => t.id)]);
    const both = [...all, ...held];
    for (const t of held) {
      for (const r of [...(t.related ?? []), ...(t.conflicts ?? [])]) expect(known.has(r), `${t.id} -> ${r}`).toBe(true);
      for (const c of t.conflicts ?? []) expect(both.find((o) => o.id === c)!.conflicts, `${c} should list ${t.id}`).toContain(t.id);
    }
  });

  it("is not in the generated SQL, so none of it reaches a database or a cut", () => {
    const file = readFileSync(join(process.cwd(), "supabase", "editing-knowledge-seed.sql"), "utf8");
    for (const t of held) expect(file, t.id).not.toContain(`'${t.id}'`);
    for (const t of all) expect(file, t.id).toContain(`'${t.id}'`);
  });
});

describe("hooks and combinations across the library", () => {
  it("every combination's members exist and no two conflict unless it says why; every hook partner exists and a hook partner lists it back", () => {
    expect(combinationIssues([...all])).toEqual([]);
  });

  it("every rule a combination names is an editor rule in the seed or a held-back entry, never a member, and the seed names some", () => {
    const heldIds = new Set(HELD_BACK.map((s) => s.technique.id));
    expect(combinationIssues([...all], heldIds)).toEqual([]);
    const named = all.filter((t) => t.combination?.rules?.length);
    expect(named.length).toBeGreaterThanOrEqual(16);
    const rules = new Set(all.filter((t) => t.reach === "editor_rule").map((t) => t.id));
    expect(named.flatMap((t) => t.combination!.rules!).every((r) => rules.has(r) || heldIds.has(r))).toBe(true);
    // A name that is neither is caught, and so is one in the library that is not an editor rule.
    const wrong = { ...named[0], combination: { ...named[0].combination!, rules: ["no-such-rule", "clean-default-text"] } };
    expect(combinationIssues([...all.filter((t) => t.id !== wrong.id), wrong], heldIds)).toEqual([
      `${wrong.id}: rule no-such-rule is neither an editor rule in the library nor held back.`,
      `${wrong.id}: rule clean-default-text is in the library but is not an editor rule.`,
    ]);
    // A combination that names its rules has a higher seed version than its first, so the seed SQL overwrites the stored row.
    for (const t of named) expect(SEED_TECHNIQUES.find((s) => s.technique.id === t.id)!.seedVersion, t.id).toBeGreaterThan(1);
  });

  it("each hook says its kind, one of the kinds its style lists", () => {
    for (const t of all.filter((x) => x.hook)) expect(t.hook!.kind, t.id).toBeTruthy();
  });

  it("the seed's detail fields are the type's", () => {
    expect([...SEED_DETAIL_FIELDS]).toEqual([...DETAIL_FIELDS]);
  });
});

describe("supabase/editing-knowledge-seed.sql", () => {
  it("stores each entry exactly as the schema reads it (defaults and normalisation agree)", () => {
    for (const t of all) {
      const p = techniqueInput.parse(t);
      const { reviewedAt, isSynthetic, reach, ...parsed } = p;
      for (const k of DETAIL_FIELDS) delete (parsed as Record<string, unknown>)[k];
      const { reviewedAt: r2, isSynthetic: s2, reach: c2, detail, ...row } = seedRow(t);
      expect(row, t.id).toEqual(parsed);
      // The detail column holds what the store writes for the same technique.
      expect(detail, t.id).toEqual(detailRow(p));
      // An absent reach is stored as "text", what every technique was before the column.
      expect([r2, s2, c2]).toEqual([reviewedAt, isSynthetic, reach ?? "text"]);
    }
  });

  it("matches the seed (regenerate with `node scripts/editing-knowledge-seed.mjs`)", () => {
    const file = readFileSync(join(process.cwd(), "supabase", "editing-knowledge-seed.sql"), "utf8");
    expect(file === seedSql(SEED_TECHNIQUES), "supabase/editing-knowledge-seed.sql is out of date: run `node scripts/editing-knowledge-seed.mjs`").toBe(true);
  });

  it("overwrites only when the seed version is higher", () => {
    const sql = seedSql(SEED_TECHNIQUES);
    expect(sql).toMatch(/on conflict \(id\) do update set/);
    expect(sql).toMatch(/where public\.editing_techniques\.seed_version is not null\s+and public\.editing_techniques\.seed_version < excluded\.seed_version;/);
  });
});
