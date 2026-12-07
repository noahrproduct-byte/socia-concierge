// Whether a brand's saved video settings say something about captions, for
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
// other. Nothing of the stored style is returned: one yes or no.

import { readExistingStyle, savedOnCaptions } from "@/lib/editingKnowledge/existingStyle";
import { loadBrandDetail } from "@/lib/editingKnowledge/retrieve";
import type { BrandCtx } from "@/lib/editingKnowledge/store";

/**
 * True or false where the stored style was read; null where it could not be. A failure is logged and the profile
 * is shown all the same: the level's sentence then states the condition instead of the answer.
 */
export async function savedCaptionsFor(ctx: BrandCtx): Promise<boolean | null> {
  try {
    const d = await loadBrandDetail(ctx);
    return savedOnCaptions(readExistingStyle(d.detail, d.workspaceId));
  } catch (e) {
    console.error("[editing-dna] saved video settings not read:", e instanceof Error ? e.message : e);
    return null;
  }
}
