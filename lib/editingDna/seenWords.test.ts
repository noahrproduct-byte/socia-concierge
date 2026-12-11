// Every sentence a person can read about a captions answer or finding (Phase 3 D2): SAYS.partlySeen, savedAside,
// savedByStyle, the finding's "If you say this is your style" line and what is said once it is saved, for every
// value the look's words can make and every reason a part can stand aside, with the saved video settings known
// (true, false) and not known (null). Each is checked for its form (whole sentences, sentence case, no dash standing
// in for a pause, nothing unfilled) and for what it claims. Pure.

import { describe, expect, it } from "vitest";
import { carriedFrom, seenInEditorTerms, type StoodAside } from "@/lib/editingKnowledge/conflicts";
import { styleSpec, type StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { Preference } from "@/lib/editingKnowledge/types";
import { DECISION_SOURCE } from "./answers";
import { preferenceView, profileView } from "./profileView";
import { seenFindingsFrom } from "./seenFindings";
import { TEXT_NOTES, type TextPattern } from "./textPatterns";
import { VISUAL_NOTES } from "./visualPatterns";
import { SAYS, findingLevel, savedLevelWords } from "./supportLevel";
import type { Aside } from "./support";
import { removeAsk, seenLead } from "./words";

const ORDER = ["captions.background", "captions.placement", "captions.highlight"];
const values: StyleSpec[] = [];
for (const position of ["top", "middle", "bottom", "lower_middle", undefined]) for (const background of ["none", "box", "pill", "per_line", undefined]) for (const highlight of ["none", "color", "size", undefined]) for (const colour of [false, true]) {
  if (colour && highlight !== "color") continue;
  const v: Record<string, unknown> = { weight: "bold" };
  if (position) v.position = position;
  if (background) v.background = background;
  if (highlight) v.highlight = highlight;
  if (colour) v.highlightColor = "#33cc66";
  values.push(styleSpec.parse({ captions: { seen: v } }) as StyleSpec);
}
const REASONS: StoodAside[] = ["saved_style", "itself", "project", "another", "newer"];
/** Every way the parts a value names can stand aside: none, one, two or all, for each reason. */
function asides(value: StyleSpec): Aside[] {
  const named = Object.keys(seenInEditorTerms(value));
  const out: Aside[] = [{}];
  for (let mask = 1; mask < 1 << named.length; mask++) for (const r of REASONS) {
    // saved_style stands every part aside at once (carriedFrom), never some.
    if (r === "saved_style" && mask !== (1 << named.length) - 1) continue;
    out.push(Object.fromEntries(named.filter((_, i) => mask & (1 << i)).map((l) => [l, r])));
  }
  return out;
}
const SENTENCE_FIRST = /^(SOCIA|SOCIA's|It|The|This|Nothing|Anything|Something|Saved\.?|If|Once|From|When|A|Each|No)$/;
function wellFormed(s: string): string[] {
  const bad: string[] = [];
  if (!/^[A-Z]/.test(s)) bad.push("no capital first");
  if (!/\.$/.test(s)) bad.push("no full stop");
  if (/—|–/.test(s)) bad.push("dash");
  if (/undefined|null|\s{2,}|: \.|\.\./.test(s)) bad.push("unfilled");
  const words = s.split(/\s+/);
  words.forEach((w, i) => {
    if (i === 0 || !/^[A-Z]/.test(w)) return;
    const afterStop = /[.:]$/.test(words[i - 1]);
    if (!(w.startsWith("SOCIA") || (afterStop && SENTENCE_FIRST.test(w.replace(/[,.:]$/, ""))))) bad.push(`capital "${w}"`);
  });
  return bad;
}

describe("the sentences about a captions answer", () => {
  it("every value × every aside: the sentence is well formed, and says partly exactly where something is left to carry", () => {
    let n = 0;
    for (const value of values) for (const aside of asides(value)) {
      const named = Object.keys(seenInEditorTerms(value));
      const left = named.filter((l) => !Object.hasOwn(aside, l));
      const f = findingLevel("captions.seen", false, value, aside);
      const fc = findingLevel("captions.seen", true, value, aside);
      const tag = JSON.stringify([value.captions!.seen, aside]);
      for (const s of [f.says, fc.says, f.onConfirm.confirmed, f.onConfirm.notConfirmed]) expect([tag, s, wellFormed(s)]).toEqual([tag, s, []]);
      if (!named.length) expect([tag, f.level, f.says]).toEqual([tag, "saved", `If you say this is your style: ${SAYS.saved}`]);
      else if (!left.length) {
        const why = Object.values(aside).every((r) => r === "saved_style") ? SAYS.savedByStyle : SAYS.savedAside;
        expect([tag, f.level, f.says, f.onConfirm.notConfirmed]).toEqual([tag, "saved", `If you say this is your style: ${why.charAt(0).toLowerCase()}${why.slice(1)}`, `Saved as your style. It is in your preferences now. ${why}`]);
      } else {
        expect([tag, f.level]).toEqual([tag, "partly"]);
        expect(f.says, tag).toMatch(/^If you say this is your style, once your editing style is confirmed: SOCIA's editor does part of this\./);
        expect(fc.says, tag).toMatch(/^If you say this is your style: SOCIA's editor does part of this\./);
        // It names one thing it sets per part left, and one name per part aside, with the right number.
        expect([tag, f.says.split(" depending on the cut: ")[1].split(". ")[0].split(/, | and /).length]).toEqual([tag, left.length]);
        const asideCount = named.length - left.length;
        if (asideCount) expect(f.says, tag).toMatch(asideCount > 1 ? /is not used for those\./ : /is not used for that\./);
        else expect(f.says, tag).not.toMatch(/Something else/);
        // The condition it cannot know is always stated, and what is kept is said to change nothing.
        expect(f.says, tag).toContain("Nothing is set while this brand has caption settings or style sheet notes saved for its videos.");
        expect(f.onConfirm.confirmed, tag).toBe("Saved as your style. It is in your preferences now. From the next new cut on, a rule sets part of it in SOCIA's editor, depending on the cut, and anything else in it is kept and changes nothing.");
      }
      n++;
    }
    expect(n).toBeGreaterThan(300);
  });

  it("the three fixed sentences", () => {
    for (const s of [SAYS.savedAside, SAYS.savedByStyle, SAYS.partlySeen("captions at the top"), SAYS.partlySeen("captions at the top", ["the caption box"]), SAYS.partlySeen("captions at the top", ["the caption box", "key words"])]) expect([s, wellFormed(s)]).toEqual([s, []]);
    expect(SAYS.savedByStyle).toMatch(/does not change your videos today/);
    expect(SAYS.savedAside).toMatch(/does not change your videos today/);
  });

  it("a preference row: saved settings that speak of captions make it saved by the style; otherwise partly, with the condition still said", () => {
    const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST answer", value: styleSpec.parse({ captions: { seen: { position: "top" } } }), source: DECISION_SOURCE.confirmed });
    const of = (saved: boolean) => preferenceView(answer, [], saved).level!;
    expect(of(false)).toMatchObject({ level: "partly", says: SAYS.partlySeen("captions at the top") });
    expect(of(false).says).toContain("Nothing is set while this brand has caption settings or style sheet notes saved for its videos.");
    expect(preferenceView(answer).level).toEqual(of(false));
    expect(of(true)).toMatchObject({ level: "saved", says: SAYS.savedByStyle });
  });

  it("what is said of the brand's saved settings is true whatever stopped the carry: it names caption settings or style sheet notes, and never says a note is about captions", () => {
    for (const s of [SAYS.savedByStyle, SAYS.partlySeen("captions at the top")]) {
      expect(s).toMatch(/caption settings or style sheet notes saved for its videos/);
      expect(s).not.toMatch(/say(s)? something about captions/);
    }
  });

  it("the lead above the findings promises no brand that the editor will use its answer: it says the most the editor can act on", () => {
    const lead = seenLead({ text: 3, visual: 0 }, 2);
    expect(lead).toMatch(/SOCIA's editor can act on little of this yet: at most the caption box, where captions sit, and whether and in what colour key words are highlighted\. Anything else does not change your videos today\.$/);
    expect(lead).not.toMatch(/can use part of an answer about captions|Each one says/);
    expect(wellFormed(lead.slice(lead.indexOf("An answer is saved")))).toEqual([]);
  });

  it("removing an answer about the captions that a cut acts on is said to stop that, on a confirmed profile; one the editor can use in no part is only taken out", () => {
    const row = (level: "partly" | "saved") => ({ name: "TEST answer", madeHere: true, standing: "stated", stage: null, setAside: null, replaces: null, range: null, levels: [{ path: "captions.seen", level }] });
    expect(removeAsk(row("partly") as never, true).body).toBe("It is no longer read when SOCIA makes a new cut for this brand. Its history is kept.");
    expect(removeAsk(row("saved") as never, true).body).toBe("It is taken out of your editing style. Its history is kept.");
    expect(removeAsk(row("partly") as never, false).body).toBe("It is taken out of your editing style. Its history is kept.");
  });

  it("the reason a part stands aside is the cut's own: the row's aside is carriedFrom's, holder by holder", () => {
    const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST answer", value: styleSpec.parse({ captions: { seen: { position: "top", background: "box" } } }), source: DECISION_SOURCE.confirmed }, { updatedAt: "2026-11-29T00:00:00.000Z" });
    const slot = pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: "TEST no slot", value: { captions: { placement: { slot: "bottom" } } } });
    const newer = pref(WS_A, { ...stated, category: "captions", name: "TEST newer answer", value: styleSpec.parse({ captions: { seen: { background: "none" } } }), source: DECISION_SOURCE.confirmed }, { updatedAt: "2026-11-30T00:00:00.000Z" });
    const others: Preference[] = [slot, newer];
    expect(carriedFrom(answer, { savedCaptions: false, preferences: [answer, ...others] }).aside).toEqual({ "captions.placement": "another", "captions.background": "newer" });
    expect(preferenceView(answer, others, false).level).toMatchObject({ level: "saved", says: SAYS.savedAside });
  });
});

describe("savedLevelWords", () => {
  it("its fourth argument replaces the saved sentence only at level saved", () => {
    expect(savedLevelWords("saved", "Saved.", true, SAYS.savedByStyle)).toEqual({ confirmed: `Saved. ${SAYS.savedByStyle}`, notConfirmed: `Saved. ${SAYS.savedByStyle}` });
    for (const l of ["applied", "partly", "guidance"] as const) expect(savedLevelWords(l, "Saved.", true, "TEST ignored")).toEqual(savedLevelWords(l, "Saved.", true));
    expect(ORDER.length).toBe(3);
  });
});

describe("what a newer answer about what was seen stands aside, and what it does not (gaps the breakage script found)", () => {
  const T1 = "2026-11-29T00:00:00.000Z", T2 = "2026-11-30T00:00:00.000Z";
  const seenAt = (inner: Record<string, unknown>) => styleSpec.parse({ captions: { seen: inner } }) as StyleSpec;

  it("a newer \"no\" (or one SOCIA noticed) about what was seen does not stand an older answer aside: only a newer confirmed answer does", async () => {
    const { retrieveEditingContext } = await import("@/lib/editingKnowledge/retrieve");
    const { deps } = await import("@/lib/editingKnowledge/testFixtures");
    const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST answer", value: seenAt({ position: "top" }), source: DECISION_SOURCE.confirmed }, { updatedAt: T1 });
    for (const newer of [
      pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: "TEST no", value: seenAt({ position: "middle" }), source: "TEST elsewhere" }, { updatedAt: T2 }),
      pref(WS_A, { kind: "observed", confidence: "high", category: "captions", name: "TEST noticed", value: seenAt({ position: "middle" }), source: "TEST scan", observations: 3, isSynthetic: true }, { updatedAt: T2 }),
    ]) {
      expect(carriedFrom(answer, { savedCaptions: false, preferences: [answer, newer] }).carried).toEqual({ "captions.placement": { slot: "top" } });
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [answer, newer] }));
      expect([newer.kind, pkg.decisions.find((d) => d.path === "captions.placement")?.winner.provenance.entryId]).toEqual([newer.kind, answer.id]);
      expect([newer.kind, preferenceView(answer, [answer, newer], false).level!.level]).toEqual([newer.kind, "partly"]);
    }
  });

  it("a finding is weighed as the newest answer: a confirmed captions preference made elsewhere (not an answer) does not stand it aside", () => {
    const elsewhere = pref(WS_A, { ...stated, category: "captions", name: "TEST elsewhere", value: seenAt({ position: "middle" }), source: "TEST elsewhere" }, { updatedAt: T2 });
    const seen = seenFindingsOf([["position", "top"]]);
    const f = profileView(null, [], [elsewhere], [], [], seen, false).seen!.findings.find((x) => x.path === "captions.seen")!;
    expect(f.level.level).toBe("partly");
    expect(f.level.says).toContain("captions at the top");
    // And the older preference made elsewhere is what then stands aside, on the cut as on the screen.
    expect(carriedFrom(elsewhere, { savedCaptions: false, preferences: [elsewhere, { ...elsewhere, id: "zz", value: f.value!, updatedAt: "2026-12-31T00:00:00.000Z" }] }).aside).toEqual({ "captions.placement": "newer" });
  });
});

function seenFindingsOf(parts: [string, string][]) {
  const tp = (property: string, value: string): TextPattern => ({ role: "caption", property, what: `TEST ${property}`, status: "observed", usual: true, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.` });
  return seenFindingsFrom({ looked: 5, withText: 5, roles: [], patterns: parts.map(([k, v]) => tp(k, v)), notes: [TEXT_NOTES.basis] }, { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.basis] });
}
