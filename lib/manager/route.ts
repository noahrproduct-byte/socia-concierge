// Where a message to SOCIA Manager goes: the Planner's engine when the customer asks for a plan, Ask SOCIA's engine
// when they want something written or scheduled, and the manager's own conversation for everything else. Decided from
// the words alone, so no model call is spent on it. Pure and client-safe.
import { readTurn } from "../assistant/brief";

export type Route = { to: "plan"; week: "this" | "next" | null } | { to: "ask" } | { to: "manager" };

const PLAN_ASK = [
  /\b(?:give|make|create|build|write|generate|prepare|draft|put together|get|need|want|start|do)\b[^.?!]{0,40}\b(?:content |weekly |posting )plan\b(?! so far)/i,
  /\b(?:give|make|create|build|write|generate|prepare|draft|put together|need|want|start)\b[^.?!]{0,30}\bplan (?:for|of) (?:the |our |my |this |next |coming )*(?:week|content)\b/i,
  /^(?:please |ok(?:ay)?,? |now |can you |could you |let'?s )*plan (?:out )?(?:our |my |the |this |next |coming )*week(?:'s)?(?: (?:content|posts|videos))?(?: for (?:us|me))?\s*(?:please)?[.!?]*$/i,
];
/** Talking about a plan that exists, or about not wanting one, is a conversation. */
const ABOUT_PLAN = /\b(?:don'?t|do not|didn'?t|change|adjust|edit|update|why|what'?s|what is|how is|how'?s|explain|show|strategy plan|marketing plan)\b/i;
const SCHEDULE = /\b(?:re)?schedul(?:e|ing)\b|\bmove (?:it|them|my|the|these|those)\b[^.?!]{0,40}\b(?:to|post|posts|later|earlier)\b|\b(?:post|publish) (?:it|this|these|them)\b/i;
/** A standing wish about all their content is for the manager to remember, never one script to rewrite. */
const STANDING = /\b(?:from now on|going forward|in (?:the )?future|always|never|stop|no more|fewer|reduce|let'?s|don'?t (?:like|want)|do not (?:like|want)|hate|prefer|(?:our|all|my) (?:content|videos|posts|reels|strategy|direction|tone|audience|goals?))\b/i;
const POINTS_AT_IT = /\b(?:it|this|that|the (?:script|hook|caption|ending|opening|lines?|draft))\b|^(?:shorter|longer|more|less|funnier|again)\b/i;

/** `hasWork`: the last answer in the conversation was a written piece ("make it shorter" means that one). */
export function routeOf(text: string, opts: { hasWork?: boolean } = {}): Route {
  const t = text.trim();
  if (!ABOUT_PLAN.test(t) && PLAN_ASK.some((r) => r.test(t))) {
    return { to: "plan", week: /\b(?:next|coming|upcoming|following) week\b|\bnext week'?s\b/i.test(t) ? "next" : /\bthis week\b|\bthis week'?s\b/i.test(t) ? "this" : null };
  }
  if (SCHEDULE.test(t) && !/\b(?:posting schedule|what'?s|what is|how often|when)\b/i.test(t)) return { to: "ask" };
  const { turn, deliverable } = readTurn(t, { hasWork: false });
  if (turn === "new" && deliverable !== "research" && deliverable !== "answer" && !STANDING.test(t)) return { to: "ask" };
  if (opts.hasWork && !STANDING.test(t) && POINTS_AT_IT.test(t) && !/^(?:why|what|who|when|how|should|is|are|do|does)\b/i.test(t)) return { to: "ask" };
  return { to: "manager" };
}

/** The Monday asked for, from the customer's own calendar day (YYYY-MM-DD). Null lets the Planner use its own rule. */
export function mondayFor(week: "this" | "next" | null, today: string): string | null {
  if (!week || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const d = new Date(`${today}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  const wd = d.getUTCDay(), back = (wd + 6) % 7;
  // From Thursday most of this week is gone: the Planner plans the next one, and the card names the dates.
  if (week === "this" && (wd === 0 || wd >= 4)) return null;
  return new Date(d.getTime() + ((week === "next" ? 7 : 0) - back) * 86_400_000).toISOString().slice(0, 10);
}
