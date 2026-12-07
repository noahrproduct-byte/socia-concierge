// One preference as a person is shown it, for the two routes that answer
// right after a preference is made or changed
// (app/api/editing-dna/preferences). Server only.
//
// For almost every preference the view is worked out from the preference
// alone (./profileView.ts preferenceView). What was seen of the captions is
// the exception: what the editor does with it depends on the brand's other
// standing preferences and on whether it has a caption setting or a style
// sheet note saved (lib/editingKnowledge/conflicts.ts carriedFrom), so those are read
// here, the same way the whole profile reads them. Where they cannot be read
// the view says nothing about what the editor does with it, rather than
// something that may be wrong; the screen loads the whole profile again after
// every change and does not depend on this.

import { leaves } from "@/lib/editingKnowledge/conflicts";
import { listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import type { Preference } from "@/lib/editingKnowledge/types";
import { preferenceView, type PreferenceView } from "./profileView";
import { savedCaptionsFor } from "./savedStyleLoad";
import { marksInForce } from "./staging";
import { listSetAside } from "./store";

export async function preferenceViewFor(ctx: BrandCtx, p: Preference): Promise<PreferenceView> {
  if (!leaves(p.value).has("captions.seen")) return preferenceView(p);
  const [prefs, marks, saved] = await Promise.all([listPreferences(ctx), listSetAside(ctx), savedCaptionsFor(ctx)]);
  if (!prefs.ok || !marks.ok || !saved.ok) {
    console.error("[editing-dna] a preference's level not worked out:", [prefs, marks, saved].map((r) => (r.ok ? "ok" : r.error)).join(" | "));
    return { ...preferenceView(p), support: [], levels: [], level: null };
  }
  const active = prefs.data.filter((x) => x.status === "active");
  const aside = new Set(marksInForce(marks.data, active).map((m) => m.preferenceId));
  return preferenceView(p, active.filter((x) => !aside.has(x.id)), saved.data);
}
