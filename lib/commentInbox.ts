// What the Comments inbox (components/CommentsInbox.tsx) says about each comment and in its header, kept here so
// it can be tested. A comment stored while drafting was paused (DRAFT_PENDING, lib/backgroundAi) has no reply
// yet: it is never labelled as SOCIA's suggestion or counted as waiting for approval. Client-safe.
import { DRAFT_PENDING, SUGGEST_SKIP } from "./commentDraftFlags";

type Row = { error: string | null; draft: string | null };

/** Whether SOCIA has written (or tried to write) a reply for this comment. */
export const hasDraft = (d: Row): boolean => d.error !== DRAFT_PENDING;

/** The open comments split: replies waiting for approval, and comments with no drafted reply yet. */
export function inboxCounts(open: Row[]): { awaiting: number; noDraft: number } {
  const noDraft = open.filter((d) => !hasDraft(d)).length;
  return { awaiting: open.length - noDraft, noDraft };
}

const comments = (n: number) => `${n} comment${n === 1 ? "" : "s"}`;

/** The header's line for comments with no drafted reply yet; null when there are none. */
export const noDraftLine = (n: number): string | null => (n > 0 ? `${comments(n)} without a drafted reply yet` : null);

/** What a check for new comments adds when some still have no draft after it; null otherwise. */
export const stillPendingLine = (pending: number | null | undefined): string | null =>
  pending && pending > 0 ? `${comments(pending)} still ${pending === 1 ? "has" : "have"} no draft` : null;

/** The label over the reply box. */
export const replyLabel = (d: Row): string => (hasDraft(d) ? "SOCIA's suggested reply" : "No reply drafted yet");

/** The reply box's placeholder: it promises only what this row's own buttons do. */
export function replyPlaceholder(d: Row): string {
  if (d.error === SUGGEST_SKIP) return "Write a reply only if you want to answer this one.";
  if (!hasDraft(d)) return "Write a reply, or use Another to have SOCIA draft one for this comment.";
  if (d.draft == null) return "SOCIA couldn't draft a reply for this one. Write yours here.";
  return "";
}
