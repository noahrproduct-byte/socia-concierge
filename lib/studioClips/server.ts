// Server-side reads and writes for Build from Clips: rows ↔ the shapes the UI
// uses, clip registration under the plan's limits, and building one
// opportunity's EDL + guide. Everything is scoped to the workspace owner and
// the active Brand Workspace, like the rest of SOCIA.
import { coverAndSpell, coversAfter, overCovers, GRID_NOTE, hidesKept, hidesOf, mustNotShow, saidOf, showsOf, withHides, withSaid } from "./oneClip";
import { askedToHide, hidingAfter, plainTyped, type Seen, type Told } from "@/lib/editingCraft/unseen";
import { toldOf } from "@/lib/editingCraft/read";
import { wholeLines } from "@/lib/editingCraft/wholeLines";
import { asksKeepAll, keepEveryWord } from "./keepWords";
import { stopwatchFromWords, stopwatchNote } from "./stopwatch";
import { mixForNewCut, mixTrackIds, sanitizeAudioMix } from "./audioMix";
import { repairCut, reviewCut, type RepairOpts, type ReviewClip } from "./finishedReview";
import { renderedReviewOn } from "./renderedReview"; import { makeReviewOn } from "./makeReviewModel";
import { trustedTranscripts, trustedWords } from "./speechTrust";
import { briefRequest, checkStory, cutText, remakeAsk, storyCheckOn, suggestionRequest, type StoryReview } from "./storyCheck";
import { CAPCUT_STYLE, CLEAN_STYLE, keepOwn, preferPlace, type EdlStyle } from "./style";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getLimit, type Entitlements } from "@/lib/entitlements";
import { getProfile } from "@/lib/profile";
import type { Workspace } from "@/lib/workspaces";
import { scopeToWorkspace, isMissingColumnError } from "@/lib/workspaces";
import { signUrls, signUrlsChecked, clipFolder, clipFolderOf, clipOwnsPath, removeFolder, storageClient } from "./storage";
import { checkClipFits, projectTotals, ownerStorageBytes, type FitResult } from "./limits";
import { copyPaths, dedupeByFootage, MAX_COPY, nextPosition, type LibraryClip } from "./library";
import { opportunityEdl, type AccountContext, type ClipInput, type OnUsage } from "./analysis";
import { decisionCostFrom, type UsageCall } from "./evals/cutCost";
import { hasArrow, validateEdl, revalidateEdl, guideFromEdl, edlDurationSec, partsMeet, trimToMax, type ClipForEdl, type RawEdl } from "./edl";
import { sanitizeFinish } from "./finish";
import { applyPacing } from "./pacing";
import { linesOneAtATime, oneAtATime } from "./oneAtATime";
import { decideJoins, joinsNote } from "./joins";
import { trueIntents } from "./director";
import { CHECK, endOpeningWithShot } from "./cutCheck";
import { pickEmphasis } from "./emphasis";
import { editSpeech, speechNote } from "./speech";
import { clearLines } from "./lineClear";
import { askAtEnd, linesAfterCut, linesInside, timeToWords } from "./lineTiming";
import { cleanOver, layOver, ownWhatMoved } from "./overSpeech";
import { gridFromClips } from "./grid";
import { isLengthNote, lengthAimOf, lengthNote, type LengthAim } from "@/lib/editingKnowledge/lengthAim";
import { askedSeconds, styleDisagreement, styleForFootage, styleNote, styleOf, textForStyle, type EditStyleId, type StylePick } from "./profiles";
import { askedOf, settingsOf, storedAskedOf, type BriefParts } from "./briefParts";
import { varyJumpCuts } from "./jumpCuts";
import { QUIET_ROOM_VOLUME, teachEdit, isTease, joinReordered } from "./teach";
import { reuseForNewClip } from "./transcriptReuse";
import { withoutSpeech } from "./noSpeech";
import { noteReused } from "@/lib/analysisCache";
import { applyHouseStyle, HOUSE_PACING } from "./houseStyle";
import { studioLearnedLine } from "./learnLoad";
import { createServiceClient } from "@/lib/supabase/service";
import { playbookText as nichePlaybookText } from "@/lib/nicheScan/run";
import { MAX_REGENERATIONS, STUDIO_BUCKET, clipLabel } from "./types";
import { addAsk, asksOf, asksSlim, canGoBack, carriedOut, cutBefore, isMade, remakingNow, settleAsk, type AskEntry } from "./askHistory";
import { findTakes, takesNote, type Takes } from "./takes";
import { settleCut, voiceNotes } from "./cutCheck";
import { settleVoices } from "./heardWords";
import { SHOT_SOUND_NOTE, muteSilentShots, shotSoundNote } from "./shotSound";
import { applyTheme, overridesForStyle, resolveTheme } from "./themes/apply";
import { deepDiff, withOverrides } from "./themes/schema";
import { DEFAULT_THEME_ID, LEGACY_THEME_ID, themeById } from "./themes";
import { keepBriefWords } from "./briefIntent";
import { asNewCut, keepPersonLines } from "./newCut";
import { numberEachShot } from "./numberedPick";
import { requestChecked } from "./requestCheckRun";
import { copiedCutRow, nextCopyIdx } from "./duplicateCut";
import { cleanPlan, planClipIds, remapPlanClips } from "./creativePlan";
import { sanitizeSoundtrack } from "@/lib/music/taste";
import { loadTrack, soundtrackOwned, TrackCheckUnavailable } from "@/lib/music/tracks";
import { mergeVoiceover, ownsVoicePath, sanitizeVoiceover } from "./voiceover";
import { briefFloorSec, briefText, fillCut, isBriefIdx, nextBriefIdx, opportunityFromBrief, referenceStyle, titleFor, withBrief, type ReferenceBreakdown } from "./reference";
import { audioLine } from "@/lib/audio/server";
import { videoKind, videoTitle, type VideoSummary } from "./videos";
import { directorOn } from "./directorAsk";
import { cleanHeads, headsOf } from "./heads";
import { askedPlace, offFaceMeasured } from "./placeShots";
import type { BuildPlayerData, BuildSource, ClipCard, MusicUnserved, ClipFacts, ClipStatus, Edl, EdlBrief, GuideStep, Opportunity, ProjectStatus, RegenerateDirective, StudioBuild, StudioClip, StudioProject, Transcript, UnderstandProgress, YieldResult, VoiceoverAsk, StabilizeStrength, TranscriptWord } from "./types";
import { listStable, type StabRecord, type StabilizedMap } from "./stabilize";
import { CUT_RETRIEVAL_TIMEOUT_MS, cutBrief, decisionStepFor, knowledgeForCut, type CutKnowledge, type CutKnowledgeArgs, type KnowledgeNotRead, type CutKnowledgeInputs } from "@/lib/editingKnowledge/cut";
import { footageFormat, requestRecordOf, sourcesOf, type FilledInputs } from "@/lib/editingKnowledge/cutInputs";
import { myStyleLinksFor } from "@/lib/editingDna/referenceVideosServer";
import { personalizeEdl, personalizeNote, savedSoftEdge, type KeyWordsRule, type Personalized } from "@/lib/editingKnowledge/personalize";
import { decisionRecordFrom, parsedRecord, readDecision } from "@/lib/creativeDecision/record";
import type { CutDecision, DecisionCost } from "@/lib/creativeDecision/types";
import type { EditingContextPackage } from "@/lib/editingKnowledge/types";
import { withDestinationZone } from "@/lib/safeZones";
import { lookPrefOf, withBrandLook, type LookPref } from "./brandLook";
import { afterAsksEntry, decideCut, decidedRecord, decisionEngineOn, decisionsAfterAsks, executeDecided, type MovedInputs, footageForRetrieval, personSaid, styleBeforeCut, type DecideClip, type Decided } from "@/lib/creativeDecision/decide";
import { editorRulesFor } from "@/lib/creativeDecision/editorRules";
import { planAfterCut, planTechniques, type TechniquePlan } from "@/lib/creativeDecision/plan";
import { stagedReleased } from "@/lib/editingKnowledge/stagedFlag";
import { LESSONS_SOURCE } from "@/lib/editingKnowledge/contextBlock";
import { PLAYBOOK_SOURCE } from "@/lib/editingKnowledge/retrieve";
import { brandContext } from "@/lib/prompt";
import { holdBackFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { isKindKey } from "@/lib/editingKnowledge/kindScope";
import { dnaFormatFor } from "@/lib/editingDna/cutKinds";
import { keepMotion, sameCutUntil, type EdlScene } from "./scenes";
import { motionSpecOn, placeMotion } from "@/lib/motionSpec/server";
import { savedDesigns, footageOf, lateVerdicts, withPaidDesigns } from "@/lib/motionSpec/carry";
import { seenIn, silenceShows, paceFor } from "@/lib/editingCraft/silence";
import { kindFloor, kindStyle, takesSpares } from "@/lib/editingCraft/style";
import { craftOn } from "@/lib/editingCraft/flag";
import { asMakeSave, CutChanged, designBasis, isMakeSave, motionDue, runAfterSave, runOf, stepped, withRun, withoutRun, withoutShelf, type MotionRun, type SavedBy } from "@/lib/motionSpec/run";
import { coverSpans } from "./oneClip";
import { cutAfter, noteStep, pauseSteps } from "@/lib/studioTrace/record";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export type ProjectRow = {
  id: string; user_id: string; workspace_id: string | null; created_by: string | null; title: string | null;
  status: ProjectStatus; progress: UnderstandProgress | null; batch: unknown; yield: YieldResult | null; error: string | null;
  created_at: string; updated_at: string;
};

export type ClipRow = {
  id: string; project_id: string; user_id: string; workspace_id: string | null; position: number; fingerprint: string;
  name: string; mime: string | null; bytes: number; duration_s: number | null; width: number | null; height: number | null;
  recorded_at: string | null; source_path: string | null; frames: { t: number; path: string }[] | null; audio_path: string | null;
  facts: ClipFacts | null; transcript: Transcript | null; card: ClipCard | null; status: ClipStatus; error: string | null;
  expires_at: string | null; purged_at: string | null; created_at: string; updated_at: string;
  /** stabilized copies by strength (supabase/studio-stabilize.sql); absent before that migration */
  stabilized?: StabilizedMap | null;
};

type BuildRow = {
  id: string; project_id: string; opportunity_idx: number; edl: Edl; edl_history?: Edl[] | null; guide: GuideStep[]; caption: string | null; created_at: string; updated_at?: string | null;
  // Phase B columns (supabase/studio-phase-b.sql); absent before that migration.
  regenerations?: number | null; render_path?: string | null; rendered_at?: string | null; post_id?: string | null; render_status?: string | null;
};
const BUILD_COLS = "id, project_id, opportunity_idx, edl, edl_history, guide, caption, created_at, updated_at, render_path, post_id, render_status";
const BUILD_COLS_B = `${BUILD_COLS}, regenerations, rendered_at`;
const HISTORY_MAX = 20;

const PROJECT_COLS = "id, user_id, workspace_id, created_by, title, status, progress, batch, yield, error, created_at, updated_at";
const now = () => new Date().toISOString();

// ------------------------------------------------------------ projects ----

export type ProjectSummary = {
  id: string; title: string | null; status: ProjectStatus; clips: number; posts: number | null; updatedAt: string;
  /** Library organisation (supabase/studio-project-library.sql); null / null before that migration or when unset. */
  archivedAt: string | null; folder: string | null;
};

export async function listProjects(client: Supa, ownerId: string, wsId: string | null, limit = 60): Promise<ProjectSummary[]> {
  const read = (cols: string) => scopeToWorkspace(client.from("studio_projects").select(cols).eq("user_id", ownerId), wsId).order("updated_at", { ascending: false }).limit(limit);
  let res = await read("id, title, status, updated_at, yield, archived_at, folder, studio_clips(count)");
  // Before supabase/studio-project-library.sql the two columns don't exist: list without them, as before.
  if (res.error && isMissingColumnError(res.error)) res = await read("id, title, status, updated_at, yield, studio_clips(count)");
  if (res.error) throw res.error;
  return ((res.data ?? []) as unknown as (ProjectRow & { studio_clips: { count: number }[]; archived_at?: string | null; folder?: string | null })[]).map((r) => ({
    id: r.id, title: r.title, status: r.status, updatedAt: r.updated_at,
    clips: r.studio_clips?.[0]?.count ?? 0,
    posts: r.yield ? r.yield.opportunities.length : null,
    archivedAt: r.archived_at ?? null, folder: r.folder ?? null,
  }));
}

export async function getProjectRow(client: Supa, ownerId: string, wsId: string | null, id: string): Promise<ProjectRow | null> {
  const { data, error } = await scopeToWorkspace(client.from("studio_projects").select(PROJECT_COLS).eq("user_id", ownerId).eq("id", id), wsId).limit(1);
  if (error) throw error;
  return ((data ?? []) as ProjectRow[])[0] ?? null;
}

export async function createProject(client: Supa, ownerId: string, wsId: string | null, createdBy: string, title: string | null): Promise<ProjectRow> {
  const row: Record<string, unknown> = { user_id: ownerId, created_by: createdBy, title, status: "collecting" };
  if (wsId) row.workspace_id = wsId;
  const { data, error } = await client.from("studio_projects").insert(row).select(PROJECT_COLS).single();
  if (error) throw error;
  return data as ProjectRow;
}

export async function updateProject(client: Supa, id: string, patch: Partial<Pick<ProjectRow, "title" | "status" | "progress" | "batch" | "yield" | "error">> & { archived_at?: string | null; folder?: string | null }): Promise<void> {
  const { error } = await client.from("studio_projects").update({ ...patch, updated_at: now() }).eq("id", id);
  if (error) throw error;
}

/**
 * A project's clips: only the owner's own. A clip row's project_id can be edited by its owner's session, so a clip
 * pointed at someone else's project is never read into it (its facts, transcript and card feed that project's cuts
 * and paid model calls). `ownerId` is the project's owner, the account every clip of it is saved under.
 */
export async function clipRows(client: Supa, projectId: string, ownerId: string): Promise<ClipRow[]> {
  const { data, error } = await client.from("studio_clips").select("*").eq("project_id", projectId).eq("user_id", ownerId).order("position", { ascending: true });
  if (error) throw error;
  // Only speech someone could have said (lib/studioClips/speechTrust.ts): noise read as words never reaches a cut.
  return trustedTranscripts((data ?? []) as ClipRow[]);
}

/** Signed URLs for every keyframe of these clips (footage that expired has none). */
export async function frameUrls(client: Supa, rows: ClipRow[]): Promise<Record<string, string>> {
  const paths = rows.flatMap((r) => (r.purged_at ? [] : (r.frames ?? []).map((f) => f.path).filter((p) => clipOwnsPath(r, p))));
  return signUrls(client, paths);
}

export function rowToClip(r: ClipRow, urls: Record<string, string>): StudioClip {
  return {
    id: r.id, projectId: r.project_id, position: r.position, name: r.name, mime: r.mime, bytes: r.bytes,
    durationSec: r.duration_s, width: r.width, height: r.height, recordedAt: r.recorded_at,
    status: r.status, error: r.error, facts: r.facts?.heads && !directorOn(r.user_id) ? { ...r.facts, heads: undefined } : r.facts, transcript: r.transcript, card: r.card,
    frames: r.purged_at ? [] : (r.frames ?? []).map((f) => ({ t: f.t, url: urls[f.path] })).filter((f) => f.url),
    expiresAt: r.expires_at,
    // A card older than the row itself was copied from an identical clip analysed earlier.
    reused: Boolean(r.card && new Date(r.card.createdAt).getTime() < new Date(r.created_at).getTime() - 1000),
  };
}

export async function loadProject(client: Supa, ownerId: string, wsId: string | null, id: string): Promise<StudioProject | null> {
  const row = await getProjectRow(client, ownerId, wsId, id);
  if (!row) return null;
  const [rows, builds] = await Promise.all([
    clipRows(client, id, ownerId),
    client.from("studio_builds").select("opportunity_idx").eq("project_id", id).eq("user_id", ownerId),
  ]);
  const urls = await frameUrls(client, rows);
  return {
    id: row.id, title: row.title, status: row.status, progress: row.progress, yield: row.yield, error: row.error,
    createdAt: row.created_at, updatedAt: row.updated_at,
    clips: rows.map((r) => rowToClip(r, urls)),
    builds: ((builds.data ?? []) as { opportunity_idx: number }[]).map((b) => b.opportunity_idx),
    ...(directorOn(ownerId) ? { measureHeads: true as const } : {}),
  };
}

export async function deleteProject(client: Supa, ownerId: string, wsId: string | null, id: string): Promise<boolean> {
  const row = await getProjectRow(client, ownerId, wsId, id);
  if (!row) return false;
  const rows = await clipRows(client, id, ownerId);
  for (const c of rows) {
    const folder = !c.purged_at ? clipFolderOf(c) : null;
    if (folder) await removeFolder(client, folder);
  }
  // The project's music tracks (lib/music/taste.ts musicPath) and voiced lines (lib/studioClips/voiceover.ts voicePath) go with it.
  await removeFolder(client, `${ownerId}/${id}/music`);
  await removeFolder(client, `${ownerId}/${id}/voice`);
  const { error } = await client.from("studio_projects").delete().eq("id", id).eq("user_id", ownerId);
  if (error) throw error;
  return true;
}

// --------------------------------------------------------------- clips ----

export type RegisterInput = {
  fingerprint: string; name: string; mime: string | null; bytes: number; durationSec: number;
  width: number | null; height: number | null; recordedAt: string | null;
};

export type RegisterResult =
  | { ok: true; clip: StudioClip; folder: string; reused: boolean; expiresAt: string }
  | { ok: false; status: number; body: Record<string, unknown> };

/**
 * Reserve a slot for a clip before its bytes are uploaded: the plan's limits
 * are checked here, on the server, and an identical clip the owner analysed
 * before lends its transcript, measurements and card (no second transcription
 * or model call). The bytes are still uploaded: each project owns its footage.
 */
export async function registerClip(client: Supa, args: { ownerId: string; viewerId: string; wsId: string | null; ent: Entitlements; project: ProjectRow; input: RegisterInput }): Promise<RegisterResult> {
  const { ownerId, viewerId, wsId, ent, project, input } = args;
  if (!(input.durationSec > 0)) return { ok: false, status: 400, body: { error: "SOCIA couldn't read this file's length." } };

  const existing = await clipRows(client, project.id, ownerId);
  if (existing.some((c) => c.fingerprint === input.fingerprint && !c.purged_at)) {
    return { ok: false, status: 409, body: { error: "This clip is already in the project.", duplicate: true } };
  }
  const [totals, ownerBytes] = await Promise.all([projectTotals(client, project.id, ownerId), ownerStorageBytes(client, ownerId)]);
  const fit: FitResult = checkClipFits(ent, totals, ownerBytes, { bytes: input.bytes, durationSec: input.durationSec });
  if (!fit.ok) return "plan" in fit ? { ok: false, status: 403, body: fit.plan as unknown as Record<string, unknown> } : { ok: false, status: 400, body: { error: fit.message } };

  // Reuse: the same footage analysed earlier (any project of this owner). A copy that was only transcribed (at the
  // Video editor, with no card) lends its transcript too (lib/studioClips/transcriptReuse.ts). A card from before
  // SOCIA looked closely is read again: the facts and the transcript still hold.
  const reuse = await reuseForNewClip(client, ownerId, input.fingerprint);
  if (reuse?.transcript) noteReused(ownerId, "transcribe", { purpose: "studio_clip", seconds: Math.round(input.durationSec) });
  if (reuse?.card) noteReused(ownerId, "studio_clip", { task: "studio_clip" });

  const row: Record<string, unknown> = {
    project_id: project.id, user_id: ownerId, position: nextPosition(existing), fingerprint: input.fingerprint,
    name: input.name.slice(0, 160), mime: input.mime, bytes: input.bytes, duration_s: input.durationSec,
    width: input.width, height: input.height, recorded_at: input.recordedAt, status: "registered",
    // Footage is kept until the person deletes it (or its project), within the plan's storage.
    expires_at: null,
    facts: reuse?.facts ?? null, transcript: reuse?.transcript ?? null, card: reuse?.card ?? null,
  };
  if (wsId) row.workspace_id = wsId;
  const { data, error } = await client.from("studio_clips").insert(row).select("*").single();
  if (error) throw error;
  const clip = data as ClipRow;
  // New footage makes an existing Content Yield stale: back to collecting
  // (the old results stay readable until the next Understand replaces them).
  await updateProject(client, project.id, project.status === "ready" ? { status: "collecting" } : {}).catch(() => null);
  return { ok: true, clip: rowToClip(clip, {}), folder: clipFolder(viewerId, project.id, clip.id), reused: Boolean(reuse?.hadCard), expiresAt: clip.expires_at ?? "" };
}

export type CompleteInput = { sourcePath: string; frames: { t: number; path: string }[]; audioPath: string | null; facts: ClipFacts | null; /** the uploaded file's size and type when it was converted on the device (HEVC, or over the limit) */ bytes?: number | null; mime?: string | null };

/** The browser finished uploading the bytes, frames and audio and measured the facts. */
export async function completeClip(client: Supa, ownerId: string, wsId: string | null, clipId: string, input: CompleteInput): Promise<StudioClip | null> {
  const { data: cur } = await scopeToWorkspace(client.from("studio_clips").select("*").eq("id", clipId).eq("user_id", ownerId), wsId).limit(1);
  const row = ((cur ?? []) as ClipRow[])[0];
  if (!row) return null;
  const patch: Record<string, unknown> = {
    source_path: input.sourcePath, frames: input.frames, audio_path: input.audioPath,
    // Measurements from this upload win over reused ones (same bytes, same numbers; this one is fresh).
    facts: input.facts ?? row.facts,
    status: row.card ? "ready" : "uploaded", error: null, updated_at: now(),
  };
  if (typeof input.bytes === "number" && input.bytes > 0) patch.bytes = Math.round(input.bytes);
  if (typeof input.mime === "string" && /^video\/[a-z0-9.+-]+$/i.test(input.mime)) patch.mime = input.mime;
  const { data, error } = await scopeToWorkspace(client.from("studio_clips").update(patch).eq("id", clipId).eq("user_id", ownerId), wsId).select("*").single();
  if (error) throw error;
  await updateProject(client, row.project_id, {}).catch(() => null);
  const r = data as ClipRow;
  return rowToClip(r, await frameUrls(client, [r]));
}

/**
 * Where the head is in a clip's stills, measured in the browser (measureHeads.ts), kept with the clip's other facts.
 * Only for an account SOCIA directs for, and only for readings that are whole: false when nothing was stored.
 */
export async function saveHeads(client: Supa, ownerId: string, wsId: string | null, clipId: string, given: unknown): Promise<boolean> {
  if (!directorOn(ownerId)) return false;
  const { data } = await scopeToWorkspace(client.from("studio_clips").select("*").eq("id", clipId).eq("user_id", ownerId), wsId).limit(1);
  const row = ((data ?? []) as ClipRow[])[0];
  const heads = cleanHeads(given, row?.duration_s ?? 0);
  if (!row || row.purged_at || !row.facts || !heads) return false;
  const { error } = await scopeToWorkspace(client.from("studio_clips").update({ facts: { ...row.facts, heads } }).eq("id", clipId).eq("user_id", ownerId), wsId);
  if (error) throw error;
  return true;
}

/** Graphics, lines and captions kept off the person's face on a finished cut (placeShots.ts), from its clips' own measurements. Nothing without them, or where SOCIA does not direct. */
function offFaces(ownerId: string, edl: Edl, rows: ClipRow[]): void {
  if (!directorOn(ownerId)) return;
  const placed = offFaceMeasured(edl, rows.map((r) => ({ clipId: r.id, width: r.width, height: r.height, heads: headsOf(r), words: trustedWords(r.transcript?.words ?? []) })));
  if (!placed) return;
  replaceCut(edl, placed.edl);
  if (placed.notes.length) edl.notes = [...edl.notes, ...placed.notes];
  cutAfter("Kept off the face", edl);
}

export async function deleteClip(client: Supa, ownerId: string, wsId: string | null, clipId: string): Promise<boolean> {
  const { data } = await scopeToWorkspace(client.from("studio_clips").select("*").eq("id", clipId).eq("user_id", ownerId), wsId).limit(1);
  const row = ((data ?? []) as ClipRow[])[0];
  if (!row) return false;
  const folder = !row.purged_at ? clipFolderOf(row) : null;
  if (folder) await removeFolder(client, folder);
  const { error } = await scopeToWorkspace(client.from("studio_clips").delete().eq("id", clipId).eq("user_id", ownerId), wsId);
  if (error) throw error;
  // Positions stay stable (labels in existing guides refer to them); a project
  // whose footage changed needs a new Understand to get a trustworthy yield.
  await updateProject(client, row.project_id, { status: "collecting", yield: null, error: null }).catch(() => null);
  return true;
}

// ----------------------------------------------------------- analysis ----

/**
 * The account as the Studio prompts see it. With `wsId` (the routes that
 * plan posts and cuts) it also carries what this workspace's earlier Studio
 * posts did once published (Learn); undefined skips that read.
 */
export async function accountContext(client: Supa, ownerId: string, brandWs: Workspace | null, wsId?: string | null): Promise<AccountContext> {
  const [p, learned, playbook] = await Promise.all([
    getProfile(client, ownerId, brandWs).catch(() => null) as Promise<{ niche?: string | null; goals?: string | null; brand_name?: string | null; brand_detail?: AccountContext["brand"] } | null>,
    wsId === undefined ? Promise.resolve(null) : studioLearnedLine(client, ownerId, wsId),
    // What goes viral in the niche (lib/nicheScan), read with the service role so a team member's cut gets the owner's playbook.
    nichePlaybookText(createServiceClient() ?? client, brandWs ? `${ownerId}:${brandWs.id}` : ownerId).catch(() => ""),
  ]);
  return { niche: p?.niche ?? null, location: p?.brand_detail?.location ?? null, goals: p?.goals ?? null, brand: p?.brand_detail ?? null, learned, ownerId, playbook: playbook || null, ...(p?.brand_name ? { brandName: p.brand_name } : {}) };
}

export function toClipInputs(rows: ClipRow[], urls: Record<string, string>): ClipInput[] {
  return rows.map((r) => ({
    id: r.id, position: r.position, name: r.name, durationSec: r.duration_s ?? 0, recordedAt: r.recorded_at,
    facts: r.facts, transcript: r.transcript, card: r.card,
    frames: r.purged_at ? [] : (r.frames ?? []).map((f) => ({ t: f.t, url: urls[f.path] })).filter((f) => f.url),
  }));
}

export function toClipForEdl(r: ClipRow): ClipForEdl {
  const a = r.facts?.audio ?? null, v = r.facts?.visual ?? null;
  return {
    id: r.id, position: r.position, durationSec: r.duration_s ?? 0,
    words: r.transcript?.words?.length ? r.transcript.words : null,
    silences: a?.silences ?? null,
    medianLuma: v?.medianLuma ?? null, warmth: v ? (v.sampled.length ? v.sampled.map((s) => s.warmth).sort((x, y) => x - y)[v.sampled.length >> 1] : null) : null,
    brightness: v?.brightness ?? null, contrastLevel: v?.contrast ?? null,
    rmsDb: a?.rmsDb ?? null, audioLevel: a?.level ?? null,
    hasSpeech: Boolean(r.card?.speech.present && r.transcript?.words?.length),
    lumaSamples: v?.sampled.length ? v.sampled.map((s) => ({ t: s.t, luma: s.luma })) : null,
    sceneCuts: v?.sceneCuts ?? null,
    ...(r.card?.moments?.length ? { seen: seenIn(r.card, r.transcript?.words) } : {}),
  };
}

function rowToBuild(row: BuildRow, rows: ClipRow[]): StudioBuild {
  // That a new cut is being made is said beside the cut, never on it: a browser would send it back.
  const { remaking: _mark, ...shownEdl } = row.edl; void _mark;
  const b = { ...row, edl: shownEdl as Edl }, remaking = remakingNow(row.edl);
  const used = new Set(b.edl.segments.map((s) => s.clipId));
  return {
    id: b.id, projectId: b.project_id, opportunityIdx: b.opportunity_idx, edl: b.edl, guide: b.guide, caption: b.caption,
    createdAt: b.created_at, durationSec: edlDurationSec(b.edl),
    footageExpired: rows.some((r) => used.has(r.id) && (r.purged_at || r.status === "expired")),
    regenerations: b.regenerations ?? 0,
    historyLength: Array.isArray(b.edl_history) ? b.edl_history.length : 0,
    ...(remaking ? { remaking: { said: remaking.said } } : {}),
    ...(b.edl.asks?.length ? { askBack: canGoBack(b.edl, b.edl_history) } : {}),
    renderPath: b.render_path ?? null,
    renderedAt: b.rendered_at ?? null,
    postId: b.post_id ?? null,
  };
}

/** Select build rows, tolerating a database without the Phase B columns. */
async function selectBuilds(client: Supa, ownerId: string, apply: (q: ReturnType<Supa["from"]>["select"] extends (...a: never[]) => infer R ? R : never) => unknown): Promise<BuildRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const run = async (cols: string) => apply(client.from("studio_builds").select(cols).eq("user_id", ownerId) as any) as Promise<{ data: unknown; error: { message?: string } | null }>;
  let res = await run(BUILD_COLS_B);
  if (res.error && /column|does not exist/i.test(res.error.message ?? "")) res = await run(BUILD_COLS);
  if (res.error) throw res.error;
  return ((res.data ?? []) as BuildRow[]);
}

export async function loadBuild(client: Supa, ownerId: string, projectId: string, idx: number, rows: ClipRow[]): Promise<StudioBuild | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [b] = await selectBuilds(client, ownerId, (q: any) => q.eq("project_id", projectId).eq("opportunity_idx", idx).limit(1));
  return b ? rowToBuild(b, rows) : null;
}

/** A build of this owner, in this Brand Workspace only (a guest of one brand never reaches another's). */
export async function loadBuildRow(client: Supa, ownerId: string, wsId: string | null, buildId: string): Promise<BuildRow | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [b] = await selectBuilds(client, ownerId, (q: any) => scopeToWorkspace(q.eq("id", buildId), wsId).limit(1));
  return b ?? null;
}

// ------------------------------------------------------ Make This Video ----

/** Everything the Player and renderer need: the build plus signed clip sources. */
export async function buildPlayerData(client: Supa, ownerId: string, wsId: string | null, buildId: string, canEdit: boolean): Promise<BuildPlayerData | null> {
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  if (!row) return null;
  const rows = (await clipRows(client, row.project_id, ownerId)).filter((r) => r.source_path && !r.purged_at && r.status !== "expired" && clipOwnsPath(r, r.source_path));
  // Stabilized copies that are done and live in the clip's own folder are signed with the source.
  // Copies recorded on the row (once supabase/studio-stabilize.sql has run) and copies found in the clip's folder (the
  // truth without the column): a cut that asks for a strength finds its copy after a reload either way.
  const asked = new Set((row.edl?.segments ?? []).filter((sg) => sg.stabilize).map((sg) => sg.clipId));
  const fromStorage = new Map(await Promise.all(rows.filter((r) => asked.has(r.id) && r.source_path).map(async (r) => [r.id, await listStable(client, r.source_path!.slice(0, r.source_path!.lastIndexOf("/") + 1))] as const)));
  const stableOf = (r: ClipRow): [StabilizeStrength, string][] => {
    const out = new Map<StabilizeStrength, string>(Object.entries(fromStorage.get(r.id) ?? {}) as [StabilizeStrength, string][]);
    for (const [k, v] of Object.entries(r.stabilized ?? {}) as [StabilizeStrength, StabRecord | undefined][]) if (v?.status === "done" && v.path && clipOwnsPath(r, v.path)) out.set(k, v.path);
    return Array.from(out.entries());
  };
  const paths = rows.flatMap((r) => [r.source_path!, ...(r.frames?.[0] && clipOwnsPath(r, r.frames[0].path) ? [r.frames[0].path] : []), ...stableOf(r).map(([, p]) => p)]);
  const urls = await signUrls(client, paths);
  const direct = directorOn(ownerId);
  const sources: BuildSource[] = rows
    .filter((r) => urls[r.source_path!])
    .map((r) => {
      const stable = Object.fromEntries(stableOf(r).map(([k, p]) => [k, urls[p]]).filter(([, u]) => Boolean(u))) as Partial<Record<StabilizeStrength, string>>;
      return {
        clipId: r.id, position: r.position, name: r.name, url: urls[r.source_path!],
        thumb: r.frames?.[0] ? urls[r.frames[0].path] ?? null : null,
        durationSec: r.duration_s ?? 0, width: r.width, height: r.height,
        // A transcript with no words (camera sound, no speech) is [] so the editor knows the words are in; null means
        // none was made. Before 2026-11-15 both were null and the editor polled the build every 5 s for 5 minutes,
        // re-signing every link each time, so the player reloaded every clip over and over (the "lag after export").
        words: r.transcript ? (r.transcript.words ?? []) : null,
        moments: r.card?.moments ?? [],
        ...(Object.keys(stable).length ? { stable } : {}),
        recordedAt: r.recorded_at,
        hasAudio: r.facts?.audio?.hasAudio ?? Boolean(r.audio_path),
        // Transcription runs before the card is built (lib/studioClips/job.ts): a clip with a card and no transcript is not getting one.
        transcribing: Boolean((r.facts?.audio?.hasAudio ?? Boolean(r.audio_path)) && !r.transcript && !r.card && r.status !== "failed" && r.status !== "expired"),
        ...(r.card ? { story: { subject: r.card.subject, setting: r.card.setting, action: r.card.action, tags: r.card.tags ?? [], people: r.card.people } } : {}),
        ...(Number.isFinite(r.facts?.visual?.medianLuma) ? { level: r.facts!.visual!.medianLuma } : {}),
        ...((direct || row.edl?.captionPlaces?.held || row.edl?.captionPlaces?.own) && headsOf(r) ? { [direct ? "heads" : "drawHeads"]: headsOf(r) } : {}),
      };
    });
  const voicePaths = (row.edl?.voiceover?.lines ?? []).map((l) => l.path).filter((p): p is string => Boolean(p) && ownsVoicePath(ownerId, row.project_id, buildId)(p!));
  const [made, voice] = await Promise.all([madeTracks(client, row, ownerId, row.project_id), voicePaths.length ? signUrls(client, voicePaths).catch(() => ({})) : Promise.resolve({})]);
  const build = rowToBuild(row, await clipRows(client, row.project_id, ownerId));
  // The last video made from this cut is a public file in scheduled-media (the draft post plays it): the editor offers it to download.
  if (row.render_path) build.renderUrl = client.storage.from("scheduled-media").getPublicUrl(row.render_path).data.publicUrl;
  // The Creative Review (finishedReview.ts): read from the cut and the clips as they are now, so it is the same for every way a cut was made.
  const own = isOwnCutIdx(row.opportunity_idx);
  // The person's own cut: nothing is credited to SOCIA ("made" is empty); the checks and tips still apply.
  const reviewed = build.edl && rows.length ? reviewCut(build.edl, reviewClips(rows)) : undefined;
  const review = reviewed && own ? { ...reviewed, made: [] } : reviewed;
  return { build, sources, canEdit, manual: isOwnCutIdx(row.opportunity_idx), music: made.music, voice, ...(direct ? { measureHeads: true as const } : {}), ...(made.unserved ? { musicUnserved: made.unserved } : {}), ...(review ? { review } : {}), ...(renderedReviewOn(ownerId) ? { renderedReview: true as const } : {}), ...(designFirstOn(ownerId) && canEdit && !isOwnCutIdx(row.opportunity_idx) ? { designFirst: true as const } : {}), ...(makeReviewOn(ownerId) && canEdit ? { makeReview: true as const } : {}), ...(renderedReviewOn(ownerId) && build.edl && !build.edl.qc && !isOwnCutIdx(row.opportunity_idx) && canEdit ? { autoQc: true as const } : {}), ...(renderedReviewOn(ownerId) && motionSpecOn(ownerId) && build.edl && (!build.edl.qc || (craftOn(ownerId) && runOf(build.edl)?.state === "fresh")) && !isOwnCutIdx(row.opportunity_idx) && canEdit && motionWanted(build.edl, row.edl_history, craftOn(ownerId)) ? { motionDesign: true as const } : {}) };
}

/**
 * The cut's soundtrack, playable: its signed link by track id. When it isn't served, `unserved` says why:
 * `cannot_verify` when the team couldn't be read or the signing call failed (loading again may work);
 * `not_available` when it isn't this account's file (lib/music/tracks.ts soundtrackOwned) or the file is gone (signing
 * answered with no link for it). The cut then plays without music this time; its stored soundtrack is left exactly as
 * it is.
 */
export async function madeTracks(client: Supa, row: { edl: { soundtrack?: { trackId: string; path: string }; audioMix?: Edl["audioMix"] } | null }, ownerId: string, projectId: string): Promise<{ music: Record<string, string>; unserved: MusicUnserved | null }> {
  const main = await madeSoundtrack(client, row, ownerId, projectId);
  // The playlist tracks on the cut's audio layers (lib/studioClips/audioMix.ts), checked the same way; one that can't
  // be served is left silent, never swapped.
  const extra = mixTrackIds(row.edl?.audioMix ?? undefined).filter((t) => !main.music[t.trackId]).slice(0, 8);
  if (!extra.length) return main;
  const owned = (await Promise.all(extra.map(async (t) => ((await soundtrackOwned(client, t, ownerId, projectId).catch(() => "unknown" as const)) === "yes" ? t : null)))).filter((t): t is { trackId: string; path: string } => Boolean(t));
  const signed = owned.length ? await signUrlsChecked(client, owned.map((t) => t.path)).catch(() => ({ urls: {} as Record<string, string>, failed: true })) : { urls: {} as Record<string, string> };
  const music = { ...main.music };
  for (const t of owned) if (signed.urls[t.path]) music[t.trackId] = signed.urls[t.path];
  return { music, unserved: main.unserved };
}

async function madeSoundtrack(client: Supa, row: { edl: { soundtrack?: { trackId: string; path: string } } | null }, ownerId: string, projectId: string): Promise<{ music: Record<string, string>; unserved: MusicUnserved | null }> {
  const st = row.edl?.soundtrack;
  if (!st?.path) return { music: {}, unserved: null };
  const owned = await soundtrackOwned(client, st, ownerId, projectId).catch(() => "unknown" as const);
  if (owned !== "yes") return { music: {}, unserved: { trackId: st.trackId, reason: owned === "unknown" ? "cannot_verify" : "not_available" } };
  const signed = await signUrlsChecked(client, [st.path]).catch(() => ({ urls: {} as Record<string, string>, failed: true }));
  const url = signed.urls[st.path];
  if (url) return { music: { [st.trackId]: url }, unserved: null };
  return { music: {}, unserved: { trackId: st.trackId, reason: signed.failed ? "cannot_verify" : "not_available" } };
}

/** The plan feature a build needs: the person's own edit is on every plan; SOCIA's first cut is Starter and up. */
export const buildFeature = (manual: boolean): "build_from_clips" | "auto_build" => (manual ? "build_from_clips" : "auto_build");

/** The opportunity index of a project's own edit (Editor V1): one per project, made by the person, never by AI. */
export const MANUAL_IDX = -1;

/**
 * One clip posted on its own (Make and schedule: "each clip on its own").
 * Its index is CLIP_IDX_BASE minus the clip's position, so each clip has at
 * most one such build. No AI writes it, so it counts like the person's own edit.
 */
export const CLIP_IDX_BASE = -1000;
export const clipIdx = (position: number) => CLIP_IDX_BASE - position;
/** The person's own edit or a single-clip post: no AI made the cut, nothing is counted. */
export const isOwnCutIdx = (idx: number) => idx === MANUAL_IDX || idx <= CLIP_IDX_BASE;

/**
 * SOCIA's cut as plans without Make This Video (auto_build) see it: the edit
 * guide, caption and notes, without the cut itself. The guide tells the person
 * how to edit it; the cut stays out of reach, so it can't be pasted into their
 * own edit and exported for free.
 */
export function guideOnly(b: StudioBuild): StudioBuild {
  return { ...b, edl: { ...b.edl, segments: [], text: [], enhance: [], audio: [], captions: null }, historyLength: 0 };
}

/** Is this build the person's own edit? Decides which plan feature and allowance apply. */
export async function isManualBuild(client: Supa, ownerId: string, wsId: string | null, buildId: string): Promise<boolean | null> {
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  return row ? isOwnCutIdx(row.opportunity_idx) : null;
}

/**
 * The project's own edit: opened as it was, or started with every ready clip
 * in upload order, full length, no text, no corrections. No model call.
 */
export async function manualBuild(client: Supa, args: { ownerId: string; wsId: string | null; project: ProjectRow; preset?: { style: EdlStyle; width: number; height: number } | null }): Promise<StudioBuild> {
  const { ownerId, wsId, project, preset } = args;
  const rows = await clipRows(client, project.id, ownerId);
  const existing = await loadBuild(client, ownerId, project.id, MANUAL_IDX, rows);
  if (existing) return existing;
  const ready = rows.filter((r) => r.source_path && !r.purged_at && r.status !== "expired" && (r.duration_s ?? 0) > 0).sort((a, b) => a.position - b.position);
  if (!ready.length) throw new Error("Add at least one clip that finished uploading.");
  const forEdl = ready.map(toClipForEdl);
  // Takes of one line: the cleanest one starts in the cut; the others stay in the clips to swap in.
  const takes = takesOf(ready);
  const inCut = ready.filter((r) => !takes.repeats.has(r.id));
  const takeLine = takesNote(takes);
  const { edl } = validateEdl({
    targetSec: { min: 1, max: Math.ceil(ready.reduce((a, r) => a + (r.duration_s ?? 0), 0)) + 1 },
    segments: inCut.map((r) => ({ clipId: r.id, in: 0, out: r.duration_s ?? 0 })),
    text: [], enhance: [], cta: null, music: null, caption: "", notes: takeLine ? [takeLine] : [],
    ...(preset ? { width: preset.width, height: preset.height } : {}), style: preset?.style ?? CLEAN_STYLE,
  }, forEdl);
  // Captions only when the person turns them on.
  edl.captions = null;
  edl.cleanSound = true;
  if (!edl.segments.length) throw new Error("These clips are too short to edit.");
  Object.assign(edl, asNewCut(withDefaultTheme(edl, forEdl, preset?.style)));
  const guide = guideFromEdl(edl, forEdl);
  const row: Record<string, unknown> = { project_id: project.id, user_id: ownerId, opportunity_idx: MANUAL_IDX, edl, guide, caption: null, model: "manual", updated_at: now() };
  if (wsId) row.workspace_id = wsId;
  const { data, error } = await client.from("studio_builds").upsert(row, { onConflict: "project_id,opportunity_idx" }).select(BUILD_COLS).single();
  if (error) throw error;
  return rowToBuild(data as BuildRow, rows);
}

/**
 * One clip as its own post: opened as it was, or started from the whole clip
 * with no text. Captions are on when the clip has transcribed speech (they
 * come from its real words); the brand preset sets size and style. No model call.
 */
export async function clipBuild(client: Supa, args: { ownerId: string; wsId: string | null; project: ProjectRow; clipId: string; preset?: { style: EdlStyle; width: number; height: number } | null }): Promise<StudioBuild> {
  const { ownerId, wsId, project, clipId, preset } = args;
  const rows = await clipRows(client, project.id, ownerId);
  const clip = rows.find((r) => r.id === clipId);
  if (!clip || !clip.source_path || clip.purged_at || clip.status === "expired" || !((clip.duration_s ?? 0) > 0)) throw new Error("That clip isn't ready to post.");
  const idx = clipIdx(clip.position);
  const existing = await loadBuild(client, ownerId, project.id, idx, rows);
  if (existing) return existing;
  const dur = clip.duration_s ?? 0;
  const { edl } = validateEdl({
    targetSec: { min: 1, max: Math.ceil(dur) + 1 },
    segments: [{ clipId: clip.id, in: 0, out: dur }],
    text: [], enhance: [], cta: null, music: null, caption: "", notes: [],
    ...(preset ? { width: preset.width, height: preset.height } : {}), style: preset?.style ?? CLEAN_STYLE,
  }, [toClipForEdl(clip)]);
  edl.captions = clip.transcript?.words?.length ? { source: "transcript" } : null;
  edl.cleanSound = true;
  if (!edl.segments.length) throw new Error("That clip is too short to post.");
  Object.assign(edl, asNewCut(withDefaultTheme(edl, [toClipForEdl(clip)])));
  const guide = guideFromEdl(edl, [toClipForEdl(clip)]);
  const row: Record<string, unknown> = { project_id: project.id, user_id: ownerId, opportunity_idx: idx, edl, guide, caption: null, model: "manual", updated_at: now() };
  if (wsId) row.workspace_id = wsId;
  const { data, error } = await client.from("studio_builds").upsert(row, { onConflict: "project_id,opportunity_idx" }).select(BUILD_COLS).single();
  if (error) throw error;
  return rowToBuild(data as BuildRow, rows);
}

/** What a save changed, for whoever wants to keep a record of it: the cut before (none, for a row that held no cut), the cut as saved, the time it was saved with, and which cut it is. */
export type SavedEdit = { before: Edl | null; after: Edl; savedAt: string; cutRound: number; cutBy: "socia" | "person" };

/**
 * An edited cut, re-validated and saved; the guide is re-rendered from the same EDL. Not every caller is a person:
 * SOCIA's own steps save through here too. `onSaved` is told what the save changed, after the save has succeeded. It
 * is awaited, and whatever it throws is ignored: the save has happened.
 */
export async function saveBuildEdl(client: Supa, ownerId: string, wsId: string | null, buildId: string, edited: Edl, onSaved?: (saved: SavedEdit) => unknown, by?: SavedBy, over?: "mine", /** the make screen: the person chose no graphics for this video, and what they typed this time */ made: { /** the editor: the designs on the last copy this tab had from the server (carry.ts designKey) */ seen?: string[]; noDesigns?: boolean; /** what the model that read their words says to hide or show again (instructModel.ts) */ unseen?: Told; asked?: string | null; /** SOCIA moved the shots of its own cut after making it (Autopilot's order and opening) */ moved?: boolean; /** the request to SOCIA this save carries out (askHistory.ts) */ ask?: AskEntry } = {}, tries = WRITE_TRIES): Promise<StudioBuild> {
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  if (!row) throw new Error("That build does not exist.");
  // `over: "mine"`: the make screen correcting the cut it saved earlier. Somebody has changed it since: theirs stays.
  if (over && !isMakeSave(row.edl)) throw new CutChanged();
  const rows = await clipRows(client, row.project_id, ownerId);
  const forEdl = rows.map(toClipForEdl);
  // Shots put in another order: a voice that ran on over the next one is still heard whole (heardWords.ts settleVoices).
  if (made.moved && edited.read && craftOn(ownerId)) {
    const byId = new Map(forEdl.map((c) => [c.id, c])), next = { ...edited, segments: joinReordered(settleVoices(edited.segments, byId).cut, byId).map((s) => (isTease(s) ? { ...s, tease: true as const } : s)) };
    edited = { ...next, text: askAtEnd(row.edl ?? edited, { ...next, text: linesAfterCut(edited, next) }) };
  }
  // A cut made from a brief keeps its brief through every save, so Regenerate still follows it.
  const edl = withBrief(revalidateEdl(edited, forEdl).edl, row.edl?.brief);
  // The playlist is the server's; the person chooses which of its tracks plays, and the levels.
  // The track stays the cut's own (a save that only moved the levels keeps it); another must be in the playlist.
  const wanted = (edited.soundtrack as { trackId?: unknown } | undefined)?.trackId;
  // A new pick that can't be checked right now (TrackCheckUnavailable) changes nothing: the stored soundtrack stays.
  let unchecked = false;
  const fromPlaylist = typeof wanted === "string" && wanted !== row.edl?.soundtrack?.trackId ? await loadTrack(client, ownerId, wsId, wanted).catch((e) => { unchecked = e instanceof TrackCheckUnavailable; return null; }) : null;
  const soundtrack = unchecked ? row.edl?.soundtrack ?? null : sanitizeSoundtrack(edited.soundtrack, row.edl?.soundtrack, () => (fromPlaylist?.ready ? { name: fromPlaylist.name, path: fromPlaylist.path } : null));
  if (soundtrack) edl.soundtrack = soundtrack;
  // Audio layers: a playlist track on a layer must be the person's own, as the soundtrack's is. The stored path is the
  // server's: tracks the cut already played keep theirs; a new one (the browser sends only its id) is looked up, at most
  // a few per save, and takes the path from the playlist; one that can't be found or checked is left out of this save.
  if (edl.audioMix) {
    const paths = new Map<string, string>([...mixTrackIds(row.edl?.audioMix), ...(row.edl?.soundtrack ? [{ trackId: row.edl.soundtrack.trackId, path: row.edl.soundtrack.path }] : []), ...(soundtrack ? [{ trackId: soundtrack.trackId, path: soundtrack.path }] : [])].map((t) => [t.trackId, t.path]));
    const fresh = [...new Set(mixTrackIds(edl.audioMix).map((t) => t.trackId))].filter((id) => !paths.has(id)).slice(0, 4);
    for (const id of fresh) { const found = await loadTrack(client, ownerId, wsId, id).catch(() => null); if (found?.ready) paths.set(id, found.path); }
    const withPaths = { ...edl.audioMix, clips: edl.audioMix.clips.map((c) => (c.src.kind === "track" && paths.has(c.src.trackId) ? { ...c, src: { ...c.src, path: paths.get(c.src.trackId)! } } : c)) };
    const mix = sanitizeAudioMix(withPaths, (trackId, path) => paths.get(trackId) === path, edlDurationSec(edl));
    if (mix) edl.audioMix = mix; else delete edl.audioMix;
  }
  // The voiceover's lines and audio are the server's (only voicing changes them); the person's switch and level come through.
  const stored = sanitizeVoiceover(row.edl?.voiceover, ownsVoicePath(ownerId, row.project_id, buildId));
  const voiceover = mergeVoiceover(stored, (edited as { voiceover?: unknown }).voiceover ?? {});
  if (voiceover) edl.voiceover = voiceover;
  if (row.edl?.voiceAuto) edl.voiceAuto = row.edl.voiceAuto;
  // How SOCIA decided the cut is the server's, like voiceAuto: the stored record stays through the person's edits, and
  // a record sent from the browser is never taken (revalidateEdl keeps only the fields it lists; this says it again).
  delete edl.decision;
  if (row.edl?.decision) edl.decision = row.edl.decision;
  // The automatic check's record is the server's too (lib/studioClips/autoQc.ts): kept through saves, never taken from the browser.
  delete edl.qc;
  if (row.edl?.qc) edl.qc = row.edl.qc;
  // The motion design's record, like the check's, is the server's own: never taken from the browser. The make screen's
  // save of a cut nobody has touched leaves it waiting for its design; a save of the person's ends that (run.ts
  // runAfterSave). Only where the designs are on, so nothing is left waiting for a switch turned on later.
  delete (edl as Edl & { motionRun?: MotionRun }).motionRun;
  const untouched = !isOwnCutIdx(row.opportunity_idx) && !row.edl?.qc && !row.edl_history?.length && motionSpecOn(ownerId);
  const craft = craftOn(ownerId);
  const storedRun = runAfterSave(runOf(row.edl), by, untouched, now(), craft ? { none: Boolean(made.noDesigns), correction: Boolean(over), able: !isOwnCutIdx(row.opportunity_idx) && motionSpecOn(ownerId) } : undefined);
  if (storedRun) (edl as Edl & { motionRun?: MotionRun }).motionRun = storedRun;
  delete (edl as Edl & { makeSaved?: true }).makeSaved;
  if (by === "make" && (makeReviewOn(ownerId) || craft)) Object.assign(edl, asMakeSave(edl));
  // What must not be seen: from the request the cut was made from, and from what they typed when making it again. Its
  // covers change first, so a design is carried over the picture as it will be.
  // The text the video was last made from, sent again as it was, says nothing new: what they asked to see since stays seen.
  const sameText = Boolean(made.asked && made.asked.trim() === saidOf(row.edl));
  const seen: Seen = craft ? hidingAfter(hidesNow(row.edl), sameText ? null : made.asked, made.unseen, sameText) : { hides: hidesOf(row.edl), shows: [] }, hides = seen.hides;
  if (craft && (by === "make" || over)) replaceCut(edl, overCovers(coversAfter(edl, rows, hides), rows, hides));
  // Designed moments (lib/motionSpec) are the server's too: a spec is kept only as it was stored where it was made.
  if (edl.scenes) edl.scenes = keepMotion(edl.scenes, row.edl?.scenes, coverSpans(edl), (sec) => sameCutUntil(row.edl, edl, sec));
  // SOCIA correcting the video it is making, or the person changing it: the designs go with the footage they were drawn
  // for (lib/motionSpec/carry.ts). The screen says which designs it had; one it never had was never taken off.
  if ((over || by !== "make") && row.edl && craft) replaceCut(edl, savedDesigns(edl, edited.scenes, row.edl, { socia: Boolean(over), ...(made.seen ? { seen: made.seen } : { unseen: ["fresh", "running"].includes(runOf(edited)?.state ?? "") }) }));
  // The same video made again: the designs already paid for come with it, in this one save, so nothing can stop between.
  if (by === "make" && !over && craft && row.edl) replaceCut(edl, withPaidDesigns(edl, row.edl, placeOn(forEdl)));
  // Footage over the talking goes back on its words: the look and the person's instructions moved the shots since.
  if (craft && (by === "make" || made.moved)) replaceCut(edl, layOver(edl, forEdl, mustNotShow(rows, null, hides)));
  else if (edl.broll) replaceCut(edl, ownWhatMoved(edl, row.edl));
  replaceCut(edl, withHides(edl, craft ? hidesToKeep(row.edl, hides) : hidesKept(row.edl), craft ? seen.shows : showsOf(row.edl)));
  if (craft) replaceCut(edl, withSaid(edl, made.asked?.trim() || saidOf(row.edl)));
  // What kind of video it is was decided when the cut was made, and stays the server's.
  if (row.edl?.read) edl.read = row.edl.read; else delete edl.read;
  if (craft && edl.read) edl.notes = voiceNotes(edl.notes ?? [], edl.segments, forEdl);
  if (!edl.segments.length) throw new Error("A cut needs at least one clip.");
  // What was asked of SOCIA is the server's list; this save's own request is written as it is true of the cut stored here.
  // Sent a second time (its reply was lost), it is measured against the cut as it was before it, not the one it made.
  const asks = asksOf(row.edl), ask = made.ask && isMade(made.ask) ? made.ask : undefined;
  delete edl.asks;
  delete edl.remaking;
  if (remakingNow(row.edl)) edl.remaking = row.edl.remaking;
  const was = ask && asks.some((a) => a.id === ask.id) ? cutBefore(row.edl_history, ask.id) ?? row.edl : row.edl;
  if (ask) edl.asks = carriedOut(asks, settleAsk({ ...ask, at: now() }, was, edited, edl)); else if (asks.length) edl.asks = asks;
  const history = [...(row.edl_history ?? []), row.edl && asksSlim(withoutShelf(row.edl))].slice(-HISTORY_MAX);
  const guide = guideFromEdl(edl, forEdl);
  const savedAt = now();
  const { data: written, error } = await unmoved(scopeToWorkspace(client.from("studio_builds").update({ edl, edl_history: history, guide, caption: edl.caption || null, updated_at: savedAt }).eq("id", buildId).eq("user_id", ownerId), wsId), row).select("id");
  if (error) throw error;
  // Something landed since this was read (a new cut, a design): saved again over that, so it is in the history and not lost.
  if (!written?.length) {
    if (tries <= 1) throw new Error("That build was saved somewhere else at the same time.");
    return saveBuildEdl(client, ownerId, wsId, buildId, edited, onSaved, by, over, made, tries - 1);
  }
  if (onSaved) {
    try { await onSaved({ before: row.edl ?? null, after: edl, savedAt, cutRound: row.regenerations ?? 0, cutBy: isOwnCutIdx(row.opportunity_idx) ? "person" : "socia" }); }
    catch (e) { console.error("[studio] the save's follow-up failed; the cut is saved:", e instanceof Error ? e.message : e); }
  }
  return rowToBuild({ ...row, edl, edl_history: history, guide, caption: edl.caption || null }, rows);
}

/** What the person has said not to show in this video, its request included, where nothing was kept yet. */
const hidesNow = (e: Edl | null | undefined): Seen => ({ hides: hidesKept(e) ?? askedToHide(e?.brief ? storedAskedOf(e.brief) : null), shows: showsOf(e) });
/** The list to store: an empty one too where something was hidden before, so its request never hides it again. */
const hidesToKeep = (stored: Edl | null | undefined, hides: string[]): string[] | undefined => (hides.length || hidesKept(stored) || hidesNow(stored).hides.length ? hides : undefined);

/** Designs put on a cut that has none of them (lib/motionSpec/server.ts placeMotion); a line one would sit on gives way. */
const placeOn = (clips: { id: string; words?: TranscriptWord[] | null; durationSec: number }[]) => (bare: Edl, designs: EdlScene[]): Edl =>
  clearLines({ ...bare, scenes: placeMotion(bare, designs, clips.map((c) => ({ id: c.id, words: c.words ?? null, durationSec: c.durationSec }))) }, Object.fromEntries(clips.map((c) => [c.id, c.words]))).edl;

/** A new version of the cut made by the model (regenerateBuild): its designs and their record come with it. */
function keepRemadeDesigns(edl: Edl, row: BuildRow, forEdl: ClipForEdl[]): void {
  const run = runOf(row.edl);
  if (!run) return;
  replaceCut(edl, withPaidDesigns(withRun(edl, run), row.edl, placeOn(forEdl)));
  const lost = runOf(edl)?.lost ?? 0;
  if (lost) edl.notes = [...edl.notes, `${lost} animation${lost === 1 ? "" : "s"} from the last version didn't fit this cut and ${lost === 1 ? "was" : "were"} left out.`];
}

/**
 * A write only over the row as it was read. Every save changes the time; the automatic steps (the motion design, the
 * check) leave it alone and stamp their own records instead, so those are held to as well.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function unmoved(q: any, row: BuildRow): any {
  const same = (col: string, v: string | null | undefined) => { q = v ? q.eq(col, v) : q.is(col, null); };
  if (row.updated_at) q = q.eq("updated_at", row.updated_at);
  same("edl->motionRun->>at", runOf(row.edl)?.at);
  same("edl->motionRun->>state", runOf(row.edl)?.state);
  same("edl->qc->>at", row.edl?.qc?.at);
  // Two new versions asked for at once: the second finds the first one's mark.
  same("edl->remaking->>at", row.edl?.remaking?.at);
  return q;
}
const WRITE_TRIES = 5;

/** The stored cut changed from how it was read, tried again over a write that landed in between. `change` gives the columns to write, or null to leave it. */
async function changeBuild(client: Supa, ownerId: string, wsId: string | null, buildId: string, change: (row: BuildRow) => Record<string, unknown> | null | Promise<Record<string, unknown> | null>): Promise<{ row: BuildRow; written: boolean }> {
  for (let attempt = 1; ; attempt++) {
    const row = await loadBuildRow(client, ownerId, wsId, buildId);
    if (!row) throw new Error("That build does not exist.");
    const patch = await change(row);
    if (!patch) return { row, written: false };
    const write = (p: Record<string, unknown>) => unmoved(scopeToWorkspace(client.from("studio_builds").update(p).eq("id", buildId).eq("user_id", ownerId), wsId), row).select("id") as Promise<{ data: unknown[] | null; error: { message?: string } | null }>;
    let { data, error } = await write(patch);
    if (error && "regenerations" in patch && /column|does not exist/i.test(error.message ?? "")) { const { regenerations: _n, ...rest } = patch; void _n; ({ data, error } = await write(rest)); }
    if (error) throw error;
    if (data?.length) return { row: { ...row, ...patch } as BuildRow, written: true };
    if (attempt >= WRITE_TRIES) throw new Error("That build was saved somewhere else at the same time.");
  }
}

/** The stored cut without its clips' links: the editor looking whether a new cut has arrived. */
export async function storedBuild(client: Supa, ownerId: string, wsId: string | null, buildId: string): Promise<StudioBuild | null> {
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  return row ? rowToBuild(row, await clipRows(client, row.project_id, ownerId)) : null;
}

/** A request that left the video as it was, kept in the history. The cut itself is not touched, so nothing is added to go back to; one already on the list stays as it is. */
export async function noteAsk(client: Supa, ownerId: string, wsId: string | null, buildId: string, entry: AskEntry): Promise<StudioBuild> {
  const { row } = await changeBuild(client, ownerId, wsId, buildId, (r) => {
    const asks = asksOf(r.edl);
    return asks.some((a) => a.id === entry.id) ? null : { edl: { ...r.edl, asks: addAsk(asks, { ...entry, at: now() }) } };
  });
  return rowToBuild(row, await clipRows(client, row.project_id, ownerId));
}

/** The video as it was before a request to SOCIA. The cut comes from the build's own history, so it was checked when it was stored; the one it replaces goes to history in turn. Null when that version is no longer kept. */
export async function goBackBefore(client: Supa, ownerId: string, wsId: string | null, buildId: string, askId: string, entryId: string): Promise<StudioBuild | null> {
  let gone = false, rows: ClipRow[] | null = null;
  const { row } = await changeBuild(client, ownerId, wsId, buildId, async (r) => {
    const asks = asksOf(r.edl), asked = asks.find((a) => a.id === askId), from = asked ? cutBefore(r.edl_history, askId) : null;
    // Asked twice (the first reply was lost): it has already gone back.
    if (asks.some((a) => a.id === entryId)) return null;
    gone = !asked || !from;
    if (!asked || !from) return null;
    rows = await clipRows(client, r.project_id, ownerId);
    const run = runOf(r.edl);
    // The automatic steps' records stay as they are now: going back never starts a paid check or design again.
    const { qc: _q, remaking: _r, ...before } = withoutRun(from); void [_q, _r];
    const edl: Edl = { ...before, ...(r.edl.qc ? { qc: r.edl.qc } : {}), ...(remakingNow(r.edl) ? { remaking: r.edl.remaking } : {}), asks: addAsk(asks, { id: entryId, at: now(), said: asked.said, state: "back", done: [], left: [] }) };
    const next = run ? withRun(edl, run) : edl;
    return { edl: next, edl_history: [...(r.edl_history ?? []), asksSlim(withoutShelf(r.edl))].slice(-HISTORY_MAX), guide: guideFromEdl(next, rows.map(toClipForEdl)), caption: next.caption || null, updated_at: now() };
  });
  return gone ? null : rowToBuild(row, rows ?? (await clipRows(client, row.project_id, ownerId)));
}

type RemakeArgs = { ownerId: string; wsId: string | null; buildId: string; directive: RegenerateDirective; acct: AccountContext; style?: EditStyleId; ask?: string; /** the request this remake carries out, for the history (askHistory.ts) */ entry?: AskEntry };
/** Said on the stored cut while a new one is being made, so an editor opened meanwhile shows it and a second one isn't started. */
export async function regenerateBuild(client: Supa, args: RemakeArgs): Promise<StudioBuild> {
  const { ownerId, wsId, buildId } = args, at = now();
  await changeBuild(client, ownerId, wsId, buildId, (r) => {
    if (remakingNow(r.edl)) throw new Error(ALREADY_REMAKING);
    return { edl: { ...r.edl, remaking: { at, said: args.entry?.said ?? "" } } };
  });
  try {
    return await remadeBuild(client, args);
  } catch (e) {
    await changeBuild(client, ownerId, wsId, buildId, (r) => {
      if (r.edl.remaking?.at !== at) return null;
      const { remaking: _r, ...edl } = r.edl; void _r;
      return { edl };
    }).catch(() => undefined);
    throw e;
  }
}
export const ALREADY_REMAKING = "SOCIA is already making a new version of this video. Wait for it, then ask again.";

/** Pass 3 again with a directive ("faster", "different hook", …); the previous cut goes to history. */
async function remadeBuild(client: Supa, args: RemakeArgs): Promise<StudioBuild> {
  const { ownerId, wsId, buildId, directive, acct } = args;
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  if (!row) throw new Error("That build does not exist.");
  if ((row.regenerations ?? 0) >= MAX_REGENERATIONS) throw new Error(`This post has been regenerated ${MAX_REGENERATIONS} times, the limit for one build. Edit the cut directly, or open another post.`);
  const project = await getProjectRow(client, ownerId, wsId, row.project_id);
  if (!project) throw new Error("That post is not in this project's results.");
  const rows = await clipRows(client, project.id, ownerId);
  // A cut made from a brief has no Content Yield post behind it: the brief is the post.
  const brief = isBriefIdx(row.opportunity_idx) ? row.edl?.brief ?? null : null;
  const opp = brief
    ? opportunityFromBrief(titleFor(brief.prompt ?? brief.expanded ?? null, null), brief.prompt ?? brief.expanded ?? "Recreate the reference's structure and style.", rows.filter((r) => r.card && !r.purged_at).map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, card: r.card })), row.opportunity_idx)
    : project.yield?.opportunities.find((o) => o.idx === row.opportunity_idx);
  if (!opp) throw new Error("That post is not in this project's results.");
  // "Use different clips" may draw on the whole project; the others stay on the post's clips.
  const pool = directive === "different_clips" ? rows.filter((r) => r.card && !r.purged_at) : rows.filter((r) => opp.clipIds.includes(r.id));
  const ordered = [...pool.filter((r) => opp.clipIds.includes(r.id)), ...pool.filter((r) => !opp.clipIds.includes(r.id))];
  const urls = await frameUrls(client, ordered);
  // The cut keeps its editing style, unless this is "make it again in another style".
  const typed = craftOn(ownerId) && args.ask ? styleFor(ordered, acct, args.ask, null) : null;
  const pick: StylePick | null = directive === "restyle" && args.style ? { id: args.style, why: "you chose it", basis: "asked" } : typed?.basis === "asked" ? { ...typed, why: "you asked for it" } : row.edl.editStyle ? null : styleFor(ordered, acct, brief?.prompt, brief ? settingsOf(brief) : null);
  const style = pick?.id ?? row.edl.editStyle ?? "process";
  // With the craft guide on, only a style somebody asked for is kept; one SOCIA had guessed gives way to the kind of
  // video the model reads now. A cut that does not say who chose its style keeps it.
  const guessed: StylePick | null = !craftOn(ownerId) || pick?.basis === "asked" ? null : pick ?? (styleGuessed(row.edl) ? { id: style, why: "the last version was cut that way", basis: "footage" } : null);
  // This cut's model calls, for its record's cost (lib/studioClips/evals/cutCost.ts): the calls of this version only.
  const calls = usageList();
  const { raw, model } = await opportunityEdl(opp, toClipInputs(ordered, urls), { ...acct, audio: acct.audio ?? (await audioLine(client, ownerId, wsId)) }, { directive, previous: row.edl, ...(args.ask ? { ask: args.ask } : {}), ...(craftOn(ownerId) && hidesToKeep(row.edl, []) ? { hides: hidesNow(row.edl).hides, ...(showsOf(row.edl).length ? { shows: showsOf(row.edl) } : {}) } : {}) }, brief ? briefText(brief) : null, null, guessed ? undefined : style, { onUsage: calls.add });
  const forEdl = rows.map(toClipForEdl);
  // The person's own request, in whichever shape the brief was stored: never the style's lines it carries (storedAskedOf).
  const person = brief ? storedAskedOf(brief) : null;
  // What they typed for this version counts as the brief does: "cut out every pause" was not passed on.
  const said = brief ? settingsOf(brief) : null, askedNow = craftOn(ownerId) && args.ask ? [said, args.ask].filter(Boolean).join(". ") : said;
  const edl = shaped(raw, forEdl, acct, askedNow, style, guessed ?? pick, Boolean(brief), person);
  if (!edl.segments.length) throw new Error("SOCIA couldn't build a usable cut with that change. Try another option.");
  // A new version keeps the look the cut had (cuts saved before styles were stored had the CapCut look).
  edl.style = row.edl.style ?? CAPCUT_STYLE;
  edl.cleanSound = row.edl.cleanSound ?? true;
  // A brief's cut keeps its size, its look and the brief itself.
  if (brief) { edl.brief = brief; edl.width = row.edl.width; edl.height = row.edl.height; if (row.edl.style) edl.style = row.edl.style; if (row.edl.captions) edl.captions = row.edl.captions; }
  // The sound chosen from the playlist stays with the cut.
  if (row.edl.soundtrack) edl.soundtrack = row.edl.soundtrack;
  // Its audio layers stay too, except sound effects timed to the old cut's moments (lib/studioClips/audioMix.ts).
  const keptMix = mixForNewCut(row.edl.audioMix, edlDurationSec(edl));
  if (keptMix.mix) edl.audioMix = keptMix.mix;
  if (row.edl.lookAuto) edl.lookAuto = row.edl.lookAuto;
  // Where the cut was made for (its text safe zone) and the brand's look decided for it stay with the cut, as its look does.
  if (row.edl.safeZone) edl.safeZone = row.edl.safeZone;
  if (row.edl.brandLook) edl.brandLook = row.edl.brandLook;
  // The voiceover was paid for: it stays, and "Write it again" fits it to the new cut.
  if (row.edl.voiceover) edl.voiceover = row.edl.voiceover;
  if (row.edl.voiceAuto) edl.voiceAuto = row.edl.voiceAuto;
  // The stopwatch and the final time the person gave stay with the cut.
  if (row.edl.stopwatch) edl.stopwatch = row.edl.stopwatch;
  // Picture and sound corrections are per clip, so they still hold for the clips the new cut keeps;
  // cut pauses belonged to the old cut.
  const kept = sanitizeFinish(row.edl.finish, new Set(edl.segments.map((s) => s.clipId)));
  if (kept && (kept.look !== "off" || kept.sound)) edl.finish = { ...kept, pausesCut: null };
  // The new cut keeps the theme the old one had (or takes the default), with the person's changes on top of it
  // (their caption style, font and colours used to be dropped by every "make it again"), and stays without
  // captions when they switched them off.
  // A stored cut with no theme takes the theme stored cuts open in (LEGACY_THEME_ID), as it did before the clean default.
  Object.assign(edl, withDefaultTheme(edl, forEdl, null, row.edl.theme?.id ?? (row.edl.textLook === "clean" ? null : LEGACY_THEME_ID), row.edl.theme?.overrides));
  if (row.edl.captionsOff) { edl.captions = null; edl.captionsOff = true; }
  // A new version of a cut built with the clean default stays one; a stored cut's new version keeps the look it had.
  if (row.edl.textLook === "clean") Object.assign(edl, asNewCut(edl, { brief: person }));
  Object.assign(edl, numberEachShot(edl, person));
  // Who places the captions stays as it was: the person where they put them, or SOCIA shot by shot. Another place this request names is tried first in the new cut, as in any request a cut is made from.
  if (row.edl.captionPlaces?.own || row.edl.captionPlaces?.held) {
    const { from, own, asked } = row.edl.captionPlaces, next = askedPlace(args.ask ?? null);
    const kept: Edl = { ...edl, captionPlaces: { from, at: {}, ...(own ? { own: true as const } : { held: true as const, ...(asked ? { asked: true as const } : {}) }) } };
    Object.assign(edl, next && !(own && next === from) ? preferPlace(kept, next) : keepOwn(kept));
  }
  // What must not be seen: as it stood, with what they typed now and what the model read in it.
  const craft = craftOn(ownerId), seen: Seen = craft ? hidingAfter(hidesNow(row.edl), args.ask, edl.read ? { hide: hidesOf(edl), show: showsOf(edl) } : undefined, true) : { hides: hidesOf(row.edl), shows: showsOf(row.edl) }, hides = seen.hides;
  if (craft) replaceCut(edl, overCovers(coverAndSpell(edl, rows, plainTyped(person), acct.brandName, hides), rows, hides));
  replaceCut(edl, withHides(layOver(edl, forEdl, craft ? mustNotShow(rows, null, hides) : mustNotShow(rows, [person, args.ask].filter(Boolean).join(". "))), craft ? (edl.read ? hides : hidesToKeep(row.edl, hides)) : hidesKept(row.edl), seen.shows));
  if (craft) replaceCut(edl, withSaid(edl, saidOf(row.edl)));
  if (craftOn(ownerId)) keepRemadeDesigns(edl, row, forEdl);
  offFaces(ownerId, edl, ordered);
  // Last, before the record of how the cut was decided and the save (lastOneAtATime below).
  lastOneAtATime(edl, forEdl);
  withRecord(edl, () => remadeRecord({ brief, pick: guessed ? styleMade(edl, guessed) : pick, kept: guessed || pick ? null : style, previous: row.edl.decision, restyled: directive === "restyle" && Boolean(args.style), genre: edl.genre ?? null, clips: ordered.length, brandRead: Boolean(brandContext(acct.brand)), cost: calls.cost() }));
  cutAfter("Saved the cut", edl, { directive, ask: args.ask ?? null });
  const guide = guideFromEdl(edl, forEdl);
  // Minutes have passed since the cut was read: what was saved, asked or designed meanwhile goes to history with the
  // version it was on, never lost, and a design paid for meanwhile comes along.
  const { row: stored } = await changeBuild(client, ownerId, wsId, buildId, (fresh) => {
    const next: Edl = { ...edl };
    if (craftOn(ownerId) && runOf(fresh.edl)?.at !== runOf(row.edl)?.at) keepRemadeDesigns(next, fresh, forEdl);
    const asks = asksOf(fresh.edl);
    if (args.entry && isMade(args.entry)) next.asks = carriedOut(asks, { ...args.entry, at: now() }); else if (asks.length) next.asks = asks;
    return { edl: next, edl_history: [...(fresh.edl_history ?? []), asksSlim(withoutShelf(fresh.edl))].slice(-HISTORY_MAX), guide, caption: next.caption || null, model, updated_at: now(), regenerations: (fresh.regenerations ?? 0) + 1 };
  });
  return rowToBuild(stored, rows);
}

// ------------------------------------------------- from a brief or a reference ----

/** The project's cuts made from a brief, newest first: id, title and what they follow. */
export async function listBriefBuilds(client: Supa, ownerId: string, wsId: string | null, projectId: string): Promise<{ id: string; title: string; referenceName: string | null; createdAt: string }[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await selectBuilds(client, ownerId, (q: any) => scopeToWorkspace(q.eq("project_id", projectId).lte("opportunity_idx", -2).gte("opportunity_idx", -999), wsId).order("created_at", { ascending: false }).limit(20));
  return rows.map((b) => {
    const brief = b.edl?.brief ?? null;
    const title = brief?.prompt ?? brief?.expanded ? titleFor(brief.prompt ?? brief.expanded ?? null, null) : brief?.referenceName ? `Like “${brief.referenceName}”` : "Your video";
    return { id: b.id, title, referenceName: brief?.referenceName ?? null, createdAt: b.created_at };
  });
}

/** Your clips: every clip of this Brand Workspace whose footage is still stored, one per piece of footage. */
export async function listLibrary(client: Supa, ownerId: string, wsId: string | null): Promise<LibraryClip[]> {
  const { data, error } = await scopeToWorkspace(
    client.from("studio_clips").select("id, project_id, fingerprint, name, duration_s, bytes, frames, source_path, status, created_at").eq("user_id", ownerId).is("purged_at", null).in("status", ["ready", "uploaded"]),
    wsId,
  ).order("created_at", { ascending: false }).limit(400);
  if (error) throw error;
  type Row = Pick<ClipRow, "id" | "project_id" | "fingerprint" | "name" | "duration_s" | "bytes" | "frames" | "source_path" | "status" | "created_at">;
  const rows = dedupeByFootage(((data ?? []) as Row[]).filter((r) => clipOwnsPath(r, r.source_path))).slice(0, 200);
  if (!rows.length) return [];
  const projectIds = Array.from(new Set(rows.map((r) => r.project_id)));
  const { data: projects } = await scopeToWorkspace(client.from("studio_projects").select("id, title").eq("user_id", ownerId).in("id", projectIds), wsId);
  const titles = new Map(((projects ?? []) as { id: string; title: string | null }[]).map((p) => [p.id, p.title]));
  const thumbPath = (r: Row) => { const f = r.frames?.[0]?.path; return f && clipOwnsPath(r, f) ? f : null; };
  const urls = await signUrls(client, rows.map(thumbPath).filter((x): x is string => Boolean(x)));
  return rows.filter((r) => titles.has(r.project_id)).map((r) => ({
    id: r.id, projectId: r.project_id, projectTitle: titles.get(r.project_id) ?? null, name: r.name,
    durationSec: r.duration_s, bytes: r.bytes, addedAt: r.created_at, thumb: urls[thumbPath(r) ?? ""] ?? null,
  }));
}

/**
 * A new video from clips you already have: each chosen clip is copied (row
 * and files) into the project, keeping what SOCIA already understood about
 * it, within the plan's limits. Returns how many were added and why any weren't.
 */
export async function copyClipsInto(client: Supa, args: { ownerId: string; viewerId: string; wsId: string | null; ent: Entitlements; project: ProjectRow; clipIds: string[] }): Promise<{ added: number; skipped: string[] }> {
  const { ownerId, viewerId, wsId, ent, project } = args;
  const ids = Array.from(new Set(args.clipIds)).slice(0, MAX_COPY);
  const { data, error } = await scopeToWorkspace(client.from("studio_clips").select("*").eq("user_id", ownerId).in("id", ids).is("purged_at", null), wsId);
  if (error) throw error;
  const byId = new Map(((data ?? []) as ClipRow[]).map((r) => [r.id, r]));
  const st = storageClient(client).storage.from(STUDIO_BUCKET);
  const skipped: string[] = [];
  let added = 0;
  for (const id of ids) {
    const src = byId.get(id);
    const folder = src ? clipFolderOf(src) : null;
    if (!src || !folder) { skipped.push("A clip whose footage is no longer stored was left out."); continue; }
    const existing = await clipRows(client, project.id, ownerId);
    if (existing.some((c) => c.fingerprint === src.fingerprint && !c.purged_at)) continue;
    const [totals, ownerBytes] = await Promise.all([projectTotals(client, project.id, ownerId), ownerStorageBytes(client, ownerId)]);
    const fit = checkClipFits(ent, totals, ownerBytes, { bytes: src.bytes, durationSec: src.duration_s ?? 0 });
    if (!fit.ok) { skipped.push(`${src.name}: ${"plan" in fit ? fit.plan.error : fit.message}`); continue; }
    const row: Record<string, unknown> = {
      project_id: project.id, user_id: ownerId, position: nextPosition(existing), fingerprint: src.fingerprint,
      name: src.name, mime: src.mime, bytes: src.bytes, duration_s: src.duration_s, width: src.width, height: src.height,
      recorded_at: src.recorded_at, status: "registered", expires_at: null, facts: src.facts, transcript: src.transcript, card: src.card,
    };
    if (wsId) row.workspace_id = wsId;
    const { data: ins, error: insErr } = await client.from("studio_clips").insert(row).select("*").single();
    if (insErr) throw insErr;
    const clip = ins as ClipRow;
    const plan = copyPaths({ folder, source: src.source_path, frames: src.frames ?? [], audio: src.audio_path }, { uploaderId: viewerId, projectId: project.id, clipId: clip.id });
    let ok = Boolean(plan.source);
    for (const [from, to] of plan.pairs) {
      if (!ok) break;
      const { error: cpErr } = await st.copy(from, to);
      if (cpErr) ok = false;
    }
    if (!ok) {
      await removeFolder(client, clipFolder(viewerId, project.id, clip.id));
      await client.from("studio_clips").delete().eq("id", clip.id).eq("user_id", ownerId);
      skipped.push(`${src.name}: its footage couldn't be copied.`);
      continue;
    }
    await client.from("studio_clips").update({ source_path: plan.source, frames: plan.frames, audio_path: plan.audio, status: clip.card ? "ready" : "uploaded", updated_at: now() }).eq("id", clip.id).eq("user_id", ownerId);
    added++;
  }
  if (added) await updateProject(client, project.id, project.status === "ready" ? { status: "collecting" } : {}).catch(() => null);
  return { added, skipped };
}

/** Every cut of this Brand Workspace, newest first, for the Edit tab (lib/studioClips/videos.ts names them). */
export async function listVideos(client: Supa, ownerId: string, wsId: string | null, limit = 30): Promise<VideoSummary[]> {
  type Row = { id: string; project_id: string; opportunity_idx: number; edl: Edl | null; created_at: string; updated_at?: string | null; render_path?: string | null; post_id?: string | null };
  const run = (cols: string) => scopeToWorkspace(client.from("studio_builds").select(cols).eq("user_id", ownerId), wsId).order("created_at", { ascending: false }).limit(limit);
  let res = await run("id, project_id, opportunity_idx, edl, created_at, updated_at, render_path, post_id");
  if (res.error && /column|does not exist/i.test(res.error.message ?? "")) res = await run("id, project_id, opportunity_idx, edl, created_at");
  if (res.error) throw res.error;
  const rows = (res.data ?? []) as unknown as Row[];
  if (!rows.length) return [];
  const projectIds = Array.from(new Set(rows.map((r) => r.project_id)));
  const [projects, clips] = await Promise.all([
    scopeToWorkspace(client.from("studio_projects").select("id, title, yield, created_at").eq("user_id", ownerId).in("id", projectIds), wsId),
    client.from("studio_clips").select("project_id, position, name").eq("user_id", ownerId).in("project_id", projectIds),
  ]);
  const proj = new Map(((projects.data ?? []) as { id: string; title: string | null; yield: YieldResult | null; created_at: string }[]).map((p) => [p.id, p]));
  const clipName = new Map(((clips.data ?? []) as { project_id: string; position: number; name: string | null }[]).map((c) => [`${c.project_id}:${c.position}`, c.name]));
  return rows
    // A cut whose project is gone (or belongs elsewhere) isn't listed.
    .filter((r) => proj.has(r.project_id))
    .map((r) => {
      const p = proj.get(r.project_id)!;
      const idx = r.opportunity_idx;
      return {
        id: r.id, projectId: r.project_id, kind: videoKind(idx),
        title: videoTitle({
          idx, brief: r.edl?.brief ?? null,
          ideaTitle: idx >= 0 ? p.yield?.opportunities.find((o) => o.idx === idx)?.title ?? null : null,
          clipName: idx <= CLIP_IDX_BASE ? clipName.get(`${r.project_id}:${CLIP_IDX_BASE - idx}`) ?? null : null,
          projectTitle: p.title, projectDate: p.created_at,
        }),
        updatedAt: r.updated_at ?? r.created_at,
        rendered: Boolean(r.render_path),
        postId: r.post_id ?? null,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Pass 3 from a written brief, a reference breakdown, or both, over every
 * understood clip in the project. The reference's text style is applied to
 * the cut; the brand preset gives the size. Saved as a new build.
 */
/**
 * The whole footage, finished as asked and nothing more (lib/studioClips/briefIntent.ts):
 * every clip in order and in full, captions from the real words when there's
 * speech, the sound cleaned. No model call, no text, no ending card, no music
 * (that comes from the person's playlist in the editor). Saved as a new build from the brief.
 */
export async function wholeFromBrief(client: Supa, args: { ownerId: string; wsId: string | null; project: ProjectRow; prompt: string; music: boolean; tighten?: boolean; acct?: AccountContext; preset?: { style: EdlStyle; width: number; height: number } | null; voiceover?: VoiceoverAsk }): Promise<StudioBuild> {
  // `music` in the brief is the person's to act on in the editor now (their own playlist); the cut is made without a track.
  const { ownerId, wsId, project, prompt, tighten, preset } = args;
  const rows = await clipRows(client, project.id, ownerId);
  const all = rows.filter((r) => r.source_path && !r.purged_at && r.status !== "expired" && (r.duration_s ?? 0) > 0).sort((a, b) => a.position - b.position);
  if (!all.length) throw new Error("Add a clip first.");
  // Takes of one line: the cleanest one is in the whole video, the others stay in the clips.
  const takes = takesOf(all);
  const usable = all.filter((r) => !takes.repeats.has(r.id));
  const takeLine = takesNote(takes);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const existing = await selectBuilds(client, ownerId, (q: any) => q.eq("project_id", project.id).lte("opportunity_idx", -2));
  const idx = nextBriefIdx(existing.map((b) => b.opportunity_idx));
  const total = usable.reduce((a, r) => a + (r.duration_s ?? 0), 0);
  const forEdl = all.map(toClipForEdl);
  const { edl } = validateEdl({
    targetSec: { min: 1, max: Math.ceil(total) + 1 },
    segments: usable.map((r) => ({ clipId: r.id, in: 0, out: r.duration_s ?? 0 })),
    text: [], enhance: [], cta: null, music: null, caption: "", notes: takeLine ? [takeLine] : [],
    ...(preset ? { width: preset.width, height: preset.height } : {}), style: preset?.style ?? CLEAN_STYLE,
  }, forEdl);
  if (!edl.segments.length) throw new Error("These clips are too short to post.");
  // Its joins follow the footage's editing style (hard cuts for someone talking).
  const wholePick = styleFor(usable, args.acct ?? { niche: null, location: null, goals: null, brand: null }, prompt);
  edl.editStyle = wholePick.id;
  // The whole video stays as it is, unless the prompt asked for the pauses or mistakes to come out.
  Object.assign(edl, finishCut(edl, forEdl, prompt, { tighten: Boolean(tighten) }));
  edl.captions = usable.some((r) => r.transcript?.words?.length) ? { source: "transcript" } : null;
  edl.cleanSound = true;
  edl.brief = { prompt, reference: null, referenceName: null, ...(args.voiceover ? { voiceover: args.voiceover } : {}) };
  Object.assign(edl, asNewCut(withDefaultTheme(edl, forEdl, preset?.style), { brief: askedOf({ prompt }) }));
  // What really happened (lib/creativeDecision/record.ts): the style was picked from the typed words and the speech,
  // no model read the clips' cards and no library was read. The footage the cut understood is not counted: none was.
  // No model call was made for it: its cost is measured, and nothing was spent (cutCost.ts decisionCostFrom of no calls).
  const record = safely(() => decisionRecordFrom({ brief: edl.brief, pkg: null, personalized: null, style: { id: wholePick.id, ...(wholePick.basis ? { basis: wholePick.basis } : {}) }, genre: null, cost: decisionCostFrom([]) }));
  withRecord(edl, () => (record ? { ...record, inputs: { ...record.inputs, brand: { status: "not_read", count: null, unit: null } } } : null));
  const guide = guideFromEdl(edl, forEdl);
  const row: Record<string, unknown> = { project_id: project.id, user_id: ownerId, opportunity_idx: idx, edl, guide, caption: null, model: "manual", updated_at: now() };
  if (wsId) row.workspace_id = wsId;
  const { data, error } = await client.from("studio_builds").insert(row).select(BUILD_COLS).single();
  if (error) throw error;
  cutAfter("Kept the whole video and did only what was asked", edl, edl.decision);
  return rowToBuild(data as BuildRow, rows);
}

/** Plan clip ids that are not in this project, mapped to this project's copy of the same footage (same fingerprint). Never throws. */
export async function planCopies(client: Supa, ownerId: string, raw: unknown, rows: Pick<ClipRow, "id" | "fingerprint" | "purged_at">[]): Promise<Map<string, string>> {
  const here = new Set(rows.map((r) => r.id));
  const away = planClipIds(raw).filter((id) => !here.has(id));
  if (!away.length) return new Map();
  const { data, error } = await client.from("studio_clips").select("id, fingerprint").eq("user_id", ownerId).in("id", away);
  if (error || !data) return new Map();
  const copyOf = new Map(rows.filter((r) => !r.purged_at).map((r) => [r.fingerprint, r.id]));
  return new Map((data as { id: string; fingerprint: string }[]).flatMap((r) => (copyOf.has(r.fingerprint) ? [[r.id, copyOf.get(r.fingerprint)!] as [string, string]] : [])));
}

export async function buildFromBrief(client: Supa, args: {
  ownerId: string; wsId: string | null; project: ProjectRow; acct: AccountContext;
  prompt: string | null;
  /** false: the caller checks the cut against the request itself, after steps of its own (the make screen). */
  check?: boolean;
  /** The creative plan handed over with the brief (creativePlan.ts), as sent: cleaned here against this project's clips. */
  plan?: unknown;
  /** SOCIA's fuller version of what they typed, the settings they chose, and SOCIA's own guidance (lib/studioClips/briefParts.ts). `prompt` is what they typed, and nothing else. */
  expanded?: string | null;
  chosen?: string | null;
  guide?: string | null;
  reference: { name: string; breakdown: ReferenceBreakdown; brief: string } | null;
  preset?: { style: EdlStyle; width: number; height: number } | null;
  voiceover?: VoiceoverAsk;
  /** Whether the person chose this cut's look, and the brand's pattern scope, for the editing knowledge (lib/editingKnowledge/cut.ts). Read only when editing knowledge is on for the brand (lib/editingKnowledge/flag.ts). */
  knowledge?: CutKnowledgeInputs;
  /**
   * No one talks to the viewer in this video (an Autopilot montage, lib/autopilot/montage.ts): the clips' sound is read
   * as holding no speech for this cut only, so it is never captioned and the talking style is never picked. Nothing
   * stored changes: the clips keep their transcripts for every other use.
   */
  noSpeech?: boolean;
}): Promise<StudioBuild> {
  const { ownerId, wsId, project, acct, prompt, reference, preset } = args;
  // Who said what stays apart (lib/studioClips/briefParts.ts): a word names a style only in what the person typed;
  // the pace, the joins and the length are read from their words and the settings they chose; the model is given
  // every part under its own heading. SOCIA's own guidance is never read as a request.
  const parts: BriefParts = { prompt, expanded: args.expanded ?? null, chosen: args.chosen ?? null, guide: args.guide ?? null };
  const said = settingsOf(parts);
  // The person's own request: the only text keepPersonLines and keepBriefWords read (their quoted lines, word for word
  // and in their letters), and the words the model is told decide each property.
  const asked = askedOf(parts);
  const stored = await clipRows(client, project.id, ownerId);
  const rows = args.noSpeech ? stored.map(withoutSpeech) : stored;
  const all = rows.filter((r) => r.card && !r.purged_at && r.status !== "expired");
  if (!all.length) throw new Error("SOCIA hasn't understood these clips yet. Run Understand this footage first.");
  // Takes of one line (lib/studioClips/takes.ts): the cleanest one is offered to the cut, the others stay in the clips.
  const takes = takesOf(all);
  const usable = all.filter((r) => !takes.repeats.has(r.id));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const existing = await selectBuilds(client, ownerId, (q: any) => q.eq("project_id", project.id).lte("opportunity_idx", -2));
  const idx = nextBriefIdx(existing.map((b) => b.opportunity_idx));
  const title = titleFor(prompt ?? args.expanded ?? null, reference?.breakdown ?? null);
  const opp = opportunityFromBrief(title, prompt ?? args.expanded ?? reference?.breakdown.summary ?? title, usable.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, card: r.card })), idx);
  if (!opp.clipIds.length) throw new Error("None of the clips has a usable moment to cut from.");
  // The creative plan, only with clips this project holds: a beat never points at footage that isn't the person's.
  // Build My Video copies the chosen takes into a new project, under new ids: each plan id is matched to its copy here
  // by the footage's fingerprint, among this owner's own clips.
  const plan = args.plan ? cleanPlan(remapPlanClips(args.plan, await planCopies(client, ownerId, args.plan, rows)), new Set(rows.map((r) => r.id))) : null;
  const brief: EdlBrief = { prompt, ...(parts.expanded ? { expanded: parts.expanded } : {}), ...(parts.chosen ? { chosen: parts.chosen } : {}), ...(parts.guide ? { guide: parts.guide } : {}), reference: reference?.brief ?? null, referenceName: reference?.name ?? null, ...(args.voiceover ? { voiceover: args.voiceover } : {}), ...(plan ? { plan } : {}) };
  const urls = await frameUrls(client, usable);
  const audio = acct.audio ?? (await audioLine(client, ownerId, wsId));
  const forEdl = rows.map(toClipForEdl);
  const footageSec = usable.filter((r) => opp.clipIds.includes(r.id)).reduce((a, r) => a + (r.duration_s ?? 0), 0);
  const pick = styleFor(usable.filter((r) => opp.clipIds.includes(r.id)), acct, prompt, said);
  noteStep("Picked the editing style", pick);
  // The brand's editing knowledge, only with EDITING_KNOWLEDGE=1 and the brand's owner on the account list (lib/editingKnowledge/flag.ts, cut.ts); off, the cut is made exactly as before.
  // The same parts: `prompt` and `chosen` are the person's; `expanded` and `guide` go as SOCIA's guidance (cut.ts cutBrief).
  // Which style system governs the personal side of this cut: decided once, by the route that started it, else here
  // (lib/editingDna/cutAuthority.ts). Until the customer has confirmed their editing profile, what they have set in
  // My Editing Style is not read by the cut, and the package says how much was held back and why.
  const personal = args.knowledge?.personal ?? (await personalStyleFor(() => createServiceClient(), { ownerId, wsId }));
  // The kind of video the person said this cut is (the brief route matched it against the kinds offered:
  // lib/editingDna/cutKinds.ts). Only where the confirmed profile governs this very cut, and only a well-formed key;
  // it is kept on the cut's brief as a record and never given to the editing model. Absent, nothing here changes.
  const kind = personal.governs === "dna" && args.knowledge?.kind && isKindKey(args.knowledge.kind) ? args.knowledge.kind : null;
  if (kind) brief.kind = kind;
  // The decision step (CREATIVE_DECISION_ENGINE=1 only, lib/creativeDecision/decide.ts): retrieval is also given the
  // footage, the clips' roles and the account's lessons and playbook. Off, nothing here changes.
  // The account check and retrieval share one time budget: the cut waits at most CUT_RETRIEVAL_TIMEOUT_MS for both.
  const waitFrom = Date.now();
  const engine = await decisionStepFor({ ownerId, wsId });
  const offered = usable.filter((r) => opp.clipIds.includes(r.id));
  let notRead: KnowledgeNotRead | null = null;
  let emptyPkg: EditingContextPackage | null = null;
  const inputs = engine ? decisionInputs(offered, all, takes, acct) : null;
  // Where the video is going (a plan post's platform and purpose), read only with the decision step and only where the
  // cut was started from one (CutKnowledgeInputs.destination); it fills the request's platform and objective
  // (cutInputs.ts filledInputs) and is never read from words. A read that fails is no destination.
  const destination = engine && args.knowledge?.destination ? await args.knowledge.destination().catch(() => null) : null;
  // The look values the person's words name (answer.ts `set`), asked for only with both switches on (the plan's release).
  const lookAsks = Boolean(inputs?.plan);
  // What the request was filled with (lib/editingKnowledge/cutInputs.ts filledInputs: the kind of video the person
  // chose, the Reel they started from), for the record and the plan; only with the decision step.
  let requested: FilledInputs | null = null;
  // The brand's preferences this cut reads, as retrieval loads them: only where the account is on the editing
  // knowledge rollout (nothing is loaded otherwise), for its confirmed look (withBrandLook below).
  let brandPrefs: LookPref[] | null = null;
  // With no kind chosen, the format the brand's own studied videos give (cutInputs.ts dnaFormat), with the decision
  // step only, under the kinds setting and the confirmed profile (cutKinds.ts dnaFormatFor). Null otherwise.
  // With the decision step only, read together: the brand's studied videos' format, and the videos the person added on
  // My editing style (their links; they join the request's references, cutInputs.ts `myStyle`). Neither read otherwise.
  const [dna, myStyle] = engine ? await Promise.all([
    kind ? null : dnaFormatFor(() => createServiceClient(), { ownerId, wsId }, personal, speechOf(inputs), leftOf(waitFrom)),
    myStyleLinksFor(() => createServiceClient(), { ownerId, wsId }, personal, leftOf(waitFrom)),
  ]) : [null, []];
  // Where neither a kind nor the brand's videos give a format: the one the clips' own cards were read as (cutInputs.ts footageFormat).
  const footage = engine && !kind && !dna ? footageFormat(offered.map((r) => r.card), speechOf(inputs)) : null;
  const knowledge = await knowledgeForCut({ client, ownerId, wsId, brief: cutBrief(parts, Boolean(reference)), industry: acct.niche, brandDetail: acct.brand, patternScope: args.knowledge?.patternScope ?? null, projectId: project.id, holdBack: holdBackFor(personal), ...(kind ? { kind } : {}), ...(inputs ?? {}), ...(engine ? { sources: sourcesOf(kind, args.knowledge?.startedReel, destination, dna, { footage, myStyle }) } : {}) }, undefined, { onNull: (why, pkg) => { notRead ??= why; emptyPkg = pkg ?? null; }, onInputs: (f) => { requested = f; }, onPreferences: (p) => { brandPrefs = p.map(lookPrefOf); }, ...leftOf(waitFrom) });
  // A look the person chose for this cut (a reference video, a ready-made style) is kept: the brand's preferences are not applied over it.
  const lookKept = Boolean(reference || args.knowledge?.lookChosen);
  const before = engine ? safely(() => styleBeforeCut({ clips: offered.map(toDecideClip), brief: parts })) : null;
  // The technique plan, only with both switches on (lib/creativeDecision/plan.ts): its guide is its own section after the block.
  // The person said something for this video (typed words, SOCIA's fuller version they accepted, settings they chose):
  // then no technique is executed (plan.ts EXECUTE_PATHS).
  const planned = techniquePlanFor(knowledge, inputs, before, lookKept, personSaid(parts) || Boolean(parts.expanded?.trim()), requested as FilledInputs | null);
  const cutAcct = knowledge ? { ...acct, knowledge: knowledge.block, ...(engine ? movedIntoPackage(knowledge) : {}), ...(planned?.guide ? { techniqueGuide: planned.guide } : {}) } : acct;
  // With the decision step, one classification for the cut (lib/creativeDecision/decide.ts): the prompt names only the
  // style a rule can decide before the answer; the answer's reading of the person's words, the footage measured and the
  // model's genre then decide it, in that order, and the genre shapes the cut only where it agrees. Off: as before.
  const decideOn = (raw: RawEdl | null) => decideCut({ brief: parts, clips: offered.map(toDecideClip), pkg: knowledge?.pkg ?? null, answer: raw, kind: craftOn(ownerId) ? kindStyle(raw?.read) : null, readers: { pick }, keyWords: knowledge?.keyWords ?? null, lookKept, lookAsks });
  // This cut's model calls (the first, and the second a cut far too short gets), for its record's cost.
  const calls = usageList();
  const floor = engine ? await decidedFloor((retry) => opportunityEdl(opp, toClipInputs(usable, urls), { ...cutAcct, audio }, undefined, briefText(brief), retry, toldStyle(ownerId, pick, before ?? undefined), { decisionStep: personSaid(parts), lookAsks, onUsage: calls.add }), forEdl, footageSec, acct, decideOn, pick, said, true, asked, null, storyReview(toClipInputs(usable, urls), briefRequest(brief), acct, calls.add)) : null;
  const { edl, model } = floor ?? await edlWithFloor((retry) => opportunityEdl(opp, toClipInputs(usable, urls), { ...cutAcct, audio }, undefined, briefText(brief), retry, toldStyle(ownerId, pick, pick.id), { onUsage: calls.add }), forEdl, footageSec, acct, pick, said, true, asked, null, storyReview(toClipInputs(usable, urls), briefRequest(brief), acct, calls.add));
  const decided = floor && !floor.failed ? safely(() => decideOn(floor.raw)) : null;
  let stepFailed = Boolean(floor) && !decided;
  if (!edl.segments.length) throw new Error("SOCIA couldn't build a usable cut from that. Make the brief more specific, or add clips.");
  // Every distinct clip the person gave is in the cut while there is room for it, and the cut is long enough to be a post.
  const filled = fillCut(edl.segments, (takesSpares(edl.read) ? usable : []).map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, moments: r.card?.moments ?? [] })), Math.min(briefFloorSec(footageSec), ...kindFloor(ownerId, edl.read)), { maxSec: edl.targetSec.max, skip: new Set([...takes.repeats.keys(), ...(edl.broll ?? []).map((b) => b.clipId)]) });
  if (filled.added.length) edl.notes.push(`SOCIA added ${filled.added.map((id) => clipLabel(rows.find((r) => r.id === id)?.position ?? 0)).join(", ")} so every clip you gave is in the cut, as far as the length allows.`);
  // A joke is never filled: a spare clip would sit between the set-up and the laugh, or after it. What was left out is said.
  const unused = takesSpares(edl.read) ? [] : usable.filter((r) => !edl.segments.some((s) => s.clipId === r.id) && !(edl.broll ?? []).some((b) => b.clipId === r.id));
  if (unused.length) edl.notes.push(`${unused.map((r) => clipLabel(r.position)).join(", ")} ${unused.length === 1 ? "is" : "are"} not in the video, so nothing comes between the joke and the laugh. Add ${unused.length === 1 ? "it" : "them"} in the editor if you want ${unused.length === 1 ? "it" : "them"} in.`);
  const takeLine = takesNote(takes);
  if (takeLine) edl.notes.push(takeLine);
  // Clips added so every one is in the cut join and sound like the rest of it.
  edl.text = linesAfterCut(edl, { ...edl, segments: filled.segments });
  Object.assign(edl, finishCut({ ...edl, segments: filled.segments }, forEdl, said));
  // "Keep everything I say" (keepWords.ts): every word heard in the talking clips stays in, only the pauses shortened,
  // over any length target; said in the notes when it runs past the length asked for.
  const keepAll = asksKeepAll(prompt);
  const talking = usable.map((r) => ({ id: r.id, words: trustedWords(r.transcript?.words ?? []), durationSec: r.duration_s ?? 0 }));
  // The length before any word went back in, for the note when keeping every word runs past it.
  const usualMax = edl.targetSec.max;
  const keepWords = () => {
    const kept = keepAll ? keepEveryWord(edl, talking, askedSeconds(prompt) ?? askedSeconds(said), usualMax) : null;
    if (!kept) return;
    // Joined and checked again, never tightened: tightening drops earlier takes and false starts, which are words said.
    Object.assign(edl, finishCut(kept.edl, forEdl, said, { tighten: false }), { targetSec: kept.edl.targetSec });
    // The note of the tightening that took the words out no longer holds; this one says what the cut is now.
    edl.notes = [...edl.notes.filter((n) => !SPEECH_NOTE.test(n) && !n.startsWith("You asked to keep everything you say")), kept.note];
  };
  keepWords();
  cutAfter("Fitted every clip in", edl);
  edl.segments = edl.segments.map((s) => (edl.actionSound && !s.sound && !(edl.read && s.volume === 0) ? { ...s, volume: QUIET_ROOM_VOLUME } : s));
  if (preset) { edl.width = preset.width; edl.height = preset.height; }
  edl.style = preset?.style ?? CLEAN_STYLE;
  edl.cleanSound = true;
  if (reference) {
    edl.style = referenceStyle(reference.breakdown, edl.style);
    // Word-by-word captions only when the reference has them and the clips have real speech.
    if (reference.breakdown.captions && usable.some((r) => r.transcript?.words?.length)) edl.captions = { source: "transcript" };
    // A reference built as a wall of clips gets one too, from this project's own clips (lib/studioClips/grid.ts).
    const grid = reference.breakdown.layout ? gridFromClips(reference.breakdown.layout, usable.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, moments: r.card?.moments ?? [] })), edlDurationSec(edl)) : null;
    if (grid) { edl.grid = grid; edl.notes = [...edl.notes, `${GRID_NOTE}${grid.cols} by ${grid.rows} grid of your clips, like the reference.`]; }
  }
  edl.brief = brief;
  const themed = withDefaultTheme(edl, forEdl, preset?.style ?? (reference ? edl.style : null));
  const { edl: mine, done } = personalized(themed, lookKept ? null : knowledge, forEdl, decided?.settings.keyWords ?? undefined, planned);
  Object.assign(edl, asNewCut(mine, { brief: asked }));
  // Object.assign cannot remove a field: key words the brand's confirmed preferences turned off are removed here.
  if (mine !== themed && !mine.emphasis) delete edl.emphasis;
  // With the decision step, what the person's words ask of the captions, the key words and the graphics, done where the
  // editor has the field, over the whole video or (key words) a time range; everything else recorded (decide.ts, 6e).
  const executed = decided ? safely(() => executeDecided(edl, decided, Object.fromEntries(forEdl.map((c) => [c.id, c.words])), knowledge?.pkg ?? null)) : null;
  if (executed) replaceCut(edl, executed.edl);
  else if (decided) stepFailed = true;
  // The technique plan made again after the answer over the SAME package, with the look asks the person's words decided
  // on the ladder (decide.ts afterAsksEntry): no second retrieval, no model call; a record of what the asks did to it.
  const afterAsks = planned && knowledge && executed?.asked?.length ? safely(() => afterAsksEntry(planned, techniquePlanFor({ ...knowledge, pkg: { ...knowledge.pkg, decisions: decisionsAfterAsks(knowledge.pkg.decisions, executed.asked!) } }, inputs, before, lookKept, personSaid(parts) || Boolean(parts.expanded?.trim()), requested as FilledInputs | null), executed.asked!.length)) : null;
  if (afterAsks && executed) executed.properties.push(afterAsks);
  // The brand's confirmed look (lib/studioClips/brandLook.ts), drawn on the theme's grade, which nothing above sets
  // (the theme is the one withDefaultTheme gave; personalisation and the step set the style and the key words). Only
  // with the decision step on and the account on the rollout (its preferences were loaded); never over a look the
  // person chose, nor where a look value of the person's own typed words won and was applied (executed.asked).
  const prefsRead = brandPrefs as LookPref[] | null;
  if (engine && prefsRead) {
    const looked = safely(() => withBrandLook(edl, { preferences: prefsRead, scope: { kindKey: kind, format: (requested as FilledInputs | null)?.format ?? null, platform: (requested as FilledInputs | null)?.platform ?? null }, projectSetsLook: lookKept || Boolean(executed?.asked?.length) }));
    if (looked?.applied) replaceCut(edl, looked.edl);
  }
  cutAfter("Set the look", edl);
  // The text safe zone of where the video is going (lib/safeZones.ts), only with the decision step and a plan post's
  // platform. No destination says whether a post is an ad (no such field exists), so `ad` is false: the editor's zone,
  // which is never stamped, so the cut is unchanged until a destination can say so.
  if (engine && destination?.platform) Object.assign(edl, withDestinationZone(edl, { platform: destination.platform, ad: false }));
  // A stopwatch when the person's own words ask for one (lib/studioClips/stopwatch.ts): never from SOCIA's guidance, and
  // stopping on a final time only when they wrote it.
  const stopwatch = stopwatchFromWords(prompt);
  // The model's own lines about a timer ("No stopwatch appears in any clip... Nothing was added") would contradict the
  // one SOCIA draws (Noah, 2026-12-11): the note about the drawn stopwatch is the only one.
  if (stopwatch) { edl.stopwatch = stopwatch; edl.notes = [...edl.notes.filter((n) => !STOPWATCH_DENIAL.test(n)), stopwatchNote(stopwatch)]; }
  // "A number on each clip … comment which one" (numberedPick.ts): last, once the clips SOCIA added, the joins and the
  // theme are final, so each number sits on its own shot.
  replaceCut(edl, numberEachShot(edl, prompt));
  // Footage that must not be seen covered while the voice plays on, and the brand's own spelling (oneClip.ts): after
  // every step that moves shots, before the checks, which look for any frame of it still shown.
  // Any step since that took words out again (a length band, a style's pace): they go back in.
  keepWords();
  // One line at a time in each place, now that the last step that re-times lines has run and before the checks: the
  // finished-video repair parts two lines it finds in one place by moving one to another part of the frame, which
  // leaves both up at once (three lines at once, 2026-12-24). Parted in time here, it finds nothing to move.
  lastOneAtATime(edl, forEdl);
  // With the craft guide: what the model read in the request, and what it plainly says.
  const hides = craftOn(ownerId) ? hidingAfter({ hides: [], shows: [] }, prompt, edl.read ? { hide: hidesOf(edl), show: [] } : undefined).hides : undefined;
  replaceCut(edl, coverAndSpell(edl, usable, hides ? plainTyped(prompt) : prompt, acct.brandName, hides));
  replaceCut(edl, layOver(edl, forEdl, hides ? mustNotShow(usable, null, hides) : mustNotShow(usable, prompt)));
  // Kept even when there is nothing: what the model read in the request is the answer, never its words read again later.
  if (hides) replaceCut(edl, withHides(overCovers(edl, usable, hides), hides.length || edl.read ? hides : undefined));
  if (edl.read && !lookKept && knowledge && savedSoftEdge(knowledge.pkg)) edl.edgeChosen = true;
  cutAfter("Covered footage, numbers and spellings", edl);
  // The request check (requestCheck.ts): the finished cut checked against what the person wrote and the corrections
  // they gave on the brand's earlier videos, and what is missing done before they see it. The make screen, which runs
  // more steps of its own, checks at its end instead (args.check false).
  if (args.check !== false) {
    const checkClips = usable.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, words: trustedWords(r.transcript?.words ?? []), moments: r.card?.moments ?? [], shows: r.card ? [r.card.subject, r.card.action, r.card.setting].filter(Boolean).join("; ") : null }));
    const checked = await requestChecked({ ownerId, wsId, edl, clips: checkClips, asked: prompt ?? "", reference: Boolean(reference), plan: edl.brief?.plan ?? null });
    if (checked.changed) replaceCut(edl, checked.edl);
    if (checked.notes.length) edl.notes = [...edl.notes, ...checked.notes];
    cutAfter("Request check", edl, { items: checked.items });
  }
  // The finished-video review (finishedReview.ts): the layers checked together, measured problems fixed once and
  // checked again; no model call. The make screen runs it in its check route instead (args.check false).
  if (args.check !== false) {
    const repaired = finishedRepair(edl, usable);
    if (repaired) { replaceCut(edl, repaired.edl); edl.notes = [...edl.notes, ...repaired.notes]; cutAfter("Finished-video repairs", edl); }
  }
  offFaces(ownerId, edl, usable);
  // Last, before the record of how the cut was decided and the save (lastOneAtATime below).
  lastOneAtATime(edl, forEdl);
  // How this cut was decided, last, from what the steps above did (lib/creativeDecision/record.ts): the server's, never the browser's.
  // A brief cut's confirmed length reads `guidance` by itself (record.ts madeFrom, from the brief).
  const read = { block: knowledge?.blockRecord ?? null, ...recordNotRead(notRead as KnowledgeNotRead | null) };
  // If the step decided and then failed to execute, the cut carries the step's classification (it shaped the cut): the
  // record says so, with nothing executed and the step's failure entry.
  // With the decision step, the editor rules that applied to the finished cut, with its check against each
  // (lib/creativeDecision/editorRules.ts): a record only, made after everything above, changing nothing.
  withRecord(edl, () => decided
    ? failedStep(decidedRecord(decided, { brief: parts, pkg: knowledge?.pkg ?? emptyPkg, ...read, moved: movedChars(knowledge, acct, engine), personalized: done, lookKept, footageClips: usable.length, brandRead: Boolean(brandContext(acct.brand)), executed: executed ?? { edl, properties: [], unsupported: [] }, cost: calls.cost(), editorRules: safely(() => editorRulesFor((knowledge?.pkg ?? emptyPkg as EditingContextPackage | null)?.editorRules, edl, forEdl)), request: requestRecordOf(knowledge || emptyPkg ? requested as FilledInputs | null : null), ...plannedRecord(planned, edl, forEdl, done) }), !executed, "execute")
    // Not yet the cost here: with the step off this saved row is pinned byte for byte (__snapshots__/cutFunctions.flag-off.json),
    // and filling it changes that file, which is the owner's to approve (COST_ON_SWITCH_OFF below).
    : failedStep(withPlan(decisionRecordFrom({ brief, pkg: knowledge?.pkg ?? emptyPkg, ...read, personalized: done, lookKept, style: styleMade(edl, pick), genre: edl.genre ?? null, footageClips: usable.length, brandRead: Boolean(brandContext(acct.brand)), ...(COST_ON_SWITCH_OFF ? { cost: calls.cost() } : {}) }), plannedRecord(planned, edl, forEdl, done)), stepFailed));
  cutAfter("Saved the cut", edl, edl.decision);
  const guide = guideFromEdl(edl, forEdl);
  const row: Record<string, unknown> = { project_id: project.id, user_id: ownerId, opportunity_idx: idx, edl, guide, caption: edl.caption || null, model, updated_at: now() };
  if (wsId) row.workspace_id = wsId;
  const { data, error } = await client.from("studio_builds").insert(row).select(BUILD_COLS).single();
  if (error) throw error;
  return rowToBuild(data as BuildRow, rows);
}

/** The takes among a project's clips, from their transcripts. */
function takesOf(rows: ClipRow[]): Takes {
  return findTakes(rows.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, words: r.transcript?.words })));
}

/**
 * SOCIA's cut, paced (lib/studioClips/pacing.ts): cuts start on the action,
 * none drags, the ending lands, every line is readable. One note says how
 * many moved; the person's own edits are never paced this way.
 */
function paced(edl: Edl, forEdl: ClipForEdl[], briefed = false, asked: string | null = null): Edl {
  // House style first (lib/studioClips/houseStyle.ts): the genre's length,
  // transitions, one-take and before/after shape, the ask off screen, the
  // opening line from 0 s. Then pacing inside what is left.
  const house = applyHouseStyle(edl, forEdl, { briefed });
  // A shot the house style shortened takes its lines with it, as the pacing does (lineTiming.ts).
  const held = house.changes.length ? { ...house.edl, text: linesAfterCut({ ...edl, text: house.edl.text }, house.edl) } : house.edl;
  const { edl: out, changes } = applyPacing(held, forEdl, silenceShows(held.read, forEdl, asked));
  if (house.changes.length) out.notes = [...out.notes, `SOCIA cut this as a ${(house.edl.genre ?? "").replace(/_/g, " ")}: ${house.changes.map((c) => c.what).join(" ")}`];
  if (changes.length) out.notes = [...out.notes, `SOCIA paced the cut: ${changes.length} change${changes.length === 1 ? "" : "s"} so cuts start on the action, nothing drags and every line can be read.`];
  return out;
}

/**
 * Pass 3 with a floor: a cut far shorter than its footage allows (the
 * 2-second Halloween video, 2026-11-02) is made once more, told how long it
 * should be. The longer of the two is kept.
 */
/** The cut, held to what Noah taught (lib/studioClips/teach.ts). The place and the site come from the brand settings. */
function taught(edl: Edl, raw: RawEdl, acct: AccountContext, forEdl: ClipForEdl[]): Edl {
  return teachEdit(edl, { location: acct.location, website: acct.brand?.website }, forEdl, raw.endCard);
}

/**
 * The editing style for these clips (lib/studioClips/profiles.ts): what the person typed, then how much of the video
 * is talk, then the account's niche. `typed` is what the person typed and nothing else: the only text a style word counts in (see pickStyle). `asked`
 * adds the settings they chose, for the length. A clip with sound that has no transcript yet is unread; one with no
 * sound, or measured silent, is never transcribed (lib/studioClips/job.ts) and is simply silent.
 */
function styleFor(rows: ClipRow[], acct: AccountContext, typed: string | null | undefined, asked?: string | null): StylePick {
  return styleForFootage({
    typed, videoSec: askedSeconds(asked ?? typed), niche: acct.niche,
    clips: rows.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, words: r.transcript?.words, unread: !r.transcript && Boolean(r.audio_path) && r.facts?.audio?.hasAudio !== false && r.facts?.audio?.level !== "silent" })),
  });
}

/** The style the cut model is told to work in. With the craft guide on, only one the person asked for: the kind it reads decides otherwise (shaped). */
const toldStyle = (ownerId: string, pick: StylePick, id: EditStyleId | undefined): EditStyleId | undefined => (craftOn(ownerId) && pick.basis !== "asked" ? undefined : id);
/** The style a finished cut was made in, for its record: the kind's, where the kind decided it. */
const styleMade = (edl: Edl, pick: StylePick): StylePick => { const k = edl.read && pick.basis !== "asked" ? kindStyle(edl.read) : null; return k && k.id === edl.editStyle ? { id: k.id, why: k.why, basis: "footage" } : pick; };

/** The stored cut's record says SOCIA chose its style itself, and nobody asked for it. */
const styleGuessed = (edl: Edl): boolean => { const c = readDecision(edl.decision)?.classification; return Boolean(c && c.scheme === "edit_style" && c.by !== "person" && c.basis !== "asked"); };

const STYLE_NOTE = /^SOCIA edited this as/;
const STYLE_DISAGREES = /^SOCIA's read of the footage and its editing style disagree/;

/**
 * The model's cut made real, in its editing style: validated, paced, held to what Noah taught, then finished. `pick`
 * adds the note saying which style and why. `asked` is what the pace, the joins and the length are read from
 * (settingsOf). Lines the person wrote in the brief stay in the cut, whole (lib/studioClips/newCut.ts
 * keepPersonLines), and keep the brief's exact wording (lib/studioClips/briefIntent.ts keepBriefWords): both read
 * `person`, the person's own request only (askedOf), never SOCIA's version, its guidance or a style's lines.
 * Exported for the build tests; pure.
 */
export function shaped(raw: RawEdl, forEdl: ClipForEdl[], acct: AccountContext, asked: string | null | undefined, style: EditStyleId, pick: StylePick | null, briefed = false, person: string | null = null, aim: LengthAim | null = null): Edl {
  // The brand's confirmed length, where it applies to this cut (lib/editingKnowledge/lengthAim.ts): the cut's target
  // is that range, in place of the model's own, so a longer cut is trimmed to its top here, before the pacing and the
  // joins; and the usual length for the kind of video does not trim it again (paced). With no such length the cut is
  // made exactly as before.
  const kind = craftOn(acct.ownerId) ? kindStyle(raw.read) : null;
  if (kind) {
    // The kind of video the model read from the footage decides the style, unless the person asked for one (or the cut
    // keeps the one it has: no pick); and a house shape that is not that kind's does not shape it (lib/editingCraft/style.ts).
    if (pick && pick.basis !== "asked") { pick = { id: kind.id, why: kind.why, basis: "footage" }; style = kind.id; }
    if (raw.genre && !kind.genres.includes(raw.genre)) raw = { ...raw, genre: undefined };
    const words = new Map(forEdl.map((c) => [c.id, c.words]));
    raw = { ...raw, segments: wholeLines(raw.segments, (id) => words.get(id)) };
  }
  const opts = { fresh: true, arrowsAsked: hasArrow(asked) || hasArrow(person), ...(aim ? { targetSec: { min: Math.max(1, aim.min), max: aim.max } } : {}) };
  let valid = validateEdl(raw, forEdl, opts).edl;
  // A line comes on with the words the model named for it (lineTiming.ts; only the director names them), found once, on
  // the cut as validated and before anything moves a shot: every later step takes the lines along.
  const named = raw.text && timeToWords(raw.text, valid, Object.fromEntries(forEdl.map((c) => [c.id, c.words])), person);
  if (named !== raw.text) valid = validateEdl({ ...raw, text: named }, forEdl, opts).edl;
  // The validator's own line about a short cut calls the target "recommended"; this target is the customer's, and
  // the note about it is written once the cut is finished, from what it then runs (lengthNote).
  if (aim) valid.notes = valid.notes.filter((n) => !UNDER_TARGET_NOTE.test(n));
  // Each step hands its cut on; cutAfter writes it down when the video's steps are being recorded (lib/studioTrace/record.ts).
  const pacedEdl = cutAfter("Set the pace", paced(textForStyle({ ...cutAfter("Fitted to the real clips", valid), editStyle: style }), forEdl, briefed || Boolean(aim), asked));
  const shapedEdl = cutAfter("Joined the shots and checked the cut", finishCut(cutAfter("Applied SOCIA's editing rules", taught(pacedEdl, raw, acct, forEdl)), forEdl, asked));
  // A line the person wrote in the brief stays, whole, whatever the steps above did to it; then its words as they wrote them.
  // One a step dropped comes back where its moment now is, carried from the same first timing (a line naming no words
  // comes back at the model's own time, as it always did).
  const moved = named?.some((t) => t.said) ? linesAfterCut({ ...valid, text: named.map((t) => ({ ...t, end: t.end ?? t.at + 2.5 })) as Edl["text"] }, shapedEdl) : null;
  const edl = keepPersonLines(shapedEdl, moved ? named!.map((t, i) => (t.said ? moved[i] : raw.text![i])) : raw.text, person);
  edl.text = keepBriefWords(edl.text, person);
  // One line at a time in each place, on the finished cut: the pacing makes each line long enough to read without
  // looking at the next one, and a shortened shot takes its lines along, so two lines that did not meet when the cut
  // was validated can meet here (sentinel, 2026-12-23: the hook at 0 to 4 s over the next line from 2.85 s).
  edl.text = oneAtATime(edl.text);
  // The words the captions highlight: the model's marks that were really said, then numbers and names (lib/studioClips/emphasis.ts).
  const emphasis = pickEmphasis(edl, Object.fromEntries(forEdl.map((c) => [c.id, c.words])), raw.emphasis);
  if (emphasis.length) edl.emphasis = emphasis;
  // Footage the model wants over the talking, on its words; placed again when the cut is finished and at each save SOCIA makes of it (saveBuildEdl).
  const over = cleanOver(raw.over, forEdl);
  if (over.length) replaceCut(edl, layOver({ ...edl, broll: over }, forEdl));
  // What the model read the request as hiding: kept with the cut, and covered once its shots are final.
  const unseen = kind ? toldOf(raw.read) : null;
  if (unseen && (unseen.hide.length || unseen.show.length)) replaceCut(edl, withHides(edl, unseen.hide, unseen.show));
  if (pick) edl.notes = [...edl.notes.filter((n) => !STYLE_NOTE.test(n) && !STYLE_DISAGREES.test(n)), styleNote(pick), ...[styleDisagreement(pick, edl.genre)].filter((n): n is string => Boolean(n))];
  return edl;
}

const UNDER_TARGET_NOTE = /^This cut runs [\d.]+s, under the recommended /;
const JOIN_NOTE = /^SOCIA chose each join/;
const CHECK_NOTE = /^SOCIA checked the cut/;
const SPEECH_NOTE = /^SOCIA tightened the speech/;

/**
 * The last step of every cut SOCIA makes: the speech tightened (pauses that
 * do nothing, earlier takes, false starts; lib/studioClips/speech.ts), each
 * join chosen from what is on either side of it (lib/studioClips/joins.ts),
 * then the cut checked the way a viewer would see it and repaired where that
 * is safe (lib/studioClips/cutCheck.ts). Jump cuts the speech editing made get
 * the alternating punch-in (lib/studioClips/jumpCuts.ts). One note for each; a
 * later pass that changes nothing keeps the earlier pass's note.
 */
function finishCut(edl: Edl, forEdl: ClipForEdl[], asked?: string | null, opts: { tighten?: boolean } = {}): Edl {
  const words = Object.fromEntries(forEdl.map((c) => [c.id, c.words]));
  const style = styleOf(edl.editStyle);
  const spoken = opts.tighten === false ? { segments: edl.segments, removed: [] } : editSpeech(edl.segments, words, paceFor(edl.read, asked, style.speech), silenceShows(edl.read, forEdl, asked));
  const first = decideJoins(spoken.segments, forEdl, asked, style.joins);
  // SOCIA listens to its own check: repair, check, repair again until nothing is found or nothing changes (lib/studioClips/cutCheck.ts settleCut).
  // Pauses taken out and shots dissolving into each other move everything after them: each line stays with the moment it
  // was on (until 2026-12-15 the lines kept their old times, so they ran late).
  const text = linesAfterCut(edl, { ...edl, segments: first.segments });
  const settled = settleCut({ ...edl, segments: first.segments, text }, forEdl, { keepTransitions: first.joins.some((j) => j.why === "asked") });
  const repaired = settled.edl, fixed = settled.fixed;
  const { segments, joins } = decideJoins(repaired.segments, forEdl, asked, style.joins);
  const met = partsMeet(segments, new Map(forEdl.map((c) => [c.id, c])));
  let out: Edl = { ...repaired, segments: met, text: linesAfterCut(repaired, { ...repaired, segments: met }) };
  // In a cut with speech, the shots where no one speaks play without their camera sound (lib/studioClips/shotSound.ts).
  const quiet = muteSilentShots(out, words);
  out = quiet.edl;
  // Every run of cuts from one shot alternates its framing, so each cut reads as a new angle (Noah's picks, 2026-11-12).
  out = varyJumpCuts(out).edl;
  const notes = edl.notes.filter((n) => !JOIN_NOTE.test(n));
  const replace = (re: RegExp, line: string) => { if (!line) return; for (let i = notes.length - 1; i >= 0; i--) if (re.test(notes[i])) notes.splice(i, 1); notes.push(line); };
  replace(SPEECH_NOTE, speechNote(spoken.removed));
  replace(SHOT_SOUND_NOTE, shotSoundNote(quiet.muted, quiet.low));
  const joinLine = joinsNote(joins);
  if (joinLine) notes.push(joinLine);
  // An opening line ends with its shot rather than flashing onto the next one.
  const opening = endOpeningWithShot(out);
  if (opening.fixed) { out = opening.edl; fixed.push(opening.fixed); }
  replace(CHECK_NOTE, fixed.length ? `SOCIA checked the cut before showing it: ${[...new Set(fixed)].join("; ")}.` : "");
  return { ...out, notes };
}

/**
 * Every new cut carries the default theme (lib/studioClips/themes DEFAULT_THEME_ID, Clean since 2026-11-29): its
 * look, its joins and its motion, applied the way the editor's Theme strip applies one. A cut made from a brand
 * preset or a reference video keeps that style on top. Until 2026-11-13 a cut from a brief had no theme at all and
 * rendered plain: no caption look, no motion, every join as the model left it. Exported for the build tests; pure.
 */
export function withDefaultTheme(edl: Edl, forEdl: ClipForEdl[], keepStyle?: EdlStyle | null, themeId?: string | null, overrides?: NonNullable<Edl["theme"]>["overrides"]): Edl {
  const theme = themeById(themeId ?? edl.theme?.id) ?? themeById(DEFAULT_THEME_ID);
  if (!theme) return edl;
  // A theme the person picked sets every shot; the default one leaves what SOCIA chose for a reason (director.ts).
  // So does the default one where the person changed its joins or its motion themselves.
  const keepIntent = (!themeId || themeId === DEFAULT_THEME_ID) && !(overrides as { motion?: unknown } | undefined)?.motion;
  const words = Object.fromEntries(forEdl.map((c) => [c.id, c.words]));
  // The person's changes on top of the theme (only for the theme they were made on) are applied with it and stay recorded.
  const mine = overrides && Object.keys(overrides).length && themeById(themeId)?.id === theme.id ? { id: theme.id, overrides } : null;
  const resolved = mine ? resolveTheme({ theme: mine }) ?? theme : theme;
  const set = applyTheme(edl, resolved, { words, keepIntent });
  // The length was fitted to the speeds SOCIA chose: where the theme takes them off, it is fitted again. And what is held
  // for a reason gives way once the checks after it (a sentence let to finish, a skip played through) have run well past.
  const reasoned = edl.segments.some((s) => s.intent), long = edlDurationSec(set), room = set.targetSec.max + CHECK.sentenceReachSec;
  const fit = !keepIntent && edl.segments.some((s) => s.intent?.speed) && long > Math.max(set.targetSec.max, edlDurationSec(edl)) ? set.targetSec.max : reasoned && long > room ? room : null;
  if (fit != null) {
    const before = { ...set, segments: set.segments.map((s) => ({ ...s })) };
    trimToMax(set.segments, new Map(forEdl.map((c) => [c.id, c])), fit);
    Object.assign(set, trueIntents({ ...set, text: linesAfterCut(before, set) }, words));
  }
  const themed = linesInside(mine ? { ...set, theme: mine } : set);
  if (!keepStyle) return themed;
  // The kept style is recorded on the theme as the person's overrides, so changing the captions later restyles the
  // captions only and the lines keep this style's font and background (see overridesForStyle).
  const kept = deepDiff(theme, withOverrides(resolved, overridesForStyle(keepStyle)));
  return { ...themed, style: keepStyle, theme: { id: theme.id, ...(kept ? { overrides: kept } : {}) } };
}

/**
 * The brand's confirmed editing preferences applied to a new cut through the editor's own fields
 * (lib/editingKnowledge/personalize.ts), only when the cut was made with editing knowledge
 * (EDITING_KNOWLEDGE=1). After the theme, because the theme replaces the whole style, and before
 * asNewCut, which stays last (lib/studioClips/newCut.ts) so the captions' look it pins follows the
 * personalised style. One note says what changed. Without knowledge, or with nothing changed, the
 * same object is returned, so the caller can tell nothing was applied. Not run when the person chose this cut's look (a reference video, a
 * ready-made style): their choice for this cut outranks the brand's standing preferences (conflict
 * rule 2 over 4), and the editor's look cannot be put back into the shared style schema without loss,
 * so it is kept as is rather than passed to retrieval. A "make it again" keeps the cut's look and is
 * not personalised again.
 */
function personalized(edl: Edl, knowledge: CutKnowledge | null, forEdl: ClipForEdl[], keyWords?: KeyWordsRule, planned?: TechniquePlan | null): { edl: Edl; done: Pick<Personalized, "changes" | "skipped"> | null } {
  if (!knowledge) return { edl, done: null };
  // Key words: the brand's "none" is applied only when the brief holds no words of the person's (knowledge.keyWords,
  // decided once from the brief's parts in lib/editingKnowledge/cut.ts); otherwise the model was told and its marks stay.
  // `keyWords` replaces that rule only where the decision step read the person's words (lib/creativeDecision/decide.ts).
  // `techniques`: what the technique plan lets the editor set (both switches on; lib/creativeDecision/plan.ts). Absent otherwise.
  const p = personalizeEdl(edl, knowledge.pkg, { words: Object.fromEntries(forEdl.map((c) => [c.id, c.words])), keyWords: keyWords ?? knowledge.keyWords, ...(planned?.execute.size ? { techniques: planned.execute } : {}) });
  // What it changed and what it skipped, for the cut's decision record (lib/creativeDecision/record.ts).
  const done = { changes: p.changes, skipped: p.skipped };
  if (!p.changes.length) return { edl, done };
  const out: Edl = { ...edl, ...p.edl };
  if (!p.edl.emphasis) delete out.emphasis;
  out.notes = [...out.notes, personalizeNote(p.changes)];
  return { edl: out, done };
}

/**
 * The record of a cut, set only when it could be made: a record never costs a customer their cut. The builders do not
 * throw and give null for a record they cannot make (lib/creativeDecision/record.ts); this guards them once more. A
 * cut with no record is saved exactly as before, with one log line that carries nothing of the cut.
 */
function withRecord(edl: Edl, make: () => CutDecision | null | undefined): void {
  const r = safely(make);
  if (r) edl.decision = r;
  else console.error("[studio] the cut's decision record could not be made; the cut is saved without one.");
}
function safely<T>(make: () => T | null | undefined): T | null {
  try { return make() ?? null; } catch { return null; }
}

/**
 * One cut's model calls as recordAiUsage was given them (analysis.ts OnUsage), and the record's `cost` from them
 * (lib/studioClips/evals/cutCost.ts decisionCostFrom: a figure only where every call gave it). No call is added and
 * nothing is recorded a second time; a cost that cannot be read is left out of the record, never written as zero.
 */
/**
 * Whether buildFromBrief and buildOpportunity put the cost on the record of a cut made with the decision step off.
 * False until the owner approves regenerating __snapshots__/cutFunctions.flag-off.json, which pins those saved rows byte
 * for byte: the change is `edl.decision.cost` from `{}` to `{ "modelCalls": 1 }` in that file and nothing else
 * (decisionRecord.snapshot.test.ts then shows each row is still the old row plus `edl.decision`). Every other save
 * site fills it already: a cut the decision step makes, "make it again" (regenerateBuild), the whole video (wholeFromBrief).
 */
const COST_ON_SWITCH_OFF = false;

function usageList(): { add: OnUsage; cost: () => DecisionCost | undefined } {
  const list: UsageCall[] = [];
  return { add: (c) => { list.push(c); }, cost: () => safely(() => decisionCostFrom(list)) ?? undefined };
}

/** What is left of the shared wait for retrieval, only where the step's setting is on (off: retrieval's own limit, as on main). */
function leftOf(from: number): { timeoutMs?: number } {
  return decisionEngineOn() ? { timeoutMs: Math.max(0, CUT_RETRIEVAL_TIMEOUT_MS - (Date.now() - from)) } : {};
}

/** Where the decision step was on and failed for this cut: the record (today's readers') says so. */
const STEP_FAILED_NOTE = {
  decide: "The decision step was on for this cut and failed before deciding; today's readers made it, as with the step off.",
  execute: "The decision step decided this cut's classification, which shaped it, and then failed to carry out what the person's words asked; nothing of that was done.",
} as const;
function failedStep(r: CutDecision | null, failed: boolean, when: keyof typeof STEP_FAILED_NOTE = "decide"): CutDecision | null {
  if (!r || !failed) return r;
  return parsedRecord({ ...r, properties: [...r.properties, { path: "decision_step", kind: "execution", value: null, losers: [], execution: "not_applied", notes: [STEP_FAILED_NOTE[when]] }] });
}

/** How long the lessons and the playbook were where they moved into the package and the block (the record counts them). */
function movedChars(k: CutKnowledge | null, acct: AccountContext, engine: boolean): MovedInputs | undefined {
  if (!engine || !k) return undefined;
  const m = movedIntoPackage(k);
  return { ...("learned" in m && acct.learned ? { lessons: acct.learned.length } : {}), ...("playbook" in m && acct.playbook ? { playbook: acct.playbook.length } : {}) };
}

/** Why the record says the libraries were not read: off, timed out or failed; read with nothing to show is not "not read". */
const recordNotRead = (why: KnowledgeNotRead | null): { knowledgeNotRead?: "off" | "timed_out" | "failed" } => (why && why !== "empty" ? { knowledgeNotRead: why } : {});

/**
 * One line at a time in each place (oneAtATime.ts linesOneAtATime) on a cut SOCIA makes from the model's answer: once
 * the last step that re-times lines has run and before the checks (buildFromBrief), and as the last thing before the
 * cut is stored (regenerateBuild, buildFromBrief, buildOpportunity). Steps after the cut is shaped move lines again
 * (clips added so every clip is in, "keep everything I say"), and two lines in one place at one moment cost one of
 * them its time or its place (the renderer cuts the later short or leaves it out; the repair moves it elsewhere).
 * Never called on a save of the person's own cut: a line they moved in the editor carries no mark, and stays put.
 */
function lastOneAtATime(edl: Edl, forEdl: ClipForEdl[]): void {
  const next = linesOneAtATime(edl, Object.fromEntries(forEdl.map((c) => [c.id, c.words])));
  if (next !== edl) edl.text = next.text;
}

/** The cut, made what `next` is, in place: fields `next` does not have are removed (Object.assign cannot remove one). */
function replaceCut(edl: Edl, next: Edl): void {
  for (const k of Object.keys(edl) as (keyof Edl)[]) if (!(k in next)) delete edl[k];
  Object.assign(edl, next);
}

/** A clip as the decision step reads it (lib/creativeDecision/decide.ts): measured facts and its card. */
function toDecideClip(r: ClipRow): DecideClip {
  return { id: r.id, position: r.position, durationSec: r.duration_s ?? 0, words: r.transcript?.words, unread: !r.transcript && Boolean(r.audio_path) && r.facts?.audio?.hasAudio !== false && r.facts?.audio?.level !== "silent", card: r.card };
}

/** Whether the cut's footage has speech, from the decision step's counts: true, false, or null where a clip is not read yet. */
function speechOf(inputs: ReturnType<typeof decisionInputs> | null): boolean | null {
  const c = inputs?.footage?.counts;
  if (!c) return null;
  return c.withSpeech > 0 ? true : c.unread > 0 ? null : false;
}

/** What retrieval is given for a cut the decision step makes (roadmap 6d): the footage counted and described, each clip's role, the lessons and the playbook. */
function decisionInputs(offered: ClipRow[], seen: ClipRow[], takes: Takes, acct: AccountContext): Pick<CutKnowledgeArgs, "footage" | "lessons" | "playbook" | "decisionStep" | "plan"> {
  // With staged knowledge released too (EDITING_KNOWLEDGE_STAGED=1, read now), retrieval is asked for the technique
  // plan's candidates: both switches on. Either off, the request is as it was.
  return { decisionStep: true, footage: footageForRetrieval({ clips: offered.map(toDecideClip), allClipIds: seen.map((r) => r.id), repeats: new Set(takes.repeats.keys()) }), lessons: acct.learned ?? null, playbook: acct.playbook ?? null, ...(stagedReleased() ? { plan: true } : {}) };
}

/**
 * The technique plan for a cut (lib/creativeDecision/plan.ts): only where both switches made retrieval carry its
 * candidates (decisionInputs, `plan`), classified by the request's content format where the request was filled with one
 * (cutInputs.ts). Guarded: a plan that throws is no plan, and the cut is made as with none: no guide sent, nothing of a
 * technique set, no plan on the record.
 */
function techniquePlanFor(k: CutKnowledge | null, inputs: ReturnType<typeof decisionInputs> | null, style: string | null, lookKept: boolean, personSpoke: boolean, filled: FilledInputs | null): TechniquePlan | null {
  if (!k || !inputs?.plan || !k.pkg.planning) return null;
  return safely(() => planTechniques({ pkg: k.pkg, classification: { style, format: filled?.format ?? null }, footage: inputs.footage?.counts ?? null, objective: Boolean(filled?.objective), lookKept, personSpoke }));
}

/**
 * Where the decision step was on and failed after the plan's guide was sent (the switch-off path's record): the plan,
 * so the record still says what the model was given. Without a plan, the record as it is (the same object).
 */
function withPlan(r: CutDecision | null, p: { plan?: TechniquePlan["record"] }): CutDecision | null {
  if (!r || !p.plan) return r;
  return parsedRecord({ ...r, plan: p.plan }) ?? r;
}

/**
 * The plan for the record, with the finished cut's checks (planAfterCut). Guarded: checks that throw leave the plan
 * on the record without them (`checked: false`), and the cut as it is.
 */
function plannedRecord(planned: TechniquePlan | null, edl: Edl, forEdl: ClipForEdl[], done: Pick<Personalized, "changes" | "skipped"> | null): { plan?: TechniquePlan["record"] } {
  if (!planned) return {};
  // Read against the finished cut (`edl`, after executeDecided): what personalisation set and the cut still carries.
  return { plan: safely(() => planAfterCut(planned, { edl, clips: forEdl, changes: done?.changes ?? [], skipped: done?.skipped ?? [], ran: done !== null })) ?? planned.record };
}

/**
 * The lessons and the playbook, once they are items of the package, are not sent a second time as free text beside it;
 * one the block left out for length is still sent as before, so nothing the model read today is lost by the move.
 */
function movedIntoPackage(k: CutKnowledge): Partial<AccountContext> {
  const left = k.blockRecord.omitted.map((o) => o.from);
  const lessons = k.pkg.parts.brand.some((i) => i.provenance.source === LESSONS_SOURCE) && !left.some((f) => "part" in f && f.part === "brand");
  const playbook = k.pkg.parts.competitive.some((i) => i.provenance.source === PLAYBOOK_SOURCE) && !left.some((f) => "part" in f && f.part === "competitive" && !("entryId" in f && f.entryId));
  return { ...(lessons ? { learned: null } : {}), ...(playbook ? { playbook: null } : {}) };
}

/**
 * The record of a cut made again from an earlier one ("make it again"), saying what really happened there: no library
 * was read and the brand's preferences were not applied again (the look is the earlier cut's, kept as it was); the
 * style is the earlier cut's, or the person's for "another style", or picked again for a cut that had none. A kept
 * style keeps the earlier record's classification where there is one, and has none where there is not (who chose a
 * style stored before records existed cannot be known).
 */
function remadeRecord(a: { brief: EdlBrief | null; pick: StylePick | null; kept: EditStyleId | null; previous: unknown; restyled: boolean; genre: string | null; clips: number; brandRead: boolean; cost?: DecisionCost }): CutDecision | null {
  const record = decisionRecordFrom({ brief: a.brief, pkg: null, personalized: null, style: a.pick ? { id: a.pick.id, ...(a.pick.basis ? { basis: a.pick.basis } : {}) } : null, genre: a.genre, footageClips: a.clips, brandRead: a.brandRead, ...(a.cost ? { cost: a.cost } : {}) });
  if (!record) return null;
  if (a.pick) return a.restyled && record.classification ? { ...record, classification: { ...record.classification, by: "person" } } : record;
  const before = readDecision(a.previous)?.classification ?? null;
  const classification = before && before.scheme === "edit_style" && before.value === a.kept ? before : null;
  const others = a.genre ? [{ scheme: "house_genre" as const, value: a.genre, by: "model_genre" as const }] : [];
  return { ...record, classification, otherClassifications: others };
}

/** A model note saying the clock can't be shown or wasn't added (SOCIA draws it); a note that only names a timer, such as an oven timer, stays. */
const STOPWATCH_DENIAL = /\b(stop ?watch|timer|clock)\b[^.]*\b(not|no|n't|cannot|without|isn't|wasn't)\b|\b(not|no|n't|cannot|without)\b[^.]*\b(stop ?watch|on-screen timer|clock)\b/i;

/** The clips as the finished-video review reads them (finishedReview.ts): trusted words, the card, the measured light. */
export const reviewClips = (rows: ClipRow[]): ReviewClip[] => rows.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, words: r.transcript?.words ?? null, card: r.card, brightness: r.facts?.visual?.brightness ?? null }));

/**
 * Designed moments (lib/motionSpec) written to the stored cut as SOCIA's own step: `scenes` is the cut's whole scene
 * list with them in place (lib/motionSpec/server.ts placeMotion), written only if the stored cut is still the one they
 * were made on (the person changed nothing meanwhile), the cut before kept in history so it can be undone. Returns the
 * new cut, or null when the stored cut has changed.
 * `late` (STUDIO_CRAFT): what to do when it has, or when the person chose no graphics meanwhile. The designs are paid
 * for: they go on the make screen's own newer cut where they fit, and on the shelf where they don't (carry.ts).
 */
export type LateDesigns = { clips: { id: string; words: TranscriptWord[] | null; durationSec: number }[]; /** the design step: what it made */ made?: EdlScene[]; /** the review: each design it saw, and what became of it */ was?: EdlScene[]; now?: (EdlScene | null)[] };
export async function writeMotionScenes(client: Supa, ownerId: string, wsId: string | null, buildId: string, madeOn: Edl, scenes: EdlScene[], run: MotionRun, words: Parameters<typeof clearLines>[1], late?: LateDesigns): Promise<Edl | null> {
  for (let attempt = 1; ; attempt++) {
    const row = await loadBuildRow(client, ownerId, wsId, buildId);
    // Only what the designs rest on must be unchanged (designBasis): the voice, music or the check's record arriving
    // meanwhile is kept, not a reason to drop a paid design.
    if (!row?.edl) return null;
    const changed = designBasis(row.edl) !== designBasis(madeOn) || runOf(row.edl)?.state === "skipped";
    if (changed) {
      if (!late) return null;
      const stored = row.edl, aside = stepped(runOf(stored), { ...run, state: "done" });
      let next: Edl;
      if (late.made) {
        const pool = { from: footageOf(madeOn), scenes: late.made, due: true as const };
        // Only over the make screen's own save: a cut the person has changed since keeps what they see.
        if (aside.state !== "skipped" && isMakeSave(stored)) next = withPaidDesigns(withRun(stored, aside), stored, placeOn(late.clips), [pool]);
        else next = withRun(stored, { ...aside, ...(aside.state === "skipped" ? { was: "designed" as const } : { lost: late.made.length }), shelf: [pool, ...(aside.shelf ?? [])] });
      } else {
        const told = lateVerdicts(stored, late.was ?? [], late.now ?? []);
        next = withRun(told, stepped(runOf(told), { ...run, state: "done" }));
      }
      const { error } = await scopeToWorkspace(client.from("studio_builds").update({ edl: next }).eq("id", buildId).eq("user_id", ownerId), wsId);
      if (!error) return runOf(next)?.state === "designed" ? next : null;
      if (attempt >= 2) throw error;
      continue;
    }
    // A line that a new design would sit on gives way to it here, in the stored cut, and the notes say so.
    const clear = clearLines({ ...row.edl, scenes }, words);
    const edl: Edl = withRun(clear.note ? { ...clear.edl, notes: [...clear.edl.notes, `For the designed moments: ${clear.note}.`] } : clear.edl, stepped(runOf(row.edl), run));
    const history = [...(row.edl_history ?? []), asksSlim(withoutRun(withoutShelf(row.edl)))].slice(-HISTORY_MAX);
    const { error } = await scopeToWorkspace(client.from("studio_builds").update({ edl, edl_history: history }).eq("id", buildId).eq("user_id", ownerId), wsId);
    // One retry: the design behind this write has been paid for.
    if (!error) return edl;
    if (attempt >= 2) throw error;
  }
}

/**
 * The editor runs the motion steps on this cut: a design never started on a cut SOCIA made and nobody has changed since
 * (no history, or only SOCIA's own saves of it, run.ts "fresh": every card on it is SOCIA's), one
 * running elsewhere (the editor waits for it), or a design whose review is due (a reload between the two).
 */
function motionWanted(edl: Edl, history: Edl[] | null | undefined, craft: boolean): boolean {
  const due = motionDue(edl);
  // Made again after a version with no graphics: that version was checked, this one is still to be designed.
  if (due === "design" && craft && runOf(edl)?.state === "fresh") return !(edl.scenes ?? []).some((s) => s.motion);
  if (due === "design") return !edl.qc && (runOf(edl)?.state === "fresh" || !history?.length) && !(edl.scenes ?? []).some((s) => s.motion);
  return due === "wait" || due === "review";
}

/** SOCIA's designs are made with the video, before it is checked and shown, instead of when it is first opened in the editor. */
export const designFirstOn = (ownerId?: string | null): boolean => craftOn(ownerId) && motionSpecOn(ownerId) && renderedReviewOn(ownerId);

/** Where the motion design has got to (lib/motionSpec/run.ts), on the stored cut, changing nothing else (no history). */
export async function markMotionRun(client: Supa, ownerId: string, wsId: string | null, buildId: string, run: MotionRun): Promise<void> {
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  if (!row?.edl) return;
  const { error } = await scopeToWorkspace(client.from("studio_builds").update({ edl: withRun(row.edl, stepped(runOf(row.edl), run)) }).eq("id", buildId).eq("user_id", ownerId), wsId);
  if (error) throw error;
}

/** A design's review that ended without a verdict (it failed, or was cut off): over for the designs it was for, whether
 *  they are still on the cut or were put aside meanwhile. They stay unreviewed, so the make screen can say so. */
export async function settleReview(client: Supa, ownerId: string, wsId: string | null, buildId: string, looked: EdlScene[], at: string): Promise<void> {
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  if (!row?.edl) return;
  const told = lateVerdicts(row.edl, looked, looked);
  const { error } = await scopeToWorkspace(client.from("studio_builds").update({ edl: withRun(told, stepped(runOf(told), { state: "done", at })) }).eq("id", buildId).eq("user_id", ownerId), wsId);
  if (error) throw error;
}

/**
 * The finished-video review's one repair pass (finishedReview.ts repairCut), with what it did and what it could not as
 * notes; null when it found nothing. Off with STUDIO_FINISHED_REVIEW=0.
 */
/** Keep the automatic check's record on the build's stored cut, changing nothing else (no history entry: it is a record, not an edit). */
export async function markQc(client: Supa, ownerId: string, wsId: string | null, buildId: string, qc: import("./autoQc").QcRecord): Promise<void> {
  const row = await loadBuildRow(client, ownerId, wsId, buildId);
  if (!row?.edl) return;
  const { error } = await scopeToWorkspace(client.from("studio_builds").update({ edl: { ...row.edl, qc } }).eq("id", buildId).eq("user_id", ownerId), wsId);
  if (error) throw error;
}

export function finishedRepair(edl: Edl, rows: ClipRow[], opts: RepairOpts = {}): { edl: Edl; notes: string[] } | null {
  if (process.env.STUDIO_FINISHED_REVIEW === "0") return null;
  const r = repairCut(edl, reviewClips(rows), opts);
  if (!r.fixed.length && !r.left.length) return null;
  return { edl: r.edl, notes: [...(r.fixed.length ? [`SOCIA checked the finished video and fixed: ${r.fixed.join("; ")}.`] : []), ...(r.left.length ? [`Still worth a look: ${r.left.map((f) => f.text.toLowerCase()).join("; ")}.`] : [])] };
}

/** The check for one cut, against what was asked (storyCheck.ts briefRequest or suggestionRequest). */
function storyReview(clips: ClipInput[], request: string, acct: AccountContext, onUsage: OnUsage): Review | undefined {
  const asked = request.trim();
  return asked && storyCheckOn() ? async (edl) => ({ problems: (await checkStory(edl, clips, asked, { ownerId: acct.ownerId, onUsage })).problems, cut: cutText(edl, clips) }) : undefined;
}

/** The director's check of a cut the model planned (lib/studioClips/storyCheck.ts): the problems it found, none when it passes. */
type Review = (edl: Edl) => Promise<StoryReview>;

// The cut routes run for at most 300 s (maxDuration). The check starts only while there is room for it and a remake,
// and a remake only while there is room for it: a cut is never lost to running out of time.
/** The check starts only this soon after the cut's first model call. */
export const REVIEW_START_BY_MS = 100_000;
/** The check is given this long; past it the first cut stands. */
export const REVIEW_TIMEOUT_MS = 45_000;
/** A remake starts only this soon after the cut's first model call. */
export const REMAKE_START_BY_MS = 150_000;

/**
 * The cut made once more when the check finds problems, with them and the first cut named; kept only when it is a
 * usable cut at least as long as the floor asks (and no shorter than three quarters of the first cut). Null when there
 * was nothing to fix, no time to fix it, or the remake failed: then the first cut stands. The cut's notes say what was fixed.
 */
export async function reviewed(edl: Edl, review: Review | undefined, remake: (ask: string) => Promise<{ edl: Edl; model: string; raw: RawEdl }>, opts: { startedAt: number; floorSec: number; now?: () => number }): Promise<{ edl: Edl; model: string; raw: RawEdl } | null> {
  const now = opts.now ?? Date.now;
  if (!review || !edl.segments.length || now() - opts.startedAt > REVIEW_START_BY_MS) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const verdict = await Promise.race([
    review(edl).catch(() => null),
    new Promise<null>((done) => { timer = setTimeout(() => done(null), REVIEW_TIMEOUT_MS); }),
  ]).finally(() => clearTimeout(timer));
  if (!verdict?.problems.length || now() - opts.startedAt > REMAKE_START_BY_MS) return null;
  const firstSec = edlDurationSec(edl);
  const minSec = Math.max(Math.min(opts.floorSec, firstSec), firstSec * 0.75);
  try {
    const again = await remake(remakeAsk(verdict.problems, verdict.cut, minSec));
    if (!again.edl.segments.length || edlDurationSec(again.edl) < minSec - 0.05) return null;
    const n = verdict.problems.length;
    again.edl.notes = [...again.edl.notes, `SOCIA watched its first cut, found ${n === 1 ? "a problem" : `${n} problems`} to fix, and made it again before showing it.`];
    return again;
  } catch (e) {
    console.error("[studio] remake after the story check failed; the first cut stands:", (e as Error)?.name ?? "error");
    return null;
  }
}

/**
 * edlWithFloor for a cut the decision step decides (CREATIVE_DECISION_ENGINE=1): the same floor and the same rule for
 * asking again, with each answer shaped in the style decideOn gives for it, and its genre only where that agrees. The
 * answer kept is returned with the cut, for the record.
 */
async function decidedFloor(make: (retry: string | null) => Promise<{ raw: RawEdl; model: string }>, forEdl: ClipForEdl[], footageSec: number, acct: AccountContext, decideOn: (raw: RawEdl | null) => Decided, pick: StylePick, asked?: string | null, briefed = false, person: string | null = null, aim: LengthAim | null = null, review?: Review): Promise<{ edl: Edl; model: string; raw: RawEdl; failed: boolean }> {
  // If the step throws, the answer already paid for is shaped as the switch-off path shapes it (today's pick, the genre
  // acted on as before), and the caller records that the step failed: a cut is never lost to the step.
  let failed = false;
  const shape = (raw: RawEdl, withAim: boolean): Edl => {
    let d: Decided | null = null;
    if (!failed) { try { d = decideOn(raw); } catch (e) { failed = true; console.error("[creative-decision] the decision step failed; the cut is made by today's readers:", (e as Error)?.name ?? "error"); } }
    if (!d) return shaped(raw, forEdl, acct, asked, pick.id, pick, briefed, person, withAim ? aim : null);
    return shaped(d.genre.kept ? raw : { ...raw, genre: undefined }, forEdl, acct, asked, d.style.id, d.style.note, briefed, person, withAim ? aim : null);
  };
  const startedAt = Date.now();
  const first = await make(null);
  let edl = shape(first.raw, true);
  let model = first.model, raw = first.raw;
  pauseSteps(true); // a cut shaped only to be measured is not a step of this video
  const len = edlDurationSec(aim ? shape(first.raw, false) : edl);
  pauseSteps(false);
  const genreMin = edl.genre ? HOUSE_PACING[edl.genre].lengthSec[0] : 10;
  const floor = Math.min(10, genreMin, footageSec * 0.5, ...kindFloor(acct.ownerId, edl.read));
  if (footageSec >= 6 && len < floor) {
    const again = await make(`Your first cut was only ${len.toFixed(1)} seconds long, from ${Math.round(footageSec)} seconds of footage. That is far too short. Make a cut of at least ${Math.ceil(floor)} seconds that ${kindFloor(acct.ownerId, edl.read).length ? "shows what this kind of video is for, whole" : "uses all the clips"}.`);
    const second = shape(again.raw, true);
    if (edlDurationSec(second) > edlDurationSec(edl)) { edl = second; model = again.model; raw = again.raw; }
  }
  const fixed = await reviewed(edl, review, async (ask) => { const again = await make(ask); return { edl: shape(again.raw, true), model: again.model, raw: again.raw }; }, { startedAt, floorSec: footageSec >= 6 ? floor : 0 });
  if (fixed) { edl = fixed.edl; model = fixed.model; raw = fixed.raw; }
  return { edl, model, raw, failed };
}

async function edlWithFloor(make: (retry: string | null) => Promise<{ raw: RawEdl; model: string }>, forEdl: ClipForEdl[], footageSec: number, acct: AccountContext, pick: StylePick, asked?: string | null, briefed = false, person: string | null = null, aim: LengthAim | null = null, review?: Review): Promise<{ edl: Edl; model: string }> {
  const startedAt = Date.now();
  const first = await make(null);
  let edl = shaped(first.raw, forEdl, acct, asked, pick.id, pick, briefed, person, aim);
  let model = first.model;
  // Whether the model is asked again is decided exactly as it is with no confirmed length: from the cut as it would
  // be shaped with none. A cut that is short only because it was trimmed to the customer's own range is not "far too
  // short", and a confirmed length never causes a model call that would not have been made without it.
  pauseSteps(true); // a cut shaped only to be measured is not a step of this video
  const len = edlDurationSec(aim ? shaped(first.raw, forEdl, acct, asked, pick.id, pick, briefed, person) : edl);
  pauseSteps(false);
  // A genre with a short band (a 7 s one-take skit, a 7–14 s food reel) is not "too short".
  const genreMin = edl.genre ? HOUSE_PACING[edl.genre].lengthSec[0] : 10;
  const floor = Math.min(10, genreMin, footageSec * 0.5, ...kindFloor(acct.ownerId, edl.read));
  if (footageSec >= 6 && len < floor) {
    const again = await make(`Your first cut was only ${len.toFixed(1)} seconds long, from ${Math.round(footageSec)} seconds of footage. That is far too short. Make a cut of at least ${Math.ceil(floor)} seconds that ${kindFloor(acct.ownerId, edl.read).length ? "shows what this kind of video is for, whole" : "uses all the clips"}.`);
    const second = shaped(again.raw, forEdl, acct, asked, pick.id, pick, briefed, person, aim);
    if (edlDurationSec(second) > edlDurationSec(edl)) { edl = second; model = again.model; }
  }
  const fixed = await reviewed(edl, review, async (ask) => { const again = await make(ask); return { edl: shaped(again.raw, forEdl, acct, asked, pick.id, pick, briefed, person, aim), model: again.model, raw: again.raw }; }, { startedAt, floorSec: footageSec >= 6 ? floor : 0 });
  if (fixed) { edl = fixed.edl; model = fixed.model; }
  return { edl, model };
}

/** The browser finished rendering and uploading; the draft post exists. */
export async function markRendered(client: Supa, ownerId: string, wsId: string | null, buildId: string, info: { path: string; durationSec: number | null; postId: string | null }): Promise<void> {
  const base: Record<string, unknown> = { render_path: info.path, render_status: "done", post_id: info.postId, updated_at: now() };
  let { error } = await scopeToWorkspace(client.from("studio_builds").update({ ...base, rendered_at: now(), render_duration_s: info.durationSec }).eq("id", buildId).eq("user_id", ownerId), wsId);
  if (error && /column|does not exist/i.test(error.message ?? "")) ({ error } = await scopeToWorkspace(client.from("studio_builds").update(base).eq("id", buildId).eq("user_id", ownerId), wsId));
  if (error) throw error;
}

/** Pass 3 for one opportunity: EDL proposal → validated EDL → edit guide, saved. */
export async function buildOpportunity(client: Supa, args: { ownerId: string; wsId: string | null; project: ProjectRow; idx: number; acct: AccountContext; knowledge?: Pick<CutKnowledgeInputs, "patternScope" | "destination"> }): Promise<StudioBuild> {
  const { ownerId, wsId, project, idx, acct } = args;
  const opp: Opportunity | undefined = project.yield?.opportunities.find((o) => o.idx === idx);
  if (!opp) throw new Error("That post is not in this project's results.");
  const rows = await clipRows(client, project.id, ownerId);
  const picked = rows.filter((r) => opp.clipIds.includes(r.id));
  // Takes of one line among the post's clips: the cleanest one goes to the cut, the others stay in the clips.
  const takes = takesOf(picked);
  const used = picked.filter((r) => !takes.repeats.has(r.id));
  const urls = await frameUrls(client, used);
  const audio = acct.audio ?? (await audioLine(client, ownerId, wsId));
  const forEdl = picked.map(toClipForEdl);
  const footageSec = used.reduce((a, r) => a + (r.duration_s ?? 0), 0);
  const pick = styleFor(used, acct, null);
  noteStep("Picked the editing style", pick);
  // Nothing was asked in words here: the post is SOCIA's suggestion, so no brief goes to retrieval, and it names no
  // kind of video (its `knowledge` takes the pattern scope only). The same decision as a cut made from a brief (lib/editingDna/cutAuthority.ts): made once, here.
  const personal = await personalStyleFor(() => createServiceClient(), { ownerId, wsId });
  // The account check and retrieval share one time budget: the cut waits at most CUT_RETRIEVAL_TIMEOUT_MS for both.
  const waitFrom = Date.now();
  const engine = await decisionStepFor({ ownerId, wsId });
  let notRead: KnowledgeNotRead | null = null;
  let emptyPkg: EditingContextPackage | null = null;
  const inputs = engine ? decisionInputs(used, picked, takes, acct) : null;
  // A suggested post knows no kind of video or started Reel (an Opportunity carries no platform, purpose or format):
  // with the decision step, its request is filled as a brief's is (cutInputs.ts filledInputs), from the brand's own
  // studied videos (dnaFormatFor), else the clips' own cards (footageFormat), and My editing style's references; with
  // nothing to fill, the request is as it was. A destination only where the caller gives one with an exact platform
  // (CutKnowledgeInputs.destination; no caller does today: no suggested post is tied to a plan post).
  const [dna, myStyle, destination] = engine ? await Promise.all([
    dnaFormatFor(() => createServiceClient(), { ownerId, wsId }, personal, speechOf(inputs), leftOf(waitFrom)),
    myStyleLinksFor(() => createServiceClient(), { ownerId, wsId }, personal, leftOf(waitFrom)),
    args.knowledge?.destination ? args.knowledge.destination().catch(() => null) : null,
  ]) : [null, [], null];
  const footage = engine && !dna ? footageFormat(used.map((r) => r.card), speechOf(inputs)) : null;
  let requested: FilledInputs | null = null;
  // The brand's preferences, as retrieval loads them, for its confirmed look (withBrandLook below), as in buildFromBrief.
  let brandPrefs: LookPref[] | null = null;
  const knowledge = await knowledgeForCut({ client, ownerId, wsId, brief: null, industry: acct.niche, brandDetail: acct.brand, patternScope: args.knowledge?.patternScope ?? null, projectId: project.id, holdBack: holdBackFor(personal), ...(inputs ?? {}), ...(engine ? { sources: sourcesOf(null, null, destination, dna, { footage, myStyle }) } : {}) }, undefined, { onNull: (why, pkg) => { notRead ??= why; emptyPkg = pkg ?? null; }, ...(engine ? { onInputs: (f: FilledInputs | null) => { requested = f; }, onPreferences: (p: Parameters<typeof lookPrefOf>[0][]) => { brandPrefs = p.map(lookPrefOf); } } : {}), ...leftOf(waitFrom) });
  const before = engine ? safely(() => styleBeforeCut({ clips: used.map(toDecideClip), brief: null })) : null;
  // The technique plan, only with both switches on (lib/creativeDecision/plan.ts), as in buildFromBrief.
  // Nothing was asked in words or settings here: the post is SOCIA's suggestion, so the person said nothing.
  const planned = techniquePlanFor(knowledge, inputs, before, false, false, requested as FilledInputs | null);
  const cutAcct = knowledge ? { ...acct, knowledge: knowledge.block, ...(engine ? movedIntoPackage(knowledge) : {}), ...(planned?.guide ? { techniqueGuide: planned.guide } : {}) } : acct;
  // The brand's confirmed length for its videos (lib/editingKnowledge/lengthAim.ts), held here and nowhere else: this
  // post is SOCIA's own suggestion, so nothing was asked for it that the stored length could override. A cut made from
  // a brief (buildFromBrief) is never held to it, whoever wrote the brief. Null with editing knowledge off.
  const aim = lengthAimOf(knowledge?.pkg);
  // With the decision step: one classification, as in buildFromBrief; nothing was asked in words, so no reading is asked for.
  const decideOn = (raw: RawEdl | null) => decideCut({ brief: null, clips: used.map(toDecideClip), pkg: knowledge?.pkg ?? null, answer: raw, kind: craftOn(ownerId) ? kindStyle(raw?.read) : null, readers: { pick }, keyWords: knowledge?.keyWords ?? null });
  // This cut's model calls (the first, and the second a cut far too short gets), for its record's cost.
  const calls = usageList();
  const floor = engine ? await decidedFloor((retry) => opportunityEdl(opp, toClipInputs(used, urls), { ...cutAcct, audio }, undefined, null, retry, toldStyle(ownerId, pick, before ?? undefined), { onUsage: calls.add }), forEdl, footageSec, acct, decideOn, pick, undefined, false, null, aim, storyReview(toClipInputs(used, urls), suggestionRequest(opp.title, opp.angle), acct, calls.add)) : null;
  const { edl, model } = floor ?? await edlWithFloor((retry) => opportunityEdl(opp, toClipInputs(used, urls), { ...cutAcct, audio }, undefined, null, retry, toldStyle(ownerId, pick, pick.id), { onUsage: calls.add }), forEdl, footageSec, acct, pick, undefined, false, null, aim, storyReview(toClipInputs(used, urls), suggestionRequest(opp.title, opp.angle), acct, calls.add));
  const decided = floor && !floor.failed ? safely(() => decideOn(floor.raw)) : null;
  const stepFailed = Boolean(floor) && !decided;
  if (!edl.segments.length) throw new Error("SOCIA couldn't build a usable cut from these clips.");
  const takeLine = takesNote(takes);
  if (takeLine) edl.notes.push(takeLine);
  edl.style = edl.style ?? CLEAN_STYLE;
  edl.cleanSound = true;
  const themed = withDefaultTheme(edl, forEdl);
  const { edl: mine, done } = personalized(themed, knowledge, forEdl, decided?.settings.keyWords ?? undefined, planned);
  Object.assign(edl, asNewCut(mine));
  // What the cut runs against the brand's confirmed length, said once and last: after the joins, the theme and the
  // new cut's own clean-up, each of which can change how long it runs.
  if (aim) edl.notes = [...edl.notes.filter((n) => !isLengthNote(n)), lengthNote(aim, edlDurationSec(edl))];
  // Object.assign cannot remove a field: key words the brand's confirmed preferences turned off are removed here.
  if (mine !== themed && !mine.emphasis) delete edl.emphasis;
  // The brand's confirmed look (brandLook.ts), as in buildFromBrief: with the decision step and the brand's preferences
  // loaded; nothing here sets a look of the project's.
  const oppPrefs = brandPrefs as LookPref[] | null;
  if (engine && oppPrefs) {
    const looked = safely(() => withBrandLook(edl, { preferences: oppPrefs, scope: { kindKey: null, format: (requested as FilledInputs | null)?.format ?? null, platform: (requested as FilledInputs | null)?.platform ?? null }, projectSetsLook: false }));
    if (looked?.applied) replaceCut(edl, looked.edl);
  }
  // The text safe zone of where the post is going, as in buildFromBrief: only with the decision step and a destination
  // with an exact platform (none today, so nothing changes); otherwise nothing.
  if (engine && destination?.platform) Object.assign(edl, withDestinationZone(edl, { platform: destination.platform, ad: false }));
  replaceCut(edl, layOver(edl, forEdl, mustNotShow(rows)));
  if (edl.read && knowledge && savedSoftEdge(knowledge.pkg)) edl.edgeChosen = true;
  offFaces(ownerId, edl, used);
  // Last, before the record of how the cut was decided and the save (lastOneAtATime below).
  lastOneAtATime(edl, forEdl);
  // How this cut was decided (lib/creativeDecision/record.ts). Nothing was asked in words: the post is SOCIA's suggestion.
  const read = { block: knowledge?.blockRecord ?? null, ...recordNotRead(notRead as KnowledgeNotRead | null) };
  withRecord(edl, () => decided
    ? decidedRecord(decided, { brief: null, pkg: knowledge?.pkg ?? emptyPkg, ...read, moved: movedChars(knowledge, acct, engine), personalized: done, lookKept: false, footageClips: used.length, brandRead: Boolean(brandContext(acct.brand)), executed: { edl, properties: [], unsupported: [] }, cost: calls.cost(), editorRules: safely(() => editorRulesFor((knowledge?.pkg ?? emptyPkg as EditingContextPackage | null)?.editorRules, edl, forEdl)), request: requestRecordOf(knowledge || emptyPkg ? requested as FilledInputs | null : null), ...plannedRecord(planned, edl, forEdl, done) })
    : failedStep(withPlan(decisionRecordFrom({ brief: null, pkg: knowledge?.pkg ?? emptyPkg, ...read, personalized: done, lookKept: false, style: styleMade(edl, pick), genre: edl.genre ?? null, footageClips: used.length, brandRead: Boolean(brandContext(acct.brand)), ...(COST_ON_SWITCH_OFF ? { cost: calls.cost() } : {}) }), plannedRecord(planned, edl, forEdl, done)), stepFailed));
  cutAfter("Saved the cut", edl, edl.decision);
  const guide = guideFromEdl(edl, forEdl);
  const row: Record<string, unknown> = { project_id: project.id, user_id: ownerId, opportunity_idx: idx, edl, guide, caption: edl.caption || null, model, updated_at: now() };
  if (wsId) row.workspace_id = wsId;
  const { data, error } = await client.from("studio_builds").upsert(row, { onConflict: "project_id,opportunity_idx" }).select(BUILD_COLS).single();
  if (error) throw error;
  return rowToBuild(data as BuildRow, rows);
}

/** Plan numbers the UI shows next to the drop zone (never hard-coded there). */
export function studioLimits(ent: Entitlements) {
  return {
    clipsPerProject: getLimit(ent, "studio_clips_per_project"),
    footageMinutes: getLimit(ent, "studio_footage_minutes"),
    uploadMb: getLimit(ent, "studio_upload_mb"),
  };
}

/**
 * Duplicate a cut inside its project (lib/studioClips/duplicateCut.ts): same footage, no file copied, no render and
 * no post. Returns the new build's id, or null when the source isn't this owner's in this brand.
 */
export async function duplicateBuild(client: Supa, ownerId: string, wsId: string | null, buildId: string): Promise<string | null> {
  const src = await loadBuildRow(client, ownerId, wsId, buildId);
  if (!src) return null;
  const { data: all, error: listErr } = await client.from("studio_builds").select("opportunity_idx").eq("project_id", src.project_id).eq("user_id", ownerId);
  if (listErr) throw listErr;
  const idx = nextCopyIdx(((all ?? []) as { opportunity_idx: number }[]).map((b) => b.opportunity_idx));
  const { data, error } = await client.from("studio_builds").insert(copiedCutRow({ project_id: src.project_id, edl: src.edl, guide: src.guide, caption: src.caption }, ownerId, wsId, idx, now())).select("id").single();
  if (error) throw error;
  return (data as { id: string }).id;
}

