// The adapter that reads a brand's existing style (brand_detail) as Library 1
// preferences and the pattern library as Library 3 patterns, at retrieval time.

import { describe, expect, it } from "vitest";
import { studyPatterns } from "@/lib/editPatterns/seed";
import type { EditPattern } from "@/lib/editPatterns/types";
import { existingStylePreferences, patternForLibrary3 } from "./existingStyle";
import { styleSpec } from "./style";

const WS = "aaaaaaaa-1111-4000-8000-000000000001";
const AT = "2026-11-28T10:00:00.000Z";

const videoStyle = (confirmed_at: string | null) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [{ id: "1", from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 }, { id: "2", from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 24 }, { id: "3", from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 22 }, { id: "4", from: "competitor", account: "TEST other", permalink: null, thumb: null, views: null, multiple: null, seconds: 30 }],
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [] }, competitors: { seconds: 30, cutsPer10s: 4 } },
  identity: { background: "#111111", text: "#FFFFFF", accent: "#FFD400", palette: ["#111111", "#FFFFFF", "#FFD400", "not a colour"], font: "condensed", type: "Bold condensed capitals, centred", logo: { spot: "top-right", what: "TEST logo" }, characters: "", stage: "", formats: [] },
  structure: { hooks: ["TEST competitor hook"], pacing: "fast", spines: [], endings: [] },
});

describe("existing personal style as preferences", () => {
  it("an approved style sheet: kind explicit, confidence confirmed, provenance naming the field", () => {
    const prefs = existingStylePreferences({ video: { sheet: { direction: { pace: "calm", transitions: "cuts", music: "upbeat" }, notes: ["Warm light, close shots"], cutPauses: true, sources: ["TEST"], at: AT } } }, WS);
    const pace = prefs.find((p) => p.id === "brand_detail.video.sheet.direction.pace")!;
    expect(pace).toMatchObject({ kind: "explicit", confidence: "confirmed", category: "pacing", value: { pacing: { rhythm: "slow" } }, confirmedAt: AT, workspaceId: WS });
    expect(pace.source).toBe("brand_detail.video.sheet.direction.pace (approved 2026-11-28)");
    expect(prefs.find((p) => p.id === "brand_detail.video.sheet.direction.transitions")!.value).toEqual({ transitions: { preferred: ["cut"], frequency: "minimal" } });
    // Music mood has no place in the schema: carried as words with the notes, not invented as a value.
    const notes = prefs.find((p) => p.id === "brand_detail.video.sheet.notes")!;
    expect(notes).toMatchObject({ value: null, kind: "explicit", confidence: "confirmed" });
    expect(notes.text).toBe("Music mood: Upbeat; Warm light, close shots; Cut every pause");
    for (const p of prefs) if (p.value) expect(styleSpec.safeParse(p.value).success).toBe(true);
  });

  it("a video style read but not confirmed is never confirmed: observed, with a lower confidence", () => {
    const prefs = existingStylePreferences({ videoStyle: videoStyle(null) }, WS);
    expect(prefs.length).toBeGreaterThan(0);
    expect(prefs.every((p) => p.confidence !== "confirmed" && p.kind === "observed")).toBe(true);
    // Three of the account's own Reels: the observation rule's confidence, below confirmed.
    expect(new Set(prefs.map((p) => p.confidence))).toEqual(new Set(["medium"]));
    expect(prefs.find((p) => p.category === "typography")!.evidence[0].kind).toBe("inferred");
  });

  it("a confirmed video style: what the person confirmed is confirmed; what SOCIA measured stays an observation", () => {
    const prefs = existingStylePreferences({ videoStyle: videoStyle(AT) }, WS);
    const typo = prefs.find((p) => p.id === "brand_detail.videoStyle.identity.type")!;
    expect(typo).toMatchObject({ kind: "explicit", confidence: "confirmed", value: { typography: { font: { category: "sans", proportions: "condensed", match: "approximation" }, color: "#ffffff" } } });
    expect(prefs.find((p) => p.id === "brand_detail.videoStyle.identity.palette")!.value).toEqual({ color: { brandColors: ["#111111", "#ffffff", "#ffd400"] } });
    expect(prefs.find((p) => p.id === "brand_detail.videoStyle.identity.logo")!.value).toEqual({ composition: { logo: { use: true, slot: "top" } } });
    const pace = prefs.find((p) => p.id === "brand_detail.videoStyle.measured.own")!;
    expect(pace).toMatchObject({ kind: "observed", confidence: "medium", value: { pacing: { cutsPerMin: { min: 15, max: 15 }, durationSec: { min: 22, max: 22 } } } });
    expect(pace.evidence[0].kind).toBe("measured");
    // Competitors' structure is not the brand's own style.
    expect(JSON.stringify(prefs)).not.toContain("TEST competitor hook");
  });

  it("the brand's saved video style: text box and captions", () => {
    const prefs = existingStylePreferences({ video: { brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark", captions: { position: "middle", size: "l", box: true, uppercase: true, preset: "boxed", highlight: "#ffd60a" } }, width: 1080, height: 1920 } } }, WS);
    expect(prefs.find((p) => p.category === "typography")!.value).toEqual({ typography: { background: { kind: "box", color: "#000000", opacity: 0.72 }, font: { category: "display", match: "exact", supportedFontId: "anton" } } });
    expect(prefs.find((p) => p.category === "captions")!.value).toEqual({ captions: { style: "boxed", background: { kind: "box" }, case: "upper", placement: { slot: "middle" } } });
    expect(prefs.every((p) => p.kind === "explicit" && p.confidence === "confirmed")).toBe(true);
  });

  it("nothing stored, or something malformed, gives nothing", () => {
    expect(existingStylePreferences(null, WS)).toEqual([]);
    expect(existingStylePreferences({ video: { sheet: { direction: { pace: "warp" } } }, videoStyle: { version: 2 } }, WS)).toEqual([]);
  });
});

describe("patterns as Library 3", () => {
  it("keeps the observed facts apart from the explanation, which is never a measurement", () => {
    const base = studyPatterns()[0];
    const p = patternForLibrary3({ ...base, source: "scan", id: "11111111-0000-4000-8000-000000000000", workspaceId: WS, explanation: "TEST the close-up may build appetite", explanationBasis: "measured" as never, contradictions: [base.evidence[0]].filter(Boolean) } as EditPattern & { id: string });
    expect(p.facts).toContain(base.technique);
    expect(p.facts).not.toContain("TEST the close-up");
    expect(p.explanation).toBe("TEST the close-up may build appetite");
    expect(p.explanationBasis).toBe("hypothesis");
    expect(p.evidenceKind).toBe("statistical_association");
    expect(patternForLibrary3(base)).toMatchObject({ id: base.key, explanation: null, evidenceKind: "professional_principle" });
  });
});
