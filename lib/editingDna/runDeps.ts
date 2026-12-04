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
    // Whether Instagram is connected is asked first and apart, in this brand only, so that "not connected" (null) is
    // never confused with "could not be loaded" (a throw). The load itself is the product's own
    // (lib/instagramSync.ts getIgSnapshot). Two things that loader can hand back are not taken as this brand's media:
    //   - another account's. The loader looks the connection up again, and when that look-up fails it falls back to
    //     the owner's active account, which may be another brand's. What it returns is used only when it is the
    //     account this brand's own connection names.
    //   - no posts at all for an account that has posts. That is a failed read of the posts, not a brand with nothing
    //     to study.
    instagram: async (b) => {
      const conn = await svc.from("instagram_connections").select("ig_user_id").eq("user_id", b.ownerId).eq("workspace_id", b.wsId).is("plan_suspended_at", null).limit(1);
      if (conn.error) throw new Error(`The Instagram connection could not be read: ${conn.error.message}`);
      if (!conn.data?.length) return null;
      const account = (conn.data[0] as { ig_user_id?: string | null }).ig_user_id ?? null;
      const snap = await getIgSnapshot(svc, b.ownerId, b.wsId);
      if (!snap) throw new Error("Instagram is connected, but the account's media could not be loaded.");
      if (!account || snap.ig_user_id !== account) throw new Error("The media that was loaded is not from this brand's Instagram account, so it is not used.");
      const media = snap.media ?? [];
      if (!media.length && (snap.media_count ?? 0) > 0) throw new Error("The account has posts, but none could be loaded.");
      return { media, collectedAt: snap.last_synced_at ?? null };
    },
    read: (url) => readVideoFile(url),
  };
}
