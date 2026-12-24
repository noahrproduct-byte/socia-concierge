import { describe, it, expect } from "vitest";
import { lessonsFrom, lessonsEvidence, lessonInsights, lessonAction, lessonsForAutopilot, AUTOPILOT_LESSONS, RECHECK_AFTER_DAYS, LESSONS_KEPT, type LessonRow } from "./lessons";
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
    expect(l).toMatchObject({ id: "e1abc", verdict: "supported", recheck: false, line: "Supported by 5 test posts, a small sample: Faces in the first second get more saves. Other things changed in the same weeks, so it's a lead, not proof." });
    expect(lessonsFrom([row({ result: { verdict: "not_supported", measured: 3, ahead: null, posts: null } })], new Set(), NOW)[0].line).toBe("Not supported by 3 test posts: Faces in the first second get more saves.");
  });

  it("names the version ahead, and calls it a hint below six posts of each", () => {
    const ahead = (each: number) => row({ versions: V, result: { verdict: "ahead", measured: each * 2, ahead: "b", posts: { a: each, b: each } } });
    expect(lessonsFrom([ahead(4)], new Set(), NOW)[0].line).toBe('"Bold claim" was ahead of "Question hook" (4 posts of each), a hint, not proof. The question: Faces in the first second get more saves.');
    expect(lessonsFrom([ahead(6)], new Set(), NOW)[0].line).toContain("a hint, not proof");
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
    expect(lessonsFrom([row({ closed_at: ago(RECHECK_AFTER_DAYS + 1) })], new Set(), NOW)[0].recheck).toBe("old");
    expect(lessonsFrom([row({ closed_at: ago(RECHECK_AFTER_DAYS - 1) })], new Set(), NOW)[0].recheck).toBe(false);
    const faded = lessonsFrom([row({ result: { verdict: "faded", measured: 6, ahead: null, posts: null } })], new Set(), NOW);
    expect(lessonsEvidence(faded)).toContain("Worth testing again: it stopped holding.");
    expect(lessonsEvidence(lessonsFrom([row({ closed_at: ago(200) })], new Set(), NOW))).toContain(`Worth testing again: it ended over ${RECHECK_AFTER_DAYS} days ago`);
  });

  it("gives a writer the newest few, and keeps them all for the finding store", () => {
    const rows = Array.from({ length: LESSONS_KEPT + 3 }, (_, i) => row({ experiment_id: `e${i}aaa`, closed_at: ago(i + 1) }));
    expect(lessonsFrom(rows, new Set(), NOW)).toHaveLength(LESSONS_KEPT);
    const all = lessonsFrom(rows, new Set(), NOW, 50);
    expect(all).toHaveLength(LESSONS_KEPT + 3);
    expect(lessonsEvidence(all).split("\n")).toHaveLength(LESSONS_KEPT);
    expect(lessonsEvidence(all)).toContain("[e0aaa, ended Dec 21, 2026]");
  });

  it("advises by verdict: never use what wasn't supported, and a retest goes through the strategy, not test posts", () => {
    expect(lessonAction({ verdict: "not_supported", recheck: false })).toBe("Leave it out of your plans, or start it again as a new experiment in your strategy with one thing changed.");
    expect(lessonAction({ verdict: "mixed", recheck: false })).not.toMatch(/^Use/);
    expect(lessonAction({ verdict: "level", recheck: false })).toBe("Use whichever version is easier to make.");
    expect(lessonAction({ verdict: "supported", recheck: "old" })).toContain("new experiment in your strategy");
    expect(lessonAction({ verdict: "faded", recheck: "faded" })).toMatch(/^Leave it out of the next plan/);
    const notSupported = lessonInsights(lessonsFrom([row({ result: { verdict: "not_supported", measured: 3, ahead: null, posts: null } })], new Set(), NOW), NOW)[0];
    expect(notSupported.recommendation!.action).not.toMatch(/^Use/);
    expect(lessonsEvidence(lessonsFrom([row({ closed_at: ago(200) })], new Set(), NOW))).not.toMatch(/plan (one|a) test post/i);
  });

  it("makes findings the store accepts, with the verdict and the recheck mark in the fingerprint", () => {
    const drafts = lessonInsights([...lessonsFrom([row()], new Set(), NOW), ...lessonsFrom([row({ experiment_id: "e9old", closed_at: ago(200) })], new Set(), NOW)], NOW);
    expect(drafts.map((d) => d.fingerprint)).toEqual(["lesson:e1abc:supported", "lesson:e9old:supported:recheck"]);
    expect(drafts.every((d) => cleanDraft(d) !== null)).toBe(true);
    expect(drafts[1].title).toMatch(/^Worth testing again: /);
  });
});

describe("lessons for Autopilot's discovery", () => {
  it("gives the newest few in one line, says they aren't proof, and nothing when there are none or the read failed", () => {
    const rows = Array.from({ length: AUTOPILOT_LESSONS + 2 }, (_, i) => row({ experiment_id: `e${i}aaa`, hypothesis: `Idea ${i}.`, closed_at: ago(i + 1) }));
    const line = lessonsForAutopilot(lessonsFrom(rows, new Set(), NOW))!;
    expect(line).toMatch(/^Finished experiments on this account \(leads from small tests, not proof; .*take no name, place or fact from them; never propose a video in order to test one of them\): /);
    // Discovery writes no plan and no strategy: the customer's next steps would mean nothing to it.
    expect(line).toContain("Lean towards it where the footage suits it.");
    expect(line).not.toMatch(/your strategy|your regular posts|next plan/);
    expect(line).toContain("Idea 0");
    expect(line).not.toContain(`Idea ${AUTOPILOT_LESSONS}`);
    expect(lessonsForAutopilot(lessonsFrom([row({ closed_at: ago(200) })], new Set(), NOW))).toContain("It may no longer hold: it ended over");
    expect(lessonsForAutopilot([])).toBeNull();
    expect(lessonsForAutopilot(null)).toBeNull();
  });
});

describe("reading the lessons", () => {
  const client = (answer: { data: unknown[] | null; error: unknown }) => {
    const filters: string[] = [];
    const q: Record<string, unknown> = {};
    for (const k of ["select", "not", "order"]) q[k] = () => q;
    q.eq = (c: string, v: unknown) => { filters.push(`${c}=${v}`); return q; };
    q.is = (c: string, v: unknown) => { filters.push(`${c} is ${v}`); return q; };
    q.limit = async () => answer;
    return { filters, from: (t: string) => { filters.push(`from ${t}`); return q; } };
  };
  it("reads only this owner's brand, and gives null (never none) when the read fails for any reason", async () => {
    const ok = client({ data: [row()], error: null });
    expect(await loadLessons(null, "owner1", "ws1", null, NOW, ok)).toHaveLength(1);
    expect(ok.filters).toEqual(["from growth_experiments", "user_id=owner1", "workspace_id=ws1"]);
    const plain = client({ data: [], error: null });
    await loadLessons(null, "owner1", null, null, NOW, plain);
    expect(plain.filters).toContain("workspace_id is null");
    expect(await loadLessons(null, "u", "w", null, NOW, client({ data: null, error: { code: "42P01", message: 'relation "growth_experiments" does not exist' } }))).toBeNull();
    expect(await loadLessons(null, "u", "w", null, NOW, client({ data: null, error: { code: "PGRST205", message: "Could not find the table in the schema cache" } }))).toBeNull();
  });

  it("keeps an experiment the strategy lists as done (its plans may roll off), and leaves out the running one", async () => {
    const strategy = { experiments: [{ id: "e1run", status: "running" }, { id: "e2done", status: "done" }] } as unknown as Parameters<typeof loadLessons>[3];
    const both = client({ data: [row({ experiment_id: "e1run", status: "done" }), row({ experiment_id: "e2done" })], error: null });
    expect((await loadLessons(null, "u", "w", strategy, NOW, both))!.map((l) => l.id)).toEqual(["e2done"]);
  });
});
