// Shared by the server (lib/commentDrafts.ts) and the Comments inbox. Client-safe.

/** comment_drafts.error when SOCIA suggests not replying at all (spam, bots,
 *  unrelated promotion): no reply text is stored, so nothing can be sent by
 *  accident; the person can still write one. */
export const SUGGEST_SKIP = "suggest_skip";

/** comment_drafts.error for a comment SOCIA read and stored without drafting a reply yet (the brand's scheduled
 *  drafting was paused, lib/backgroundAi). The next "Check for new comments" drafts it. */
export const DRAFT_PENDING = "draft_pending";
