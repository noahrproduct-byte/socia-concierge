// What a save of the video editor may offer to remember (roadmap 7c): for each thing the save named as changed by the
// person's own hand, and that it really changed, the offer the editor shows before the person chooses. Pure; it runs
// on the server, because the translation and the level words read the shared style schema (not for the browser).
//
// An offer is made only where "Remember this" (./remember.ts) would keep the value: the thing has a place in the
// shared style schema and the value is one it can keep (./editValues.ts styleValueOf, the same check the route makes
// on the same stored value). Everything an offer says is the route's own words, worked out the same way:
//   name   the name it is saved under (./words.ts rememberedName);
//   does   the sentence the route answers with once saved, without its lead (lib/editingDna/supportLevel.ts
//          savedLevelWords at the value's true level, for the brand or one project), for a confirmed editing style
//          and for one that is not, so the editor says before the choice what the route says after it.

import { leaves } from "@/lib/editingKnowledge/conflicts";
import { FEEDBACK_THINGS, footageSec, stepsBetween, type FeedbackKind } from "@/lib/editingDna/feedback";
import { overallLevel, pathLevel, savedLevelWords } from "@/lib/editingDna/supportLevel";
import type { Edl } from "@/lib/studioClips/types";
import { editValueWords, sameChangeKey, styleValueOf } from "./editValues";
import type { RememberOffer } from "./rememberPrompt";
import type { RememberScope } from "./rememberRequest";
import { REMEMBER_NOTES, rememberedName } from "./words";

const HOLDER = { brand: "stated", project: "this_project_only" } as const;

/**
 * The offers of one save: the things in `byHand` whose state differs between `before` and `after`, each at its value
 * in `after`, where the route can keep that value. The length also needs the cut's footage to have changed. Never throws; anything it cannot read offers nothing.
 */
export function rememberOffers(saved: { before: Edl | null | undefined; after: Edl | null | undefined }, byHand: readonly FeedbackKind[]): RememberOffer[] {
  const out: RememberOffer[] = [];
  let steps: ReturnType<typeof stepsBetween> = [];
  try { steps = stepsBetween(saved.before, saved.after).filter((s) => byHand.includes(s.kind)); } catch { return []; }
  for (const s of steps) {
    try {
      const thing = FEEDBACK_THINGS[s.kind];
      if (!thing.path || s.to === null) continue;
      // The length is offered only when the save changed how much footage the cut holds. Moving or splitting a shot
      // that has a soft join shifts the playing time by a few frames; the person did not set a length by that.
      if (s.kind === "length" && footageSec(saved.before) === footageSec(saved.after)) continue;
      const style = styleValueOf(s.kind, s.to);
      const words = editValueWords(s.kind, s.to);
      if (!style || !words) continue;
      const paths = Array.from(leaves(style).keys());
      const scopes = {} as RememberOffer["scopes"];
      for (const scope of ["brand", "project"] as RememberScope[]) {
        const level = overallLevel(paths.map((p) => pathLevel(p, HOLDER[scope], false, style)));
        if (!level) throw new Error("no level");
        // As ./remember.ts says it once saved, with no lead: the lead ("Saved as your style...") is said after.
        const w = savedLevelWords(level.level, "", false, level.says);
        const tail = scope === "project" ? ` ${REMEMBER_NOTES.projectOnly}` : "";
        scopes[scope] = { level: level.level, label: level.label, does: { confirmed: `${w.confirmed.trim()}${tail}`, notConfirmed: `${w.notConfirmed.trim()}${tail}` } };
      }
      out.push({ kind: s.kind, value: s.to, key: `${s.kind}:${sameChangeKey(s.kind, s.to)}`, name: rememberedName(thing.what, words), scopes });
    } catch { continue; }
  }
  return out;
}
