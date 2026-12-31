// The Instagram-only publisher for a scheduled post that has no destination rows (posts scheduled from the Calendar,
// a plan, or a week of videos). Composer posts go through ./runner.ts and ./adapters/instagram.ts instead.
// Moved out of app/api/schedule/publish/route.ts so it can be tested; the route calls publishOne for each due post.

import { createContainer, containerStatus, publishContainer, mediaPermalink, canPublish, igRetryable } from "@/lib/igPublish";
import { IG_STILL_PROCESSING, IG_UNCONFIRMED_MESSAGE } from "./unconfirmed";
import { nextAction, MAX_ATTEMPTS, publishHeld, publishFailureIsFinal, publishFateUnknown, claimPost, type ScheduledPost } from "@/lib/scheduling";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

type Conn = { access_token: string; scopes: string[] | null; ig_user_id: string | null };

async function connectionFor(supabase: Supa, post: ScheduledPost): Promise<Conn | null> {
  let q = supabase.from("instagram_connections").select("access_token, scopes, ig_user_id, plan_suspended_at").eq("user_id", post.user_id);
  if (post.ig_user_id) q = q.eq("ig_user_id", post.ig_user_id);
  // A post made in a Brand Workspace goes out only from that workspace's account.
  const ws = (post as ScheduledPost & { workspace_id?: string | null }).workspace_id;
  if (ws) q = q.eq("workspace_id", ws);
  const { data } = await q.limit(1);
  const row = data?.[0];
  // An account paused by a plan downgrade never publishes, as in Create post.
  if (row?.plan_suspended_at != null) return null;
  return row?.access_token ? { access_token: row.access_token, scopes: row.scopes ?? null, ig_user_id: row.ig_user_id ?? null } : null;
}

async function setPost(supabase: Supa, id: string, patch: Record<string, unknown>) {
  await supabase.from("scheduled_posts").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const HELD = "skipped: another run holds it";

/** Push one post as far as it can go within `budgetMs`. */
export async function publishOne(supabase: Supa, post: ScheduledPost, budgetMs: number): Promise<{ id: string; result: string }> {
  const started = Date.now();
  // Another run (the cron or a second Publish now) is working on it.
  if (publishHeld(post, new Date())) return { id: post.id, result: HELD };
  const conn = await connectionFor(supabase, post);
  if (!conn) {
    await setPost(supabase, post.id, { status: "failed", error: "No Instagram connection for this account." });
    return { id: post.id, result: "failed: no connection" };
  }
  // A recorded scope list that lacks publishing is a definite no; an absent
  // list (connection made before scopes were recorded) is tried and Instagram
  // gives the real answer.
  if (Array.isArray(conn.scopes) && !canPublish(conn.scopes)) {
    await setPost(supabase, post.id, {
      status: "failed",
      error: "Instagram hasn't granted publishing permission for this account. Reconnect Instagram to enable it.",
    });
    return { id: post.id, result: "failed: no publish scope" };
  }
  const igUserId = post.ig_user_id ?? conn.ig_user_id;
  if (!igUserId || !post.media_url) {
    await setPost(supabase, post.id, { status: "failed", error: !post.media_url ? "No media attached." : "Instagram account id missing." });
    return { id: post.id, result: "failed: missing media or account" };
  }

  // Step 1 — container (skipped if a previous run already made one). Claimed
  // first, so two runs never make two containers for one post.
  let containerId = post.container_id;
  let attempts = post.attempts;
  let status: string = post.status;
  // A container made in this call has never been sent a publish call, so nothing went out from this container.
  // (An earlier container of the same post may have: a person can save a can't-tell post again.)
  let madeHere = false;
  if (!containerId) {
    if (!(await claimPost(supabase, post.id, { attempts, status }, { status: "publishing", error: null }, { noContainer: true }))) {
      return { id: post.id, result: HELD };
    }
    attempts += 1;
    status = "publishing";
    madeHere = true;
    const c = await createContainer(igUserId, conn.access_token, {
      mediaType: post.media_type, mediaUrl: post.media_url, caption: post.caption,
    });
    if (!c.ok) {
      const terminal = attempts >= MAX_ATTEMPTS;
      await setPost(supabase, post.id, { status: terminal ? "failed" : "scheduled", error: c.error });
      return { id: post.id, result: `container error: ${c.error}` };
    }
    containerId = c.value.id;
    await setPost(supabase, post.id, { container_id: containerId });
  }

  // Step 2 — wait for processing, within budget.
  while (Date.now() - started < budgetMs) {
    const s = await containerStatus(containerId, conn.access_token);
    if (!s.ok) {
      // A status check that could not be read (no answer, a rate limit, a passing Instagram fault) says nothing about
      // the post: a container whose publish call was cut off may already be live. So one bad read never marks it
      // failed. It is read again on the next run (the job picks up every post in flight: directCandidates), each read
      // counted like a publish try. When the tries run out the post says SOCIA can't tell, unless the container was
      // made in this very call: then no publish call was ever sent, so the reason Instagram or the network gave is kept.
      if (igRetryable(s.code)) {
        if (!(await claimPost(supabase, post.id, { attempts, status }, { status: "publishing", error: s.error }))) {
          return { id: post.id, result: HELD };
        }
        attempts += 1;
        if (!publishFailureIsFinal(attempts)) return { id: post.id, result: `status unreadable, will read again: ${s.error}` };
        await setPost(supabase, post.id, { status: "failed", error: madeHere ? s.error : IG_UNCONFIRMED_MESSAGE });
        return { id: post.id, result: `status unreadable, gave up: ${s.error}` };
      }
      await setPost(supabase, post.id, { status: "failed", error: s.error });
      return { id: post.id, result: `status error: ${s.error}` };
    }
    const action = nextAction(s.value.status_code);
    if (action === "wait") { await sleep(4000); continue; }
    if (action === "fail") {
      await setPost(supabase, post.id, { status: "failed", error: s.value.status ?? `Instagram reported ${s.value.status_code}`, container_id: null });
      return { id: post.id, result: `processing ${s.value.status_code}` };
    }
    if (action === "done") {
      await setPost(supabase, post.id, { status: "published", error: null });
      return { id: post.id, result: "already published" };
    }
    // Step 3 — publish. Claimed too: a run that resumed this container while
    // another waited on it must not publish it a second time.
    if (!(await claimPost(supabase, post.id, { attempts, status }, { status: "publishing" }))) {
      return { id: post.id, result: HELD };
    }
    attempts += 1;
    const p = await publishContainer(igUserId, conn.access_token, containerId);
    if (!p.ok) {
      // Every try counts, so a container Instagram keeps refusing ends as
      // failed with its reason instead of sitting in "publishing" for good.
      const terminal = publishFailureIsFinal(attempts);
      // On the last try, a failure that leaves the post's fate unknown (no answer, or Instagram's own "unknown
      // error") says so, not "failed" with a network error, which invites posting it a second time.
      await setPost(supabase, post.id, { status: terminal ? "failed" : "publishing", error: terminal && publishFateUnknown(p.code) ? IG_UNCONFIRMED_MESSAGE : p.error });
      return { id: post.id, result: `publish error: ${p.error}` };
    }
    const permalink = await mediaPermalink(p.value.id, conn.access_token);
    await setPost(supabase, post.id, { status: "published", published_media_id: p.value.id, permalink, error: null });
    return { id: post.id, result: "published" };
  }
  // Out of time while Instagram is still processing — resume next run.
  return { id: post.id, result: IG_STILL_PROCESSING };
}

/**
 * The rows the publisher job may work on: scheduled posts whose time has come, and every post already in flight,
 * whatever its date. Publish now leaves a post's date as it was, so one dated next week that is still processing, or
 * whose status could not be read, would otherwise wait until that date, locked in the Calendar, and by then its
 * container (good for a day) has expired. Posts with destinations are in these rows too; the caller leaves them out,
 * so they can take up some of the 20 places. Posts whose time has come always run first. A post still processing is
 * not written to while it waits, so it stays at the front of the early rows until Instagram finishes with it.
 */
export async function directCandidates(svc: Supa, now: Date): Promise<{ rows: ScheduledPost[]; error: unknown }> {
  const iso = now.toISOString();
  const due = await svc.from("scheduled_posts").select("*").in("status", ["scheduled", "publishing"]).lte("scheduled_at", iso).order("scheduled_at", { ascending: true }).limit(20);
  if (due.error) return { rows: [], error: due.error };
  // Ahead of their date and in flight, oldest touch first. If this read fails the due ones still run.
  const early = await svc.from("scheduled_posts").select("*").eq("status", "publishing").gt("scheduled_at", iso).order("updated_at", { ascending: true }).limit(20);
  return { rows: [...((due.data ?? []) as ScheduledPost[]), ...((early.error ? [] : early.data ?? []) as ScheduledPost[])], error: null };
}
