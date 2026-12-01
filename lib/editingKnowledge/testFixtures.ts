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

export const seen = { footage: true, audio: true, transcript: true, metadata: true, thumbnail: true };
export const metadataOnly = { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false };

/** In-memory loaders. `detail` is brand A's brand_detail unless `detailWorkspace` says otherwise. */
export function deps(o: { prefs?: Preference[]; refs?: ReferenceVideo[]; patterns?: Awaited<ReturnType<RetrievalDeps["loadPatterns"]>>; detail?: unknown; detailWorkspace?: string; techniques?: Technique[] } = {}): RetrievalDeps {
  return {
    loadPreferences: async () => o.prefs ?? [],
    loadTechniques: async () => o.techniques ?? seedTechniques(),
    loadReferences: async () => o.refs ?? [],
    loadPatterns: async () => o.patterns ?? [],
    loadBrandDetail: async () => (o.detail ? { workspaceId: o.detailWorkspace ?? WS_A, detail: o.detail } : null),
    today: () => new Date("2026-11-29T12:00:00.000Z"),
  };
}
