// The Phase 4 integration step (./index.ts): one entry per technique across the workstreams, every reference pointing
// at the entry kept, every source of a merged entry carried, nobody's review claimed, research B2 built under the same
// rules, and the owner's six combinations present.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { partnerId, techniqueInput } from "../../types";
import { SEED_TECHNIQUES } from "../techniques";
import { HELD_BACK } from "../heldBack";
import { B2_SOURCES, RESEARCH_B2 } from "./b2";
import { LINES_NOT_KEPT, MERGED_INTO } from "../../research/merged";
import { DROPPED_SOURCES, RESEARCH_FILES, RESEARCH_MERGES, RESEARCH_RENAMES, RESEARCH_TECHNIQUES } from "./index";

const seed = SEED_TECHNIQUES.map((s) => s.technique);
const byId = new Map(seed.map((t) => [t.id, t]));
const raw = Object.values(RESEARCH_FILES).flat().map((s) => s.technique);
const rawById = new Map(raw.map((t) => [t.id, t]));
const refs = (t: (typeof seed)[number]) => [
  ...(t.related ?? []), ...(t.conflicts ?? []), ...(t.hook?.combinesWith ?? []).map(partnerId),
  ...(t.combination?.members ?? []).map((m) => m.id), ...(t.combination?.memberConflicts ?? []).flatMap((p) => [p.a, p.b]),
];

describe("merging across workstreams", () => {
  it("each removed id is gone from the seed, and nothing in the seed or the held-back list names it", () => {
    expect(RESEARCH_RENAMES.size).toBe(RESEARCH_MERGES.reduce((n, m) => n + m.absorb.length, 0));
    for (const [gone, kept] of RESEARCH_RENAMES) {
      expect(byId.has(gone), gone).toBe(false);
      expect(byId.has(kept), kept).toBe(true);
    }
    for (const t of [...seed, ...HELD_BACK.map((s) => s.technique)]) for (const r of refs(t)) expect(RESEARCH_RENAMES.has(r), `${t.id} -> ${r}`).toBe(false);
  });

  it("a merged entry carries every source the merged entries cited (but one dropped for want of a publisher), and the union of their cases", () => {
    const dropped = new Set(DROPPED_SOURCES.map((d) => d.url));
    for (const m of RESEARCH_MERGES) {
      const kept = byId.get(m.keep)!;
      const urls = new Set(kept.evidence.map((e) => e.url ?? e.ref));
      for (const id of [m.keep, ...m.absorb]) {
        const from = rawById.get(id)!;
        for (const e of from.evidence) if (!dropped.has(e.url ?? "")) expect(urls.has(e.url ?? e.ref), `${m.keep} <- ${id}: ${e.url ?? e.ref}`).toBe(true);
        if (m.set?.useCases) continue;
        for (const u of from.useCases) expect(kept.useCases, `${m.keep} <- ${id}`).toContain(u);
        for (const a of from.avoidCases) expect(kept.avoidCases, `${m.keep} <- ${id}`).toContain(a);
      }
      expect(m.why.length, m.keep).toBeGreaterThan(20);
      expect(techniqueInput.safeParse(kept).success, m.keep).toBe(true);
    }
  });

  it("the merges the hand-over listed are all made: the J cut, Murch's priority, the 180-degree line, vertical reframing, sound off, the text zone and music rights", () => {
    const kept = (id: string) => RESEARCH_RENAMES.get(id) ?? id;
    expect(new Set(["j-cut-leads-the-next-shot", "j-cut-audio-leads-picture", "j-cut-previews-the-next-shot"].map(kept)).size).toBe(1);
    expect(new Set(["cut-for-emotion-then-story-then-rhythm", "six-criteria-priority", "rule-of-six-priority"].map(kept)).size).toBe(1);
    expect(kept("continuity-and-the-line")).toBe(kept("keep-screen-direction"));
    expect(kept("reframe-landscape-to-vertical-by-subject")).toBe(kept("reframe-horizontal-for-vertical"));
    expect(kept("design-for-sound-off")).toBe(kept("native-sound-and-captions"));
    expect(kept("plan-the-text-zone-first")).toBe(kept("safe-zone-by-platform-ui"));
    expect(new Set(["music-rights-by-account-type", "music-rights-by-platform", "platform-audio-rights"].map(kept)).size).toBe(1);
  });
});

describe("the research entries in the seed", () => {
  it("no person has reviewed any of them: reviewedAt is null on every one", () => {
    for (const s of RESEARCH_TECHNIQUES) expect(s.technique.reviewedAt, s.technique.id).toBeNull();
  });

  it("names no held-back entry as a link (those stay in words)", () => {
    const held = new Set(HELD_BACK.map((s) => s.technique.id));
    for (const s of RESEARCH_TECHNIQUES) for (const r of refs(s.technique)) expect(held.has(r), `${s.technique.id} -> ${r}`).toBe(false);
  });
});

describe("research B2 (./b2.ts)", () => {
  const record = readFileSync(join(process.cwd(), "docs", "video-editing", "professional", "research", "research-B2.md"), "utf8");
  const mine = RESEARCH_B2.map((s) => s.technique);

  it("every technique is staged, none rated high, each cites only sources the file's register records as opened", () => {
    for (const t of mine) {
      if (!t.combination) expect(t.reach, t.id).toBe("staged");
      expect(t.confidence, t.id).not.toBe("high");
      for (const e of t.evidence) {
        if (e.url) expect(record, `${t.id}: ${e.url}`).toContain(e.url);
        else expect(e.ref, t.id).toMatch(/^docs\/video-editing\/professional\/research\/research-B2\.md section 4/);
      }
    }
    for (const s of Object.values(B2_SOURCES)) expect(record).toContain(s.url);
  });

  it("records the muted-viewing figures with both sides and their dates, and never states Meta's business-account music rule as a fact", () => {
    const hook = byId.get("hook-works-without-sound")!;
    expect(hook.description).toMatch(/Meta \(Nov 2024\).*75%/);
    expect(hook.description).toMatch(/Digiday \(2016\).*85%/);
    const rights = byId.get("music-rights-by-platform")!;
    expect(rights.description).toMatch(/NOT confirmed/);
    expect(JSON.stringify(rights)).not.toMatch(/business accounts (get|have) fewer tracks\b(?![^.]*not confirmed)/i);
  });
});

describe("the owner's six combinations", () => {
  // Each example, the combination that carries it, and the members that play its parts.
  const SIX: [string, string, string[]][] = [
    ["dialogue emphasis + punch-in + keyword highlighting + audio ducking", "emphasis-on-a-key-line", ["punch-in-purpose", "selective-word-emphasis", "mix-priority-one-lead-sound"]],
    ["music buildup + accelerated pacing + a visual reveal", "build-to-the-reveal", ["music-energy-follows-song-parts", "speed-up-toward-the-climax", "product-reveal"]],
    ["product close-up + subtle sound design + intentional typography", "product-detail-moment", ["shot-size-matches-purpose", "sound-effects-help-or-cheapen", "two-level-text-hierarchy"]],
    ["emotional storytelling + longer shots + restrained transitions", "a-feeling-held", ["reaction-shot-carries-the-feeling", "hold-the-feeling-moment", "restrained-transitions-for-feeling"]],
    ["curiosity hook + delayed reveal + payoff", "open-loop-to-the-reveal", ["curiosity-gap-hook", "delayed-reveal-with-clues", "ending-answers-the-opening"]],
    ["screen recording + explanatory captions + synchronized emphasis", "screen-demo-that-explains", ["screen-recording-clean-then-guide", "captions-present-in-sync-and-complete", "callout-or-zoom-to-explain"]],
  ];

  it.each(SIX)("%s: %s holds its parts, and every member can be eligible (no editor rule, nothing held back)", (_example, id, parts) => {
    const c = byId.get(id)!;
    expect(c.combination, id).toBeTruthy();
    const members = c.combination!.members.map((m) => m.id);
    for (const p of parts) expect(members, `${id}: ${p}`).toContain(p);
    for (const m of members) expect(byId.get(m)?.reach, `${id}: ${m}`).not.toBe("editor_rule");
  });
});

describe("research/merged.ts, the checks' static copy of the merges", () => {
  it("says exactly what the merges do: the ids merged and the lines a merged entry does not carry", () => {
    expect(Object.entries(MERGED_INTO).sort()).toEqual([...RESEARCH_RENAMES].sort());
    for (const m of RESEARCH_MERGES) {
      const keep = new Set(byId.get(m.keep)!.evaluation);
      const lines = [m.keep, ...m.absorb].flatMap((id) => rawById.get(id)!.evaluation ?? []).filter((l, i, a) => !keep.has(l) && a.indexOf(l) === i);
      expect([...(LINES_NOT_KEPT[m.keep] ?? [])], m.keep).toEqual(lines);
    }
    expect(Object.keys(LINES_NOT_KEPT).every((k) => RESEARCH_MERGES.some((m) => m.keep === k))).toBe(true);
  });
});

describe("the committed curriculum and research record (docs/video-editing/)", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
  it("holds no machine path, no session path or id, and no email address", () => {
    for (const f of files(join(process.cwd(), "docs", "video-editing"))) {
      // A UUID inside a web address is part of a cited page's address; anywhere else it is taken for a session id.
      const text = readFileSync(f, "utf8").replace(/https?:\/\/\S+/g, "");
      expect(text, f).not.toMatch(/\/Users\//);
      expect(text, f).not.toMatch(/\/private\/tmp/);
      expect(text, f).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/);
      expect(text, f).not.toMatch(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i);
    }
  });
});
