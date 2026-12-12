import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { markIdeaPosts } from "@/lib/planIdeas";
import { sanitizePlanItems } from "@/lib/planItems";
import { planItemOf, type WsPlan } from "@/lib/videoWorkspace";
import { cleanPlan, planClipIds, planFromGuided, planGuideText, planLines, remapPlanClips } from "./creativePlan";
import { checkMessage, checkNotes, parseCheck } from "./requestCheck";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", X = "99999999-9999-4999-8999-999999999999";
const beats = [
  { label: "Dough", from: 0, to: 3, show: "Hands stretch the dough", takes: { clips: [A], chosen: A, skipped: false } },
  { label: "Oven", from: 3, to: 6, show: "Pizza slides into the oven", takes: { clips: [], chosen: null, skipped: true } },
  { label: "Cheese pull", from: 6, to: 9, show: "First slice lifted", say: "Worth the wait", takes: { clips: [B], chosen: B, skipped: false } },
];

describe("the creative plan handed to the editor", () => {
  it("keeps each beat's chosen take and the skipped beat, from a Guided Creation storyboard", () => {
    const p = planFromGuided(beats, { direction: "warm, close" })!;
    expect(p.source).toBe("guided");
    expect(p.beats.map((b) => [b.label, b.clipId ?? null, b.skipped ?? false])).toEqual([["Dough", A, false], ["Oven", null, true], ["Cheese pull", B, false]]);
  });

  it("drops a clip id that isn't the project's, so a beat never points at someone else's footage", () => {
    const p = cleanPlan({ v: 1, beats: [{ label: "x", film: "y", clipId: X }, { label: "z", film: "w", clipId: A }] }, new Set([A]))!;
    expect(p.beats.map((b) => b.clipId ?? null)).toEqual([null, A]);
    expect(cleanPlan({ v: 2, beats: [] })).toBeNull();
    // The Planner's stored fields come through, bounded.
    const stored = cleanPlan({ v: 1, source: "guided", ids: { planId: "p1", postId: "bad id!" }, storyline: "Dough to box", updatedAt: "2026-12-12T10:00:00Z", beats: [{ label: "a", film: "b", angle: "close", move: "push in" }], references: [{ name: "Reel", url: "https://x.test/r", creator: "@c", platform: "instagram" }] })!;
    expect(stored.ids).toEqual({ planId: "p1", postId: null });
    expect([stored.storyline, stored.updatedAt, stored.beats[0].angle, stored.beats[0].move, stored.references?.[0].creator]).toEqual(["Dough to box", "2026-12-12T10:00:00.000Z", "close", "push in", "@c"]);
    expect(cleanPlan({ v: 1, beats: [{}] })).toBeNull();
  });

  it("becomes check lines: the person's order and skips apart from SOCIA's planned words", () => {
    const p = cleanPlan({ v: 1, beats: [{ label: "Dough", film: "f", clipId: A, text: "Day 1" }, { label: "Oven", film: "g", skipped: true }, { label: "Pull", film: "h", clipId: B }], cta: "Comment your favorite" })!;
    const lines = planLines(p, (id) => (id === A ? "Clip 1" : id === B ? "Clip 2" : null));
    expect(lines.chosen).toEqual(["The shots in this order, one beat each: Clip 1 (Dough), then Clip 2 (Pull).", "Oven was skipped: nothing stands in for it."]);
    expect(lines.plan).toEqual(['On screen during Clip 1: "Day 1".', 'Ends by asking: "Comment your favorite".']);
    const msg = checkMessage("", [], "Length 9s", false, lines);
    expect(msg).toContain("Chosen by the person:\n- The shots in this order");
    expect(msg).toContain("SOCIA's plan they accepted:\n- On screen during Clip 1");
  });

  it("the notes say how much of the plan the cut follows, apart from the request", () => {
    const items = parseCheck({ items: [{ ask: "order", met: true, from: "plan" }, { ask: "Day 1 on screen", met: false, fix: "add the line 'Day 1' over cut 1", from: "plan" }] });
    const notes = checkNotes(items, { done: ["added the line \"Day 1\""], skipped: [] });
    expect(notes).toEqual(['Changed before showing you: added the line "Day 1".', "Checked against your video plan: 2 parts, 1 already in the cut."]);
  });
});

describe("Build My Video copies the chosen takes into a new project", () => {
  it("each beat's clip is matched to its copy, so the person's choices survive the copy", () => {
    const C = "33333333-3333-4333-8333-333333333333", D = "44444444-4444-4444-8444-444444444444";
    const sent = planFromGuided(beats)!;
    expect(planClipIds(sent)).toEqual([A, B]);
    const moved = cleanPlan(remapPlanClips(sent, new Map([[A, C], [B, D]])), new Set([C, D]))!;
    expect(moved.beats.map((b) => b.clipId ?? null)).toEqual([C, null, D]);
    // Without the mapping the copies' project would drop them all (the bug the review found).
    expect(cleanPlan(sent, new Set([C, D]))!.beats.every((b) => !b.clipId)).toBe(true);
  });

  it("the plan never crowds out the person's own asks when items are capped", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ask: `plan ${i}`, met: false, fix: `fix plan ${i}`, from: "plan" }));
    const items = parseCheck({ items: [...many, { ask: "mine", met: false, fix: "do mine", from: "request" }] });
    expect(items[0].ask).toBe("mine");
    expect(items).toHaveLength(16);
  });
});

describe("the plan reaches the cut and stays with it", () => {
  it("the brief route passes it, the build cleans it against the project's clips and keeps it on the brief, the checks read it", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    expect(read("../../app/api/studio/projects/[id]/brief/route.ts")).toContain("plan: body?.creativePlan");
    const server = read("./server.ts");
    expect(server).toContain("cleanPlan(remapPlanClips(args.plan, await planCopies(client, ownerId, args.plan, rows)), new Set(rows.map((r) => r.id)))");
    expect(server).toContain('.select("id, fingerprint").eq("user_id", ownerId)');
    expect(server).toContain("...(plan ? { plan } : {})");
    expect(server).toContain("plan: edl.brief?.plan ?? null");
    expect(read("../../app/api/studio/builds/[id]/check/route.ts")).toContain("plan: cleanPlan(data.build.edl?.brief?.plan, known)");
    // Saves keep the brief whole (withBrief), so the plan survives Tell SOCIA and reopening.
    expect(read("./reference.ts")).toContain("withBrief = (edl: Edl, brief: EdlBrief | null | undefined): Edl => (brief ? { ...edl, brief } : edl)");
  });
});

describe("only the person's own words go to the editor as theirs", () => {
  const read = (f: string) => readFileSync(f, "utf8");
  it("a plan post passes its title only when the person added it or it came from their idea", () => {
    expect(read("components/ContentPlanClient.tsx")).toContain('idea={post.words ?? ""}');
    // An edit to SOCIA's post never turns its text into the person's words.
    expect(read("components/ContentPlanClient.tsx")).toContain("...(changed && mine ? { words: d.concept } : {})");
    expect(read("components/ContentPlanClient.tsx")).toContain("const mine = Boolean(cur.words) && cur.words!.trim() === cur.concept.trim();");
    expect(read("components/plan/VideoWorkspace.tsx")).toContain("idea={s.idea}");
    expect(read("components/plan/VideoWorkspace.tsx")).not.toContain("idea={s.idea || s.plan.title}");
  });
  it("a stored plan becomes SOCIA's guidance the person can leave out", () => {
    const q = read("components/studio/QuickEdit.tsx");
    expect(q).toContain("stored.projectId === projectId ? stored.plan : null");
    expect(q).toContain("if (projectId) markPlanLeft(projectId)");
    expect(q).toContain("planLeftFor(projectId)");
    expect(q).toContain("...(choice.plan && planData ? { creativePlan: planData } : {})");
  });
  it("the guide text names the plan, its goal and direction, never as a request", () => {
    const p = cleanPlan({ v: 1, source: "workspace", brief: { title: "Dough to slice", objective: "Show the bake", audience: "a", platform: "Instagram", format: "Reel", seconds: 6, direction: "Close and warm" }, beats: [{ label: "Open", from: 0, to: 3, film: "Dough lands" }] })!;
    const t = planGuideText(p, () => null);
    expect(t).toContain("The video plan: Dough to slice.");
    expect(t).toContain("Goal: Show the bake.");
    expect(t).toContain("Direction: Close and warm.");
  });
});

describe("each own post keeps what the person typed apart from SOCIA's title", () => {
  it("a post made from their idea keeps the idea word for word, not the model's title", () => {
    const { items } = markIdeaPosts([{ title: "Five bakes, one oven", fromIdea: 1 }, { title: "SOCIA's", fromIdea: 0 }], ["show my oven doing five bakes"]);
    expect(items[0]).toMatchObject({ source: "own", words: "show my oven doing five bakes" });
    expect(items[1]).not.toHaveProperty("words");
  });
  it("Help me make a video saves the typed idea, never the plan title, as their words", () => {
    const plan = { title: "SOCIA title", objective: "", hook: { say: "h", text: "", visual: "" }, format: "Reel", direction: "", audience: "", platform: "Instagram", editing: "", cta: "", shots: [] } as unknown as WsPlan;
    expect(planItemOf(plan, "Monday", "my own idea").words).toBe("my own idea");
    expect(planItemOf(plan, "Monday", "").words).toBeUndefined();
  });
  it("words survive a save, bounded", () => {
    const [it1] = sanitizePlanItems([{ day: "Monday", concept: "c", words: "  mine  " }]);
    expect(it1.words).toBe("mine");
    const [it2] = sanitizePlanItems([{ day: "Monday", concept: "c", words: "x".repeat(900) }]);
    expect(it2.words).toHaveLength(800);
  });
  it("a plan with no title never reads 'The video plan: .'", () => {
    const p = cleanPlan({ v: 1, source: "guided", brief: { title: "", objective: "", audience: "", platform: "", format: "", seconds: 0, direction: "" }, beats: [{ label: "Open", from: 0, to: 3, film: "x" }] })!;
    expect(planGuideText(p, () => null).startsWith("The video plan.")).toBe(true);
  });
});
