// Autopilot's notices, through SOCIA's bell (alert_events). Each notice has a fingerprint that names the event, so a
// re-run or a retry never sends it twice, and each kind follows the customer's notification choices. In-app, and by
// email only once Autopilot email is switched on and verified (lib/autopilot/email.ts). No push channel exists.
// The wording claims only what is known: the length is the made cut's own, the footage named is what the
// opportunity used. Pure, apart from notifyBrand.
import { emailOn, sendNoticeEmail } from "./email";
import type { AlertCandidate } from "@/lib/alertDetectors";
import { recordAlerts } from "@/lib/alerts";
import type { NotifyPrefs, Opportunity } from "./types";

export const AUTOPILOT_HREF = "/autopilot";
export const projectHref = (projectId: string) => `/studio?mode=edit&project=${encodeURIComponent(projectId)}`;

const base = { type: "autopilot" as const, platform: "" };

/** A video Autopilot made is saved and editable. "Your next Reel is ready! I used your recent pizza-making footage to create a 24-second video..." */
export function readyNotice(o: Pick<Opportunity, "id" | "title" | "summary" | "projectId">, seconds: number | null, footage: string | null): AlertCandidate {
  const len = seconds && seconds > 0 ? `a ${Math.round(seconds)}-second video` : "a video";
  const used = footage ? `I used your recent ${footage} to create ${len}` : `I made ${len}`;
  return {
    ...base, severity: "good", fingerprint: `autopilot:${o.id}:made`,
    title: "Your next Reel is ready!",
    body: `${used}: ${o.title}. It's saved as a draft you can edit, schedule or download. Nothing was posted.`,
    evidence: { opportunity: o.id, seconds }, entityRef: o.projectId ? projectHref(o.projectId) : AUTOPILOT_HREF,
  };
}

/** One shot away: the filming recommendation, once per opportunity and set of missing shots. */
export function missingNotice(o: Pick<Opportunity, "id" | "title" | "recommendation">, sig: string): AlertCandidate {
  return {
    ...base, severity: "info", fingerprint: `autopilot:${o.id}:missing:${sig}`,
    title: `One shot away: ${o.title}`,
    body: o.recommendation ?? "One more shot would complete this video.",
    evidence: { opportunity: o.id }, entityRef: AUTOPILOT_HREF,
  };
}

/** Suggest mode: a video is ready to make, and SOCIA waits for the customer. */
export function suggestNotice(o: Pick<Opportunity, "id" | "title" | "summary">): AlertCandidate {
  return {
    ...base, severity: "info", fingerprint: `autopilot:${o.id}:ready`,
    title: `Ready to make: ${o.title}`,
    body: o.summary ? `${o.summary} Your footage covers the whole story. Make it from Autopilot when you want it.` : "Your footage covers the whole story. Make it from Autopilot when you want it.",
    evidence: { opportunity: o.id }, entityRef: AUTOPILOT_HREF,
  };
}

/** Automatic videos stop for the month: the customer's Autopilot budget or their credits ran out. Once a month per reason. */
export function budgetNotice(month: string, why: "budget" | "credits" | "weekly", weekKey?: string): AlertCandidate {
  const copy = {
    budget: { title: "Autopilot reached this month's credit budget", body: "No more videos will be made automatically until next month. You can raise the budget in Autopilot, or make the ready ones yourself." },
    credits: { title: "Autopilot paused: not enough credits", body: "Your account doesn't have enough credits to make the next video. Nothing was charged. Videos that are ready wait for you in Autopilot." },
    weekly: { title: "Autopilot made this week's videos", body: "It reached the number of automatic videos you allowed per week. The next ready video waits until Monday, or you can make it yourself now." },
  }[why];
  return { ...base, severity: "warning", fingerprint: `autopilot:limit:${why}:${why === "weekly" ? weekKey ?? month : month}`, ...copy, evidence: { why, month }, entityRef: AUTOPILOT_HREF };
}

/** A genuine failure after the last try. One notice per attempt (a later retry that fails says so again). */
export function failedNotice(o: Pick<Opportunity, "id" | "title" | "startedAt">, refunded: boolean, tries: number): AlertCandidate {
  return {
    ...base, severity: "warning", fingerprint: `autopilot:${o.id}:failed:${Date.parse(o.startedAt ?? "") || 0}`,
    title: `Couldn't make: ${o.title}`,
    body: `${tries >= 2 ? "SOCIA tried twice and the video didn't come out." : "The video didn't come out."}${refunded ? " The credits were given back." : " If credits were taken, they will be given back."} You can try again from Autopilot.`,
    evidence: { opportunity: o.id }, entityRef: AUTOPILOT_HREF,
  };
}

export type NoticeKind = keyof NotifyPrefs;

/** Record the notices the customer wants. Never throws: a notice that can't be written never stops the job. */
export async function notifyBrand(svc: unknown, owner: { userId: string; workspaceId: string | null }, prefs: NotifyPrefs, items: { kind: NoticeKind; alert: AlertCandidate }[]): Promise<number> {
  const wanted = items.filter((i) => prefs[i.kind]).map((i) => i.alert);
  if (!wanted.length) return 0;
  // With email on (switched off until verified), each notice is recorded on its own so an email follows only a notice that is new.
  const mail = prefs.email && emailOn();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (!mail) return await recordAlerts(svc as any, owner, wanted);
    let n = 0;
    for (const a of wanted) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const added = await recordAlerts(svc as any, owner, [a]);
      n += added;
      if (added > 0) await sendNoticeEmail(svc, owner.userId, a);
    }
    return n;
  } catch {
    return 0;
  }
}
