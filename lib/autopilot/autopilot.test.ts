import { describe, it, expect } from "vitest";
import { libraryObservations, observe, promptLine, searchObservations, type LibraryRow, type Observation } from "./observations";
import { decide, footageSig, nextStatus, recommend, type Proposal } from "./classify";
import { parseDiscovery, promptClips, discoveryMessage } from "./discover";
import { afterNotes, footageWords, friendly, guideFor, HOLD_COPY, withinLimits } from "./create";
import { dueBrands, DEBOUNCE_MS } from "./run";
import { budgetNotice, failedNotice, missingNotice, readyNotice, suggestNotice } from "./notify";
import { cleanMemory, conceptKey, samePlanTitle, settingsFromRow, settingsPatch, oppFromRow } from "./types";
import { creditRefId, weekStart } from "./server";
import { learnedLines, learningFrom, resultLines } from "./learning";
import { cleanAutopilotDraft, keepAutopilotDraft } from "@/lib/planItems";
import { keepOwnedFootage } from "@/lib/guidedCreationServer";
import type { ClipCard } from "@/lib/studioClips/types";

const card = (over: Partial<ClipCard> & Pick<ClipCard, "subject" | "action" | "setting">): ClipCard => ({
  people: "none", moments: [{ start: 0, end: 3, label: over.action, strength: "strong", why: "" }],
  speech: { present: false, summary: "", hookLine: null },
  quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: false, model: "test", createdAt: "2026-12-01T00:00:00Z",
  ...over,
});

let n = 0;
const row = (c: ClipCard, at: string, fp?: string): LibraryRow => {
  n++;
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  return { id, project_id: `p${n}`, fingerprint: fp ?? `fp${n}`, name: `clip${n}.mp4`, duration_s: 8, created_at: at, card: c, status: "ready", purged_at: null };
};

const proposal = (over: Partial<Proposal> & Pick<Proposal, "beats">): Proposal => ({
  key: "k", title: "T", kind: "process", hook: null, story: null, missing: [], have: null, sameAs: null, qualityIssue: null, planIndex: null, ...over,
});
const none = { keys: new Set<string>(), clipUse: new Map<string, number>() };

// ---------------------------------------------------------------- scenarios ----
// Clips uploaded on different days; readiness from the story, not a clip count.

describe("restaurant: a process Reel from clips uploaded on different days", () => {
  const dough = row(card({ subject: "pizza dough", action: "hands stretching dough", setting: "restaurant kitchen", openerCandidate: true }), "2026-12-01T10:00:00Z");
  const sauce = row(card({ subject: "tomato sauce", action: "ladling sauce on the dough", setting: "restaurant kitchen" }), "2026-12-04T10:00:00Z");
  const oven = row(card({ subject: "pizza oven", action: "sliding the pizza into the oven", setting: "restaurant kitchen" }), "2026-12-08T10:00:00Z");
  const pull = row(card({ subject: "cheese pull", action: "lifting a slice with stretching cheese", setting: "restaurant table" }), "2026-12-11T10:00:00Z");
  const obs = new Map(libraryObservations([dough, sauce, oven, pull], new Map()).map((o) => [o.clipId, o] as const));
  const beats = [
    { role: "hook" as const, clipId: dough.id, start: 0, end: 3, label: "stretch" },
    { role: "step" as const, clipId: sauce.id, start: 0, end: 3, label: "sauce" },
    { role: "step" as const, clipId: oven.id, start: 0, end: 3, label: "oven" },
    { role: "payoff" as const, clipId: pull.id, start: 0, end: 3, label: "cheese pull" },
  ];

  it("is ready when the whole story is covered, across days", () => {
    expect(decide(proposal({ beats }), obs, none, "new_concepts").status).toBe("ready");
  });
  it("is almost ready without the payoff, and says exactly what to film", () => {
    const d = decide(proposal({ beats: beats.slice(0, 3), have: "preparation footage", missing: [{ shot: "a close-up of the finished pizza being sliced", seconds: 5, why: "the payoff", essential: true }] }), obs, none, "new_concepts");
    expect(d.status).toBe("almost");
    expect(d.recommendation).toBe("Record a five-second close-up of the finished pizza being sliced. I already have enough preparation footage to make the rest of the video.");
  });
  it("needs specific footage when two essential shots are missing", () => {
    const d = decide(proposal({ beats: beats.slice(0, 2), missing: [{ shot: "the oven", seconds: 3, why: "", essential: true }, { shot: "the slice", seconds: 3, why: "", essential: true }] }), obs, none, "new_concepts");
    expect(d.status).toBe("needs_footage");
  });
  it("is already covered when the same concept was made", () => {
    expect(decide(proposal({ key: "pizza-process", beats }), obs, { keys: new Set(["pizza-process"]), clipUse: new Map() }, "new_concepts").status).toBe("covered");
  });
  it("respects never reuse: every clip already used means covered", () => {
    const used = new Map([dough.id, sauce.id, oven.id, pull.id].map((id) => [id, 1] as const));
    expect(decide(proposal({ key: "other", beats }), obs, { keys: new Set(), clipUse: used }, "never").status).toBe("covered");
    expect(decide(proposal({ key: "other", beats }), obs, { keys: new Set(), clipUse: used }, "new_concepts").status).toBe("ready");
  });
});

describe("talking head: one clip can be a whole video", () => {
  const talk = row(card({ subject: "owner talking to camera", action: "explaining why the dough rests 48 hours", setting: "kitchen", people: "one", openerCandidate: true, speech: { present: true, summary: "why the dough rests", hookLine: "Most pizzerias skip this step" }, moments: [{ start: 0, end: 12, label: "the explanation", strength: "strong", why: "" }] }), "2026-12-05T00:00:00Z");
  const obs = new Map(libraryObservations([talk], new Map()).map((o) => [o.clipId, o] as const));
  it("is ready with a hook and the talk as its own payoff", () => {
    expect(decide(proposal({ kind: "talking", beats: [{ role: "talk", clipId: talk.id, start: 0, end: 12, label: "talk" }] }), obs, none, "new_concepts").status).toBe("ready");
  });
  it("marks speech without B-roll", () => {
    expect(obs.get(talk.id)!.speech.present).toBe(true);
    expect(obs.get(talk.id)!.hook).toBe(true);
  });
});

describe("product demonstration: weak footage is not turned into a video", () => {
  const dark1 = row(card({ subject: "a candle", action: "lighting the candle", setting: "dim room", quality: { visual: "dark", audio: "ok", notes: ["too dark"] }, moments: [{ start: 0, end: 3, label: "light", strength: "weak", why: "" }] }), "2026-12-05T00:00:00Z");
  const dark2 = row(card({ subject: "a candle", action: "candle burning", setting: "dim room", quality: { visual: "dark", audio: "ok", notes: ["too dark"] }, moments: [{ start: 0, end: 3, label: "burn", strength: "weak", why: "" }] }), "2026-12-06T00:00:00Z");
  const obs = new Map(libraryObservations([dark1, dark2], new Map()).map((o) => [o.clipId, o] as const));
  it("is insufficient quality, with a retake recommendation", () => {
    const d = decide(proposal({ kind: "product", beats: [{ role: "hook", clipId: dark1.id, start: 0, end: 3, label: "" }, { role: "payoff", clipId: dark2.id, start: 0, end: 3, label: "" }] }), obs, none, "new_concepts");
    expect(d.status).toBe("low_quality");
    expect(d.recommendation).toMatch(/^Record "a candle" again in better light/);
  });
});

describe("behind the scenes: a clip the customer marked weak counts against quality", () => {
  const a = row(card({ subject: "team setting up", action: "arranging tables", setting: "dining room" }), "2026-12-05T00:00:00Z");
  const b = { ...row(card({ subject: "team briefing", action: "chef briefing staff", setting: "kitchen" }), "2026-12-06T00:00:00Z"), feedback: { verdict: "weak" } };
  const c = { ...row(card({ subject: "doors opening", action: "first guests arrive", setting: "entrance" }), "2026-12-07T00:00:00Z"), feedback: { verdict: "weak" } };
  const obs = new Map(libraryObservations([a, b, c], new Map()).map((o) => [o.clipId, o] as const));
  it("is low quality when most of its clips are marked weak", () => {
    const d = decide(proposal({ kind: "behind_scenes", beats: [a, b, c].map((r, i) => ({ role: i === 0 ? "hook" as const : i === 2 ? "payoff" as const : "step" as const, clipId: r.id, start: 0, end: 3, label: "" })) }), obs, none, "new_concepts");
    expect(d.status).toBe("low_quality");
  });
});

// ------------------------------------------------------------- observations ----

describe("observations", () => {
  it("one per piece of footage, newest copy, understood clips only, no re-analysis", () => {
    const old = row(card({ subject: "x", action: "a", setting: "s" }), "2026-12-01T00:00:00Z", "same");
    const copy = row(card({ subject: "x", action: "a", setting: "s" }), "2026-12-03T00:00:00Z", "same");
    const pending = { ...row(card({ subject: "y", action: "b", setting: "s" }), "2026-12-04T00:00:00Z"), card: null };
    const list = libraryObservations([old, copy, pending], new Map([["same", 2]]));
    expect(list.map((o) => o.clipId)).toEqual([copy.id]);
    expect(list[0].usedIn).toBe(2);
  });
  it("searches what was seen and said", () => {
    const list = libraryObservations([row(card({ subject: "pizza dough", action: "stretching", setting: "kitchen" }), "2026-12-01T00:00:00Z"), row(card({ subject: "espresso", action: "pouring", setting: "bar" }), "2026-12-02T00:00:00Z")], new Map());
    expect(searchObservations(list, "dough kitchen").map((o) => o.subject)).toEqual(["pizza dough"]);
    expect(searchObservations(list, "")).toHaveLength(2);
  });
  it("never sends a skipped clip to the model, and lines carry only what the card says", () => {
    const r = { ...row(card({ subject: "z", action: "a", setting: "s" }), "2026-12-01T00:00:00Z"), feedback: { verdict: "skip" } };
    const o = observe(r)!;
    expect(promptClips([o])).toHaveLength(0);
    expect(promptLine("c1", observe(row(card({ subject: "dough", action: "stretch", setting: "kitchen" }), "2026-12-01T00:00:00Z"))!)).toContain("c1 | 8s | added 2026-12-01 | subject: dough");
  });
});

// ---------------------------------------------------------------- discovery ----

describe("discovery parsing", () => {
  const clips: Observation[] = libraryObservations([row(card({ subject: "a", action: "b", setting: "c" }), "2026-12-02T00:00:00Z"), row(card({ subject: "d", action: "e", setting: "f" }), "2026-12-01T00:00:00Z")], new Map());
  it("maps aliases to real ids and drops invented clips and invalid plans", () => {
    const out = parseDiscovery({ opportunities: [{ key: "Pizza Process!", title: "From dough to slice — fast", kind: "process", beats: [{ role: "hook", clip: "c1", start: 0, end: 3, label: "x" }, { role: "step", clip: "c9", start: 0, end: 2 }], missing: [{ shot: "slice", seconds: 5, essential: true }], plan: 7 }], memory: [{ kind: "product", text: "Wood-fired pizza", clips: 99 }, { kind: "person", text: "Chef Mario" }] }, clips, new Set([0, 1]));
    expect(out.proposals[0].key).toBe("pizza-process");
    expect(out.proposals[0].title).not.toContain("—");
    expect(out.proposals[0].beats.map((b) => b.clipId)).toEqual([clips[0].clipId]);
    expect(out.proposals[0].planIndex).toBeNull();
    expect(out.memory).toEqual([{ kind: "product", text: "Wood-fired pizza", clips: 2 }]);
  });
  it("tells the model what the customer said is wrong and what was already made", () => {
    const msg = discoveryMessage({ observations: clips, existing: [], made: [{ key: "k1", title: "Made one" }], plan: [], memory: { inferred: [], confirmed: ["We sell pizza"], wrong: ["It's a bakery"], results: [] }, preferences: { contentTypes: [], platforms: [], reuse: "never" }, business: { niche: "pizza", goals: null }, learned: [] }, clips);
    expect(msg).toContain("WRONG; never assume them: It's a bakery");
    expect(msg).toContain("- k1: Made one");
    expect(msg).toContain("Do not reuse a clip");
  });
});

// ------------------------------------------------------------ the decisions ----

describe("status changes", () => {
  it("never overwrites the customer's or creation's status, and fades what's no longer proposed", () => {
    expect(nextStatus("dismissed", "ready")).toBeNull();
    expect(nextStatus("created", "ready")).toBeNull();
    expect(nextStatus("creating", "ready")).toBeNull();
    expect(nextStatus("failed", "ready")).toBeNull();
    expect(nextStatus("almost", null)).toBe("stale");
    expect(nextStatus("almost", "ready")).toBe("ready");
  });
  it("signs the footage so an unchanged idea doesn't notify twice", () => {
    const b = [{ role: "hook" as const, clipId: "x", start: 0, end: 2, label: "" }];
    expect(footageSig(b, [])).toBe(footageSig([...b], []));
    expect(footageSig(b, [{ shot: "slice", seconds: 5, why: "", essential: true }])).not.toBe(footageSig(b, []));
  });
  it("words a recommendation plainly", () => {
    expect(recommend({ shot: "Film a close-up of the sign.", seconds: 3, why: "", essential: true }, null)).toBe("Record a three-second close-up of the sign.");
    expect(recommend({ shot: "two seconds of the door opening", seconds: 2, why: "", essential: true }, null)).toBe("Record two seconds of the door opening.");
    expect(recommend({ shot: "the oven door", seconds: 4, why: "", essential: true }, null)).toBe("Record a four-second shot of the oven door.");
  });
});

describe("limits and money", () => {
  it("holds automatic videos at the weekly number and the monthly budget", () => {
    const s = { mode: "auto_create" as const, weeklyMax: 2, monthlyCredits: 10 };
    expect(withinLimits(s, { week: 0, spent: 0 }, 3)).toBe("ok");
    expect(withinLimits(s, { week: 2, spent: 0 }, 3)).toBe("weekly");
    expect(withinLimits(s, { week: 0, spent: 8 }, 3)).toBe("budget");
    expect(withinLimits({ ...s, mode: "suggest" }, { week: 0, spent: 0 }, 3)).toBe("mode");
  });
  it("never treats usage it couldn't read as nothing used", () => {
    const s = { mode: "auto_create" as const, weeklyMax: 2, monthlyCredits: 10 };
    expect(withinLimits(s, { week: null, spent: 0 }, 3)).toBe("unread");
    expect(withinLimits(s, { week: 0, spent: null }, 3)).toBe("unread");
  });
  it("only says credits were given back when the refund went through", () => {
    expect(friendly("TypeError: x is undefined", true)).toMatch(/given back/);
    expect(friendly("TypeError: x is undefined", false)).not.toMatch(/were given back/);
    const o = { id: "o1", title: "Pour-over", startedAt: "2026-12-12T10:00:00.000Z" };
    expect(failedNotice(o, true, 1).body).not.toMatch(/twice/);
    expect(failedNotice(o, true, 2).body).toMatch(/twice/);
    expect(failedNotice(o, false, 2).body).not.toMatch(/were given back/);
    expect(failedNotice(o, true, 1).fingerprint).not.toBe(failedNotice({ ...o, startedAt: "2026-12-13T10:00:00.000Z" }, true, 1).fingerprint);
  });
  it("explains every hold in plain words without em dashes", () => {
    for (const line of Object.values(HOLD_COPY)) { expect(line).not.toMatch(/\u2014/); expect(line.length).toBeGreaterThan(10); }
  });
  it("charges one attempt once: the reference names the brand, the idea and the attempt", () => {
    expect(creditRefId("ws1", "o1", "2026-12-12T10:00:00.000Z")).toBe(`ws1:o1:${Date.parse("2026-12-12T10:00:00.000Z")}`);
    expect(creditRefId(null, "o1", "2026-12-12T10:00:00.000Z", true)).toMatch(/^manual:default:o1:/);
  });
  it("weeks start on Monday", () => {
    expect(weekStart(new Date("2026-12-12T15:00:00Z")).toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });
});

describe("creating", () => {
  const r = row(card({ subject: "pizza dough", action: "stretch", setting: "kitchen", quality: { visual: "dark", audio: "ok", notes: ["a little dark"] } }), "2026-12-01T00:00:00Z");
  const obs = new Map(libraryObservations([r], new Map()).map((o) => [o.clipId, o] as const));
  const o = { title: "Dough to slice", summary: "The pizza from dough to slice.", hook: "Watch this", kind: "process" as const, planRef: { planId: "p", index: 1, title: "Process Reel" }, beats: [{ role: "hook" as const, clipId: r.id, start: 0, end: 3, label: "stretch" }], missing: [{ shot: "the box being closed", seconds: 3, why: "a better ending", essential: false }] };
  it("hands the editor SOCIA's plan as guidance, in order, with the planned video", () => {
    const g = guideFor(o, new Map([[r.id, "dough.mp4"]]), ["Instagram"]);
    expect(g).toContain('1. Opening: stretch (clip "dough.mp4", 0 to 3 s)');
    expect(g).toContain('planned video "Process Reel"');
  });
  it("suggests the next shots with the finished video", () => {
    expect(afterNotes(o, obs)).toBe('Next time, also record the box being closed (a better ending). The "pizza dough" shot is a little dark; a steadier, brighter retake would lift this video.');
  });
  it("names the footage from the clips themselves", () => {
    expect(footageWords(o, obs)).toBe("pizza dough footage");
  });
});

describe("events", () => {
  it("looks only at brands whose library changed, at most once per debounce", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    const rows = [
      { id: "a", library_changed_at: "2026-12-12T11:50:00Z", discovered_at: "2026-12-12T11:00:00Z" },
      { id: "b", library_changed_at: "2026-12-12T11:00:00Z", discovered_at: "2026-12-12T11:30:00Z" },
      { id: "c", library_changed_at: "2026-12-12T11:59:00Z", discovered_at: new Date(now - DEBOUNCE_MS / 2).toISOString() },
      { id: "d", library_changed_at: "2026-12-12T11:59:00Z", discovered_at: null },
    ];
    expect(dueBrands(rows, now).map((r) => r.id)).toEqual(["a", "d"]);
  });
});

describe("notices", () => {
  it("one per event, with the length the cut really has, and a link to the project", () => {
    const a = readyNotice({ id: "o1", title: "Dough to slice", summary: null, projectId: "p1" }, 24.4, "pizza-making footage");
    expect(a.body).toBe("I used your recent pizza-making footage to create a 24-second video: Dough to slice. It's saved as a draft you can edit, schedule or download. Nothing was posted.");
    expect(a.entityRef).toBe("/studio?mode=edit&project=p1");
    expect(a.fingerprint).toBe("autopilot:o1:made");
    expect(missingNotice({ id: "o1", title: "T", recommendation: "Record x." }, "s1").fingerprint).toBe("autopilot:o1:missing:s1");
    expect(suggestNotice({ id: "o1", title: "T", summary: null }).fingerprint).toBe("autopilot:o1:ready");
    expect(budgetNotice("2026-12-01", "budget").fingerprint).toBe("autopilot:limit:budget:2026-12-01");
  });
  it("uses no em dashes", () => {
    for (const t of [readyNotice({ id: "o", title: "t", summary: null, projectId: null }, null, null), budgetNotice("m", "credits"), budgetNotice("m", "weekly", "w")]) expect(`${t.title} ${t.body}`).not.toMatch(/—/);
  });
});

describe("settings and memory", () => {
  it("bounds every setting and defaults to off", () => {
    expect(settingsFromRow(null).mode).toBe("off");
    expect(settingsPatch({ mode: "auto_create", weeklyMax: 99, monthlyCredits: -5, contentTypes: ["process", "bogus"], reuse: "x" })).toEqual({ mode: "auto_create", weekly_max: 14, monthly_credits: 0, content_types: ["process"] });
  });
  it("keeps corrections apart from what SOCIA inferred", () => {
    const m = cleanMemory({ inferred: [{ kind: "product", text: "Pizza", clips: 3 }, { kind: "person", text: "Mario" }], confirmed: ["We bake daily"], wrong: ["Bakery"] });
    expect(m.inferred).toHaveLength(1);
    expect(m.confirmed).toEqual(["We bake daily"]);
  });
  it("makes stable concept keys", () => {
    expect(conceptKey("Dough → Slice: Process!")).toBe("dough-slice-process");
    expect(conceptKey("x")).toBe("");
  });
  it("reads an opportunity row safely", () => {
    expect(oppFromRow({ id: "1", concept_key: "k", title: "", status: "bogus" }).status).toBe("stale");
  });
});

describe("learning", () => {
  it("says nothing from a single decision, and words patterns as patterns", () => {
    expect(learnedLines(learningFrom([{ kind: "talking", status: "dismissed" }]))).toEqual([]);
    const lines = learnedLines(learningFrom([{ kind: "talking", status: "dismissed" }, { kind: "talking", status: "dismissed" }]));
    expect(lines[0]).toContain("talking to camera (2)");
  });
  it("learns from settled results only from two of a kind, as a pattern against the account's own posts", () => {
    const one = learningFrom([], [{ kind: "process", platform: "instagram", multiplier: 2.1 }]);
    expect(resultLines(one)).toEqual([]);
    expect(learnedLines(one)).toEqual([]);
    const ig = (kind: string, multiplier: number) => ({ kind, platform: "instagram" as const, multiplier });
    const three = learningFrom([], [ig("process", 2.1), ig("process", 0.6), ig("process", 1.3), ig("talking", 1.4), { kind: "process", platform: "tiktok", multiplier: 3 }]);
    expect(resultLines(three)).toEqual(["How it's made on Instagram: 2 of 3 published Autopilot posts did at least as well as your usual Instagram post."]);
    expect(learnedLines(three).join(" ")).toMatch(/not what caused it/);
    // Two platforms never pool: one TikTok result and one Instagram result of a kind say nothing.
    expect(learnedLines(learningFrom([], [ig("process", 2), { kind: "process", platform: "tiktok", multiplier: 2 }, ig("process", 1)]))).toEqual([]);
    for (const l of [...resultLines(three), ...learnedLines(three)]) expect(l).not.toMatch(/\u2014|will go viral|guarantee/i);
  });
});

describe("planner link", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("matches a planned title cleaned the same way on both sides", () => {
    expect(samePlanTitle("Dough , start to finish", "Dough \u2013 start to finish")).toBe(true);
    expect(samePlanTitle("Dough , start to finish", "Dough  \u2013  start   to finish")).toBe(true);
    expect(samePlanTitle("Dough , start to finish", "Latte art")).toBe(false);
    expect(samePlanTitle("", "")).toBe(false);
  });
  it("keeps the stored draft link through a save from an older tab, and ignores one the page sends", () => {
    const stored = [{ id: "a", title: "X", autopilot: { project: id, at: "2026-12-12T10:00:00.000Z" } }, { id: "b" }];
    expect(keepAutopilotDraft<{ id?: string; title?: string; autopilot?: { project: string; at: string } }>([{ id: "a", title: "A new idea" }], stored)[0].autopilot).toBeUndefined();
    const out = keepAutopilotDraft<{ id?: string; title?: string; autopilot?: { project: string; at: string } }>([{ id: "a", title: "x" }, { id: "b", autopilot: { project: id, at: "2026-12-12T10:00:00.000Z" } }], stored);
    expect(out[0].autopilot?.project).toBe(id);
    expect(out[1].autopilot).toBeUndefined();
    type Item = { id?: string; title?: string; autopilot?: { project: string; at: string } };
    expect(keepAutopilotDraft<Item>([{ title: "old" }], [{ title: "Old", autopilot: { project: id, at: "2026-12-12T10:00:00.000Z" } }])[0].autopilot?.project).toBe(id);
  });
  it("keeps only a well-formed draft link on a plan item", () => {
    expect(cleanAutopilotDraft({ project: id, at: "2026-12-12T10:00:00.000Z" })).toEqual({ project: id, at: "2026-12-12T10:00:00.000Z" });
    expect(cleanAutopilotDraft({ project: "not an id" })).toBeUndefined();
    expect(cleanAutopilotDraft(null)).toBeUndefined();
  });
  it("drops a draft link to a project the account doesn't own", () => {
    const [kept] = keepOwnedFootage([{ autopilot: { project: id, at: "x" } }], new Set([id]), new Set());
    expect(kept.autopilot?.project).toBe(id);
    const [dropped] = keepOwnedFootage([{ autopilot: { project: id, at: "x" } }], new Set(), new Set());
    expect(dropped.autopilot).toBeUndefined();
  });
});
