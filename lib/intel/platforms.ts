// The platforms the findings run reads posts from (lib/intel/runIntel.ts). Kept apart so pure code (the welcome's
// steps, lib/welcomeSetup.ts) can say which accounts it covers without loading the run itself.
export const INSIGHT_PLATFORMS = ["instagram", "youtube"] as const;
export type InsightPlatform = (typeof INSIGHT_PLATFORMS)[number];
