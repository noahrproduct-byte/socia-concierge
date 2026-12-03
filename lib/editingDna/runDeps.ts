// The real things a run reaches for in the product (./runJob.ts JobDeps):
// the account switch, the brand's Instagram media and the file reader. Server
// only. Kept apart so the logic that uses them is tested with stand-ins.

import { editingKnowledgeFor } from "@/lib/editingKnowledge/flag";
import { getIgSnapshot } from "@/lib/instagramSync";
import { workspacesByIds } from "@/lib/workspaces";
import { readVideoFile } from "./readFile";
import type { JobDeps } from "./runJob";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export function runDeps(svc: Supa): JobDeps {
  return {
    svc,
    // The same switch as the editing knowledge (lib/editingKnowledge/flag.ts): the master setting on this server
    // and the brand's owner on the account list. A brand paused by a plan change is not studied either.
    enabled: async (b) => {
      if (!(await editingKnowledgeFor(svc, { ownerId: b.ownerId, wsId: b.wsId })).on) return false;
      const ws = (await workspacesByIds(svc, [b.wsId])).get(b.wsId);
      return Boolean(ws && !ws.suspended);
    },
    instagram: async (b) => {
      const snap = await getIgSnapshot(svc, b.ownerId, b.wsId);
      return snap ? { media: snap.media ?? [], collectedAt: snap.last_synced_at ?? null } : null;
    },
    read: (url) => readVideoFile(url),
  };
}
