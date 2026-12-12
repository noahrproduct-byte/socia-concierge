// One asset-lookup service for the editor's graphics, animation and sound code (Noah, 2026-12-12). Order: the
// customer's own library first, then SOCIA's own material, then a source that needs the network. A result always
// carries its provenance and rights; one with no match above MIN_MATCH is "not found", and the caller says so
// instead of swapping in something else. Ranking is by rule: no model is called, so nothing here is billed and
// nothing needs an entry in the AI task registry. Remote answers are cached per query, so a query is fetched once.
//
// Sources that are NOT here because no key, licence or approval exists in the project: licensed stock photo/video,
// maps, product photography search, screenshots of other sites. They are listed in docs/log.md for Noah. A source is
// added by implementing AssetSource (types.ts) and putting it in `sources`: nothing else changes.
import { SFX, matchSfx } from "../studioClips/sfxLibrary";
import { SCENE_ICONS, iconFor, isSceneIcon } from "../studioClips/sceneIcons";
import { bareDomain } from "../studioClips/brandLogo";
import { flagFor } from "./flags";
import type { Asset, AssetKind, AssetProvenance, AssetQuery, AssetSource } from "./types";

// One import path for callers: the types live in types.ts, re-exported here.
export type { Asset, AssetKind, AssetProvenance, AssetQuery, AssetRights, AssetSource } from "./types";

export const MIN_MATCH = 0.5;

const SOCIA_MADE: Omit<AssetProvenance, "source" | "origin"> = {
  licence: "Made by SOCIA for its customers' videos. Any customer video may use it.", rights: "free", attribution: null, termsUrl: null, needsConfirmation: false,
};

export const sfxSource: AssetSource = {
  id: "socia-sfx", kinds: ["sfx"], remote: false,
  find: ({ text }) => {
    const s = matchSfx(text);
    if (!s) return null;
    return { kind: "sfx", id: s.id, label: s.label, match: s.id === text.trim().toLowerCase() || s.label.toLowerCase() === text.trim().toLowerCase() ? 1 : 0.8, ref: { path: s.file },
      provenance: { ...SOCIA_MADE, source: "socia-sfx", origin: "SOCIA's sound-effect library, made from tones and filtered noise" } };
  },
};

export const iconSource: AssetSource = {
  id: "socia-icons", kinds: ["icon"], remote: false,
  find: ({ text }) => {
    const t = text.trim().toLowerCase();
    const id = isSceneIcon(t) ? t : iconFor(text);
    if (!id) return null;
    return { kind: "icon", id, label: SCENE_ICONS[id].label, match: id === t ? 1 : 0.7, ref: { icon: id },
      provenance: { ...SOCIA_MADE, source: "socia-icons", origin: "SOCIA's drawn line icons" } };
  },
};

export const flagSource: AssetSource = {
  id: "unicode-flags", kinds: ["flag"], remote: false,
  find: ({ text }) => {
    const f = flagFor(text);
    if (!f) return null;
    return { kind: "flag", id: f.code, label: f.name, match: 1, ref: { emoji: f.emoji },
      provenance: { source: "unicode-flags", origin: "The Unicode flag for the country's ISO 3166-1 code, drawn by the viewer's font", licence: "A standard, nothing to license: no image is copied.",
        rights: "free", attribution: null, termsUrl: "https://www.iso.org/iso-3166-country-codes.html", needsConfirmation: false } };
  },
};

/** A company's mark by its website's domain (the site's own icon). Naming a company is allowed; using its mark as
 *  the customer's own is not, so a person confirms it before a public post. The image itself is fetched by the
 *  existing brandLogo route when the scene is made, not here. */
export const logoSource: AssetSource = {
  id: "site-icon", kinds: ["logo"], remote: false,
  find: ({ text }) => {
    const d = bareDomain(text);
    if (!d) return null;
    return { kind: "logo", id: d, label: d, match: 1, ref: { domain: d },
      provenance: { source: "site-icon", origin: `The icon ${d} publishes for itself`, licence: "A company's mark: for naming that company only, not as the customer's own.",
        rights: "reference", attribution: null, termsUrl: null, needsConfirmation: true } };
  },
};

/** The customer's own footage and uploads, searched by the words the customer or SOCIA gave each file. `load` is
 *  given by the server (a query on the workspace's own clips), so isolation stays where the data is read. */
export function customerLibrarySource(load: (words: string[]) => Promise<{ id: string; label: string; tags: string[] }[]>): AssetSource {
  return {
    id: "customer-library", kinds: ["customer-media"], remote: true,
    find: async ({ text }) => {
      const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
      if (!words.length) return null;
      const rows = await load(words);
      let best: { r: (typeof rows)[number]; score: number } | null = null;
      for (const r of rows) {
        const hay = new Set([...r.tags, ...r.label.toLowerCase().split(/[^a-z0-9]+/)].map((x) => x.toLowerCase()));
        const score = words.filter((w) => hay.has(w)).length / words.length;
        if (!best || score > best.score) best = { r, score };
      }
      if (!best) return null;
      return { kind: "customer-media", id: best.r.id, label: best.r.label, match: best.score, ref: { clipId: best.r.id },
        provenance: { source: "customer-library", origin: "The customer's own library", licence: "Uploaded by the customer.", rights: "customer-owned", attribution: null, termsUrl: null, needsConfirmation: false } };
    },
  };
}

export const DEFAULT_SOURCES: AssetSource[] = [sfxSource, iconSource, flagSource, logoSource];

const remoteCache = new Map<string, Asset | null>();
export const clearAssetCache = () => remoteCache.clear();

/**
 * The best asset for a query, or null. `sources` come in priority order (the customer's library first); the first
 * source that answers at or above MIN_MATCH wins. A source that throws is skipped: one failing source never fails
 * the render. Remote answers (including "nothing") are cached per workspace and query.
 */
export async function lookupAsset(q: AssetQuery, opts: { sources?: AssetSource[]; cacheKey?: string } = {}): Promise<Asset | null> {
  const text = q.text.trim().slice(0, 120);
  if (!text) return null;
  for (const src of opts.sources ?? DEFAULT_SOURCES) {
    if (!src.kinds.includes(q.kind)) continue;
    const key = `${opts.cacheKey ?? ""}|${src.id}|${q.kind}|${text.toLowerCase()}`;
    let hit: Asset | null;
    try {
      if (src.remote && remoteCache.has(key)) hit = remoteCache.get(key)!;
      else {
        hit = await src.find({ kind: q.kind, text });
        if (src.remote) remoteCache.set(key, hit);
      }
    } catch {
      continue;
    }
    if (hit && hit.match >= MIN_MATCH && hit.provenance && hit.provenance.licence) return hit;
  }
  return null;
}

/** What is available, in one line per kind, for the editor chat when a request finds nothing. */
export const assetKindsAvailable = (sources: AssetSource[] = DEFAULT_SOURCES): AssetKind[] => [...new Set(sources.flatMap((s) => s.kinds))];
export const SFX_COUNT = SFX.length;
