// The real things a run reaches for in the product (./runJob.ts JobDeps):
// the account switch, the brand's Instagram media and the file reader. Server
// only. Kept apart so the logic that uses them is tested with stand-ins.

import { editingKnowledgeFor } from "@/lib/editingKnowledge/flag";
import { getIgSnapshot } from "@/lib/instagramSync";
import { workspacesByIds } from "@/lib/workspaces";
import { addJobSpend, jobBudgetSpent } from "@/lib/jobBudget";
import { JOB_LOOK } from "@/lib/videoObservations/askModel";
import { JOB_STORY } from "@/lib/videoObservations/askStory";
import { getTranscriptionProvider } from "@/lib/transcribe";
import { heldTranscript, soundBucket, storyMaxUsd, storyOn, transcriptMaxUsd, transcriptMode, type HeardDeps } from "./listenAgain";
import { readVideoFile, soundOfFile, stillsOfFile } from "./readFile";
import type { JobDeps } from "./runJob";
import { lookMaxUsd, studyLook, studyLookOn, type StudyLookDeps } from "./studyLook";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** The guards and the model of a look, as the product has them: the setting, the model with a time limit, the day's ceiling and total. */
const lookDeps = (svc: Supa, leftMs: () => number): StudyLookDeps => ({ svc, on: studyLookOn, ...JOB_LOOK, spent: () => jobBudgetSpent("editing-dna-look"), addSpend: (micros) => addJobSpend(micros), leftMs, now: () => new Date(), maxUsd: () => lookMaxUsd() });

/**
 * The settings, guards, recogniser, bucket and model of the pass that hears videos already read. Each setting and the
 * recogniser are asked at the moment of use, never kept from when this was made.
 */
const heardDeps = (svc: Supa, leftMs: () => number): HeardDeps => ({
  svc, transcriptMode: () => transcriptMode(), storyOn: () => storyOn(),
  spent: () => jobBudgetSpent("editing-dna-heard"), addSpend: (micros) => addJobSpend(micros), leftMs, now: () => new Date(),
  transcriptMaxUsd: () => transcriptMaxUsd(), storyMaxUsd: () => storyMaxUsd(),
  held: (ownerId, fingerprint) => heldTranscript(svc, ownerId, fingerprint),
  bucket: soundBucket(svc),
  // The app's one recogniser (lib/transcribe). Asked with no options: no speaker labels.
  provider: () => {
    const p = getTranscriptionProvider();
    return p ? { name: p.name, submit: (url, o) => p.submit(url, { timeoutMs: o.timeoutMs, ownerId: o.ownerId, costSeconds: o.costSeconds }), poll: (job, o) => p.poll(job, { timeoutMs: o.timeoutMs }), remove: (job) => (p.remove ? p.remove(job).catch(() => ({ ok: false })) : Promise.resolve({ ok: false })) } : null;
  },
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ...JOB_STORY,
});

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
    read: (url, opts) => readVideoFile(url, opts),
    // The look at each video's frames: only with EDITING_DNA_LOOK=1 on this server, which no server has. With the
    // setting off nothing is made here, so the reader is asked for no still and no model is reachable from a run.
    // On, every look is under the automatic jobs' daily AI ceiling (lib/jobBudget.ts) and adds what it cost to it.
    look: ({ leftMs }) => (studyLookOn() ? studyLook(lookDeps(svc, leftMs)) : undefined),
    // The pass that looks at videos already read: the same setting, the same guards, the same model.
    lookAgain: ({ leftMs }) => (studyLookOn() ? { look: lookDeps(svc, leftMs), stills: (url, a) => stillsOfFile(url, a) } : undefined),
    // The pass that hears videos already read: only with EDITING_DNA_TRANSCRIPT or EDITING_DNA_STORY set on this
    // server, which no server has. With both off nothing is made here, so no recogniser and no model is reachable.
    listenAgain: ({ leftMs }) => (transcriptMode() !== "off" || storyOn() ? { heard: heardDeps(svc, leftMs), sound: (url, a) => soundOfFile(url, a) } : undefined),
  };
}
