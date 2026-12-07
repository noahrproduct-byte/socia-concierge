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
//
// A preference for one kind of video is said at the level a cut gives it now
// (lib/editingKnowledge/kindsFlag.ts cutsNameKinds, read here at the moment of use). Its kind is
// named by its key here, with whether a video has it not looked at: the
// screen's notice uses the level only, and the row is read from the profile.

import { leaves } from "@/lib/editingKnowledge/conflicts";
import { listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import type { Preference } from "@/lib/editingKnowledge/types";
import { cutsNameKinds, kindsOn } from "@/lib/editingKnowledge/kindsFlag";
import { preferenceView, type PreferenceView } from "./profileView";
import { savedCaptionsFor } from "./savedStyleLoad";
import { marksInForce } from "./staging";
import { listSetAside } from "./store";

export async function preferenceViewFor(ctx: BrandCtx, p: Preference): Promise<PreferenceView> {
  const kinds = { cutsNameKinds: cutsNameKinds(), kindAnswers: kindsOn() };
  if (!leaves(p.value).has("captions.seen")) return preferenceView(p, [], false, kinds);
  const [prefs, marks, saved] = await Promise.all([listPreferences(ctx), listSetAside(ctx), savedCaptionsFor(ctx)]);
  if (!prefs.ok || !marks.ok || !saved.ok) {
    console.error("[editing-dna] a preference's level not worked out:", [prefs, marks, saved].map((r) => (r.ok ? "ok" : r.error)).join(" | "));
    return { ...preferenceView(p, [], false, kinds), support: [], levels: [], level: null };
  }
  const active = prefs.data.filter((x) => x.status === "active");
  const aside = new Set(marksInForce(marks.data, active).map((m) => m.preferenceId));
  return preferenceView(p, active.filter((x) => !aside.has(x.id)), saved.data, kinds);
}
