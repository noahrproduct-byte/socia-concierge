// The decision step (decide.ts) with stand-in model answers: no model is called. Each reading the step takes from the
// answer is tested both present and absent (today's readers decide then), and the boundaries: SOCIA's guidance, a
// transcript and data are never the person's request; the business type never decides the classification.

import { afterEach, describe, expect, it, vi } from "vitest";
import { decideCut, decidedRecord, decisionEngineOn, executeDecided, footageForRetrieval, groundedIn, styleBeforeCut, NOTES, type DecideClip, type DecideInput } from "./decide";
import { readAnswer } from "./answer";
import { readDecision } from "./record";
import { validateEdl, type ClipForEdl, type RawEdl } from "@/lib/studioClips/edl";
import { pickEmphasis } from "@/lib/studioClips/emphasis";
import type { StylePick } from "@/lib/studioClips/profiles";
import type { EditingContextPackage, StyleDecision } from "@/lib/editingKnowledge/types";
import type { Edl, TranscriptWord } from "@/lib/studioClips/types";

const MARK = "ZQMARKER";
const said = `this is the one dish we make every single morning at six for ${MARK}`.split(" ");
const words: TranscriptWord[] = said.map((text, i) => ({ text, startMs: 500 + i * 400, endMs: 800 + i * 400, confidence: 0.9 }));
const talk: DecideClip = { id: "clip-a", position: 0, durationSec: 30, words: [...words, ...words.map((w) => ({ ...w, startMs: w.startMs + 6000, endMs: w.endMs + 6000 })), ...words.map((w) => ({ ...w, startMs: w.startMs + 12000, endMs: w.endMs + 12000 }))], card: { subject: "a person at a counter", speech: { present: true, summary: `${MARK} summary`, hookLine: MARK } } };
const quiet: DecideClip = { id: "clip-b", position: 1, durationSec: 20, words: null, card: { subject: "the plate", speech: { present: false, summary: "", hookLine: null } } };
const nichePick: StylePick = { id: "energetic", why: "of the kind of business this is (the footage did not decide it)", basis: "niche" };

const input = (over: Partial<DecideInput> = {}): DecideInput => ({
  brief: { prompt: "TEST a short video of the dish", expanded: null, chosen: null, guide: null },
  clips: [quiet], pkg: null, readers: { pick: nichePick }, keyWords: null, ...over,
});
const answer = (decision: unknown, genre?: string): RawEdl => ({ segments: [], ...(genre ? { genre } : {}), ...(decision !== undefined ? { decision } : {}) } as RawEdl);

afterEach(() => vi.unstubAllEnvs());

describe("the switch", () => {
  it("is on only for exactly 1", () => {
    for (const [v, on] of [["1", true], [" 1", false], ["true", false], ["0", false]] as const) { vi.stubEnv("CREATIVE_DECISION_ENGINE", v); expect([v, decisionEngineOn()]).toEqual([v, on]); }
    vi.unstubAllEnvs();
    delete process.env.CREATIVE_DECISION_ENGINE;
    expect(decisionEngineOn()).toBe(false);
  });
});

describe("the account check (cut.ts decisionStepFor): the setting AND the editing knowledge rollout for the owner", () => {
  const svc = (listed: string[]) => {
    let reads = 0;
    const from = (t: string) => { reads++; const q: Record<string, unknown> = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: t === "workspaces" ? { owner_id: "u-1" } : listed.includes("u-1") ? { user_id: "u-1" } : null, error: null }) }; return q; };
    return { client: { from }, reads: () => reads };
  };
  it("on for a listed owner; off for an unlisted one; off with the setting unset, with nothing read", async () => {
    const { decisionStepFor } = await import("@/lib/editingKnowledge/cut");
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    expect(await decisionStepFor({ ownerId: "u-1", wsId: "w-1" }, { svc: svc(["u-1"]).client })).toBe(true);
    expect(await decisionStepFor({ ownerId: "u-1", wsId: "w-1" }, { svc: svc([]).client })).toBe(false);
    vi.stubEnv("EDITING_KNOWLEDGE", "0");
    expect(await decisionStepFor({ ownerId: "u-1", wsId: "w-1" }, { svc: svc(["u-1"]).client })).toBe(false);
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    delete process.env.CREATIVE_DECISION_ENGINE;
    const s = svc(["u-1"]);
    expect(await decisionStepFor({ ownerId: "u-1", wsId: "w-1" }, { svc: s.client })).toBe(false);
    expect(s.reads()).toBe(0);
  });
});

describe("the answer's field", () => {
  it("is read tolerantly: what parses is kept, a malformed ask is dropped, an absent part is null", () => {
    expect(readAnswer(undefined)).toBeNull();
    expect(readAnswer({ style: "loud" })).toBeNull();
    expect(readAnswer({ style: "demo" })).toEqual({ style: "demo", asks: null, dropped: 0 });
    expect(readAnswer({ asks: [{ target: "captions", operation: "remove", scope: "whole" }, { target: "x" }] })).toEqual({ style: null, asks: [{ target: "captions", operation: "remove", scope: "whole" }], dropped: 1 });
  });
});

describe("one classification", () => {
  it("before the answer: only a chosen style or measured talk names a style for the prompt", () => {
    expect(styleBeforeCut({ clips: [quiet], brief: null })).toBeNull();
    expect(styleBeforeCut({ clips: [talk], brief: null })).toBe("talking");
    expect(styleBeforeCut({ clips: [talk], brief: null, chosenStyle: "calm" })).toBe("calm");
  });

  it("the person's typed words, as the model read them, decide; what the separate readers said is kept", () => {
    const d = decideCut(input({ answer: answer({ style: "demo", asks: [] }, "food_reel") }));
    expect(d.style).toMatchObject({ id: "demo", basis: "asked", by: "decision_step" });
    expect(d.fromAnswer).toEqual({ style: true, asks: true });
    expect(d.genre).toEqual({ value: "food_reel", kept: false });
    expect(d.readers).toEqual([{ scheme: "edit_style", value: "energetic", by: "pick_style", basis: "niche" }, { scheme: "house_genre", value: "food_reel", by: "model_genre" }]);
  });

  it("the business type never decides: measured footage, then the model's genre, then the plain default", () => {
    expect(decideCut(input({ clips: [talk], answer: answer({ style: "none", asks: [] }, "saas_demo") })).style).toMatchObject({ id: "talking", by: "decision_step", basis: "footage" });
    const g = decideCut(input({ answer: answer({ style: "none", asks: [] }, "sports_montage") }));
    expect(g.style).toMatchObject({ id: "energetic", by: "model_genre", note: null });
    expect(g.genre.kept).toBe(true);
    const shape = decideCut(input({ answer: answer({ style: "none", asks: [] }, "one_take_skit") }));
    expect(shape.style).toMatchObject({ id: "process", basis: "default" });
    expect(shape.genre.kept).toBe(true);
  });

  it("SOCIA's guidance and fuller version never name a style or ask anything, whatever the answer says", () => {
    const d = decideCut(input({ brief: { prompt: null, expanded: "TEST SOCIA: a calm demo with no captions", chosen: null, guide: "TEST guide: energetic" }, answer: answer({ style: "calm", asks: [{ target: "captions", operation: "remove", scope: "whole" }] }) }));
    expect(d.style.basis).not.toBe("asked");
    expect(d.settings.asks).toEqual([]);
    expect(d.ungrounded).toHaveLength(1);
    // A suggested post: nothing was asked in words at all.
    expect(decideCut(input({ brief: null, answer: answer({ style: "talking", asks: [{ target: "captions", operation: "remove", scope: "whole" }] }) })).settings.asks).toEqual([]);
  });

  it("only typed words name a style (R1) or ground an ask: settings the person chose do not", () => {
    const d = decideCut(input({ brief: { prompt: null, chosen: "TEST Captions: none", expanded: null, guide: null }, answer: answer({ style: "calm", asks: [{ target: "captions", operation: "remove", scope: "whole", quote: "Captions: none" }] }) }));
    expect(d.style.basis).not.toBe("asked");
    expect(d.settings.asks).toEqual([]);
    expect(d.ungrounded).toHaveLength(1);
  });

  it("with no reading in the answer, today's readers decide, and the record will say so", () => {
    const d = decideCut(input({ answer: answer(undefined, "food_reel") }));
    expect(d.style).toMatchObject({ id: "energetic", by: "pick_style", note: nichePick });
    expect(d.genre.kept).toBe(true);
    expect(d.fromAnswer).toEqual({ style: false, asks: false });
    // The answer gave asks but no style: the typed words are read by today's reader for the style only.
    const half = decideCut(input({ readers: { pick: { id: "demo", why: "your prompt asked for it", basis: "asked" } }, answer: answer({ asks: [] }) }));
    expect(half.style).toMatchObject({ id: "demo", by: "pick_style", basis: "asked" });
  });
});

// ---------------------------------------------------------------------------

const forEdl: ClipForEdl[] = [{ id: "clip-a", position: 0, durationSec: 30, words: talk.words!, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: true }];
const cut = (): Edl => {
  const e = validateEdl({ segments: [{ clipId: "clip-a", in: 0, out: 12 }], text: [], enhance: [], cta: null, music: null, caption: "", notes: [] }, forEdl).edl;
  return { ...e, captions: { source: "transcript" }, emphasis: ["dish", "six"] };
};
const wordsOf = { "clip-a": talk.words };
const brandNone = (): EditingContextPackage => ({
  decisions: [{ path: "captions.highlight", winner: { rank: "confirmed_preference", provenance: { library: "preferences", entryId: "p1", version: 1, source: "TEST brand: no key words", evidence: "confirmed_preference", confidence: "confirmed" }, value: { mode: "none" } }, losers: [], rule: "Only confirmed preference speaks to this, so it stands.", why: "x" } as StyleDecision],
  parts: { customer_instructions: [], socia_guidance: [], footage_analysis: [], dialogue: [], brand: [], personal_dna: [{ part: "personal_dna", kind: "preference", provenance: { library: "preferences", entryId: "p1", version: 1, source: "TEST brand: no key words", evidence: "confirmed_preference", confidence: "confirmed" }, text: "x" }], professional: [], competitive: [], business_objectives: [], platform_requirements: [], capabilities: [] },
  constraints: [], budget: { maxChars: 4000, invalidMaxChars: null, chars: 0, mandatoryChars: 0, overBudget: false, omitted: [] },
} as unknown as EditingContextPackage);
/** Every ask here quotes the person's whole typed words, so it is grounded; the grounding tests are below. */
const TYPED = "TEST a short video of the dish";
const run = (asks: Record<string, unknown>[], pkg: EditingContextPackage | null = null) => {
  const d = decideCut(input({ clips: [talk], pkg, keyWords: pkg ? "stated" : null, brief: { prompt: TYPED, expanded: null, chosen: null, guide: null }, answer: answer({ style: "none", asks: asks.map((a) => ({ quote: TYPED, ...a })) }) }));
  return { d, x: executeDecided(cut(), d, wordsOf, pkg) };
};

describe("what the person's words ask, executed where the editor has the field (6e)", () => {
  it("captions: on main only the speech and the editor's control set them on a new cut, so no ask changes them (Rule B); a part is recorded as scope", () => {
    const off = run([{ target: "captions", operation: "remove", scope: "whole" }]);
    expect([off.x.edl.captions, "captionsOff" in off.x.edl]).toEqual([{ source: "transcript" }, false]);
    expect(off.x.properties[0]).toMatchObject({ path: "captions.shown", execution: "not_applied", notes: [NOTES.mainCannot] });
    const part = run([{ target: "captions", operation: "remove", scope: "range", fromSec: 0, toSec: 2 }]);
    expect(part.x.edl.captions).toEqual({ source: "transcript" });
    expect(part.x.unsupported).toEqual([expect.objectContaining({ path: "captions.shown", reason: "scope" })]);
  });

  it("key words off: main's model cannot take marks off, so not applied (Rule B); the brand's stored none is acted on by main's own rule, as main calls it", () => {
    const off = run([{ target: "key_words", operation: "remove", scope: "whole" }], brandNone());
    expect(off.x.edl.emphasis).toEqual(["dish", "six"]);
    expect(off.x.properties[0]).toMatchObject({ path: "captions.highlight", execution: "not_applied", notes: [NOTES.mainCannot] });
    // The step never changes main's key-words rule from the model's reading.
    expect(off.d.settings.keyWords).toBe("stated");
    expect(decideCut(input({ pkg: brandNone(), keyWords: "enforced", answer: answer({ style: "none", asks: [] }) })).settings.keyWords).toBe("enforced");
  });

  it("Rule A: key words asked over the brand's confirmed none are followed only where main's keyWordsRule says the person's words decide (stated), not where it enforces the none", () => {
    const ask = [{ target: "key_words", operation: "change", scope: "whole", words: ["morning"] }];
    const stated = run(ask, brandNone());
    expect(stated.x.properties[0]).toMatchObject({ execution: "applied", source: { rank: "project_instruction" } });
    expect(stated.x.properties[0].rule).toMatch(/^Rule 2/);
    expect(stated.x.edl.emphasis).toContain("morning");
    const d = decideCut(input({ clips: [talk], pkg: brandNone(), keyWords: "enforced", brief: { prompt: TYPED, expanded: null, chosen: null, guide: null }, answer: answer({ style: "none", asks: ask.map((a) => ({ ...a, quote: TYPED })) }) }));
    const enforced = executeDecided(cut(), d, wordsOf, brandNone());
    expect(enforced.edl.emphasis).toEqual(["dish", "six"]);
    expect(enforced.properties[0]).toMatchObject({ execution: "not_applied", notes: [NOTES.storedStands] });
  });

  it("Rule A counts a preference from the brand's saved settings (brand_detail, library \"brand\") as stored", () => {
    const pkg = brandNone();
    pkg.decisions[0].winner.provenance = { library: "brand", source: "brand_detail.videoStyle", evidence: "confirmed_preference", confidence: "confirmed" };
    const ask = [{ target: "key_words", operation: "add", scope: "whole", words: ["morning"], quote: TYPED }];
    const d = decideCut(input({ clips: [talk], pkg, keyWords: "enforced", brief: { prompt: TYPED, expanded: null, chosen: null, guide: null }, answer: answer({ style: "none", asks: ask }) }));
    const x = executeDecided(cut(), d, wordsOf, pkg);
    expect(x.edl.emphasis).toEqual(["dish", "six"]);
    expect(x.properties[0]).toMatchObject({ execution: "not_applied", notes: [NOTES.storedStands] });
  });

  it("only the words named: exactly what main computes from the model's own marks (pickEmphasis with those words)", () => {
    const only = run([{ target: "key_words", operation: "change", scope: "whole", words: ["morning", "nope"] }]);
    expect(only.x.edl.emphasis).toEqual(pickEmphasis(cut(), wordsOf, ["morning"]));
    const bad = run([{ target: "key_words", operation: "add", scope: "range", fromSec: 4, toSec: 1, words: ["morning"] }]);
    expect(bad.x.edl.emphasis).toEqual(["dish", "six"]);
    expect(bad.x.unsupported[0]).toMatchObject({ reason: "scope" });
  });

  it("graphics: none is applied, some or many are recorded as not done by the cut; typography and the like are recorded; lines are the model's", () => {
    const x = run([
      { target: "graphics", operation: "remove", scope: "whole" },
      { target: "graphics", operation: "add", scope: "whole", amount: "many" },
      { target: "typography", operation: "change", scope: "whole" },
      { target: "headline", operation: "remove", scope: "whole" },
      { target: "transitions", operation: "change", scope: "range", fromSec: 1, toSec: 3 },
    ]).x;
    expect(x.properties.map((p) => [p.path, p.execution])).toEqual([["graphics.amount", "applied"], ["graphics.amount", "unsupported"], ["instruction.typography", "unsupported"], ["instruction.headline", "elsewhere"], ["instruction.transitions", "unsupported"]]);
    expect(x.unsupported.map((u) => u.reason)).toEqual(["no_field", "no_field", "scope"]);
  });
});

describe("the record of a cut the decision step made", () => {
  it("says the step made it, which reader classified, what each other reader said, what was done; it holds no words", () => {
    const pkg = brandNone();
    const { d, x } = run([{ target: "key_words", operation: "change", scope: "whole", words: [MARK.toLowerCase()] }, { target: "captions", operation: "remove", scope: "range", fromSec: 0, toSec: 1 }], pkg);
    const r = decidedRecord(d, { brief: { prompt: `TEST ${MARK} typed`, expanded: null, chosen: null, guide: null }, pkg, personalized: { changes: [], skipped: [] }, footageClips: 1, executed: x })!;
    expect(readDecision(r)).toEqual(r);
    expect(r.madeBy).toBe("decision_step");
    expect(r.classification).toEqual({ scheme: "edit_style", value: "talking", by: "decision_step", basis: "footage" });
    expect(r.otherClassifications).toEqual([{ scheme: "edit_style", value: "energetic", by: "pick_style", basis: "niche" }]);
    expect(r.direction).toEqual({ id: "talking", settings: { joins: "cut", speech: "tight", text: "hook" }, by: "decision_step" });
    const hl = r.properties.filter((p) => p.path === "captions.highlight");
    expect(hl).toHaveLength(1);
    expect(hl[0].losers).toEqual([expect.objectContaining({ rank: "confirmed_preference", lost: "lower_rank" })]);
    expect(r.unsupported).toEqual([expect.objectContaining({ path: "captions.shown", reason: "scope" })]);
    expect(JSON.stringify(r).toLowerCase()).not.toContain(MARK.toLowerCase());
  });

  it("footage for retrieval: counts and SOCIA's subject lines, never a transcript's words; roles only where the cut knows them", () => {
    const f = footageForRetrieval({ clips: [talk, quiet], allClipIds: ["clip-a", "clip-b", "clip-c", "clip-d"], repeats: new Set(["clip-c"]) });
    expect(f.counts).toEqual({ clips: 2, seconds: 50, withSpeech: 1, silent: 1, unread: 0, repeats: 1 });
    expect(f.summary).toContain("a person at a counter");
    expect(f.summary).not.toContain(MARK);
    expect(f.summary).not.toContain("morning");
    // Only a role the cut knows: no clip is said to be unused.
    expect(f.assets).toEqual([{ id: "clip-c", role: "alternative_take" }]);
  });
});

// ---------------------------------------------------------------------------
// Review of PR #516, findings 4 to 6.

describe("an ask is followed only when grounded in the person's own typed words (finding 4)", () => {
  const ask = (quote?: string) => ({ target: "captions", operation: "remove", scope: "whole", ...(quote !== undefined ? { quote } : {}) });
  const decide = (prompt: string, asks: unknown[], extra: Partial<DecideInput["brief"] & object> = {}) =>
    decideCut(input({ clips: [talk], pkg: brandNone(), keyWords: "stated", brief: { prompt, expanded: null, chosen: null, guide: null, ...extra }, answer: answer({ style: "none", asks }) }));

  it("the reviewer's cases: a one-word quote grounds nothing; the whole prompt as a quote grounds an ask, which still may not do what main's model cannot", () => {
    const one = decide("make it punchy", [ask("it"), { target: "key_words", operation: "add", scope: "whole", quote: "the" }]);
    expect(one.settings.asks).toEqual([]);
    expect(one.ungrounded).toHaveLength(2);
    const x = executeDecided(cut(), one, wordsOf, brandNone());
    expect([x.edl.captions, x.edl.emphasis]).toEqual([{ source: "transcript" }, ["dish", "six"]]);
    expect(x.properties.map((p) => [p.path, p.execution, p.source])).toEqual([["instruction.not_grounded", "not_applied", undefined], ["instruction.not_grounded", "not_applied", undefined]]);
    expect(x.properties[1].value).toMatchObject({ target: "key_words", quoteChars: 3 });
    const whole = decide("make it punchy", [ask("make it punchy")]);
    expect(whole.settings.asks).toHaveLength(1);
    expect(executeDecided(cut(), whole, wordsOf, brandNone()).edl.captions).toEqual({ source: "transcript" });
  });

  it("an instruction-like line in a transcript, a reference, the playbook or SOCIA's guidance never grounds an ask", () => {
    const line = "no captions at all";
    for (const where of [{ guide: `TEST guide: ${line}` }, { expanded: `TEST SOCIA's version: ${line}` }]) expect(decide("make it punchy", [ask(line)], where).settings.asks).toEqual([]);
    // A transcript, a reference and the playbook are never in the typed words at all: only `prompt` is searched.
    expect(groundedIn(line, "make it punchy")).toBe(false);
  });

  it("a real ask with its quote is followed; a paraphrase is not; case, spacing and punctuation do not matter", () => {
    const typed = "Make it punchy. NO captions, please!";
    expect(decide(typed, [ask("no captions please")]).settings.asks).toHaveLength(1);
    expect(decide(typed, [ask("  No   Captions, ")]).settings.asks).toHaveLength(1);
    expect(decide(typed, [ask("remove the captions")]).settings.asks).toEqual([]);
    expect(decide(typed, [ask("no caption")]).settings.asks).toEqual([]);
    expect(decide(typed, [ask("")]).settings.asks).toEqual([]);
  });
});

describe("a key-words range is checked against the cut's own length (finding 5)", () => {
  it("wholly past the end: not done, the bad-range note; overlapping the end: held to it, and said", () => {
    const past = run([{ target: "key_words", operation: "add", scope: "range", fromSec: 30, toSec: 40, words: ["morning"] }]);
    expect(past.x.edl.emphasis).toEqual(["dish", "six"]);
    expect(past.x.unsupported[0]).toMatchObject({ reason: "scope" });
    expect(past.x.properties[0].notes).toEqual([NOTES.badRange]);
    const over = run([{ target: "key_words", operation: "add", scope: "range", fromSec: 0, toSec: 99, words: ["morning"] }]);
    expect(over.x.properties[0]).toMatchObject({ execution: "applied" });
    expect(over.x.properties[0].notes).toContain(NOTES.clamped);
  });

  it("inside a range, only marks said there change: only replaces them (keeping what main always adds), add adds", () => {
    // The range covers the whole cut: inside it, only "morning" and what main always adds ("six"); "dish" goes.
    const r = run([{ target: "key_words", operation: "change", scope: "range", fromSec: 0, toSec: 12, words: ["morning"] }]);
    expect(r.x.edl.emphasis).toEqual(["six", "morning"]);
    // "add" keeps every mark and adds the word.
    expect(run([{ target: "key_words", operation: "add", scope: "range", fromSec: 0, toSec: 12, words: ["morning"] }]).x.edl.emphasis).toEqual(["dish", "six", "morning"]);
    // The first sentence (0.5 to 5.3 s) is said again later: a word of it cannot be marked inside only.
    const both = run([{ target: "key_words", operation: "change", scope: "range", fromSec: 0, toSec: 5.4, words: ["morning"] }]);
    expect(both.x.properties[0].notes).toContain(NOTES.outsideToo);
  });
});

describe("the key-words ladder is obeyed (finding 6)", () => {
  it("where the winner is not the person's ask, the ask is not applied and the record says so", () => {
    const pkg = brandNone();
    // A capability limit on the path outranks everything (rule 1).
    pkg.decisions = [{ path: "captions.highlight", winner: { rank: "capability_or_security", provenance: { library: "editor", entryId: "caption_word_highlight", source: "capability map: caption_word_highlight", evidence: "technical_fact", confidence: "high" }, value: null }, losers: [], rule: "Rule 1, security and feasibility: SOCIA's editor cannot do this, so it is not promised.", why: "x" } as StyleDecision];
    const d = decideCut(input({ clips: [talk], pkg, keyWords: "stated", brief: { prompt: TYPED, expanded: null, chosen: null, guide: null }, answer: answer({ style: "none", asks: [{ target: "key_words", operation: "remove", scope: "whole", quote: TYPED }] }) }));
    const x = executeDecided(cut(), d, wordsOf, pkg);
    expect(x.edl.emphasis).toEqual(["dish", "six"]);
    expect(x.properties[0]).toMatchObject({ execution: "unsupported", notes: [NOTES.ladderLost] });
  });
});
