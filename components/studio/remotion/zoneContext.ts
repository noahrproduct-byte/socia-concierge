// The cut's text safe zone for everything drawn inside the composition (lib/safeZones.ts). Absent = the editor's zone,
// so a cut saved before platform zones draws exactly as it did.
import { createContext, useContext } from "react";
import { safeZoneFor } from "@/lib/textPresets";
import type { SafeZoneId } from "@/lib/safeZones";

export const ZoneCtx = createContext<SafeZoneId>("editor");

/** The safe zone of the cut being drawn, for a frame of this size. */
export function useSafeZone(width: number, height: number) {
  return safeZoneFor(width, height, useContext(ZoneCtx));
}
