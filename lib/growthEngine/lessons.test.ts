import { describe, it, expect } from "vitest";
import { lessonsFrom, lessonsEvidence, lessonInsights, RECHECK_AFTER_DAYS, LESSONS_KEPT, type LessonRow } from "./lessons";
import { loadLessons } from "./store";
import { cleanDraft } from "../intel/insight";

const NOW = new Date("2026-12-22T12:00:00Z");
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const V = [{ key: "a" as const, label: "Question hook", does: "Opens on a question" }, { key: "b" as const, label: "Bold claim", does: "Opens on a claim" }];
const row = (o: Partial<LessonRow> = {}): LessonRow => ({
  id: "r1", experiment_id: "e1abc", hypothesis: "Faces in the first second get more saves.", status: "done", versions: null,
  result: { verdict: "supported", measured: 5, ahead: null, posts: null }, closed_at: ago(10), updated_at: ago(10), ...o,
});

describe("what finished experiments taught (stage 6)", () => {
  it("keeps an ended experiment's verdict as it was given, in one line", () => {
    const [l] = lessonsFrom([row()], new Set(), NOW);
    expect(l).toMatchObject({ id: "e1abc", verdict: "supported", recheck: false, line: "Supported by 5 test posts: Faces in the first second get more saves." });
    expect(lessonsFrom([row({ result: { verdict: "not_supported", measured: 3, ahead: null, posts: null } })], new Set(), NOW)[0].line).toBe("Not supported by 3 test posts: Faces in the first second get more saves.");
  });

  it("names the version ahead, and calls it a hint below six posts of each", () => {
    const ahead = (each: number) => row({ versions: V, result: { verdict: "ahead", measured: each * 2, ahead: "b", posts: { a: each, b: each } } });
    expect(lessonsFrom([ahead(4)], new Set(), NOW)[0].line).toBe('"Bold claim" was ahead of "Question hook" (4 posts of each), a hint rather than proof. The question: Faces in the first second get more saves.');
    expect(lessonsFrom([ahead(6)], new Set(), NOW)[0].line).not.toContain("hint");
    const level = row({ versions: V, result: { verdict: "level", measured: 16, ahead: null, posts: { a: 8, b: 8 } } });
    expect(lessonsFrom([level], new Set(), NOW)[0].line).toContain('No clear difference between "Question hook" and "Bold claim" (8 posts of each)');
  });

  it("leaves out what the strategy still holds, what is still running, too early or has no result", () => {
    const rows = [
      row({ experiment_id: "e1live" }),
      row({ experiment_id: "e2run", status: "running" }),
      row({ experiment_id: "e3early", result: { verdict: "too_early", measured: 1, ahead: null, posts: null } }),
      row({ experiment_id: "e4none", result: null }),
      row({ experiment_id: "e5gone", status: "replaced" }),
    ];
    expect(lessonsFrom(rows, new Set(["e1live"]), NOW).map((l) => l.id)).toEqual(["e5gone"]);
  });

  it("marks a lesson worth testing again once it is old, or when it faded", () => {
    expect(lessonsFrom([row({ closed_at: ago(RECHECK_AFTER_DAYS + 1) })], new Set(), NOW)[0].recheck).toBe(true);
    expect(lessonsFrom([row({ closed_at: ago(RECHECK_AFTER_DAYS - 1) })], new Set(), NOW)[0].recheck).toBe(false);
    const faded = lessonsFrom([row({ result: { verdict: "faded", measured: 6, ahead: null, posts: null } })], new Set(), NOW);
    expect(lessonsEvidence(faded)).toContain("Worth testing again: it stopped holding.");
    expect(lessonsEvidence(lessonsFrom([row({ closed_at: ago(200) })], new Set(), NOW))).toContain(`Worth testing again: it ended over ${RECHECK_AFTER_DAYS} days ago`);
  });

  it("keeps the newest few", () => {
    const rows = Array.from({ length: LESSONS_KEPT + 3 }, (_, i) => row({ experiment_id: `e${i}aaa`, closed_at: ago(i + 1) }));
    const kept = lessonsFrom(rows, new Set(), NOW);
    expect(kept).toHaveLength(LESSONS_KEPT);
    expect(kept[0].id).toBe("e0aaa");
  });

  it("makes findings the store accepts, with the verdict and the recheck mark in the fingerprint", () => {
    const drafts = lessonInsights([...lessonsFrom([row()], new Set(), NOW), ...lessonsFrom([row({ experiment_id: "e9old", closed_at: ago(200) })], new Set(), NOW)], NOW);
    expect(drafts.map((d) => d.fingerprint)).toEqual(["lesson:e1abc:supported", "lesson:e9old:supported:recheck"]);
    expect(drafts.every((d) => cleanDraft(d) !== null)).toBe(true);
    expect(drafts[1].title).toMatch(/^Worth testing again: /);
  });
});

describe("reading the lessons", () => {
  const client = (answer: { data: unknown[] | null; error: unknown }) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "is", "not", "order"]) q[k] = () => q;
    q.limit = async () => answer;
    return { from: () => q };
  };
  it("reads them, says none when the table isn't there, and null (never none) when the read fails", async () => {
    expect(await loadLessons(null, "u", "w", null, NOW, client({ data: [row()], error: null }))).toHaveLength(1);
    expect(await loadLessons(null, "u", "w", null, NOW, client({ data: null, error: { code: "42P01", message: 'relation "growth_experiments" does not exist' } }))).toEqual([]);
    expect(await loadLessons(null, "u", "w", null, NOW, client({ data: null, error: { code: "57014", message: "timeout" } }))).toBeNull();
  });
});
