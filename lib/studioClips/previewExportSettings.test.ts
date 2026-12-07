// The in-browser preview and the export of a cut made with a brand's confirmed preferences are given the same
// settings (brief section 29, test 23). Both are built by one function (./renderProps.ts: previewProps spreads
// exportProps), called by the editor's Player (components/studio/ClipBuilder.tsx playerProps), the editor's Export
// (ClipBuilder.tsx, after the edit is saved) and Make and schedule (components/studio/renderBuild.ts). What is checked:
// for a personalised cut, the two get the very same cut, style object and key words, so every field a preference
// can set is the same in both; the only props that differ are the preview's own three, which no preference sets;
// and an edit the preview shows before it is saved keeps every such field through the save the export waits for.
// The frame-by-frame plan is ./parity.test.ts. The colour grade, which the Player approximates, is set by no
// preference (lib/editingKnowledge/personalize.ts skips colour). Pure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { personalizeEdl, RULE_PATHS } from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { WS_A, WS_B, brandAPrefs, brandBPrefs, deps } from "@/lib/editingKnowledge/testFixtures";
import { FIXTURE_CLIPS } from "./opportunityEdl.fixtures";
import { revalidateEdl, validateEdl, type ClipForEdl } from "./edl";
import { exportProps, previewProps, type RenderInputs } from "./renderProps";
import { DEFAULT_STYLE } from "./style";
import type { BuildSource, Edl } from "./types";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
const words = Object.fromEntries(forEdl.map((c) => [c.id, c.words]));
const sources: Record<string, BuildSource> = Object.fromEntries(FIXTURE_CLIPS.map((c) => [c.id, {
  clipId: c.id, position: c.position, name: c.name, url: `https://example.test/${c.id}.mp4`, thumb: null, durationSec: c.durationSec, width: 1080, height: 1920,
  words: c.transcript?.words ?? null, moments: [],
} as BuildSource]));

async function saved(brand: "A" | "B") {
  const { edl } = validateEdl({
    segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4 }],
    text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [],
  }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  edl.emphasis = ["morning"];
  const pkg = await retrieveEditingContext({ brandId: brand === "A" ? WS_A : WS_B, brief: { prompt: "TEST a video" } }, deps({ prefs: brand === "A" ? brandAPrefs() : brandBPrefs() }));
  const p = personalizeEdl(edl, pkg, { words });
  return { changes: p.changes, edl: revalidateEdl(p.edl, forEdl).edl };
}

const get = (edl: Edl, field: string): unknown => field.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), edl);
const inputs = (edl: Edl): RenderInputs => ({ edl, sources, musicUrl: null, voiceUrls: {}, cleanAudio: {}, watermarkUrl: null, beat: null });
/** Every editor field the rule can set: those it set on these cuts, and the style's caption and text fields besides. */
const STYLE_FIELDS = ["style.font", "style.textBox", "style.accent", "style.captions.textBox", "style.captions.box", "style.captions.preset", "style.captions.position", "style.captions.highlight", "style.captions.font", "style.captions.size", "style.captions.uppercase", "style.captions.animation", "emphasis", "captions"];

describe("the preview and the export of a cut made with preferences", () => {
  for (const brand of ["A", "B"] as const) {
    it(`brand ${brand}: are given the same cut, style object and key words; only the preview's own three props differ`, async () => {
      const { changes, edl } = await saved(brand);
      expect(changes.length).toBeGreaterThan(2);
      const exp = exportProps(inputs(edl));
      // The Player in the editor, in both of its states (Before/After, the safe-zone guide on or off).
      for (const [finishOn, guide] of [[true, false], [true, true], [false, false]] as const) {
        const prev = previewProps({ ...inputs(edl), finishOn, guide });
        expect(prev.edl).toBe(exp.edl);
        expect(prev.edl.style).toBe(exp.edl.style);
        expect(prev.edl.emphasis).toBe(exp.edl.emphasis);
        const fields = [...new Set([...changes.flatMap((c) => c.field.split(", ")), ...STYLE_FIELDS])];
        for (const f of fields) expect(get(prev.edl, f), f).toBe(get(exp.edl, f));
        const { finishOn: _f, safeZoneGuide: _g, preview: _p, ...rest } = prev;
        expect(rest).toEqual(exp);
        expect(Object.keys(prev).filter((k) => !(k in exp)).sort()).toEqual(["finishOn", "preview", "safeZoneGuide"]);
      }
    });

    it(`brand ${brand}: an edit shown in the preview before it is saved keeps every preference field through the save the export renders`, async () => {
      const { changes, edl } = await saved(brand);
      // The person's edit, as the Player shows it before the save: the caption style changed and a shot shortened.
      const shown: Edl = JSON.parse(JSON.stringify(edl));
      shown.style!.captions.preset = "karaoke";
      shown.segments[1].out -= 1;
      // What Export renders: the cut as the save returns it (ClipBuilder.tsx, "What renders is the cut as saved").
      const rendered = revalidateEdl(shown, forEdl).edl;
      const prev = previewProps({ ...inputs(shown), finishOn: true, guide: false });
      const exp = exportProps(inputs(rendered));
      for (const f of [...new Set([...changes.flatMap((c) => c.field.split(", ")), ...STYLE_FIELDS])]) expect(get(exp.edl, f), f).toEqual(get(prev.edl, f));
      expect(exp.edl.segments.map((s) => [s.clipId, s.in, s.out])).toEqual(prev.edl.segments.map((s) => [s.clipId, s.in, s.out]));
    });
  }

  it("every field a preference sets by rule is one of the fields compared here", () => {
    // A new rule (personalize.ts MAPPINGS) must be added to STYLE_FIELDS or be among the changes these cuts make.
    expect(Object.keys(RULE_PATHS).sort()).toEqual(["captions.background", "captions.highlight", "captions.placement", "captions.style", "pacing.durationSec", "typography.background", "typography.font", "typography.shadow"].sort());
  });

  it("the editor's Player, its Export and Make and schedule build their props with this one function", () => {
    const builder = readFileSync(join(process.cwd(), "components/studio/ClipBuilder.tsx"), "utf8");
    expect(builder).toMatch(/const playerProps = useMemo\(\(\) => \(edl \? previewProps\(\{ edl, /);
    expect(builder).toMatch(/inputProps=\{playerProps!\}/);
    expect(builder).toMatch(/const props = exportProps\(\{ edl: toRender, /);
    const batch = readFileSync(join(process.cwd(), "components/studio/renderBuild.ts"), "utf8");
    expect(batch).toMatch(/const edl = data\.build\.edl;/);
    expect(batch).toMatch(/const props = exportProps\(\{ edl, /);
    // previewProps is exportProps and the preview's own three, nothing else.
    const props = readFileSync(join(process.cwd(), "lib/studioClips/renderProps.ts"), "utf8");
    expect(props).toMatch(/export const previewProps = \(a: RenderInputs & \{ finishOn: boolean; guide: boolean \}\) => \(\{ \.\.\.exportProps\(a\), finishOn: a\.finishOn, safeZoneGuide: a\.guide, preview: true as const \}\);/);
  });
});
