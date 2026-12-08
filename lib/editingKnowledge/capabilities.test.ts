// The capability map (brief 16) and test J: a technique that needs an
// operation the editor does not have is reported as not executable, with the
// reason, and is never promised.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRIEF_16_EXAMPLES, CAPABILITIES, CAPABILITY_IDS, canExecute, type Capability } from "./capabilities";
import { STYLE_CAPABILITY } from "./style";
import { SEED_TECHNIQUES } from "./seed/techniques";
import { RESEARCH_TECHNIQUES } from "./seed/research/index";

/** The research entries the capability map blocks (a capability they need is missing), counted at the integration step. */
const RESEARCH_BLOCKED = 88;

const seed = (id: string) => SEED_TECHNIQUES.find((s) => s.technique.id === id)!.technique;

describe("the capability map", () => {
  it("defines every capability a style leaf needs (STYLE_CAPABILITY)", () => {
    for (const [leaf, cap] of Object.entries(STYLE_CAPABILITY)) expect(CAPABILITY_IDS, `${leaf} -> ${cap}`).toContain(cap);
  });

  it("has at least the plan's capabilities, with the statuses the Chapter 1 audit supports", () => {
    expect(Object.fromEntries(Object.entries(CAPABILITIES).map(([id, c]) => [id, c.status]))).toMatchObject({
      text_slot: "full", text_free_position: "none", text_scale_rotation: "none", text_background_video_wide: "full",
      text_background_per_line: "none", font_video_wide: "full", font_per_line: "none", caption_word_highlight: "partial",
      caption_word_edit: "none", speed_change: "partial", speed_ramp: "verify", transitions: "full", cut_trim_reorder: "full",
      broll_over_voice: "partial", layer_order: "none", music_volume: "full", beat_sync: "verify", color_grade: "partial",
      caption_style: "full",
    });
  });

  it("every capability says what it is, names its editor fields, and points at code that exists", () => {
    for (const [id, c] of Object.entries(CAPABILITIES) as [string, Capability][]) {
      expect(c.what.length, id).toBeGreaterThan(10);
      if (c.status === "none") expect(c.editorFields, id).toEqual([]);
      else expect(c.editorFields.length, id).toBeGreaterThan(0);
      if (c.status === "partial" || c.status === "verify") expect(c.limits, id).toBeTruthy();
      const paths = [...c.ref.matchAll(/((?:lib|components|app)\/[\w./[\]-]+\.tsx?):\d+/g)].map((m) => m[1]);
      expect(paths.length, `${id} has no path:line`).toBeGreaterThan(0);
      for (const p of paths) expect(existsSync(join(process.cwd(), p)), `${id}: ${p}`).toBe(true);
    }
  });

  it("typography by purpose, pacing by part: what the editor has for each (Phase 3)", () => {
    // A look set field by field for one kind of text has no editor field at all, the end card's included: not
    // executable, and the reason says what can be done instead (a whole look picked from the presets).
    expect(CAPABILITIES.text_look_per_purpose).toMatchObject({ status: "none", editorFields: [] });
    expect(CAPABILITIES.text_look_per_purpose.what).toBe(
      "Setting the look of one kind of on-screen text field by field: a font, size, colour, case, background or animation that a brand names for its headlines, its labels, its calls to action or its end card. The editor has no field for any of these. A line's look can only be picked whole from the editor's locked presets (text_preset), and the end card's from its two looks (end_card_style).",
    );
    // What it points to instead exists, as it says.
    expect([CAPABILITIES.text_preset.status, CAPABILITIES.end_card_style.status]).toEqual(["full", "partial"]);
    for (const purpose of ["headline", "supporting", "label", "callToAction", "endCard", "animated"] as const) {
      const r = canExecute({ style: { typography: { [purpose]: { font: { family: "TEST Serif", category: "serif", match: "approximation" }, color: "#ff0000" } } } });
      expect([r.executable, r.fully], purpose).toEqual([false, false]);
      expect(r.missing.map((g) => [g.id, g.neededBy]), purpose).toEqual([["text_look_per_purpose", [`typography.${purpose}`]]]);
      expect(r.missing[0].reason, purpose).toBe(`Not supported: ${CAPABILITIES.text_look_per_purpose.what}`);
    }
    // The pace of a part is made with the same cuts as the pace of the whole.
    expect(canExecute({ style: { pacing: { opening: { rhythm: "fast" }, middle: { rhythm: "slow" }, ending: { rhythm: "fast" }, shotLengthCv: { min: 0.2, max: 0.6 } } } }).needed)
      .toEqual([{ id: "cut_trim_reorder", neededBy: ["pacing.opening", "pacing.middle", "pacing.ending", "pacing.shotLengthCv"] }]);
  });

  it("the new entry points at the lines it says it read", () => {
    const line = (file: string, n: number) => readFileSync(join(process.cwd(), file), "utf8").split("\n")[n - 1];
    const refs = [...CAPABILITIES.text_look_per_purpose.ref.matchAll(/((?:lib|components|app)\/[\w./[\]-]+\.tsx?):(\d+)/g)].map((m) => [m[1], Number(m[2])] as const);
    expect(refs).toEqual([["lib/studioClips/types.ts", 303], ["lib/textPresets.ts", 115], ["lib/studioClips/types.ts", 467]]);
    expect(line("lib/studioClips/types.ts", 303)).toMatch(/^export type EdlText = \{/);
    expect(line("lib/textPresets.ts", 115)).toMatch(/^export const TEXT_PRESETS\b/);
    expect(line("lib/studioClips/types.ts", 467)).toMatch(/^export type EndCard = \{ location: string; cta: string; site: string; look\?: EndCardLook \};$/);
    expect(line("lib/studioClips/types.ts", 468)).toBe('export type EndCardLook = "style" | "bold";');
    // What the entry says of the editor, held against the editor: a line stores a preset and a role and no field of its look.
    const edlText = readFileSync(join(process.cwd(), "lib/studioClips/types.ts"), "utf8").split("\n").slice(302, 317).join("\n");
    expect(edlText).toMatch(/presetId\?: TextPresetId/);
    expect(edlText).toMatch(/role: "opening" \| "mid" \| "cta"/);
    expect(edlText).not.toMatch(/\b(font|color|size|uppercase|animation|box)\??:/);
  });

  it("covers brief 16's examples", () => {
    expect(BRIEF_16_EXAMPLES).toHaveLength(5);
    for (const e of BRIEF_16_EXAMPLES) expect(CAPABILITY_IDS).toContain(e.capability);
    // Text coordinates do not exist; the other four exist in part or need checking.
    expect(CAPABILITIES.text_free_position.status).toBe("none");
    expect(canExecute({ style: { typography: { position: { x: 0.2, y: 0.3 } } } }).executable).toBe(false);
    expect(canExecute({ style: { audio: { beatSync: true } } }).verify.map((g) => g.id)).toEqual(["beat_sync"]);
    expect(canExecute({ style: { pacing: { speedRamps: "minimal" } } }).verify.map((g) => g.id)).toEqual(["speed_ramp"]);
    expect(canExecute({ style: { captions: { highlight: { mode: "selective" } } } }).partial.map((g) => g.id)).toEqual(["caption_word_highlight"]);
    expect(canExecute({ style: { color: { grade: "warm" } } }).partial.map((g) => g.id)).toEqual(["color_grade"]);
    expect(canExecute({ style: { pacing: { slowMotion: "minimal" } } }).partial.map((g) => g.id)).toEqual(["speed_change"]);
    expect(canExecute({ style: { pacing: { slowMotion: "minimal" } } }).partial[0].reason).toMatch(/Start here, End here and Split/);
    expect(canExecute({ style: { captions: { placement: { slot: "middle" }, wordsPerPage: 3 } } }).needed.map((g) => g.id).sort())
      .toEqual(["caption_placement", "caption_words_per_page"]);
  });
});

describe("Test J: a technique needing an unsupported operation is not executable", () => {
  it("a per-line text box is reported missing, with the reason and where it was read", () => {
    const r = canExecute(seed("per-line-text-box"));
    expect(r.executable).toBe(false);
    expect(r.fully).toBe(false);
    const gap = r.missing.find((g) => g.id === "text_background_per_line")!;
    expect(gap).toMatchObject({ status: "none", neededBy: ["listed"] });
    expect(gap.reason).toMatch(/^Not supported: A background box on one text line/);
    expect(gap.ref).toMatch(/lib\/studioClips\/types\.ts:303-316/);
    // The video-wide box its style sets is supported, so it is not reported missing.
    expect(r.missing.map((g) => g.id)).not.toContain("text_background_video_wide");
  });

  it("free text position needed by a style leaf is caught even when the technique does not list it", () => {
    const r = canExecute({ capabilities: ["text_timing"], style: { typography: { position: { x: 0.1, y: 0.8 } } } });
    expect(r.executable).toBe(false);
    expect(r.missing).toEqual([expect.objectContaining({ id: "text_free_position", status: "none", neededBy: ["typography.position"] })]);
  });

  it("a capability the map does not know is missing, not assumed", () => {
    const r = canExecute({ capabilities: ["teleport_text"] });
    expect(r.executable).toBe(false);
    expect(r.missing[0]).toMatchObject({ id: "teleport_text", status: "unknown" });
    expect(r.missing[0].reason).toMatch(/not in the capability map/);
  });

  it("a fully supported technique is executable, and partial ones carry their limit", () => {
    expect(canExecute(seed("hard-cuts-by-default"))).toMatchObject({ executable: true, fully: true, missing: [], partial: [], verify: [] });
    const emphasis = canExecute(seed("selective-word-emphasis"));
    expect(emphasis.executable).toBe(true);
    expect(emphasis.fully).toBe(false);
    expect(emphasis.partial[0].reason).toMatch(/^Partly supported: .*One word a line at most\./);
    // Size and a second face for the key word exist, by caption style (ClipComposition.tsx:395-412, CaptionMotion.tsx:156-170,248-256).
    expect(emphasis.partial[0].reason).toMatch(/Script key word sets it in the script face at 1\.5x/);
    expect(emphasis.partial[0].reason).toMatch(/Cinematic Serif grows it/);
    expect(emphasis.partial[0].reason).not.toMatch(/not available/);
  });

  it("the seed's not-executable techniques are exactly the ones the editor cannot do yet", () => {
    const research = new Set(RESEARCH_TECHNIQUES.map((s) => s.technique.id));
    const blocked = SEED_TECHNIQUES.map((s) => s.technique).filter((t) => !canExecute(t).executable);
    // SOCIA's own entries: the three of before.
    expect(blocked.filter((t) => !research.has(t.id)).map((t) => [t.id, canExecute(t).missing.map((g) => g.id)])).toEqual([
      ["change-one-element", ["text_follows_shot"]],
      ["per-line-text-box", ["text_background_per_line"]],
      ["burst-then-hold", ["short_shot"]],
    ]);
    // The Phase 4 research (all staged, measured 2026-12-07): each blocked one claims no execution (the schema refuses more).
    const r = blocked.filter((t) => research.has(t.id));
    expect(r.length).toBe(RESEARCH_BLOCKED);
    for (const t of r) expect(["not_supported", "guidance_only", undefined], t.id).toContain(t.support?.level);
  });
});
