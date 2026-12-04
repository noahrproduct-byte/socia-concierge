// The sentence the editor's style panel shows about which style a new cut is
// made in (components/studio/BriefPanel.tsx), and the label under "My style".
// Pure, so every case is tested: the panel itself has no test.
//
// The order is the order the cut itself uses (app/api/studio/projects/[id]/
// brief/route.ts): a ready-made style picked on this device, else the sheet
// the owner approved, else the account's own look, where one may be used
// (lib/editingDna/cutAuthority.ts ownLookFor). With none of those, the cut is
// governed by the customer's confirmed editing profile when there is one, and
// otherwise SOCIA uses its own style.

export type StyleInForce = {
  /** The ready-made style picked on this device: its label. */
  template: string | null;
  /** The sheet the owner approved: how many videos it was learned from. */
  sheet: { sources: number } | null;
  /** The account's own look is in force (the style route sent one). */
  auto: boolean;
  /** The customer's confirmed editing profile governs their cuts (the style route's `profileGoverns`). */
  profileGoverns: boolean;
};

export function styleInForceLine(s: StyleInForce): string {
  if (s.template) return `${s.template} style is on for this device.`;
  if (s.sheet) return `Your approved sheet is on, learned from ${s.sheet.sources || "your"} ${s.sheet.sources === 1 ? "video" : "videos"}.`;
  if (s.auto) return "Your own style is on: read from your Reels and the best-edited Reels in your niche.";
  if (s.profileGoverns) return "Your confirmed editing style is on.";
  return "SOCIA reads your Reels and your competitors' to learn your style. Until then it uses its own.";
}

/** What "My style" means when it is picked: the same order, without the ready-made style. */
export function myStyleLabel(s: Pick<StyleInForce, "sheet" | "auto" | "profileGoverns">): string {
  if (s.sheet) return "Your approved sheet";
  if (!s.auto && s.profileGoverns) return "Your confirmed editing style";
  return "From your account";
}
