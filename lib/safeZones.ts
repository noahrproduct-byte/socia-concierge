// The text safe zones, one table (owner decision 2026-12-08: platform-aware zones, organic apart from ads).
// Pure: no DOM. A zone is four insets at the 1080x1920 reference; they scale with the frame (lib/textPresets.ts).
//
// Only verified figures are used (docs/video-editing/professional/research/research-D2.md, entry
// `safe-zone-by-platform-ui` in lib/editingKnowledge/seed/research/d2.ts):
//   - Meta, Reels ADS: keep the bottom 35% free (S5, Meta for Developers, "Reels ads", no date on the page).
//     No official top or side figure exists on the pages read, so the editor's top and sides stay.
//   - TikTok ads: the safe area depends on the ad's size, caption length and extra formats; templates only, no
//     figure (S9, TikTok for Business Help, updated June 2026). Nothing to apply: the editor's zone stands.
//   - YouTube Shorts ads: buttons named, no dimensions (S12, Google Ads Help). The editor's zone stands.
//   - ORGANIC posts, any platform: no official figure was found. The editor's own zone stands (insets 250, 480,
//     60, 140). Its comment calling it "clear on Reels and TikTok" has no research behind it; it is SOCIA's choice.

/** The reference frame the insets are written for (the same as lib/textPresets.ts REF_FRAME). */
const REF = { width: 1080, height: 1920 } as const;

export type Insets = { top: number; bottom: number; left: number; right: number };

export const SAFE_ZONE_IDS = ["editor", "meta_ad"] as const;
export type SafeZoneId = (typeof SAFE_ZONE_IDS)[number];
export const isSafeZoneId = (v: unknown): v is SafeZoneId => typeof v === "string" && (SAFE_ZONE_IDS as readonly string[]).includes(v);

/** The editor's own zone, as it has always been. Every cut made before this table, and every organic cut, uses it. */
export const EDITOR_INSETS: Insets = { top: 250, bottom: 480, left: 60, right: 140 };

export type ZoneRow = { id: SafeZoneId; label: string; insets: Insets; official: boolean; source: string; date: string };

export const ZONES: Record<SafeZoneId, ZoneRow> = {
  editor: {
    id: "editor",
    label: "Safe zone",
    insets: EDITOR_INSETS,
    official: false,
    source: "SOCIA's own zone (lib/textPresets.ts). No platform publishes an organic figure; used for every organic post and for TikTok and YouTube ads, which publish no single figure.",
    date: "2026-12-08",
  },
  meta_ad: {
    id: "meta_ad",
    label: "Safe zone for Meta ads",
    // 35% of 1920 = 672. Top and sides: Meta gives no official figure, so the editor's stay.
    insets: { ...EDITOR_INSETS, bottom: Math.round(REF.height * 0.35) },
    official: true,
    source: "Meta for Developers, Reels ads: keep the bottom 35% free (ads guidance; no top or side figure)",
    date: "read 2026-12 (page undated)",
  },
};

export type Destination = { platform: "instagram" | "facebook" | "tiktok" | "youtube"; ad?: boolean };

/** The zone for a destination. Organic, or no destination known, is the editor's zone; only Meta ads have an official figure. */
export function zoneIdFor(d: Destination | null | undefined): SafeZoneId {
  if (!d?.ad) return "editor";
  return d.platform === "instagram" || d.platform === "facebook" ? "meta_ad" : "editor";
}

/** The zone a cut uses: the one stamped on it when it was made, else the editor's (every cut made before this). */
export const zoneIdOf = (edl: { safeZone?: unknown } | null | undefined): SafeZoneId => (isSafeZoneId(edl?.safeZone) ? edl!.safeZone : "editor");

/**
 * A NEW cut stamped with its destination's zone. Never moves what exists: a cut that already has a zone keeps it,
 * and a cut with a line the person placed by hand (a slot) is returned as it is. The editor's zone is never
 * stamped (absent means the editor's), so a cut with nothing special saves exactly as before.
 */
export function withDestinationZone<T extends { safeZone?: SafeZoneId; text: { slot?: unknown }[] }>(edl: T, d: Destination | null | undefined): T {
  if (edl.safeZone) return edl;
  const id = zoneIdFor(d);
  if (id === "editor") return edl;
  if (edl.text.some((t) => t.slot != null)) return edl;
  return { ...edl, safeZone: id };
}
