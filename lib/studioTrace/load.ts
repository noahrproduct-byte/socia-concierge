// Reads the step record for the admins' pages. Service role, so only after the page has checked the viewer is an admin.
// Null where the record can't be read (the table not made yet, the database not answering): never an empty list. What
// else can't be read is null or named in `unread`, so the page says so and never shows it as a fact.
import { createServiceClient } from "../supabase/service";
import { clipLabel } from "../studioClips/types";
import { STEPS_TABLE } from "./record";
import { usesYouTube, WITHHELD, withoutWords } from "./youtube";
import { costOf, outcomeOf, type Cost, type Outcome, type StepLine, type StepTexts } from "./view";

const PAGE = 20;
const LINE = "id, run_id, stage, seq, kind, name, model, reasoning, cut, input_tokens, output_tokens, thinking_tokens, cost_micros, ms, error, created_at";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/** `title` and `email`: null when they couldn't be read. An account with no email has "". `hidden`: the account's words are not for this viewer (./youtube.ts). */
export type VideoLine = { id: string; hidden: boolean; title: string | null; email: string | null; startedAt: string; outcome: Outcome; cost: Cost; errors: number };
const titled = (t: string | null | undefined): string => t?.trim() || "Untitled project";

const emailOf = async (svc: Svc, id: string): Promise<string | null> => {
  const { data, error } = await svc.auth.admin.getUserById(id).catch((e: unknown) => ({ data: null, error: e }));
  return error || !data?.user ? null : data.user.email ?? "";
};

/** The last videos SOCIA started making, newest first, each with its AI cost so far. `before`: the older ones. */
export async function recentVideos(before: string | null | undefined, viewerId: string, now = new Date()): Promise<{ videos: VideoLine[]; older: string | null } | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  // One row for each cut: its run's first step, written before its first Claude call.
  let q = svc.from(STEPS_TABLE).select("run_id, build_id, project_id, user_id, created_at").eq("stage", "cut").eq("seq", 1).order("created_at", { ascending: false }).limit(PAGE + 1);
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) return null;
  const all = (data ?? []) as { run_id: string; build_id: string | null; project_id: string | null; user_id: string; created_at: string }[];
  const cuts = all.slice(0, PAGE);
  if (!cuts.length) return { videos: [], older: null };
  const builds = cuts.flatMap((c) => (c.build_id ? [c.build_id] : [])), runs = cuts.map((c) => c.run_id);
  const facts = "run_id, build_id, kind, name, cost_micros, error";
  const owners = [...new Set(cuts.map((c) => c.user_id))];
  const [byBuild, byRun, projects, emails, hiding] = await Promise.all([
    builds.length ? svc.from(STEPS_TABLE).select(facts).in("build_id", builds).or("kind.eq.ai,error.not.is.null") : { data: [], error: null },
    svc.from(STEPS_TABLE).select(facts).in("run_id", runs).is("build_id", null).or("kind.eq.ai,error.not.is.null"),
    svc.from("studio_projects").select("id, title").in("id", cuts.flatMap((c) => (c.project_id ? [c.project_id] : []))),
    Promise.all(owners.map(async (id) => [id, await emailOf(svc, id)] as const)),
    Promise.all(owners.map(async (id) => (id !== viewerId && (await usesYouTube(svc, id)) ? [id] : []))),
  ]);
  if (byBuild.error || byRun.error) return null;
  type Fact = { run_id: string; build_id: string | null; kind: string; name: string; cost_micros: number | null; error: string | null };
  const rows = [...(byBuild.data ?? []), ...(byRun.data ?? [])] as Fact[];
  const titles = new Map(((projects.data ?? []) as { id: string; title: string | null }[]).map((p) => [p.id, p.title]));
  const mail = new Map(emails), hidden = new Set(hiding.flat());
  return {
    videos: cuts.map((c) => {
      const mine = rows.filter((r) => (c.build_id ? r.build_id === c.build_id : r.run_id === c.run_id));
      return {
        id: c.build_id ?? c.run_id, hidden: hidden.has(c.user_id), title: hidden.has(c.user_id) || projects.error || !c.project_id || !titles.has(c.project_id) ? null : titled(titles.get(c.project_id)), email: mail.get(c.user_id) ?? null, startedAt: c.created_at,
        outcome: outcomeOf({ buildId: c.build_id, startedAt: c.created_at, stopped: mine.some((r) => r.name === "Stopped") }, now),
        cost: costOf(mine), errors: mine.filter((r) => r.error).length,
      };
    }),
    older: all.length > PAGE ? cuts[cuts.length - 1].created_at : null,
  };
}

export type VideoSteps = {
  /** The account's words are not for this viewer: no title, prompt or words of a step (./youtube.ts). */ hidden: boolean;
  title: string | null; email: string | null; prompt: string | null; /** What couldn't be read, in words. */ unread: string[];
  projectId: string | null; buildId: string | null; rows: StepLine[]; clips: Record<string, string> | null; /** The steps of SOCIA's code and of the browser that kept something more to read. */ more: number[]; open: StepTexts | null };

/**
 * One video's steps, by the video's id or, for one that was never made, its run's. With them, what came before it in
 * the same project: watching the clips and improving the prompt. "none" when nothing was recorded for it. The words of an
 * account that uses YouTube are shown to nobody but its owner (./youtube.ts).
 */
export async function videoSteps(id: string, stepId: number | null, viewerId: string): Promise<VideoSteps | "none" | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  if (!UUID.test(id)) return "none";
  const read = (col: "build_id" | "run_id") => svc.from(STEPS_TABLE).select(`${LINE}, project_id, user_id, build_id`).eq(col, id).order("created_at").order("seq").limit(400);
  type Row = StepLine & { project_id: string | null; user_id: string; build_id: string | null };
  const first = await read("build_id");
  if (first.error) return null;
  let rows = (first.data ?? []) as unknown as Row[];
  if (!rows.length) {
    const run = await read("run_id");
    if (run.error) return null;
    rows = (run.data ?? []) as unknown as Row[];
  }
  if (!rows.length) return "none";
  const { user_id } = rows[0];
  const buildId = rows.find((r) => r.build_id)?.build_id ?? null;
  const build = buildId ? await svc.from("studio_builds").select("project_id, prompt:edl->brief->>prompt").eq("id", buildId).eq("user_id", user_id).maybeSingle() : null;
  const made = (build?.data ?? null) as { project_id?: string | null; prompt?: string | null } | null;
  // Making a cut again keeps its steps without the project: the video says which it is in.
  const projectId = rows.find((r) => r.project_id)?.project_id ?? made?.project_id ?? null;
  const [earlier, project, clips, email, open, hidden] = await Promise.all([
    projectId ? svc.from(STEPS_TABLE).select(LINE).eq("project_id", projectId).is("build_id", null).in("stage", ["watch", "prompt"]).lt("created_at", rows[0].created_at).order("created_at").limit(200) : null,
    projectId ? svc.from("studio_projects").select("title").eq("id", projectId).maybeSingle() : null,
    projectId ? svc.from("studio_clips").select("id, position").eq("project_id", projectId) : null,
    emailOf(svc, user_id),
    stepId ? svc.from(STEPS_TABLE).select("id, instructions, input, output, detail").eq("id", stepId).eq("user_id", user_id).maybeSingle() : null,
    viewerId === user_id ? false : usesYouTube(svc, user_id),
  ]);
  if (earlier?.error) return null;
  const all = [...((earlier?.data ?? []) as unknown as StepLine[]), ...rows];
  const more = await svc.from(STEPS_TABLE).select("id").in("run_id", [...new Set(all.map((r) => r.run_id))]).neq("kind", "ai").not("detail", "is", null).limit(1000);
  const unread = [
    !hidden && (project?.error || !project?.data) ? "the project's title" : null, email == null ? "the account's email" : null, !hidden && build?.error ? "what the customer typed" : null,
    !clips || clips.error ? "the clips' names" : null, more.error ? "which steps have details" : null, stepId && !open?.data ? "the words of the step you opened" : null,
  ].filter((x): x is string => x != null);
  return {
    hidden, unread, title: hidden || project?.error || !project?.data ? null : titled((project.data as { title?: string | null }).title), email, prompt: hidden ? null : made?.prompt ?? null, projectId, buildId,
    rows: hidden ? all.map(withoutWords) : all, more: hidden ? [] : ((more.data ?? []) as { id: number }[]).map((r) => r.id),
    clips: !clips || clips.error ? null : Object.fromEntries(((clips.data ?? []) as { id: string; position: number }[]).map((c) => [c.id, clipLabel(c.position)])),
    open: !open?.data ? null : hidden ? { id: (open.data as StepTexts).id, instructions: null, input: null, output: null, detail: { withheld: WITHHELD } } : (open.data as StepTexts),
  };
}
