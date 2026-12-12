// Shared fixtures for the retrieval tests (test-only; nothing in the app imports it): the real seed techniques, and
// synthetic TEST preferences and references built through the same zod
// schemas the store uses. Every record is synthetic and says so.

import { SEED_TECHNIQUES } from "./seed/techniques";
import { preferenceInput, referenceInput, techniqueInput, type Preference, type PreferenceInput, type ReferenceInput, type ReferenceVideo, type Technique } from "./types";
import type { RetrievalDeps } from "./retrieve";

export const WS_A = "aaaaaaaa-1111-4000-8000-000000000001";
export const WS_B = "bbbbbbbb-1111-4000-8000-000000000002";
export const P1 = "11111111-5555-4000-8000-000000000001";
export const P2 = "22222222-5555-4000-8000-000000000002";
const T0 = "2026-11-29T00:00:00.000Z";

export const seedTechniques = (): Technique[] =>
  SEED_TECHNIQUES.map((s) => ({ ...techniqueInput.parse(s.technique), version: 1, createdAt: T0, updatedAt: T0 }));

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

export function pref(workspaceId: string, input: PreferenceInput, over: Partial<Preference> = {}): Preference {
  return { ...preferenceInput.parse(input), id: uuid(), userId: "u", workspaceId, status: "active", version: 1, createdAt: T0, updatedAt: T0, ...over };
}

export function ref(workspaceId: string, input: ReferenceInput, over: Partial<ReferenceVideo> = {}): ReferenceVideo {
  return { ...referenceInput.parse(input), id: uuid(), userId: "u", workspaceId, discoveredAt: T0, version: 1, createdAt: T0, updatedAt: T0, ...over };
}

export const stated = { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true } as const;

/**
 * TEST Brand A and TEST Brand B: deliberately different, supported editing preferences that the clean default for a new
 * cut (lib/studioClips/style.ts DEFAULT_STYLE: Montserrat, no text box with a soft shadow, Classic captions just under
 * the middle without a box, highlight #ffd60a, the model's key words) cannot satisfy for either brand. Every style value
 * a cut is personalised with (lib/editingKnowledge/personalize.ts) differs from that default and between the brands,
 * and goes through a capability marked full (font_video_wide, text_background_video_wide, caption_style,
 * caption_placement) or the supported part of caption_word_highlight (key words in the highlight colour). Pacing,
 * transitions and animation are knowledge the model reads, never set by rule.
 *   A: Playfair Display on a light box; Subtitle captions at the top, on a box; no key words highlighted.
 *   B: Anton on a dark box; Highlight captions in the middle; key words highlighted in #ff3366.
 */
export const brandAPrefs = (): Preference[] => [
  pref(WS_A, { ...stated, category: "typography", name: "TEST Brand A serif lines on a light box", value: { typography: { background: { kind: "box", color: "#ffffff", opacity: 0.92 }, font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } } }),
  pref(WS_A, { ...stated, category: "captions", name: "TEST Brand A calm boxed captions at the top", value: { captions: { style: "subtitle", placement: { slot: "top" }, background: { kind: "box" }, highlight: { mode: "none" } } } }),
  pref(WS_A, { ...stated, category: "transitions", name: "TEST Brand A minimal transitions", value: { transitions: { preferred: ["cut"], frequency: "minimal" } } }),
  pref(WS_A, { ...stated, category: "pacing", name: "TEST Brand A cinematic pacing", value: { pacing: { rhythm: "slow", avgShotSec: { min: 2.5, max: 4 } } } }),
];
export const brandBPrefs = (): Preference[] => [
  pref(WS_B, { ...stated, category: "typography", name: "TEST Brand B bold typography", value: { typography: { background: { kind: "box", color: "#000000", opacity: 0.72 }, font: { category: "display", weight: 900, match: "exact", supportedFontId: "anton" } } } }),
  pref(WS_B, { ...stated, category: "captions", name: "TEST Brand B selective word highlighting", value: { captions: { style: "highlight", placement: { slot: "middle" }, highlight: { mode: "selective", color: "#ff3366" } } } }),
  pref(WS_B, { ...stated, category: "pacing", name: "TEST Brand B energetic pacing", value: { pacing: { rhythm: "fast", avgShotSec: { min: 0.8, max: 1.6 } } } }),
  pref(WS_B, { ...stated, category: "animation", name: "TEST Brand B frequent visual changes", value: { animation: { motionEffects: "frequent", zoom: "frequent" } } }),
];

export const seen = { footage: true, audio: true, transcript: true, metadata: true, thumbnail: true };
export const metadataOnly = { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false };

/** In-memory loaders. `detail` is brand A's brand_detail unless `detailWorkspace` says otherwise. */
export function deps(o: { prefs?: Preference[]; refs?: ReferenceVideo[]; patterns?: Awaited<ReturnType<RetrievalDeps["loadPatterns"]>>; detail?: unknown; detailWorkspace?: string; techniques?: Technique[]; stagedReleased?: boolean } = {}): RetrievalDeps {
  return {
    loadPreferences: async () => o.prefs ?? [],
    loadTechniques: async () => o.techniques ?? seedTechniques(),
    loadReferences: async () => o.refs ?? [],
    loadPatterns: async () => o.patterns ?? [],
    loadBrandDetail: async () => (o.detail ? { workspaceId: o.detailWorkspace ?? WS_A, detail: o.detail } : null),
    today: () => new Date("2026-11-29T12:00:00.000Z"),
    // Absent: the server's setting, as in the product (lib/editingKnowledge/stagedFlag.ts).
    ...(o.stagedReleased !== undefined ? { stagedReleased: o.stagedReleased } : {}),
  };
}

/**
 * A stand-in for the service-role client, for the account list check only (flag.ts editingKnowledgeFor): `brands` maps
 * a workspace id to its owner, `listed` is public.editing_knowledge_accounts. `reads` records every table read.
 */
export function rolloutClient(o: { listed: string[]; brands: Record<string, string>; fail?: "workspaces" | "editing_knowledge_accounts" }) {
  const reads: string[] = [];
  return {
    reads,
    from(table: string) {
      reads.push(table);
      const eqs: Record<string, unknown> = {};
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => { eqs[c] = v; return q; },
        maybeSingle: async () => {
          if (o.fail === table) return { data: null, error: { message: `TEST ${table} unreadable` } };
          if (table === "workspaces") { const owner = o.brands[eqs.id as string]; return { data: owner ? { owner_id: owner } : null, error: null }; }
          if (table === "editing_knowledge_accounts") return { data: o.listed.includes(eqs.user_id as string) ? { user_id: eqs.user_id } : null, error: null };
          throw new Error(`rolloutClient: no table ${table}`);
        },
      };
      return q;
    },
  };
}

/** The owner the cut tests use ("u-test") with both TEST brands, on the list. */
export const listedTestOwner = () => rolloutClient({ listed: ["u-test"], brands: { [WS_A]: "u-test", [WS_B]: "u-test" } });
