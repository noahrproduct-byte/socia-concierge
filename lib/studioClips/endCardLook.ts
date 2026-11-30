// How the ending card is drawn (components/studio/remotion/ClipComposition.tsx
// EndCardLayer). Noah, 2026-11-29: "Ending cards should follow the customer's
// brand identity, creative preferences, and the video's overall editing style.
// The default should be clean, modern, and readable." A card in the "style" look
// (every card SOCIA puts on a cut built since then) takes the cut's own face, its
// captions' case, its text background as the edge, and the brand colour on the
// ask. The "bold" look, big Anton capitals with a black outline, is what every
// ending had before; a stored card with no look draws in it, and a person can
// pick it in the Ending card. Pure, unit-tested (defaultLook.test.ts).
import { readableOn } from "@/lib/textPresets";
import type { EdlStyle, FontId } from "./style";
import type { EndCard, EndCardLook } from "./types";

export type EndCardDraw =
  | { look: "bold" }
  | {
      look: "style";
      font: FontId;
      weight: number;
      uppercase: boolean;
      edge: "outline" | "shadow" | "none";
      /** a pill behind the words when the cut's text background is a box; null = none */
      fill: string | null;
      /** the place and the site */
      ink: string;
      /** the ask: the brand colour, or the ink on a box */
      ask: string;
      /** letters per em for sizing a line to the frame (condensed faces are narrower) */
      widthRatio: number;
    };

/** The look a card is drawn in: its own, else the one stored cards always had. */
export const endCardLookOf = (card: Pick<EndCard, "look"> | null | undefined): EndCardLook => card?.look ?? "bold";

const CONDENSED: readonly FontId[] = ["anton", "bebas"];

/** How the ending card is drawn for this cut's style. Pure. */
export function endCardDraw(card: Pick<EndCard, "look">, style: Pick<EdlStyle, "font" | "accent" | "textBox" | "captions">): EndCardDraw {
  if (endCardLookOf(card) === "bold") return { look: "bold" };
  const tb = style.textBox;
  const brand = /^#[0-9a-f]{6}$/i.test(style.accent) ? style.accent : "#ffffff";
  const fill = tb === "dark" ? "rgba(10,8,6,0.62)" : tb === "light" ? "rgba(255,255,255,0.92)" : tb === "accent" ? brand : null;
  const ink = tb === "light" ? "#000000" : tb === "accent" ? readableOn(brand) : "#ffffff";
  const condensed = CONDENSED.includes(style.font);
  return {
    look: "style",
    font: style.font,
    weight: condensed ? 400 : 800,
    uppercase: style.captions.uppercase,
    edge: fill ? "none" : tb === "outline" ? "outline" : tb === "plain" ? "none" : "shadow",
    fill,
    ink,
    ask: fill ? ink : brand,
    widthRatio: condensed ? 0.46 : 0.62,
  };
}

/**
 * The face an ending is set in, for drawing it and for loading it before it is due: the cut's own font for a card in
 * the "style" look, Anton for the "bold" look and for the Showroom lockup (`lockup`). Pure.
 */
export function endCardFace(card: Pick<EndCard, "look">, style: Pick<EdlStyle, "font" | "accent" | "textBox" | "captions">, lockup = false): FontId {
  const draw = lockup ? ({ look: "bold" } as const) : endCardDraw(card, style);
  return draw.look === "style" ? draw.font : "anton";
}
