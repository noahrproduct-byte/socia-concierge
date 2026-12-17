// The week a plan is for. A plan made Monday to Wednesday is that week's, Thursday to Sunday the next one's
// (lib/planPosted.ts, lib/dailyRecs.ts, lib/claudeWeek/schedule.ts). A plan asked for by name ("next week", on a
// Monday) stores its Monday in `data.weekOf`, and every place that works the week out from when the plan was made
// reads `weekMade` instead: Monday noon UTC, which is a Monday to Wednesday moment of that week everywhere. Pure.

/** A Monday as YYYY-MM-DD, or null. */
export function cleanWeekOf(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && d.getUTCDay() === 1 ? v : null;
}

/** The moment to work a plan's week out from. */
export function weekMade(p: { created_at: string; data?: { weekOf?: unknown } | null }): string {
  const monday = cleanWeekOf(p.data?.weekOf);
  return monday ? `${monday}T12:00:00.000Z` : p.created_at;
}

/** A requested week, kept only when it is one of the next few (the current week or up to four ahead). */
export function askedWeek(v: unknown, now: Date): string | null {
  const monday = cleanWeekOf(v);
  if (!monday) return null;
  const days = (Date.parse(`${monday}T12:00:00.000Z`) - now.getTime()) / 86_400_000;
  return days > -7.5 && days < 35 ? monday : null;
}
