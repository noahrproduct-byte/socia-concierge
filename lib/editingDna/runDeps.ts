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
    // Whether Instagram is connected is asked first and apart, so that "not connected" (null) is never confused
    // with "could not be loaded" (a throw). The load itself is the product's own (lib/instagramSync.ts getIgSnapshot):
    // when what SOCIA holds is old it may read the account from Instagram again, which also notes the follower
    // count for the day, as every such read does.
    instagram: async (b) => {
      const conn = await svc.from("instagram_connections").select("ig_user_id").eq("user_id", b.ownerId).eq("workspace_id", b.wsId).is("plan_suspended_at", null).limit(1);
      if (conn.error) throw new Error(`The Instagram connection could not be read: ${conn.error.message}`);
      if (!conn.data?.length) return null;
      const snap = await getIgSnapshot(svc, b.ownerId, b.wsId);
      if (!snap) throw new Error("Instagram is connected, but the account's media could not be loaded.");
      return { media: snap.media ?? [], collectedAt: snap.last_synced_at ?? null };
    },
    read: (url) => readVideoFile(url),
  };
}
