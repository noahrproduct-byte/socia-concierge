// The asset-lookup service's shapes (lib/assets/lookup.ts). Every asset carries where it came from and what the
// customer may do with it; a result without that record is never returned. Pure, client-safe.

export type AssetKind = "sfx" | "icon" | "flag" | "logo" | "customer-media";

/** What the rights allow. `free`: SOCIA's own or public-domain/standard material, any customer video may use it.
 *  `customer-owned`: the customer's own upload. `reference`: a company's mark, for naming that company only. */
export type AssetRights = "free" | "customer-owned" | "reference";

export type AssetProvenance = {
  /** Machine id of the source: "socia-sfx", "socia-icons", "unicode-flags", "site-icon", "customer-library". */
  source: string;
  /** Who made it or where it is kept, in words a person can read. */
  origin: string;
  /** The licence or terms in one line, as the source states them. */
  licence: string;
  rights: AssetRights;
  /** Attribution the licence asks for; null when it asks for none. */
  attribution: string | null;
  /** Where the terms can be checked. */
  termsUrl: string | null;
  /** Rights a person must confirm before a public post (a company's mark). */
  needsConfirmation: boolean;
};

export type AssetQuery = { kind: AssetKind; text: string };

export type Asset = {
  kind: AssetKind;
  /** Stable id inside its source: "whoosh", "money", "FR", "notion.so", a clip id. */
  id: string;
  label: string;
  /** How well the query matched: 1 is the name itself, lower is a rule on its words. Never a quality claim. */
  match: number;
  /** What a renderer needs: a public path, an icon id, an emoji, a domain or a clip id. */
  ref: { path?: string; icon?: string; emoji?: string; domain?: string; clipId?: string };
  provenance: AssetProvenance;
};

/** A source answers one kind of query from one place. Deterministic: no model is called to rank. */
export type AssetSource = {
  id: string;
  kinds: readonly AssetKind[];
  /** True when the answer comes over the network (those are cached per query so one query is never fetched twice). */
  remote: boolean;
  find: (q: AssetQuery) => Promise<Asset | null> | Asset | null;
};
