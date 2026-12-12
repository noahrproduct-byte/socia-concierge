// Lines the niche scan card (components/NicheScanCard.tsx) shows, kept here so they can be tested. Client-safe.
import { pauseLine } from "../backgroundAi/rule";
import type { PauseState } from "../backgroundAi/rule";

/** A date as the card writes it ("Nov 20"): its header's "Read" date and the pause line's "Last updated". */
export const day = (iso: string | null | undefined): string | null => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : null);

/**
 * The card's line when the weekly refresh is off or paused for this brand (lib/backgroundAi); null otherwise.
 * When the playbook was read is in the card's header ("Read Nov 18"), not repeated here.
 */
export function pausedLineFor(view: { paused?: PauseState }): string | null {
  return pauseLine(view.paused ?? null);
}
