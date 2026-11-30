// The editing knowledge switch (Phase 2 plan, "Feature flag"). The AI editor
// reads the three libraries only while EDITING_KNOWLEDGE=1 is set on the server;
// unset, or any other value, it is off and the editor sends the model exactly
// what it sent before (lib/studioClips/opportunityEdl.parity.test.ts). Read
// inline at the moment of use, like lib/tiktokAuth.ts, so tests and a redeploy
// can flip it without a restart. Server only.

export function editingKnowledgeOn(): boolean {
  return process.env.EDITING_KNOWLEDGE?.trim() === "1";
}
