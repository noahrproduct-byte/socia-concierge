// Lab only (/dev/plan-lab?film=1&team=owner&n=16): a plan of any size with every status in it, on a Wednesday.
import type { StatusFacts } from "@/lib/contentStatus";

const DAYS = ["Wednesday", "Thursday", "Monday", "Friday", "Tuesday", "Saturday", "Sunday"];
const TITLES = ["Double crust or regular, cut live", "What a Friday rush looks like from the oven", "Three questions we get at the counter", "The dough, 24 hours in one minute", "Why we close the oven door for nine minutes", "A regular orders for the first time on camera", "How to reheat a slice so it stays crisp", "The square pie nobody orders until they see it", "Our cook answers one comment", "Opening the shop at 9 AM", "The knife we use and why", "One tray, start to finish, no talking", "Sauce day", "The order that made us add a new pie", "Closing time, the last slice", "What two people can finish"];
type Kind = "film" | "part" | "ready" | "editor" | "approve" | "scheduled" | "published" | "handed" | "failed" | "animated";
const KINDS: Kind[] = ["film", "part", "published", "approve", "scheduled", "handed", "film", "film", "editor", "scheduled", "handed", "ready", "film", "animated", "film", "failed"];

export function bigLab(n: number, base: Record<string, unknown> & { beats: Record<string, unknown>[] }, now: Date) {
  const at = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();
  const items: Record<string, unknown>[] = [], status: StatusFacts[] = [], handed: string[] = [];
  for (let i = 0; i < n; i++) {
    const kind = KINDS[i % KINDS.length], id = `lab-big-${i}`;
    const beats = base.beats.map((b, k) => ({ ...b, filmed: (kind === "part" && k < 2) || undefined }));
    items.push({ ...base, id, day: DAYS[i % DAYS.length], title: `${TITLES[i % TITLES.length]}${i >= TITLES.length ? `, part ${1 + Math.floor(i / TITLES.length)}` : ""}`, hook: TITLES[i % TITLES.length], beats: kind === "animated" ? undefined : beats, ...(kind === "animated" ? { animated: true } : {}), ...(kind === "ready" ? { made: { step: "filmed", at: at(0) } } : {}), ...(kind === "editor" ? { built: { project: "00000000-0000-4000-8000-00000000b11d" } } : {}) });
    const post = (state: string, days: number, hasMedia = true) => ({ calendar: { state, hasMedia, scheduledAt: at(days), review: null, readyAt: null } }) as unknown as StatusFacts;
    status.push(kind === "scheduled" ? post("scheduled", 2) : kind === "published" ? post("published", -2) : kind === "failed" ? post("failed", -1) : kind === "approve" ? post("draft", 1) : { calendar: null });
    if (kind === "handed") handed.push(id);
  }
  return { items, status, handed };
}

/** The lab's clock starts on Wednesday, Dec 30, 2026, whatever day it is opened, so the week has days before and after. */
export function labClock(): Date {
  const Real = Date, off = Real.parse("2026-12-30T15:00:00Z") - Real.now();
  class LabDate extends Real {
    constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(Real.now() + off); }
    static now() { return Real.now() + off; }
  }
  window.Date = LabDate as unknown as DateConstructor;
  return new LabDate();
}
