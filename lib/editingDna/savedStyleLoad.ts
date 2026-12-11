// Whether a brand's saved video settings say something about captions, or may
// (a note on the style sheet counts: existingStyle.ts savedOnCaptions), for
// the My editing style screen (Phase 3, workstream D item D2). Server only.
//
// A cut carries a part of the captions as seen into the editor's own settings
// only while the brand's saved video settings (the style sheet, the brand
// video style) say nothing about captions (lib/editingKnowledge/conflicts.ts
// carriedFrom). The screen asks the same question of the same stored fields,
// read the same way (retrieve.ts loadBrandDetail, existingStyle.ts
// readExistingStyle and savedOnCaptions), so it does not say "partly" of an
// answer no cut would act on.
//
// Read only, after the route's gate, for the brand in the context and no
// other. Nothing of the stored style is returned: one yes or no. It is read
// only for a profile that holds something about the captions as seen (a
// finding, or a preference), since nothing else on the page depends on it.
//
// Where it cannot be read, the page is not shown in part: the level of the
// captions as seen, the line that says whether confirming changes anything
// and the notice after an answer would each have to guess. The caller treats
// that like any other row of the profile that could not be loaded.

import { leaves } from "@/lib/editingKnowledge/conflicts";
import { readExistingStyle, savedOnCaptions } from "@/lib/editingKnowledge/existingStyle";
import { loadBrandDetail } from "@/lib/editingKnowledge/retrieve";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import type { Preference } from "@/lib/editingKnowledge/types";
import type { SeenFindings } from "./seenFindings";

const CAPTIONS_SEEN = "captions.seen";

/**
 * Whether anything the page will show depends on it: a captions finding with a value, or an active preference the
 * customer stated that holds some of what was seen of the captions. (Held any other way, a "no" among them, nothing
 * is carried from it whatever the saved settings say, so the page does not wait on this read for it.)
 */
export function showsCaptionsSeen(preferences: Pick<Preference, "value" | "kind" | "status">[], seen: SeenFindings | null): boolean {
  return Boolean(seen?.findings.some((f) => f.path === CAPTIONS_SEEN && f.value)) || preferences.some((p) => p.kind === "explicit" && p.status === "active" && leaves(p.value).has(CAPTIONS_SEEN));
}

export type SavedCaptions = { ok: true; data: boolean } | { ok: false; error: string };

/** Whether the brand's saved video settings say something about captions or may (savedOnCaptions); not ok where the stored style could not be read. Never throws. */
export async function savedCaptionsFor(ctx: BrandCtx): Promise<SavedCaptions> {
  try {
    const d = await loadBrandDetail(ctx);
    return { ok: true, data: savedOnCaptions(readExistingStyle(d.detail, d.workspaceId)) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "the brand's saved video settings could not be read" };
  }
}
