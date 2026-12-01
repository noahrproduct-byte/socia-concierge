// Backward compatibility of the saved-style reader (test-only; nothing in the app imports it). The well-formed saved
// styles the existing tests use, each retrieved under a few requests. existingStyleReader.test.ts asserts that today's
// packages equal the ones acdc58a0 made for the same cases (existingStyleCompat.snapshot.json, captured by running
// acdc58a0's code on a scratch copy). Every record is synthetic.

import { retrieveEditingContext, type RetrieveInput } from "./retrieve";
import type { EditingContextPackage, Preference } from "./types";
import { P1, WS_A, deps, pref, seedTechniques } from "./testFixtures";

const AT = "2026-11-28T10:00:00.000Z";

/** existingStyle.test.ts's video style. */
const vsExisting = (confirmed_at: string | null) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [{ id: "1", from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 }, { id: "2", from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 24 }, { id: "3", from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 22 }, { id: "4", from: "competitor", account: "TEST other", permalink: null, thumb: null, views: null, multiple: null, seconds: 30 }],
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [] }, competitors: { seconds: 30, cutsPer10s: 4 } },
  identity: { background: "#111111", text: "#FFFFFF", accent: "#FFD400", palette: ["#111111", "#FFFFFF", "#FFD400", "not a colour"], font: "condensed", type: "Bold condensed capitals, centred", logo: { spot: "top-right", what: "TEST logo" }, characters: "", stage: "", formats: [] },
  structure: { hooks: ["TEST competitor hook"], pacing: "fast", spines: [], endings: [] },
});

/** retrieveRemoval.test.ts's video style. */
const vsRemoval = (confirmed_at: string | null) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [1, 2, 3].map((i) => ({ id: String(i), from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 + i })),
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [] }, competitors: { seconds: 30, cutsPer10s: 4 } },
  identity: { background: "#111111", text: "#FFFFFF", accent: "#FFD400", palette: ["#111111", "#FFFFFF", "#FFD400"], font: "condensed", type: "Bold condensed capitals", logo: { spot: "top-right", what: "TEST logo" }, characters: "", stage: "", formats: [] },
  structure: { hooks: [], pacing: "fast", spines: [], endings: [] },
});

/** retrieveAccounting.test.ts's video style. */
const vsAccounting = (confirmed_at: string | null, over: Record<string, unknown> = {}, identity: Record<string, unknown> = {}, own: Record<string, unknown> = {}) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [1, 2, 3].map((i) => ({ id: String(i), from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 + i })),
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [], ...own } },
  identity: { background: "", text: "#FFFFFF", accent: "", palette: ["#111111"], font: "condensed", type: "", logo: { spot: "none", what: "" }, characters: "", stage: "", formats: [], ...identity },
  ...over,
});

/** The saved styles, by name. */
export const COMPAT_DETAILS: Record<string, unknown> = {
  existingSheet: { video: { sheet: { direction: { pace: "calm", transitions: "cuts", music: "upbeat" }, notes: ["Warm light, close shots"], cutPauses: true, sources: ["TEST"], at: AT } } },
  existingRead: { videoStyle: vsExisting(null) },
  existingConfirmed: { videoStyle: vsExisting(AT) },
  existingBrand: { video: { brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark", captions: { position: "middle", size: "l", box: true, uppercase: true, preset: "boxed", highlight: "#ffd60a" } }, width: 1080, height: 1920 } } },
  retrieveBrandNone: { video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { position: "lower", size: "l", box: false, uppercase: false, preset: "classic", highlight: "#ffd60a" } }, width: 1080, height: 1920 } } },
  removalAll: {
    video: {
      sheet: { direction: { pace: "calm", captions: "clean", animation: "subtle", transitions: "cuts", look: "natural", music: "upbeat" }, notes: ["TEST warm light, close shots"], at: AT },
      brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark", captions: { position: "bottom", size: "m", box: true, uppercase: false, preset: "classic", highlight: "#ffd60a" } }, width: 1080, height: 1920 },
    },
    videoStyle: vsRemoval(AT),
  },
  removalRead: { video: { brand: { style: { font: "inter", accent: "#5b4bd6", textBox: "light", captions: { position: "bottom", size: "m", box: false, uppercase: true, preset: "classic", highlight: "#ffd60a" } }, width: 1080, height: 1920 } }, videoStyle: vsRemoval(null) },
  budgetNotes: { video: { sheet: { direction: {}, notes: [`TEST keep the warm light and the close shots of hands ${"and the steam off the cup ".repeat(4)}`], at: AT } } },
  accountingConfirmed: {
    video: {
      sheet: { direction: { pace: "calm", Pace: "fast", zzz: "qqq" }, notes: [`TEST long note ${"x".repeat(240)}`, ...Array.from({ length: 8 }, (_, i) => `TEST note ${i}`)], at: AT },
      brand: { style: { font: "anton", textBox: "dark", captions: { position: "lower", size: "s", highlight: "#ff0000", box: true, uppercase: true, preset: "classic" }, accent: "#00ff00" } },
    },
    videoStyle: vsAccounting(AT, { structure: { hooks: [] } }, { font: "comic", text: "red", palette: ["red", ...Array.from({ length: 9 }, (_, i) => `#00000${i}`)], logo: { spot: "top-left", what: "" }, background: "#123456" }, { cutsPer10s: -1, seconds: 1e7 }),
  },
  accountingRead: { videoStyle: vsAccounting(null, { structure: { hooks: [] } }, { font: "comic", text: "red", palette: ["red", ...Array.from({ length: 9 }, (_, i) => `#00000${i}`)], logo: { spot: "bottom-right", what: "" }, background: "#123456" }, { cutsPer10s: -1, seconds: 1e7 }) },
  accountingPartial: { video: { brand: { style: { font: "anton" } } } },
  accountingPlain: { videoStyle: vsAccounting(AT) },
};

/** Two stated preferences that compete with the saved styles on the same paths, with fixed ids. */
const PREFS = (): Preference[] => [
  pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "pacing", name: "TEST stated fast pace", value: { pacing: { rhythm: "fast" } } }, { id: "c0000000-0000-4000-8000-000000000001" }),
  pref(WS_A, { kind: "temporary", confidence: "confirmed", source: "TEST project instruction", isSynthetic: true, category: "typography", name: "TEST this project plain text", value: { typography: { background: { kind: "none" } } }, projectId: P1 }, { id: "c0000000-0000-4000-8000-000000000002" }),
];

/** Seed techniques that compete with the saved styles on text, captions and pace (all of them would make the snapshot megabytes). */
const TECHNIQUES = ["clean-default-text", "hard-cuts-by-default"];

/** The requests each saved style is retrieved under. */
export const COMPAT_REQUESTS: Record<string, RetrieveInput> = {
  plain: { brandId: WS_A, brief: { prompt: "TEST a video" }, maxChars: 1e9 },
  scoped: { brandId: WS_A, format: "educational", platform: "instagram", projectId: P1, brief: { prompt: "TEST a video" }, maxChars: 1e9 },
  categories: { brandId: WS_A, brief: { prompt: "TEST a video" }, styleCategories: ["typography", "captions"], maxChars: 1e9 },
  tight: { brandId: WS_A, format: "educational", projectId: P1, brief: { prompt: "TEST a video" }, maxChars: 1500 },
};

/** Every case's package, latency zeroed, through JSON (as stored in the snapshot). */
export async function compatPackages(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const [d, detail] of Object.entries(COMPAT_DETAILS)) {
    for (const [q, input] of Object.entries(COMPAT_REQUESTS)) {
      for (const withPrefs of [false, true]) {
        const pkg: EditingContextPackage = await retrieveEditingContext(input, deps({ detail, prefs: withPrefs ? PREFS() : [], techniques: seedTechniques().filter((t) => TECHNIQUES.includes(t.id)) }));
        out[`${d} | ${q}${withPrefs ? " | with preferences" : ""}`] = JSON.parse(JSON.stringify({ ...pkg, stats: { ...pkg.stats, latencyMs: 0 } }));
      }
    }
  }
  return out;
}
