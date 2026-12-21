// The brand a clip job is for.
//
// A job keeps only its workspace's id. Until 2026-12-21 the Clipper handed that bare id to getProfile() as if it were
// the workspace's brand, so every brand field came back empty and replaced the account's own: no clip pick and no
// clip caption knew the brand, in any workspace. The workspace is now read, and only a second, non-default brand
// overrides the account's profile (the same rule as lib/context.ts brandWorkspace).
// Server only.
import { getProfile, type Profile } from "@/lib/profile";
import { getWorkspace } from "@/lib/workspaces";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export async function jobProfile(svc: Supa, job: { user_id: string; workspace_id: string | null }): Promise<Profile | null> {
  try {
    const ws = job.workspace_id ? await getWorkspace(svc, job.user_id, job.workspace_id) : null;
    return await getProfile(svc, job.user_id, ws && !ws.isDefault ? ws : null);
  } catch {
    return null;
  }
}
