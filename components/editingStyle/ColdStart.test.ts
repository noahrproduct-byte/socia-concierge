// My editing style as the server first draws it, for a brand whose last study found no videos of its own, and for
// one with videos: the start without videos is drawn in the first state only, says what it saves before anything is
// saved, lists the brand's references as references, and says plainly that one cannot be added from it. The caption
// frames are a stand-in (the Remotion player is never drawn in a test).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PATTERN_CONFIDENCE } from "@/lib/editingDna/patterns";
import { profileView } from "@/lib/editingDna/profileView";
import { rangeThings } from "@/lib/editingDna/ownRange";
import { COLD_START, startingStyles } from "@/lib/editingDna/coldStart";
import { startingStylesWithLevels } from "@/lib/editingDna/coldStartLevels";
import { freshProgress, type DnaProfile, type DnaVideo } from "@/lib/editingDna/types";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
const { default: EditingStyle } = await import("./EditingStyle");

const NOW = "2026-12-07T10:00:00.000Z";
const WS = "11111111-1111-4111-8111-111111111111";
function studied(found: number): DnaProfile {
  const progress = freshProgress(NOW);
  progress.steps.retrieving = { state: "done", done: found, total: found };
  return {
    workspaceId: WS, userId: "TEST-owner", analysisStatus: found ? "completed" : "failed", progress, analysisStartedAt: NOW, analysisFinishedAt: NOW,
    analysisError: found ? null : "There are no videos to study yet.", sampling: { considered: found, chosenTotal: found }, cost: {}, confirmedAt: null, confirmedBy: null,
    legacyReadAt: null, version: 2, createdAt: NOW, updatedAt: NOW,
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

const draw = (view: ReturnType<typeof profileView>) => renderToStaticMarkup(createElement(EditingStyle, { initial: view, rules: PATTERN_CONFIDENCE, timeZone: "UTC", things: rangeThings(), starting: startingStylesWithLevels() }));
// What markup escapes, for comparing a sentence with the page.
const html = (s: string) => s.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");

describe("the start without videos on My editing style", () => {
  it("is drawn for a brand whose last study found none of its own: every sentence, the first style's saves, and the brand's references", () => {
    const page = draw(profileView(studied(0), [row({ origin: "selected_reference", platform: null, sourceRef: "upload:TEST-ref", label: "TEST a reference you picked" })], []));
    for (const s of [COLD_START.title, COLD_START.lead, COLD_START.styleTitle, COLD_START.styleLead, COLD_START.notConfirmed, COLD_START.refTitle, COLD_START.refLead, COLD_START.refCannot]) expect(page).toContain(html(s));
    const first = startingStylesWithLevels()[0];
    // Each choice with its level's label, and each level's sentence once.
    for (const p of first.saves) expect(page).toContain(`<dt>${html(p.choice)}</dt><dd>${html(p.level!.label)}</dd>`);
    for (const l of new Set(first.saves.map((p) => p.level!.says))) expect(page.split(html(l)).length - 1).toBe(1);
    expect(page).not.toContain(html(COLD_START.levelUnknown));
    for (const s of startingStyles()) expect(page).toContain(`value="${s.id}"`);
    expect(page).toContain("TEST a reference you picked. Waiting to be read");
    expect(page).not.toContain(html(COLD_START.refNone));
    // The save is a live control: not disabled while nothing is busy.
    expect(page).toMatch(new RegExp(`<button[^>]*>${COLD_START.save}<span class="s-sr">: ${first.label}</span>`));
    expect(page).not.toMatch(new RegExp(`<button[^>]*disabled[^>]*>${COLD_START.save}`));
  });

  it("says when the brand has no references", () => {
    expect(draw(profileView(studied(0), [], []))).toContain(html(COLD_START.refNone));
  });

  it("changes nothing for any other brand: the page is drawn exactly as before the start existed", async () => {
    // The snapshot was written by this test against the base commit's own EditingStyle.tsx (c18d3616, put back in
    // place for the run) and is compared, unchanged, with the page now.
    n = 100;
    const measured = (secs: number, every: number, over: Partial<DnaVideo> = {}) => {
      const cutTimes = Array.from({ length: Math.ceil(secs / every) - 1 }, (_, i) => (i + 1) * every);
      return row({ access: "audiovisual", analysisStatus: "completed", analyzedAt: NOW, fingerprint: `TESTFP${String(n + 1).padStart(58, "0")}`,
        measurements: { durationSec: secs, cutTimes, cuts: cutTimes.length, avgShotSec: secs / (cutTimes.length + 1), openingShotSec: cutTimes[0] ?? secs }, ...over });
    };
    const own = [20, 21, 19, 20, 22, 21].map((s) => measured(s, 2));
    const ref = row({ origin: "selected_reference", platform: null, sourceRef: "upload:TEST-ref-2", label: "TEST a reference" });
    const views = {
      neverStudied: profileView(null, [], []),
      studiedWithVideos: profileView(studied(8), [...own, ref], []),
      foundNoneNowButHadVideos: profileView(studied(0), own.slice(0, 2), []),
      confirmed: profileView({ ...studied(8), confirmedAt: NOW, confirmedBy: "TEST-viewer" }, own, []),
    };
    // React's generated ids follow a component's place among its siblings, and the start is one more sibling (absent
    // here), so they are renamed in the order they first appear: which control names which panel is still compared.
    const ids = (page: string) => { const seen = new Map<string, string>(); return page.replace(/_R_[0-9a-z]+_/g, (id) => { if (!seen.has(id)) seen.set(id, `id${seen.size + 1}`); return seen.get(id)!; }); };
    const out = Object.fromEntries(Object.entries(views).map(([k, v]) => [k, ids(draw(v))]));
    await expect(JSON.stringify(out, null, 2)).toMatchFileSnapshot("./__snapshots__/EditingStyle.not-cold.json");
  });

  it("is not drawn for a brand with a video of its own, for one never studied, or where a study found videos", () => {
    for (const view of [profileView(studied(0), [row()], []), profileView(null, [], []), profileView(studied(3), [], [])]) {
      const page = draw(view);
      expect(page).not.toContain(html(COLD_START.title));
      expect(page).not.toContain(COLD_START.save);
    }
  });
});
