// Which of Autopilot's made videos are going out through SOCIA: their build's post is scheduled, publishing or
// published. A Calendar draft, a failed or a cancelled post is not, so those videos can still be linked to a post
// made outside SOCIA (one rule for the page, link_post and the results; lib/scheduling.ts PostStatus).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export const GOING_OUT = new Set(["scheduled", "publishing", "published"]);

/** Whether a post status means the video is going out through SOCIA. Pure. */
export const goesOut = (status: string | null | undefined): boolean => GOING_OUT.has(status ?? "");

/**
 * The builds (of those given) whose post is going out through SOCIA, with that post. Throws when a read fails, so
 * no caller takes a failed read for "not published".
 */
export async function buildsGoingOut(svc: Supa, ownerId: string, buildIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!buildIds.length) return out;
  const { data: builds, error: e1 } = await svc.from("studio_builds").select("id, post_id").eq("user_id", ownerId).in("id", buildIds).not("post_id", "is", null);
  if (e1) throw e1;
  const list = (builds ?? []) as { id: string; post_id: string }[];
  if (!list.length) return out;
  const { data: posts, error: e2 } = await svc.from("scheduled_posts").select("id, status").eq("user_id", ownerId).in("id", list.map((b) => b.post_id));
  if (e2) throw e2;
  const status = new Map(((posts ?? []) as { id: string; status: string }[]).map((p) => [p.id, p.status] as const));
  for (const b of list) if (goesOut(status.get(b.post_id))) out.set(b.id, b.post_id);
  return out;
}
