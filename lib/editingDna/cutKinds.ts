// The kinds of video a person may say a cut is (Phase 3, Personal Editing DNA, slice "kinds", step 3). Server only:
// it reads the brand's preferences and video rows, and the setting.
//
// The chooser ("Kind of video" in Make a video your way, components/studio/BriefPanel.tsx) offers a kind only where
// saying it changes what the cut reads: one of the brand's own kinds of video (./kinds.ts kindsOf: a kind a video row
// names now, under the name it is shown by) that has at least one preference a cut that names it would read
// (lib/editingKnowledge/retrieve.ts, inventory D66):
//   - active, scoped to exactly that kind (lib/editingKnowledge/kindScope.ts scopedKind: one well-formed entry);
//   - not set aside in My editing style (the same rule a cut uses: cut.ts holdingBack, a mark with a replacement
//     holds only while that replacement is in use);
//   - not one project's (a cut in another project would not read it) and not one platform's (no cut names a
//     platform);
//   - not one that holds only what a look saw (retrieval takes that out before a cut's knowledge is put together,
//     and a kind's answer about the captions as seen is never carried: conflicts.ts carries).
// A kind no video has now is not offered, though its preferences are kept.
//
// Nothing is offered, and nothing is read, unless all of these hold: the setting EDITING_DNA_KINDS is on
// (lib/editingKnowledge/kindsFlag.ts kindsOn, read at the moment of use); the brand's confirmed editing profile
// governs its cuts (./cutAuthority.ts personalStyleFor, decided by the caller once for the request: under the
// existing behaviour the preferences made in My editing style are held back from every cut, so a kind would change
// nothing); the person may manage the brand (owner or Admin, as on My editing style, where a Member is refused).
// A read that fails or is slow offers nothing, and the cut is made as if no kind was said.
//
// A kind is never read from words: the request's `kind` is matched, after kindKey, against what is offered at that
// moment (chosenKind). Anything else is dropped without a word, so a request cannot learn a brand's kinds from an
// error.

import { can, type Ctx } from "@/lib/context";
import { withoutSeen } from "@/lib/editingKnowledge/conflicts";
import { CUT_RETRIEVAL_TIMEOUT_MS } from "@/lib/editingKnowledge/cut";
import { dnaFormat, type DnaFormat } from "@/lib/editingKnowledge/cutInputs";
import { isKindKey, kindKey, scopedKind } from "@/lib/editingKnowledge/kindScope";
import { kindsOn } from "@/lib/editingKnowledge/kindsFlag";
import { listPreferences } from "@/lib/editingKnowledge/store";
import type { Preference } from "@/lib/editingKnowledge/types";
import { createServiceClient } from "@/lib/supabase/service";
import type { StyleAuthority } from "./authority";
import { kindsOf } from "./kinds";
import { listKindRows } from "./store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** One kind a person may choose: its key (what a cut is told) and the name it is shown by. */
export type CutKind = { key: string; name: string };

/** The longest `kind` a request may send, in UTF-16 units, before anything is done with it (a key is at most 160 code points). */
export const KIND_SENT_MAX = 400;

type KindRows = Parameters<typeof kindsOf>[0];

/**
 * The kinds offered, from the brand's rows. Pure; the same in any row order; sorted by shown name, then key.
 * `preferences`: the brand's active preferences; `setAside`: the marks the cut's authority read (StyleAuthority.setAside).
 */
export function chooserKinds(preferences: readonly Preference[], setAside: StyleAuthority["setAside"], videos: KindRows): CutKind[] {
  const inUse = new Set(preferences.map((p) => p.id));
  const aside = new Set((setAside ?? []).filter((m) => m.replacedBy == null || inUse.has(m.replacedBy)).map((m) => m.preferenceId));
  const keys = new Set<string>();
  for (const p of preferences) {
    if (p.status !== "active" || aside.has(p.id) || p.kind === "temporary" || p.projectId != null || p.platforms.length) continue;
    const key = scopedKind(p.formats);
    if (!key) continue;
    const rest = withoutSeen(p.value);
    if (rest.seen > 0 && rest.style === null) continue;
    keys.add(key);
  }
  if (!keys.size) return [];
  const shown = kindsOf(videos).shown;
  return Array.from(keys)
    .filter((k) => shown.has(k) && isKindKey(k))
    .map((k) => ({ key: k, name: shown.get(k)! }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * The kinds offered for one brand, read now. Empty, with nothing read, unless the setting is on and the confirmed
 * profile governs. `svc`: the server's own access; `timeoutMs`: as long as a cut waits for its knowledge.
 */
export async function cutKinds(svc: Supa | null, brand: { ownerId: string; wsId: string | null | undefined }, personal: Pick<StyleAuthority, "governs" | "setAside">, opts: { timeoutMs?: number } = {}): Promise<CutKind[]> {
  if (!kindsOn() || personal.governs !== "dna" || !svc || !brand.wsId || !brand.ownerId) return [];
  const store = { client: svc, ownerId: brand.ownerId, workspace: { id: brand.wsId } };
  const read = async (): Promise<CutKind[]> => {
    try {
      const prefs = await listPreferences(store);
      if (!prefs.ok) return [];
      // The video rows are read only where a preference for some kind is there to offer.
      if (!prefs.data.some((p) => scopedKind(p.formats))) return [];
      // Only the columns the kinds are worked out from (./store.ts listKindRows): this runs each time the panel loads.
      const videos = await listKindRows(store);
      return videos.ok ? chooserKinds(prefs.data, personal.setAside, videos.data) : [];
    } catch {
      return [];
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<CutKind[]>((resolve) => { timer = setTimeout(() => resolve([]), opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS); });
  try { return await Promise.race([read(), late]); } finally { clearTimeout(timer); }
}

/**
 * The kinds offered to the person making this request: none for a Member (My editing style is the owner's and the
 * Admins'), else cutKinds for the brand the server resolved. Nothing is read for a Member or with the setting off.
 */
export async function kindsForRequest(ctx: Pick<Ctx, "role" | "ownerId" | "workspace">, personal: Pick<StyleAuthority, "governs" | "setAside">, opts: { timeoutMs?: number } = {}): Promise<CutKind[]> {
  if (!kindsOn() || personal.governs !== "dna" || !can(ctx, "manage_workspace")) return [];
  return cutKinds(createServiceClient(), { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null }, personal, opts);
}

/**
 * The key of the kind a request names, where it is one of `offered`; else null. Never trusted beyond that: a string
 * of at most KIND_SENT_MAX units, normalised with kindKey (so a name in other capitals or spacing, or the key itself,
 * is the same kind), a well-formed key, and one of the kinds offered at this moment. Pure.
 */
export function chosenKind(sent: unknown, offered: readonly CutKind[]): string | null {
  if (typeof sent !== "string" || !sent || sent.length > KIND_SENT_MAX) return null;
  const key = kindKey(sent);
  if (!isKindKey(key)) return null;
  return offered.find((k) => k.key === key)?.key ?? null;
}

/**
 * The content format the brand's own studied videos give a cut with no kind chosen (cutInputs.ts dnaFormat), read now
 * under the same gates as cutKinds (the kinds setting, the confirmed profile governing, a brand). Null where any gate
 * fails, nothing qualifies, or the read fails or is slow. `speech`: whether the cut's footage has speech (null unknown).
 * Called only by a cut the decision step makes.
 */
export async function dnaFormatFor(svc: () => Supa | null, brand: { ownerId: string; wsId: string | null | undefined }, personal: Pick<StyleAuthority, "governs" | "setAside">, speech: boolean | null, opts: { timeoutMs?: number } = {}): Promise<DnaFormat | null> {
  if (!kindsOn() || personal.governs !== "dna" || !brand.wsId || !brand.ownerId) return null;
  const client = svc();
  if (!client) return null;
  const store = { client, ownerId: brand.ownerId, workspace: { id: brand.wsId } };
  const read = async (): Promise<DnaFormat | null> => {
    try {
      const [prefs, videos] = await Promise.all([listPreferences(store), listKindRows(store)]);
      if (!videos.ok) return null;
      const counts = new Map<string, number>();
      for (const k of kindsOf(videos.data).of.values()) counts.set(k.key, (counts.get(k.key) ?? 0) + 1);
      const confirmed = prefs.ok ? chooserKinds(prefs.data, personal.setAside, videos.data).map((k) => k.key) : [];
      return dnaFormat({ counts, confirmed, speech });
    } catch {
      return null;
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS); });
  try { return await Promise.race([read(), late]); } finally { clearTimeout(timer); }
}
