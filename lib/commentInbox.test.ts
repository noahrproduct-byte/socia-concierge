// Every reader of comment_drafts tells "has a drafted reply" from "no draft yet" (a comment stored while
// drafting was paused, DRAFT_PENDING): nothing calls an empty box SOCIA's suggestion or counts it as drafted.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fakeDb, filterOf, type Q } from "./backgroundAi/fakeDb.test-util";
import { DRAFT_PENDING, SUGGEST_SKIP } from "./commentDraftFlags";
import { hasDraft, inboxCounts, noDraftLine, replyLabel, replyPlaceholder, stillPendingLine } from "./commentInbox";
import { loadWaitingComments } from "./dailyRecsLoad";

const drafted = { error: null, draft: "Thank you!" };
const pending = { error: DRAFT_PENDING, draft: null };
const skip = { error: SUGGEST_SKIP, draft: null };
const failed = { error: null, draft: null };

describe("the Comments inbox", () => {
  it("counts only comments with a reply as waiting for approval, and says how many have none yet", () => {
    expect(inboxCounts([drafted, pending, skip, pending])).toEqual({ awaiting: 2, noDraft: 2 });
    expect(noDraftLine(2)).toBe("2 comments without a drafted reply yet");
    expect(noDraftLine(1)).toBe("1 comment without a drafted reply yet");
    expect(noDraftLine(0)).toBeNull();
  });

  it("never labels an empty box as SOCIA's suggestion, and points at the row's own button", () => {
    expect(hasDraft(pending)).toBe(false);
    expect(replyLabel(drafted)).toBe("SOCIA's suggested reply");
    expect(replyLabel(pending)).toBe("No reply drafted yet");
    expect(replyPlaceholder(pending)).toBe("Write a reply, or use Another to have SOCIA draft one for this comment.");
    expect(replyPlaceholder(skip)).toBe("Write a reply only if you want to answer this one.");
    expect(replyPlaceholder(failed)).toBe("SOCIA couldn't draft a reply for this one. Write yours here.");
    expect(replyPlaceholder(drafted)).toBe("");
  });

  it("says after a check how many comments still have no draft", () => {
    expect(stillPendingLine(3)).toBe("3 comments still have no draft");
    expect(stillPendingLine(1)).toBe("1 comment still has no draft");
    expect(stillPendingLine(0)).toBeNull();
    expect(stillPendingLine(null)).toBeNull();
  });

  it("uses these words in the inbox, with no fixed 'suggested reply' label left", () => {
    const src = readFileSync(join(process.cwd(), "components/CommentsInbox.tsx"), "utf8");
    expect(src).toMatch(/\{replyLabel\(d\)\}/);
    expect(src).toMatch(/placeholder=\{replyPlaceholder\(d\)\}/);
    expect(src).toMatch(/counts\.awaiting/);
    expect(src).not.toMatch(/SOCIA&apos;s suggested reply/);
  });
});

describe("the Today card", () => {
  it("counts only comments with a drafted reply, so 'SOCIA drafted the replies' stays true", async () => {
    const rows = [
      { draft: "Thanks!", status: "drafted", created_at: "2026-12-05T10:00:00Z", comment_created_at: "2026-12-05T09:00:00Z" },
      { draft: null, status: "drafted", error: DRAFT_PENDING, created_at: "2026-12-01T10:00:00Z", comment_created_at: "2026-12-01T09:00:00Z" },
    ];
    const db = fakeDb((q: Q) => {
      const withText = q.filters.some(([f, col, v]) => f === "not" && col === "draft" && v === "is");
      const match = rows.filter((r) => r.status === filterOf(q, "status") && (!withText || r.draft != null));
      return { data: match.slice(0, 1), count: match.length, error: null };
    });
    const facts = await loadWaitingComments(db, "u1", "w1");
    expect(facts).toEqual({ waiting: 1, oldestAt: "2026-12-05T09:00:00Z" });
  });

  it("still words the card as drafted replies waiting for approval", () => {
    const src = readFileSync(join(process.cwd(), "lib/dailyRecs.ts"), "utf8");
    expect(src).toMatch(/SOCIA drafted \$\{n === 1 \? "a reply" : "the replies"\}/);
  });
});

describe("the people list", () => {
  it("takes commenters' names only, which every stored comment has, drafted or not", () => {
    const src = readFileSync(join(process.cwd(), "lib/publishing/peopleServer.ts"), "utf8");
    expect(src).toMatch(/from\("comment_drafts"\)\.select\("author"\)/);
    expect(src).not.toMatch(/comment_drafts"\)\.select\("[^"]*draft/);
  });
});
