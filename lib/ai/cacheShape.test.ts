// The request shape of every call that caches (cost efficiency slice B1): the breakpoint sits on the stable
// instructions, the text is the same text the model read before, and what changes per call (the clip, the cut,
// the question, the date, the brand's evidence) comes after it, unmarked. No model is called.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";

const create = vi.fn();
vi.mock("@/lib/anthropic", () => ({
  anthropic: { messages: { create: (...a: unknown[]) => create(...a) } },
  modelFor: () => "claude-sonnet-5-5",
  effortFor: (_m: string, effort = "high") => ({ effort }),
}));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { cachedSystem, withCachedSystem, withCachedSystemSplit, EPHEMERAL } from "./cache";
import { clipCard } from "@/lib/studioClips/analysis";
import { CARD_CACHE_FROM } from "@/lib/studioClips/job";
import { opsFor } from "@/lib/studioClips/instructModel";

type Sent = { system: unknown; messages: { role: string; content: unknown }[]; max_tokens: number; output_config: { effort?: string } };
const sent = (i = 0) => create.mock.calls[i][0] as Sent;
const marks = (v: unknown): number => JSON.stringify(v).split('"cache_control"').length - 1;

const clip = { id: "c1", position: 0, name: "pizza.mov", durationSec: 9, recordedAt: null, facts: null, transcript: null, frames: [{ t: 1, url: "https://x/f1.jpg" }], card: null };
const acct = { niche: "pizza", location: "Nashville", goals: null, brand: null, ownerId: "u1" };
const cardAnswer = { stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: JSON.stringify({ subject: "s", setting: "t", action: "a", people: "one", moments: [], speech: { present: false, summary: "", hookLine: "" }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: false }) }] };

beforeEach(() => { create.mockReset(); });

describe("the cache helpers", () => {
  it("mark the end of the system prompt and nothing else, with the same text", () => {
    expect(cachedSystem("Rules.")).toEqual([{ type: "text", text: "Rules.", cache_control: { type: "ephemeral" } }]);
    // Five minutes (the default lifetime): no ttl, priced at 1.25x by lib/aiSpend.ts.
    expect(EPHEMERAL).toEqual({ type: "ephemeral" });
    const params = { model: "m", system: "Rules.", messages: [{ role: "user", content: "Question at 9:41" }], max_tokens: 10 };
    const out = withCachedSystem(params);
    expect(out.system).toEqual(cachedSystem("Rules."));
    expect(out.messages).toBe(params.messages);
    expect(marks(out.messages)).toBe(0);
    expect(params.system).toBe("Rules.");
  });
});

describe("Build from Clips: a clip's card", () => {
  it("with caching on, the instructions carry the breakpoint and the clip comes after it, unmarked", async () => {
    create.mockResolvedValueOnce(cardAnswer).mockResolvedValueOnce(cardAnswer);
    await clipCard(clip, acct);
    await clipCard(clip, acct, { cache: true });
    const plain = sent(0), cached = sent(1);
    expect(typeof plain.system).toBe("string");
    expect(marks(plain)).toBe(0);
    expect(cached.system).toEqual(cachedSystem(plain.system as string));
    expect(marks(cached)).toBe(1);
    // Everything else is byte for byte what it was.
    expect(cached.messages).toEqual(plain.messages);
    expect({ ...cached, system: null }).toEqual({ ...plain, system: null });
    // The clip's own facts (its name, its frames, the account) are in the messages, never in the cached block.
    expect(JSON.stringify(cached.messages)).toContain("pizza.mov");
    expect(JSON.stringify(cached.messages)).toContain("https://x/f1.jpg");
    expect(JSON.stringify(cached.system)).not.toContain("pizza.mov");
    expect(JSON.stringify(cached.system)).not.toContain("Nashville");
    expect(cached.max_tokens).toBe(3000);
    expect(cached.output_config.effort).toBe("high");
  });

  it("is cached only from the run size where later cards can read what the first four wrote", () => {
    expect(CARD_CACHE_FROM).toBe(6);
  });
});

describe("the editor's chat (Edit by instruction)", () => {
  it("reads what must not be seen only when asked to, with the same cached instructions, and hands on plain names", async () => {
    const says = (x: object) => create.mockResolvedValueOnce({ stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: JSON.stringify({ ops: [], reply: "Done", ...x }) }] });
    says({ unseen: { hide: ["dough"], show: [] } });
    const plain = await opsFor("make it faster", "Cut 1", "u1"), before = sent();
    expect(plain.unseen).toBeUndefined();
    expect(JSON.stringify(before.messages)).not.toContain("unseen");
    says({ unseen: { hide: ["The Dough", 4], show: ["Notebook"] } });
    const told = await opsFor("make it faster", "Cut 1", "u1", { typed: "leave the dough out, I like the notebook now", hidden: ["notebook"], shows: ["kneading dough"] }), after = create.mock.calls.at(-1)![0] as typeof before;
    expect(told.unseen).toEqual({ hide: ["dough"], show: ["notebook"] });
    expect(after.system).toEqual(before.system);
    expect(JSON.stringify(after.messages)).toContain("Not shown now: notebook. SOCIA saw in the footage: kneading dough.");
    says({});
    expect((await opsFor("x", "Cut 1", "u1", { typed: "x", hidden: [], shows: [] })).unseen).toBeUndefined();
  });
  it("caches the instructions; the cut and what the person said come after the breakpoint", async () => {
    create.mockResolvedValueOnce({ stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: '{"ops":[],"reply":"Done"}' }] });
    await opsFor("make cut 2 shorter", "Cut 1: 0 to 3 s, the oven", "u1");
    const p = sent();
    expect(Array.isArray(p.system)).toBe(true);
    expect((p.system as { cache_control?: unknown }[])[0].cache_control).toEqual({ type: "ephemeral" });
    expect(JSON.stringify(p.system)).toContain("You turn what a person says about their short video into edit operations");
    expect(JSON.stringify(p.system)).not.toContain("make cut 2 shorter");
    expect(marks(p.messages)).toBe(0);
    expect(JSON.stringify(p.messages)).toContain("make cut 2 shorter");
    expect(JSON.stringify(p.messages)).toContain("Cut 1: 0 to 3 s, the oven");
    expect([p.max_tokens, p.output_config.effort]).toEqual([1500, "low"]);
  });
});

describe("Ask SOCIA", () => {
  const route = readFileSync(join(process.cwd(), "app/api/ask/route.ts"), "utf8");
  it("sends both the answer and the repair pass with the system prompt split at its stable start", () => {
    expect(route).toMatch(/anthropic\.messages\.stream\(withCachedSystemSplit\(params, stableSystem\) as any\)/);
    expect(route).toMatch(/anthropic\.messages\.create\(\{ \.\.\.withCachedSystemSplit\(params, stableSystem\), messages: \[\.\.\.convo,/);
    // No other way to send: every call in the route goes through one of those two.
    expect(route.match(/anthropic\.messages\.(create|stream)\(/g)).toHaveLength(2);
  });
  it("the stable start is the account, the page and the product, and the system prompt is the same text in the same order as before", () => {
    expect(route).toContain("const stableSystem = `${ev.system}\\n${productBlock()}\\n`;");
    const system = /system: `([^`]*)`,\n\s*output_config: \{ format: \{ type: "json_schema", schema: askAnswerSchema/.exec(route)?.[1] ?? "";
    expect(system).toBe("${stableSystem}${researchOn ? RESEARCH_RULES : NO_RESEARCH}\\n${BRIEF_RULES}\\n${SCHEDULE_RULES}");
    // The volatile parts (the date, the evidence, the question) are in the messages.
    expect(route).toMatch(/const convo: Msg\[\] = \[\{ role: "user", content: `\$\{ev\.evidence\}\\n\\n\$\{schedEvidence\}/);
  });
  it("a research turn and a revision share the cached stable start, and their joined blocks are the old string", () => {
    const stable = "You are SOCIA. The account: a pizza place.\nProduct facts.\n";
    const research = { system: `${stable}RESEARCH RULES\nBRIEF\nSCHEDULE`, messages: [{ role: "user", content: "Tuesday 9:41. Make me a reel" }] };
    const revise = { system: `${stable}NO RESEARCH\nBRIEF\nSCHEDULE`, messages: [{ role: "user", content: "Tuesday 9:44. Shorter" }] };
    const a = withCachedSystemSplit(research, stable), b = withCachedSystemSplit(revise, stable);
    expect(a.system.map((x) => x.text).join("")).toBe(research.system);
    expect(b.system.map((x) => x.text).join("")).toBe(revise.system);
    expect(a.system[0]).toEqual(b.system[0]);
    expect(a.system[0]).toEqual({ type: "text", text: stable, cache_control: { type: "ephemeral" } });
    expect(a.system.map((x) => x.cache_control)).toEqual([EPHEMERAL, EPHEMERAL]);
    expect(marks(a.messages)).toBe(0);
    // Without the stable start (it never happens in the route), the whole prompt is one cached block.
    expect(withCachedSystemSplit({ system: "Other" }, stable).system).toEqual(cachedSystem("Other"));
  });
});
