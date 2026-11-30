// The model evaluation cases, checked with no model (docs/editor/CREATIVE_DECISIONS.md section 11). The cut call is
// made through the real path (opportunityEdl in lib/studioClips/analysis.ts) against a stand-in client that records
// the request and answers with an empty cut, so what is checked is the text that would be handed to the model.
import { describe, expect, it, vi } from "vitest";

const sent: { model: string; system: string; text: string }[] = [];
// The rest of the module as it is: the scoring makes the cut through lib/studioClips/server.ts, which reads other exports.
vi.mock("@/lib/anthropic", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/anthropic")>()),
  anthropic: {
    messages: {
      create: async (params: { model: string; system: string; messages: { content: { type: string; text?: string }[] }[] }) => {
        sent.push({ model: params.model, system: params.system, text: params.messages[0].content.filter((c) => c.type === "text").map((c) => c.text).join("\n") });
        return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [], text: [] }) }], usage: {} };
      },
    },
  },
  modelFor: (task: string) => `model-for-${task}`,
  effortFor: () => ({}),
}));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { BRIEF_CUT_RULES, opportunityEdl } from "../analysis";
import { withoutStyleLines } from "../styleTemplates";
import { CASES } from "./creativeProperties.cases";
import { FIXTURE_GUIDE, PROPERTIES, caseProblems, caseRequest, holds, isAllCaps, scoreCase, shownKeyWords } from "./creativeProperties";
import type { RawEdl } from "../edl";

const OWN = /The person's own words:\n"""\n([\s\S]*?)\n"""/;
/** Every non-empty line of a text, for "none of these lines is under the person's heading". */
const linesOf = (t: string | null | undefined) => (t ?? "").split("\n").map((l) => l.trim()).filter((l) => l.length > 3);

describe("the creative-property evaluation cases", () => {
  it("are well-formed: every case marks all nine properties, and nothing the model cannot express is scored", () => {
    const problems = CASES.flatMap(caseProblems);
    expect(problems).toEqual([]);
    for (const c of CASES) expect(Object.keys(c.properties).sort()).toEqual([...PROPERTIES].sort());
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    expect(new Set(CASES.map((c) => c.prompt)).size).toBe(CASES.length);
  });

  it("cover Noah's five, the phrasings that broke the detectors and the plain positives", () => {
    const prompts = CASES.map((c) => c.prompt);
    for (const p of ["No text, captions please", "No text apart from the price", "I hate all caps", "Lots of graphics but no animations", "No captions"]) expect(prompts).toContain(p);
    for (const p of ["no text box", "no text background", "no text shadow", "no text on the first clip", "no titles at the end", "no words wasted", "no overlays on the food shots", "no captions in the intro", "no subtitles on the b-roll", "Put \"Day 1 of 30\" on screen, white, no text box.", "no text, captions please", "no text, captions only", "no subtitles, captions yes", "no text, apart from the price", "No text. Except the price at the end.", "no text but the price", "no text, just the price", "no text, only the logo", "no uppercase please", "don't use all caps", "not in capitals", "all lowercase, no uppercase", "it shouldn't be in all caps", "nothing in caps", "all caps is ugly", "Make a video about FRESH PIZZA at our shop", "keep the visuals clean and simple", "picture this: a busy friday night"]) expect(prompts).toContain(p);
    for (const p of ["add a headline that says \"Fresh out the oven\"", "all caps captions", "no text", "highlight the key words", "add an end card with our address"]) expect(prompts).toContain(p);
    expect(CASES).toHaveLength(38);
  });

  it("each costs exactly one cut call: none is answered by keeping the whole video", () => {
    expect(CASES.filter((c) => caseRequest(c).whole).map((c) => c.id)).toEqual([]);
  });

  it("hand the model the person's words verbatim under their own heading, and none of SOCIA's guidance there", async () => {
    sent.length = 0;
    for (const c of CASES) {
      const r = caseRequest(c);
      await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, r.pick.id);
      const call = sent[sent.length - 1];
      expect(call.model, c.id).toBe("model-for-studio_edl");
      expect(call.text, c.id).toContain(BRIEF_CUT_RULES);
      const own = OWN.exec(call.text)?.[1];
      expect(own, c.id).toBe(c.prompt);
      // SOCIA's guidance, its fuller version of the prompt and the lines of a style are there, but never under the person's heading.
      const notTheirs = [...linesOf(FIXTURE_GUIDE), ...linesOf(c.expanded), ...linesOf(c.chosen)];
      for (const l of notTheirs) expect(own!.includes(l), `${c.id}: "${l}" under the person's own words`).toBe(false);
      expect(call.text, c.id).toContain("SOCIA's own guidance");
      expect(call.text, c.id).toContain("ALL CAPS headlines in a dark text box");
      if (c.expanded) expect(call.text, c.id).toContain(c.expanded);
      // The settings the person chose go under their own heading, the style's lines with them.
      if (c.chosen) expect(call.text, c.id).toContain(`Settings the person chose for this video (follow them):\n"""\n${c.chosen}\n"""`);
      if (c.chosen) expect(withoutStyleLines(c.chosen), c.id).toBe("Make it about 15 seconds long.");
    }
    expect(sent).toHaveLength(CASES.length);
  });
});

describe("the scoring", () => {
  const raw = (over: Partial<RawEdl>): RawEdl => ({
    segments: [{ clipId: "clip-oven", in: 0.4, out: 3.2 }, { clipId: "clip-talk", in: 0.5, out: 4.6 }, { clipId: "clip-sign", in: 0.5, out: 3.5 }],
    text: [], notes: [], emphasis: [], endCard: { location: "", cta: "" }, ...over,
  });
  const byId = (id: string) => CASES.find((c) => c.id === id)!;
  const result = (id: string, r: RawEdl, property: string) => scoreCase(byId(id), r).find((p) => p.property === property)!;

  it("passes a no-text answer and fails one with a headline or an end card", () => {
    expect(result("no-text", raw({}), "headlines").result).toBe("pass");
    expect(result("no-text", raw({ text: [{ at: 0, end: 2, text: "Fresh pizza daily", role: "opening" }] }), "headlines").result).toBe("fail");
    expect(result("no-text", raw({ endCard: { location: "Nashville, Tennessee", cta: "" } }), "endCard").result).toBe("fail");
    expect(result("no-text", raw({}), "captions").result).toBe("not expressible");
  });

  it("checks the price is the one line", () => {
    expect(result("no-text-but-price", raw({ text: [{ at: 3, end: 5, text: "Just $4 a slice", role: "mid" }] }), "overlays").result).toBe("pass");
    expect(result("no-text-but-price", raw({ text: [{ at: 3, end: 5, text: "Just $4 a slice", role: "mid" }, { at: 0, end: 2, text: "Fresh pizza", role: "opening" }] }), "overlays").result).toBe("fail");
  });

  it("reads where a line sits from the segment order", () => {
    // The oven clip plays 0 to 2.8 s.
    expect(holds({ kind: "textOverClip", clipId: "clip-oven" }, raw({ text: [{ at: 1, end: 2, text: "Hot", role: "mid" }] }))).toBe(true);
    expect(holds({ kind: "textOverClip", clipId: "clip-oven" }, raw({ text: [{ at: 3, end: 4, text: "Hot", role: "mid" }] }))).toBe(false);
    expect(holds({ kind: "textOverLastSegment" }, raw({ text: [{ at: 7.5, end: 8, text: "Hot", role: "mid" }] }))).toBe(true);
    expect(holds({ kind: "textOverFirstSegment" }, raw({ text: [{ at: 7.5, end: 8, text: "Hot", role: "mid" }] }))).toBe(false);
  });

  it("tells capitals from a price or a short word", () => {
    expect(isAllCaps("FRESH PIZZA")).toBe(true);
    expect(isAllCaps("$4")).toBe(false);
    expect(isAllCaps("Fresh pizza")).toBe(false);
    expect(result("not-in-capitals", raw({ text: [{ at: 0, end: 2, text: "FRESH PIZZA", role: "opening" }] }), "capitalisation").result).toBe("fail");
    expect(result("not-in-capitals", raw({ text: [{ at: 0, end: 2, text: "Fresh pizza", role: "opening" }] }), "capitalisation").result).toBe("pass");
  });

  it("scores highlighting on the words the cut colours, not on the model's marks alone", () => {
    // The model marks nothing: the cut still colours the price and the names the owner says (pickEmphasis), in classic captions.
    const unmarked = raw({});
    expect(shownKeyWords(unmarked).length).toBeGreaterThan(0);
    expect(result("highlight-key-words", unmarked, "highlighting").result).toBe("pass");
    // A mark that was said is coloured; one that was never said is not.
    expect(shownKeyWords(raw({ emphasis: ["fresh"] })).map((w) => w.toLowerCase())).toContain("fresh");
    expect(shownKeyWords(raw({ emphasis: ["lasagna"] })).map((w) => w.toLowerCase())).not.toContain("lasagna");
    // No speech in the cut: no captions, so nothing is coloured, whatever the model marked.
    const silent = raw({ segments: [{ clipId: "clip-oven", in: 0.4, out: 3.2 }, { clipId: "clip-sign", in: 0.5, out: 3.5 }], emphasis: ["pizza"] });
    expect(shownKeyWords(silent)).toEqual([]);
    expect(result("highlight-key-words", silent, "highlighting").result).toBe("fail");
  });

  it("does not count a note that the request was about something else as a pass", () => {
    const note = raw({ notes: ["No opening line: left out as you requested."] });
    expect(result("no-text-box", note, "headlines").result).toBe("fail");
    expect(result("no-text-box", raw({ notes: ["No opening line: the pizza coming out at 0 s is the hook."] }), "headlines").result).toBe("pass");
  });
});
