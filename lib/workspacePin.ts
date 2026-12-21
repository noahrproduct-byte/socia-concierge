// Which workspace a brand save was meant for.
//
// The active workspace is one setting for the whole account (profiles.active_workspace_id). A page left open in one
// tab keeps showing the workspace it was loaded for after the account is switched in another tab, on another device
// or by another session, and until 2026-12-21 a save from that page went to whichever workspace was active when it
// arrived. That is how Salvo's Family Pizza's website read ended up as the Socia workspace's "What you offer"
// (docs/editor/brand-context-salvos-in-socia-2026-12-20.md).
//
// Every brand save now names the workspace its page was showing, in the PIN_HEADER request header. The server
// refuses a save whose pin is not the active workspace (lib/workspacePinGuard.ts) instead of writing it to the wrong
// brand. A request without the header is let through as before, so a page loaded before this shipped still saves.
//
// Pure and browser-safe.

export const PIN_HEADER = "x-socia-workspace";

/** The attribute the signed-in layout carries the pin in (app/(app)/layout.tsx). */
export const PIN_ATTR = "data-workspace-pin";

/** The pin for an account with no workspace yet. */
const NONE = "none";

/** The pin of the workspace a request is acting in. */
export const pinOf = (ctx: { workspace: { id: string } | null }): string => ctx.workspace?.id ?? NONE;

/** True when a save pinned to `sent` may be written while `active` is the account's workspace. No pin: allowed. */
export const pinAllows = (sent: string | null | undefined, active: string): boolean => !sent || sent === active;

/** What the person is told when their save was refused. Never names the other workspace: a member may not be in it. */
export function workspaceChangedCopy(activeName: string | null): string {
  const now = activeName ? `Your account is now on ${activeName}` : "Your account is now on another workspace";
  return `${now}, but this page was opened for a different one. Nothing was saved. Reload the page, then make the change again.`;
}

/** The pin of the workspace this browser page was loaded for, or null outside the signed-in app. */
export function pagePin(): string | null {
  if (typeof document === "undefined") return null;
  return document.querySelector(`[${PIN_ATTR}]`)?.getAttribute(PIN_ATTR) || null;
}

/**
 * The header a brand save sends. Give the pin that came with the data the form is showing (a GET's `workspace`);
 * without one, the page's own pin is used.
 */
export function pinHeaders(pin?: string | null): Record<string, string> {
  const p = pin || pagePin();
  return p ? { [PIN_HEADER]: p } : {};
}
