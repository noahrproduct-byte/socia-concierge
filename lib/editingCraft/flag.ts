// The switch for the craft guide (kinds.ts): STUDIO_CRAFT unset or anything else, off, and every step is asked exactly
// what it was asked before; "accounts", on only for the owner ids in STUDIO_CRAFT_ACCOUNTS; "1", on for everyone.
// Server only. The guide itself adds no model call; with it on, the designed moments run before the video is shown
// instead of when it is first opened in the editor (lib/studioClips/server.ts designFirst).
export function craftOn(ownerId?: string | null): boolean {
  const mode = process.env.STUDIO_CRAFT;
  if (mode === "1") return true;
  if (mode !== "accounts" || !ownerId) return false;
  return (process.env.STUDIO_CRAFT_ACCOUNTS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(ownerId);
}
