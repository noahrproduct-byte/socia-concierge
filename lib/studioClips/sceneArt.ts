// The drawings a picture scene carries (lib/studioClips/scenes.ts, kind
// "picture"): what is being talked about, drawn on screen. Two kinds:
//   map   a country's outline (lib/studioClips/countryMap.ts looks it up on
//         the server and the outline travels with the scene);
//   page  a real web page, photographed, in a browser window;
//   logo  a company's or product's own mark, when it is named;
//   draw  a flat drawing of a thing (a warehouse, a truck, a phone) made of a
//         few shapes on a 100 by 100 grid, written by the model that reads
//         the words (lib/studioClips/visualsModel.ts).
// Everything here is bounded and checked: a shape is only ever a path of
// numbers and path letters in one of five tones, so nothing a model or a
// stored cut sends can carry markup. Pure.

import { flagFor } from "../assets/flags";
import type { Asset } from "../assets/types";

export const ART_TONES = ["accent", "light", "mid", "dark", "none"] as const;
export type ArtTone = (typeof ART_TONES)[number];
export type ArtShape = { d: string; fill: ArtTone; stroke: ArtTone; w?: number };
export const ART_MOVES = ["drive", "spin", "bounce", "float", "pulse", "fill"] as const;
export type ArtMove = (typeof ART_MOVES)[number];
/** Where a drawing came from and what may be done with it (lib/assets/lookup.ts provenance, kept on the layer).
 *  `needsConfirmation`: a company's mark, shown to the person and used only once they say so (`confirmed`). */
export type ArtProv = { source: string; licence: string; rights: "free" | "customer-owned" | "reference"; needsConfirmation: boolean; confirmed?: true };
export type SceneArt =
  | { kind: "map"; name: string; d: string; /** a point inside the country, where the pin lands */ c: [number, number]; prov?: ArtProv }
  /** a country's standard flag (its ISO code, drawn by the font: lib/assets/flags.ts), found by the asset lookup */
  | { kind: "flag"; name: string; code: string; emoji: string; prov?: ArtProv }
  | { kind: "draw"; name: string; shapes: ArtShape[]; /** how the thing behaves once it is drawn, so it acts out what is said */ move?: ArtMove }
  /** a company's or product's own mark (lib/studioClips/brandLogo.ts fetches it on the server), kept as a small image */
  | { kind: "logo"; name: string; src: string; prov?: ArtProv }
  /** a real web page, photographed (lib/studioClips/pageCapture.ts), shown in a browser window; name is its host */
  | { kind: "page"; name: string; src: string };

export const ART_MAX = 3;
export const ART_SHAPES_MAX = 16;
export const ART_PATH_MAX = 900;
export const MAP_PATH_MAX = 4200;
/** The longest a logo's data URL may be (about 60 KB of image). */
export const LOGO_ART_MAX_CHARS = 82_000;
/** The longest a page capture's data URL may be (about 130 KB of image). At most one a scene. */
export const PAGE_ART_MAX_CHARS = 180_000;
const LOGO_ART = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9\s,.\-]+$/;
const tone = (v: unknown, fallback: ArtTone): ArtTone => (ART_TONES as readonly unknown[]).includes(v) ? (v as ArtTone) : fallback;
const name = (v: unknown) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N} '.-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40) : "");
const okPath = (v: unknown, max: number): v is string => typeof v === "string" && v.length >= 5 && v.length <= max && PATH.test(v) && /^[Mm]/.test(v.trim());
const RIGHTS = ["free", "customer-owned", "reference"] as const;
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");
/** A provenance record from anywhere, bounded; null without a source and licence (then the drawing has none). */
export function cleanProv(v: unknown): ArtProv | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return null;
  const source = line(o.source, 40), licence = line(o.licence, 200);
  const rights = RIGHTS.find((r) => r === o.rights);
  if (!source || !licence || !rights) return null;
  return { source, licence, rights, needsConfirmation: o.needsConfirmation === true, ...(o.confirmed === true ? { confirmed: true as const } : {}) };
}
const withProv = (v: unknown) => { const p = cleanProv(v); return p ? { prov: p } : {}; };
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 10) / 10)) : fallback);

/** The drawings of a picture scene from anywhere (a model, stored JSON), bounded; empty when none is usable. */
export function sanitizeArt(v: unknown): SceneArt[] {
  if (!Array.isArray(v)) return [];
  const out: SceneArt[] = [];
  for (const raw of v.slice(0, 8)) {
    if (!raw || typeof raw !== "object" || out.length >= ART_MAX) continue;
    const o = raw as Record<string, unknown>;
    if (o.kind === "map") {
      const c = Array.isArray(o.c) ? o.c : [];
      if (okPath(o.d, MAP_PATH_MAX)) out.push({ kind: "map", name: name(o.name), d: o.d, c: [num(c[0], 0, 100, 50), num(c[1], 0, 100, 50)], ...withProv(o.prov) });
    } else if (o.kind === "flag") {
      // The emoji is made again from the code, so a stored cut can only ever carry a real flag.
      const f = typeof o.code === "string" ? flagFor(o.code) : null;
      if (f) out.push({ kind: "flag", name: name(o.name) || f.name, code: f.code, emoji: f.emoji, ...withProv(o.prov) });
    } else if (o.kind === "logo") {
      if (typeof o.src === "string" && o.src.length <= LOGO_ART_MAX_CHARS && LOGO_ART.test(o.src)) out.push({ kind: "logo", name: name(o.name), src: o.src, ...withProv(o.prov) });
    } else if (o.kind === "page") {
      if (typeof o.src === "string" && o.src.length <= PAGE_ART_MAX_CHARS && LOGO_ART.test(o.src) && !out.some((x) => x.kind === "page")) out.push({ kind: "page", name: typeof o.name === "string" ? o.name.replace(/[^a-z0-9.-]/gi, "").slice(0, 60) : "", src: o.src });
    } else if (o.kind === "draw") {
      const shapes: ArtShape[] = [];
      for (const s of Array.isArray(o.shapes) ? o.shapes.slice(0, 40) : []) {
        const r = s as Record<string, unknown> | null;
        if (!r || !okPath(r.d, ART_PATH_MAX) || shapes.length >= ART_SHAPES_MAX) continue;
        const fill = tone(r.fill, "none"), stroke = tone(r.stroke, fill === "none" ? "light" : "none");
        if (fill === "none" && stroke === "none") continue;
        shapes.push({ d: r.d, fill, stroke, ...(stroke !== "none" ? { w: num(r.w, 1, 8, 3) } : {}) });
      }
      const move = ART_MOVES.find((m) => m === o.move);
      if (shapes.length) out.push({ kind: "draw", name: name(o.name), shapes, ...(move ? { move } : {}) });
    }
  }
  return out;
}

/** A lookup result as the record a drawing keeps. Pure. */
export const provOf = (a: Asset): ArtProv => ({ source: a.provenance.source, licence: a.provenance.licence, rights: a.provenance.rights, needsConfirmation: a.provenance.needsConfirmation });

/** A company's mark the person hasn't said yes to yet: one with a record asking for it, or an older one with no record. */
const unconfirmed = (a: SceneArt) => a.kind === "logo" && (!a.prov || (a.prov.needsConfirmation && !a.prov.confirmed));

/** The marks in a cut's pictures still waiting for the person's yes, by name. A video is not made while any wait. Pure. */
export function artNeedingConfirmation(scenes: { art?: SceneArt[] }[] | undefined): string[] {
  return [...new Set((scenes ?? []).flatMap((s) => (s.art ?? []).filter(unconfirmed).map((a) => a.name || "an unnamed company")))];
}

/** The cut's scenes with every waiting mark either confirmed (`use`) or taken out (a picture left empty goes). Pure. */
export function settleMarks<T extends { art?: SceneArt[] }>(scenes: T[], use: boolean): T[] {
  return scenes.flatMap((s) => {
    if (!s.art?.some(unconfirmed)) return [s];
    const art = use
      ? s.art.map((a) => (unconfirmed(a) && a.kind === "logo" ? { ...a, prov: { ...(a.prov ?? { source: "site-icon", licence: "A company's mark: for naming that company only, not as the customer's own.", rights: "reference" as const, needsConfirmation: true }), confirmed: true as const } } : a))
      : s.art.filter((a) => !unconfirmed(a));
    return art.length ? [{ ...s, art }] : [];
  });
}

/** Whether a cut's pictures hold any flag. Pure. */
export const hasFlags = (scenes: { art?: SceneArt[] }[] | undefined) => (scenes ?? []).some((s) => (s.art ?? []).some((a) => a.kind === "flag"));
/** The scenes without their flags (a picture left empty goes): for a browser whose font can't draw them. Pure. */
export function withoutFlags<T extends { art?: SceneArt[] }>(scenes: T[]): T[] {
  return scenes.flatMap((s) => {
    if (!s.art?.some((a) => a.kind === "flag")) return [s];
    const art = s.art.filter((a) => a.kind !== "flag");
    return art.length ? [{ ...s, art }] : [];
  });
}
