// Lines the niche scan card (components/NicheScanCard.tsx) shows, kept here so they can be tested. Client-safe.
import { pauseLine } from "../backgroundAi/rule";
import type { PauseState } from "../backgroundAi/rule";
import type { Playbook } from "./playbook";

/** A date as the card writes it ("Nov 20"): its header's "Read" date and the pause line's "Last updated". */
export const day = (iso: string | null | undefined): string | null => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : null);

/**
 * The card's line when the weekly refresh is off or paused for this brand (lib/backgroundAi), with the date the
 * playbook was last read (a refresh by hand counts), in the header's format. null otherwise.
 */
export function pausedLineFor(view: { paused?: PauseState; playbookAt: string | null; playbook: Pick<Playbook, "builtAt"> | null }): string | null {
  return pauseLine(view.paused ?? null, { lastUpdated: day(view.playbookAt ?? view.playbook?.builtAt) });
}
