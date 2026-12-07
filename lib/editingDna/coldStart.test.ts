// A start for a brand with no videos of its own (./coldStart.ts): when it is shown, what a ready-made style saves,
// that each save is a preference the customer could have added by hand, and that it means what the same choice on
// an approved style sheet means. Pure; the route that takes each save is tested in
// app/api/editing-dna/decisions.routes.test.ts, and the screen's markup in components/editingStyle/ColdStart.test.ts.

import { describe, expect, it } from "vitest";
import { existingStylePreferences } from "@/lib/editingKnowledge/existingStyle";
import { preferenceInput } from "@/lib/editingKnowledge/types";
import { STYLE_TEMPLATES } from "@/lib/studioClips/styleTemplates";
import { DECISION_SOURCE } from "./answers";
import { COLD_START, coldStart, notSavedWords, startSavedWords, startingStyles } from "./coldStart";
import { startingStylesWithLevels } from "./coldStartLevels";
import { LEVEL_LABELS, SAYS, pathLevel } from "./supportLevel";
import { profileView } from "./profileView";
import { freshProgress, type DnaProfile, type DnaVideo } from "./types";

const NOW = "2026-12-07T10:00:00.000Z";
const WS = "11111111-1111-4111-8111-111111111111";

/** A finished study whose first step found `found` videos of the brand's own. */
function studied(found: number, over: Partial<DnaProfile> = {}): DnaProfile {
  const progress = freshProgress(NOW);
  progress.steps.retrieving = { state: "done", done: found, total: found, note: found ? `${found} videos found.` : "There are no videos to study yet." };
  return {
    workspaceId: WS, userId: "TEST-owner", analysisStatus: found ? "completed" : "failed", progress, analysisStartedAt: NOW, analysisFinishedAt: NOW,
    analysisError: found ? null : "There are no videos to study yet.", sampling: { considered: found, chosenTotal: found }, cost: {}, confirmedAt: null, confirmedBy: null,
    legacyReadAt: null, version: 2, createdAt: NOW, updatedAt: NOW, ...over,
  };
}
let n = 0;
const row = (over: Partial<DnaVideo> = {}): DnaVideo => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, userId: "TEST-owner", workspaceId: WS, origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`,
  fingerprint: null, permalink: null, publishedAt: NOW, label: `TEST video ${n}`, availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false },
  access: "metadata_only", sampleReasons: ["recent"], metrics: {}, metricsAt: NOW, performance: "unknown", format: null, formatBasis: "unknown", analysisStatus: "pending",
  analysisVersion: 1, analyzedAt: null, measurements: {}, characteristics: {}, observations: [], limitations: [], cost: {}, isSynthetic: true,
  excludedAt: null, excludedBy: null, version: 1, createdAt: NOW, updatedAt: NOW, ...over,
} as DnaVideo);
const reference = () => row({ origin: "selected_reference", platform: null, sourceRef: `upload:TEST-${n + 1}`, label: "TEST a reference" });

describe("when the start without videos is shown", () => {
  it("only once a study has ended having found none of the brand's own, with no own video listed", () => {
    expect(coldStart(profileView(studied(0), [], []))).toBe(true);
    // References do not count as the brand's own, so a brand with only references is still in this state.
    expect(coldStart(profileView(studied(0), [reference()], []))).toBe(true);
  });

  it("never for a brand never studied, a study under way, a study that found videos, or a brand with a video of its own", () => {
    expect(coldStart(profileView(null, [], []))).toBe(false);
    const running = studied(0, { analysisStatus: "running", analysisFinishedAt: null });
    expect(coldStart(profileView(running, [], []))).toBe(false);
    expect(coldStart(profileView(studied(4), [], []))).toBe(false);
    // The last study found nothing (a platform disconnected), but an earlier one listed a video of the brand's own.
    expect(coldStart(profileView(studied(0), [row()], []))).toBe(false);
    // A study that stopped before it looked for videos has not found that there are none.
    const early = studied(0);
    early.progress!.steps.retrieving = { state: "failed", note: "TEST stopped" };
    expect(coldStart(profileView(early, [], []))).toBe(false);
  });
});

describe("a ready-made style picked as a starting preference", () => {
  const styles = startingStyles();

  it("is every style the Video editor offers, in its order, with its own label", () => {
    expect(styles.map((s) => [s.id, s.label, s.sub])).toEqual(STYLE_TEMPLATES.map((t) => [t.id, t.label, t.sub]));
  });

  it("saves one preference for each choice the schema has a place for; music mood, what leads and the notes are named as not saved", () => {
    const explainer = styles.find((s) => s.id === "explainer")!;
    expect(explainer.saves.map((p) => [p.choice, p.add.category, p.add.value])).toEqual([
      ["Editing pace: Steady", "pacing", { pacing: { rhythm: "steady" } }],
      ["Captions: Clean lines", "captions", { captions: { highlight: { mode: "none" } } }],
      ["Animation: Lots", "animation", { animation: { motionEffects: "frequent" } }],
      ["Transitions: Smooth", "transitions", { transitions: { frequency: "moderate" } }],
      ["Look: Natural", "color", { color: { grade: "Natural colour" } }],
    ]);
    expect(explainer.saves[0].add.name).toBe("Editing pace: Steady, from the Explainer style");
    expect(explainer.notSaved).toEqual(["Music mood: Calm", "What leads: Balanced"]);
    expect(notSavedWords(explainer)).toBe("Not saved, because your preferences have no place for them: Music mood: Calm; What leads: Balanced; the style's written notes.");
    for (const s of styles) {
      expect(s.saves.length).toBeGreaterThan(0);
      // One category a save, never two saves for one category.
      expect(new Set(s.saves.map((p) => p.add.category)).size).toBe(s.saves.length);
    }
  });

  it("each save is exactly a preference the customer could add by hand: one category, valid, stated and confirmed", () => {
    for (const s of styles) for (const p of s.saves) {
      const made = preferenceInput.safeParse({ ...p.add, kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.added, confirmedAt: NOW });
      expect(made.success, `${s.id} ${p.choice}`).toBe(true);
    }
  });

  it("means what the same choice on an approved style sheet means (one translation of the editor's choices)", () => {
    for (const t of STYLE_TEMPLATES) {
      const sheet = existingStylePreferences({ video: { sheet: { direction: t.direction, notes: [], sources: [], at: NOW } } }, WS).filter((p) => p.value);
      const mine = startingStyles().find((s) => s.id === t.id)!.saves;
      expect(mine.map((p) => p.add.value)).toEqual(sheet.map((p) => p.value));
    }
  });

  it("says before saving what the editor does with each: the level a preference added by hand has at its place", () => {
    const levelled = startingStylesWithLevels();
    expect(levelled.map((s) => s.saves.map((p) => p.add))).toEqual(startingStyles().map((s) => s.saves.map((p) => p.add)));
    for (const s of levelled) for (const p of s.saves) {
      const [section, leaves] = Object.entries(p.add.value)[0];
      const own = Object.keys(leaves as object).map((leaf) => pathLevel(`${section}.${leaf}`, "stated", false, p.add.value));
      expect(Object.values(LEVEL_LABELS)).toContain(p.level!.label);
      expect(p.level!.label, `${s.id} ${p.choice}`).toBe(LEVEL_LABELS[own.map((l) => l.level).sort((a, b) => ["applied", "partly", "guidance", "saved"].indexOf(b) - ["applied", "partly", "guidance", "saved"].indexOf(a))[0]]);
    }
    // Key words highlighted or not is the one place here a rule sets; pace is guidance only.
    const simple = levelled.find((s) => s.id === "simple")!;
    expect(simple.saves.find((p) => p.choice === "Captions: Clean lines")!.level!.label).toBe(LEVEL_LABELS.partly);
    expect(simple.saves.find((p) => p.choice === "Editing pace: Steady")!.level).toEqual({ label: LEVEL_LABELS.guidance, says: SAYS.guidance });
  });

  it("hands out copies: changing what one call returned changes nothing for the next", () => {
    const first = startingStyles()[0].saves[0].add.value as { pacing: { rhythm: string } };
    first.pacing.rhythm = "fast";
    expect(startingStyles()[0].saves[0].add.value).toEqual({ pacing: { rhythm: "steady" } });
  });
});

describe("what the start says", () => {
  const style = { label: "Simple", saves: startingStyles().find((s) => s.id === "simple")!.saves };

  it("counts only what was answered as saved and gives each refusal its own sentence", () => {
    const total = style.saves.length;
    expect(startSavedWords(style, total, [], false)).toBe(`Saved ${total} preferences from the Simple style. They are under Your preferences. None is used until you confirm your editing style.`);
    expect(startSavedWords(style, total, [], true)).toBe(`Saved ${total} preferences from the Simple style. They are under Your preferences. The next new cut reads them.`);
    expect(startSavedWords(style, 1, [{ choice: "Look: Natural", error: "TEST refused." }], false)).toBe(`Saved 1 of ${total} preferences from the Simple style. It is under Your preferences. It is not used until you confirm your editing style. Look: Natural: TEST refused.`);
    expect(startSavedWords(style, 0, [{ choice: "Look: Natural", error: "TEST refused." }], false)).toBe("Nothing from the Simple style was saved. Look: Natural: TEST refused.");
  });

  it("every sentence is plain: no dash, nothing promised, and a reference is never called the brand's own", () => {
    const all = [...Object.values(COLD_START), ...startingStyles().map((s) => notSavedWords(s) ?? "")].join("\n");
    expect(all).not.toMatch(/[–—]/);
    expect(all).not.toMatch(/\b(will|guarantee|learns? your|AI|smart|magic)\b/i);
    expect(COLD_START.refLead).toMatch(/^A reference is a video you want SOCIA to learn from\./);
    expect(COLD_START.refLead).toMatch(/never counted as what this brand does/);
    expect(COLD_START.refCannot).toMatch(/not built yet/);
  });
});
