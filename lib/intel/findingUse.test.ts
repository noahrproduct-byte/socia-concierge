import { describe, expect, it } from "vitest";
import { citedFindings, FINDINGS_MAX, isPlanFinding, mergeFindings, ownFindingsEvidence, pickPlanFindings, postsUsingFinding, type FindingRef } from "./findingUse";
import { formatsEvidence } from "../nicheFormats";
import { cleanEvidenceSplit } from "../planItems";
import { polishItem } from "../planGenerate";
import { buildUserPrompt, SYSTEM } from "../prompt";
import { plainReason } from "../plainReason";
import type { Deliverable } from "../schema";
import type { Evidence } from "../planEvidence";

type Item = Deliverable["weeklyPlan"][number];
const finding = (id: string, producer: string, fingerprint: string, confidence = 50) => ({
  id, producer, fingerprint, confidence,
  title: `Finding ${id}`, observation: `What ${id} shows.`, explanations: [{ text: "A reading." }], recommendation: { action: "Do it." },
});
const post = (day: string, observed: string[], extra: Partial<Item> = {}): Item => ({
  day, concept: `${day} concept`, hook: `${day} hook`, format: "Reel", rationale: "", evidence: "", predictedPerformance: "",
  title: `${day} post`, id: `it-${day.toLowerCase()}`, evidenceSplit: { observed, reading: "", expect: "", basis: "data" }, ...extra,
});

describe("which findings the plan writer is shown", () => {
  it("keeps the account's own findings a post can build on, and leaves timing and cadence out", () => {
    expect(isPlanFinding({ producer: "experiments", fingerprint: "experiment:e1:supported" })).toBe(true);
    expect(isPlanFinding({ producer: "overview", fingerprint: "instagram:overview:outlier:123" })).toBe(true);
    expect(isPlanFinding({ producer: "overview", fingerprint: "instagram:overview:window:window" })).toBe(false);
    expect(isPlanFinding({ producer: "overview", fingerprint: "instagram:overview:cadence:cadence" })).toBe(false);
    expect(isPlanFinding({ producer: "diagnostics", fingerprint: "instagram:diagnostic:zero_views:1" })).toBe(false);
  });

  it("numbers the niche formats first, then the strongest own findings, six at most", () => {
    const formats = ["a", "b", "c", "d", "e"].map((x) => finding(x, "niche_formats", `niche:format:${x}`));
    const own = [
      finding("x1", "overview", "instagram:overview:format:format", 60),
      finding("x2", "experiments", "experiment:e1:supported", 70),
      finding("x3", "overview", "instagram:overview:window:window", 90),
      finding("x4", "overview", "instagram:overview:outlier:9", 35),
      finding("x5", "experiments", "experiment:e2:mixed", 45),
    ];
    const p = pickPlanFindings(formats, own);
    expect(p.own.map((f) => f.id)).toEqual(["x2", "x1", "x5"]);
    expect(p.formats.map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(p.refs).toHaveLength(FINDINGS_MAX);
    expect(p.refs.map((r) => `${r.ref}=${r.id}`)).toEqual(["F1=a", "F2=b", "F3=c", "F4=x2", "F5=x1", "F6=x5"]);
    expect(p.refs[3]).toEqual({ ref: "F4", id: "x2", fingerprint: "experiment:e1:supported" });
  });

  it("keeps five formats, as before, when the account has none of its own", () => {
    const formats = ["a", "b", "c", "d", "e", "f"].map((x) => finding(x, "niche_formats", `niche:format:${x}`));
    expect(pickPlanFindings(formats, []).refs.map((r) => r.ref)).toEqual(["F1", "F2", "F3", "F4", "F5"]);
    expect(pickPlanFindings([], []).refs).toEqual([]);
  });
});

describe("the findings in the prompt", () => {
  const a = finding("a", "niche_formats", "niche:format:a"), x = finding("x", "experiments", "experiment:e1:supported");
  const ev = (more: Partial<Evidence>): Evidence => ({ postsBlock: "", competitorsBlock: "", outcomesBlock: "", formatsBlock: formatsEvidence([a]), decisionsBlock: "", experimentsBlock: "", trendsBlock: "", used: {} as never, ...more });
  const input = { competitors: "", recentPosts: "", audienceWindows: "", brandVoice: "", clientHandle: "salvos", goal: "", niche: "Pizza", platform: "instagram" } as never;

  it("labels each line with its id", () => {
    expect(formatsEvidence([a], ["F1"])).toMatch(/^- \[F1\] Finding a\. What a shows\./);
    expect(formatsEvidence([a])).toMatch(/^- Finding a\./);
    expect(ownFindingsEvidence([x], ["F2"])).toBe("- [F2] Finding x. What x shows.");
    expect(ownFindingsEvidence([], [])).toBe("");
  });

  it("shows the labelled findings and asks the writer to cite them", () => {
    const prompt = buildUserPrompt(input, null, ev({ formatsCitedBlock: formatsEvidence([a], ["F1"]), learnedBlock: ownFindingsEvidence([x], ["F2"]), findings: [] }));
    expect(prompt).toMatch(/# Formats that lead in this niche\n.*\n- \[F1\] Finding a/);
    expect(prompt).toMatch(/and cite its id in an observed line\./);
    expect(prompt).toMatch(/# What SOCIA has learned from this account's own results\n.*\n- \[F2\] Finding x/);
    expect(SYSTEM).toMatch(/only P#, R# and F# ids listed in the evidence/);
  });

  it("reads as before without labelled findings", () => {
    const prompt = buildUserPrompt(input, null, ev({}));
    expect(prompt).toMatch(/# Formats that lead in this niche\n.*\n- Finding a/);
    expect(prompt).not.toMatch(/cite its id in an observed line|What SOCIA has learned/);
  });
});

describe("the observed-line filter and stored findings", () => {
  const known = new Set(["P3", "R2", "F1", "F2"]);
  it("keeps a line citing a finding the writer was shown, and drops one it wasn't", () => {
    const s = cleanEvidenceSplit({ observed: ["[F2] One-take build posts did a median 2.1x across 4 niche examples", "[F7] A finding never shown", "[F1, P3] Both open on a face", "[P3] Shot at f1.8, 412 interactions"], reading: "", expect: "", basis: "data" }, known);
    expect(s?.observed).toEqual(["[F2] One-take build posts did a median 2.1x across 4 niche examples", "[F1, P3] Both open on a face", "[P3] Shot at f1.8, 412 interactions"]);
  });
  it("counts an F id as a citation only in brackets", () => {
    expect(cleanEvidenceSplit({ observed: ["F1 racing Reels did well"], reading: "", expect: "", basis: "data" }, known)?.observed ?? []).toEqual([]);
    expect(citedFindings("[f2] and [P3, F1] and F4")).toEqual(["F2", "F1"]);
  });
  it("lets polishItem keep [F#] lines only for findings in the evidence", () => {
    const evidence = { findings: [{ ref: "F1", id: "a", fingerprint: "niche:format:a" }] } as unknown as Evidence;
    const out = polishItem(post("Monday", ["[F1] A finding shown", "[F2] A finding not shown"]), evidence);
    expect(out.evidenceSplit?.observed).toEqual(["[F1] A finding shown"]);
    expect(polishItem(post("Monday", ["[F1] A finding shown"]), null).evidenceSplit?.observed ?? []).toEqual([]);
  });
  it("says what a finding's code stands for in words the person reads", () => {
    expect(plainReason("[F2] shows one-take builds lead")).toBe("A pattern SOCIA found shows one-take builds lead");
    expect(plainReason("[F2] One-take builds did 2.1x")).toBe("One-take builds did 2.1x");
    expect(plainReason("Built on [F1, R2]")).toBe("Built on a Reel in your niche and a pattern SOCIA found");
    expect(plainReason("Our F1 lap Reel")).toBe("Our F1 lap Reel");
  });
});

describe("postsUsingFinding", () => {
  const findingsUsed: FindingRef[] = [{ ref: "F1", id: "a", fingerprint: "niche:format:a" }, { ref: "F2", id: "x", fingerprint: "experiment:e1:supported" }];
  const weeklyPlan = [
    post("Monday", ["[F1] One-take build posts did a median 2.1x"]),
    post("Wednesday", ["[P3] Your kitchen Reel had 412 interactions"]),
    post("Friday", ["[P3, F1] Both open on a face"], { title: undefined }),
    post("Sunday", ["[F1] Turned down"], { decision: { status: "rejected", at: "2026-12-21T00:00:00Z" } }),
  ];

  it("names the posts citing the finding, in plan order, skipping one the person turned down", () => {
    expect(postsUsingFinding({ findingsUsed, weeklyPlan }, { id: "a", fingerprint: "niche:format:a" })).toEqual([
      { index: 0, id: "it-monday", title: "Monday post", day: "Monday" },
      { index: 2, id: "it-friday", title: "Friday hook", day: "Friday" },
    ]);
    expect(postsUsingFinding({ findingsUsed, weeklyPlan }, { id: "x", fingerprint: "experiment:e1:supported" })).toEqual([]);
  });

  it("matches by fingerprint when the stored id is new, and by id first", () => {
    expect(postsUsingFinding({ findingsUsed, weeklyPlan }, { id: "new-row", fingerprint: "niche:format:a" }).map((p) => p.day)).toEqual(["Monday", "Friday"]);
    // Same id, a fingerprint that changed: still the same finding.
    expect(postsUsingFinding({ findingsUsed, weeklyPlan }, { id: "a", fingerprint: "niche:format:renamed" }).map((p) => p.day)).toEqual(["Monday", "Friday"]);
    expect(postsUsingFinding({ findingsUsed, weeklyPlan }, { id: "zzz", fingerprint: "nothing" })).toEqual([]);
  });

  it("still names them once the experiment has ended and its finding is a lesson", () => {
    const cites = [post("Monday", ["[F2] Faces first beat your median"])];
    expect(postsUsingFinding({ findingsUsed, weeklyPlan: cites }, { id: "new", fingerprint: "lesson:e1:supported" }).map((p) => p.day)).toEqual(["Monday"]);
    // Another answer than the one the post was written from.
    expect(postsUsingFinding({ findingsUsed, weeklyPlan: cites }, { id: "new", fingerprint: "lesson:e1:not_supported" })).toEqual([]);
    expect(postsUsingFinding({ findingsUsed, weeklyPlan: cites }, { id: "new", fingerprint: "lesson:e2:supported" })).toEqual([]);
  });

  it("names the posts built on an experiment, which cite no finding, only for a result a post can build on", () => {
    const built = [post("Monday", ["Supported by 5 test posts."], { builtOn: ["e1"] }), post("Friday", ["Supported."], { builtOn: ["e1"], decision: { status: "rejected", at: "2026-12-21T00:00:00Z" } })];
    for (const fingerprint of ["lesson:e1:supported", "lesson:e1:ahead:recheck", "experiment:e1:supported"]) expect(postsUsingFinding({ weeklyPlan: built }, { id: "n", fingerprint }).map((p) => p.day)).toEqual(["Monday"]);
    for (const fingerprint of ["lesson:e1:not_supported", "lesson:e2:supported", "niche:format:e1"]) expect(postsUsingFinding({ weeklyPlan: built }, { id: "n", fingerprint })).toEqual([]);
  });

  it("links nothing on a plan made before findings were stored", () => {
    expect(postsUsingFinding({ weeklyPlan }, { id: "a", fingerprint: "niche:format:a" })).toEqual([]);
    expect(postsUsingFinding(null, { id: "a", fingerprint: "niche:format:a" })).toEqual([]);
  });
});

describe("mergeFindings (a plan built one day at a time)", () => {
  const a = { ref: "F1", id: "a", fingerprint: "fa" }, b = { ref: "F2", id: "b", fingerprint: "fb" }, c = { ref: "F1", id: "c", fingerprint: "fc" };

  it("adds the first day's findings as they were shown", () => {
    const m = mergeFindings(undefined, [a, b], post("Monday", ["[F2] b shows this"]));
    expect(m.findingsUsed).toEqual([a, b]);
    expect(m.item.evidenceSplit?.observed).toEqual(["[F2] b shows this"]);
  });

  it("renames a later day's ids when its evidence numbered the findings differently", () => {
    // Day two saw c as F1 and b as F2... then b as F1: b keeps F2, c takes the next free id.
    const m = mergeFindings([a, b], [{ ...b, ref: "F1" }, { ...c, ref: "F2" }], post("Wednesday", ["[F1] b again", "[F2, P3] c and a post"]));
    expect(m.findingsUsed).toEqual([a, b, { ref: "F3", id: "c", fingerprint: "fc" }]);
    expect(m.item.evidenceSplit?.observed).toEqual(["[F2] b again", "[F3, P3] c and a post"]);
    const plan = { findingsUsed: m.findingsUsed, weeklyPlan: [post("Monday", ["[F2] b shows this"]), m.item] };
    expect(postsUsingFinding(plan, { id: "b", fingerprint: "fb" }).map((p) => p.day)).toEqual(["Monday", "Wednesday"]);
    expect(postsUsingFinding(plan, { id: "c", fingerprint: "fc" }).map((p) => p.day)).toEqual(["Wednesday"]);
    expect(postsUsingFinding(plan, { id: "a", fingerprint: "fa" })).toEqual([]);
  });

  it("leaves the post alone when nothing needs renaming", () => {
    const item = post("Friday", ["[F1] a"]);
    expect(mergeFindings([a], [a], item).item).toBe(item);
  });
});
