import { describe, expect, it } from "vitest";
import { FORMAT_MAPS, LIBRARY_FORMATS, TECHNIQUE_CATEGORIES, NAMED_TECHNIQUES, classifyFormatText, hookTechnique, isLibraryFormat, isTechniqueId, parsePatternKey, parseTechniqueId, patternKey, techniqueId, toLibraryFormat } from "./taxonomy";
import { REEL_FORMATS } from "../nicheScan/playbook";
import { KINDS } from "../editingCraft/kinds";
import { CREATIVE_STYLES } from "../research/direction";
import { STYLES } from "../discoverStyle";
import { IDEA_STYLES } from "../ideas/videoIdeas";
import { EDIT_STYLES } from "../studioClips/profiles";
import { HOUSE_GENRES } from "../studioClips/houseStyle";
import { FORMATS, STYLE_CATEGORIES } from "../editingKnowledge/style";
import { HOOK_ANGLES } from "../videoObservations/vocab";

// The old lists, read from where they live: a label added to one of them fails here until it is mapped.
const OLD: Record<keyof typeof FORMAT_MAPS, string[]> = {
  reel_formats: [...REEL_FORMATS],
  craft_kinds: Object.keys(KINDS),
  creative_styles: CREATIVE_STYLES.map((s) => s.id),
  discover_styles: [...STYLES],
  idea_styles: IDEA_STYLES.map((s) => s.id),
  edit_styles: Object.keys(EDIT_STYLES),
  house_genres: [...HOUSE_GENRES.matchAll(/\b([a-z]+(?:_[a-z]+)+)\s*\(/g)].map((m) => m[1]),
  knowledge_formats: [...FORMATS],
};

describe("one taxonomy (R1.5)", () => {
  it("maps every label of every old list, to a library format or to none, and has no stale label", () => {
    for (const [source, labels] of Object.entries(OLD) as [keyof typeof FORMAT_MAPS, string[]][]) {
      expect(labels.length, source).toBeGreaterThan(0);
      expect(Object.keys(FORMAT_MAPS[source]).sort(), source).toEqual([...labels].sort());
      for (const v of Object.values(FORMAT_MAPS[source])) expect(v === null || isLibraryFormat(v), `${source}: ${v}`).toBe(true);
    }
  });
  it("keeps the niche scan's formats as they are, so the playbook's words don't change", () => {
    for (const f of REEL_FORMATS) expect(toLibraryFormat("reel_formats", f)).toEqual({ format: f, raw: f, source: "reel_formats" });
    expect(new Set(LIBRARY_FORMATS).size).toBe(LIBRARY_FORMATS.length);
  });
  it("keeps the old label and gives no format for a subject, a mood or an unknown label", () => {
    expect(toLibraryFormat("knowledge_formats", "restaurant")).toEqual({ format: null, raw: "restaurant", source: "knowledge_formats" });
    expect(toLibraryFormat("edit_styles", "calm").format).toBeNull();
    expect(toLibraryFormat("craft_kinds", "constructor").format).toBeNull();
    expect(toLibraryFormat("creative_styles", "Talking_Head_Story").format).toBe("story");
  });
  it("reads a format out of the trend watch's free text, or none", () => {
    expect(classifyFormatText("Before and after transformation")).toBe("before_after");
    expect(classifyFormatText("POV skit")).toBe("pov");
    expect(classifyFormatText("Step-by-step recipe")).toBe("tutorial");
    expect(classifyFormatText("taste_test")).toBe("taste_test");
    expect(classifyFormatText("3 things nobody tells you")).toBe("list");
    expect(classifyFormatText("vibes")).toBeNull();
    expect(toLibraryFormat("free_text", "Day in the life").format).toBe("day");
  });
  it("uses the editing knowledge's categories for techniques", () => {
    expect([...TECHNIQUE_CATEGORIES].sort()).toEqual([...STYLE_CATEGORIES].sort());
    expect(techniqueId("storytelling", "Result first")).toBe("storytelling.result_first");
    expect(techniqueId("vibes", "x_y")).toBeNull();
    expect(parseTechniqueId("pacing.step_rhythm")).toEqual({ category: "pacing", slug: "step_rhythm" });
    expect(isTechniqueId("pacing.")).toBe(false);
    expect(isTechniqueId("pacing.step rhythm")).toBe(false);
    for (const id of Object.values(NAMED_TECHNIQUES)) expect(isTechniqueId(id)).toBe(true);
    for (const a of HOOK_ANGLES) expect(hookTechnique(a)).toBe(`hooks.${a}`);
  });
  it("gives one key per format and technique, and reads it back", () => {
    expect(patternKey("process", "pacing.step_rhythm")).toBe("process|pacing.step_rhythm");
    expect(parsePatternKey("process|pacing.step_rhythm")).toEqual({ format: "process", technique: "pacing.step_rhythm" });
    expect(patternKey("process", "nonsense")).toBeNull();
    expect(parsePatternKey("process|pacing.step_rhythm|x")).toBeNull();
    expect(parsePatternKey("meme|pacing.step_rhythm")).toBeNull();
  });
});
