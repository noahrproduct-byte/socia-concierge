// The Planner's rows grouped by what they need (docs/plans/planner-sections-2026-12-27.md): today's priorities, in
// production, upcoming by day, waiting for someone else, ready and published. A second look at the same rows
// (lib/plannerWeek.ts weekRows, whoHas), never a status of its own. Pure.
import { mostUrgent, type WeekRow, type WhoHas } from "./plannerWeek";

export type SectionId = "today" | "making" | "upcoming" | "waiting" | "done";
export type SectionRow = WeekRow & { /** Local calendar day it is planned or scheduled for, yyyy-mm-dd; null when unknown. */ date: string | null; /** Why it needs the person, beyond its status. */ note: string | null };
export type PlannerSection = { id: SectionId; title: string; rows: SectionRow[] };

/** Shots filmed, as the row says it ("2 of 5 shots filmed"): marked filmed or with their footage. */
export const filmedShots = (r: Pick<WeekRow, "shots">): number => (r.shots ? parseInt(r.shots, 10) || 0 : 0);

/** Nothing about these is left to do before they go out. */
const DONE = new Set(["scheduled", "published", "skipped"]);
/** These need someone now, whatever day they are planned for. */
const NOW = new Set(["failed", "stuck", "ready_for_approval"]);

export function plannerSections(rows: WeekRow[], opts: {
  who: (index: number) => WhoHas | null;
  dateOf: (index: number) => string | null;
  /** Today in the brand's time zone, yyyy-mm-dd. */
  today: string;
  /** The Calendar was read, so statuses can be trusted. Until then rows only group by day. */
  known: boolean;
  /** Why a post needs the person, from the plan review (lib/planReview.ts attention), or null. */
  attention?: (index: number) => string | null;
  /** The open post and the section it was opened in: it stays there until it is closed, so footage landing or a video
   *  being made never moves the post someone is working in. */
  keep?: { index: number; id: SectionId } | null;
  /** The plan's own week is over: its past days are history, not late work. */
  oldWeek?: boolean;
}): PlannerSection[] {
  const by: Record<SectionId, SectionRow[]> = { today: [], making: [], upcoming: [], waiting: [], done: [] };
  let due = 0;
  for (const r of rows) {
    const w = opts.who(r.index), date = opts.dateOf(r.index);
    const put = (id: SectionId, note: string | null = null) => {
      if (id === "today") due++;
      by[opts.known && opts.keep?.index === r.index ? opts.keep.id : id].push({ ...r, date, note });
    };
    if (!opts.known) { put("upcoming"); continue; }
    if (DONE.has(r.status)) { put("done"); continue; }
    const reason = opts.attention?.(r.index) ?? null;
    // The review counts a piece late once its hour is past; on the day itself the day has not passed.
    const why = date === opts.today && reason?.startsWith("Its day has passed") ? "Its planned time has passed. Move it to another day or turn it down." : reason;
    // Something went wrong or is finished and needs a yes: that is the viewer's, whoever filmed it.
    if (NOW.has(r.status)) { put("today", why); continue; }
    if (w?.aside && !w.mine) { put("waiting", why); continue; }
    if (w?.mine && w.due && (w.due.late || /today/i.test(w.due.text))) { put("today", why); continue; }
    if (date === opts.today) { put("today", why); continue; }
    if (date && date < opts.today && !opts.oldWeek) { put("today", why ?? "Its day has passed."); continue; }
    const started = r.status === "in_creation" || r.status === "ready_to_create" && r.result.kind === "film" || filmedShots(r) > 0;
    put(started ? "making" : "upcoming", why);
  }
  const byDate = (a: SectionRow, b: SectionRow) => (a.date ?? "9").localeCompare(b.date ?? "9");
  by.upcoming.sort(byDate); by.making.sort(byDate); by.waiting.sort(byDate); by.done.sort(byDate);
  // Most urgent first, by the one order the Planner already has (mostUrgent).
  const today: SectionRow[] = [];
  for (let left = by.today; left.length;) {
    const top = mostUrgent(left) ?? left[0];
    today.push(left.find((x) => x.index === top.index)!);
    left = left.filter((x) => x.index !== top.index);
  }
  // Nothing needs anyone today: the one to do next takes the place, said as next and not as due.
  let title = "Today's priorities";
  if (!due && opts.known && !opts.oldWeek) {
    title = "Next up";
    const from = [by.making, by.upcoming].find((l) => l.some((r) => r.index !== opts.keep?.index));
    const next = from?.find((r) => r.index !== opts.keep?.index);
    if (!today.length && from && next) { today.push(next); from.splice(from.indexOf(next), 1); }
  }
  const out: PlannerSection[] = [
    { id: "today", title, rows: today },
    { id: "making", title: "In production", rows: by.making },
    { id: "upcoming", title: opts.oldWeek ? (opts.known ? "Not finished" : "That week") : opts.known ? "Upcoming" : "This week", rows: by.upcoming },
    { id: "waiting", title: "Waiting for someone else", rows: by.waiting },
    { id: "done", title: "Ready and published", rows: by.done },
  ];
  return out.filter((s) => s.rows.length > 0);
}

/** The row's one action, named for what opening the post is for. `canAct`: the viewer may work on the post; `canBuild`: and
 *  make its video, which a teammate given only some of its shots may not.
 *  `photo`: a photo post, whose photos go in when the post is built, so there is no footage to add and no video to make. */
export function rowAction(r: Pick<WeekRow, "status" | "result">, w: WhoHas | null, { canAct = true, canBuild = true, photo = false }: { canAct?: boolean; canBuild?: boolean; photo?: boolean } = {}): string {
  if (!canAct || (!canBuild && r.status !== "needs_footage")) return "View";
  if (photo && (r.status === "needs_footage" || r.status === "ready_to_create")) return "Open";
  if (w?.aside && !w.mine && !NOW.has(r.status)) return "View";
  switch (r.status) {
    case "needs_footage": return "Add footage";
    case "ready_to_create": return r.result.kind === "claude" ? "View" : "Make video";
    case "in_creation": return "Continue";
    case "ready_for_approval": return "Review";
    case "failed":
    case "stuck": return "Check";
    default: return "View";
  }
}

/** "3 scheduled, 2 published" for the folded section. */
export function doneLine(rows: Pick<WeekRow, "status">[]): string {
  return (["scheduled", "published", "skipped"] as const).map((s) => [rows.filter((r) => r.status === s).length, s] as const).filter(([n]) => n > 0).map(([n, s]) => `${n} ${s}`).join(", ");
}

/** Upcoming rows under their day, in order. */
export function byDay(rows: SectionRow[]): { date: string | null; rows: SectionRow[] }[] {
  const out: { date: string | null; rows: SectionRow[] }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.date === r.date && (r.date || last.rows[0].day === r.day)) last.rows.push(r); else out.push({ date: r.date, rows: [r] });
  }
  return out;
}
