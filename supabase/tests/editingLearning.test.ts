// Learning from a brand's own edits and results (lib/editingLearning), on the real migrations (PGlite) with
// supabase/editing-learning.sql run twice. Feedback rows as lib/editingDna/feedbackStore.ts writes them, cuts as the
// studio stores them, preferences through the real decisions. Everything is synthetic ("TEST").
//   O   an owner with brands W1 and W2 (the same owner: a brand is its workspace, never the owner alone)
//   A   another owner, with brand WA
// What is held: every read is for one brand only; a proposal is never applied, and becomes a preference only when
// confirmed, staged like every other answer and refused where it collides with a preference of the customer's own
// (named); a dismissed proposal is not offered again; "remember this" saves for the brand or for one project, from
// the cut as stored, at its true level; results show only where the rule holds, and "no record" is counted.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { decisionRecordFrom } from "@/lib/creativeDecision/record";
import { resolveConflicts } from "@/lib/editingKnowledge/conflicts";
import type { PersonalizeChange } from "@/lib/editingKnowledge/personalize";
import { createPreference, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import type { EditingContextPackage, Provenance } from "@/lib/editingKnowledge/types";
import { ALREADY_YOURS, DECISION_SOURCE } from "@/lib/editingDna/answers";
import { HELD_UNTIL_CONFIRMED } from "@/lib/editingDna/cutAuthority";
import type { FeedbackKind } from "@/lib/editingDna/feedback";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { confirmProposal, currentProposals, dismissProposal, loadLearned, storedCuts } from "@/lib/editingLearning/load";
import { proposalKey } from "@/lib/editingLearning/fromEdits";
import { rememberEdit } from "@/lib/editingLearning/remember";
import { LEARNED_WORDS, REMEMBER_NOTES } from "@/lib/editingLearning/words";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const id = (a: string, n: number) => `${a}-7777-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER: Record<string, string> = { [W.W1]: U.O, [W.W2]: U.O, [W.WA]: U.A };
const PROJ: Record<string, string> = { [W.W1]: id("aaaaaaaa", 1), [W.W2]: id("aaaaaaaa", 2), [W.WA]: id("aaaaaaaa", 3) };
const OTHER_PROJ = id("aaaaaaaa", 4);
/** Five cuts SOCIA made in each brand. */
const CUT = (ws: string, n: number) => id(ws === W.W1 ? "bbbbbbbb" : ws === W.W2 ? "cccccccc" : "dddddddd", n);
const ctx = (ws: string, viewer: string = OWNER[ws]): BrandCtx => ({ client: svc, ownerId: OWNER[ws], workspace: { id: ws }, viewerId: viewer });
const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString();

/** A cut with a style of its own; its captions at `position`. */
function edl(position = "lower"): Edl {
  const style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  style.captions.position = position;
  return { segments: [{ clipId: "c1", in: 0, out: 3 }, { clipId: "c1", in: 4, out: 6, transition: "fade" }], text: [], enhance: [], cta: null, music: null, caption: "TEST", notes: [], captions: { source: "transcript" }, style } as unknown as Edl;
}
/** One hand change on one cut, as the recorder writes it. */
async function changed(ws: string, build: string, kind: FeedbackKind, from: unknown, to: unknown, minute: number) {
  await db.query(`insert into public.editing_dna_feedback (workspace_id, user_id, build_id, cut_round, cut_by, kind, path, from_value, from_at, to_value, to_at)
    values ($1, $2, $3, 0, 'socia', $4, $5, $6::jsonb, $7, $8::jsonb, $7)`, [ws, OWNER[ws], build, kind, kind === "caption_position" ? "captions.placement" : kind === "font" ? "typography.font" : null, JSON.stringify({ v: from }), at(minute), JSON.stringify({ v: to })]);
}
const prefs = async (b: BrandCtx) => { const r = await listPreferences(b, { includeInactive: true }); if (!r.ok) throw new Error(r.error); return r.data; };

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  // Not in the shared list: this workstream's own file, run twice to show it is safe to re-run.
  const sql = readFileSync(join(process.cwd(), "supabase", "editing-learning.sql"), "utf8");
  await db.exec(sql);
  await db.exec(sql);
  svc = pgClient(db, { role: "service_role" });
  for (const ws of [W.W1, W.W2, W.WA]) {
    await db.query(`insert into public.studio_projects (id, user_id, workspace_id, created_by, title, status, yield) values ($1, $2, $3, $2, 'TEST project', 'ready', '{}'::jsonb)`, [PROJ[ws], OWNER[ws], ws]);
    for (let n = 1; n <= 5; n++) await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, $5, $6::jsonb, '[]'::jsonb)`, [CUT(ws, n), PROJ[ws], OWNER[ws], ws, n, JSON.stringify(edl(n <= 3 ? "top" : "lower"))]);
  }
  await db.query(`insert into public.studio_projects (id, user_id, workspace_id, created_by, title, status, yield) values ($1, $2, $3, $2, 'TEST other project', 'ready', '{}'::jsonb)`, [OTHER_PROJ, U.O, W.W1]);
  await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, 0, $5::jsonb, '[]'::jsonb)`, [CUT(W.W1, 9), OTHER_PROJ, U.O, W.W1, JSON.stringify(edl("top"))]);
  // W1: the captions moved to the top by hand on 3 of 5 cuts, the font on the other 2.
  for (let n = 1; n <= 3; n++) await changed(W.W1, CUT(W.W1, n), "caption_position", "lower", "top", n);
  for (let n = 4; n <= 5; n++) await changed(W.W1, CUT(W.W1, n), "font", "montserrat", "anton", n);
  // W2, the same owner's other brand: the captions moved to the middle on 2 cuts only.
  for (let n = 1; n <= 2; n++) await changed(W.W2, CUT(W.W2, n), "caption_position", "lower", "middle", n);
  // WA: another owner's brand, the font changed to Anton on 3 cuts.
  for (let n = 1; n <= 3; n++) await changed(W.WA, CUT(W.WA, n), "font", "montserrat", "anton", n);
}, 180_000);

describe("every read is for one brand", () => {
  it("a brand's proposals come from its own rows only, never its owner's other brand or another owner's", async () => {
    const w1 = await currentProposals(ctx(W.W1));
    expect(w1.ok && w1.data.map((x) => [x.proposal.kind, x.proposal.toWords, x.proposal.cuts, x.proposal.of])).toEqual([["caption_position", "the top", 3, 5]]);
    // W2's two changes to the middle are not added to W1's, and W1's three do not reach W2.
    const w2 = await currentProposals(ctx(W.W2));
    expect(w2.ok && w2.data).toEqual([]);
    const wa = await currentProposals(ctx(W.WA));
    expect(wa.ok && wa.data.map((x) => x.proposal.kind)).toEqual(["font"]);
  });

  it("the stored cuts are read for the brand only: another brand's cut ids read nothing", async () => {
    expect((await storedCuts(ctx(W.W1), [CUT(W.W2, 1), CUT(W.WA, 1)])).size).toBe(0);
    expect((await storedCuts(ctx(W.W1), [CUT(W.W1, 1)])).size).toBe(1);
  });

  it("the dismissals table is the server's only: no browser session reads or writes it", async () => {
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }]) {
      expect((await refused(db, who, `select * from public.editing_learning_dismissed`)).refused).toBe(true);
      expect((await refused(db, who, `insert into public.editing_learning_dismissed (workspace_id, user_id, kind, value_key) values ($1, $2, 'font', '"anton"')`, [W.W1, U.O])).refused).toBe(true);
    }
    // And a row names a brand and its owner: W1 under A is refused.
    await expect(db.query(`insert into public.editing_learning_dismissed (workspace_id, user_id, kind, value_key) values ($1, $2, 'font', '"anton"')`, [W.W1, U.A])).rejects.toThrow(/names a brand and the owner/);
  });
});

describe("a proposal is shown, never applied, and saved only when the customer confirms it", () => {
  it("the view carries the counts and sample, and nothing is written by reading it", async () => {
    const before = await prefs(ctx(W.W1));
    const v = await loadLearned(ctx(W.W1), { posts: async () => [] });
    expect(v.ok && v.data?.proposals.map((p) => [p.says, p.from, p.own])).toEqual([[
      "You changed where the captions sit to the top in 3 of the last 5 cuts you changed by hand.", "SOCIA had set it to lower down on 3 cuts.", null,
    ]]);
    expect(v.ok && v.data?.results).toBeNull();
    expect(await prefs(ctx(W.W1))).toEqual(before);
    // A brand with nothing to show has no section at all.
    const none = await loadLearned(ctx(W.W2), { posts: async () => [] });
    expect(none.ok && none.data).toBeNull();
  });

  it("refused where it would contradict a preference the customer wrote, naming it; offered once that is gone", async () => {
    const mine = await createPreference(ctx(W.W1), { category: "captions", name: "TEST captions at the bottom", value: { captions: { placement: { slot: "bottom" } } }, kind: "explicit", confidence: "confirmed", source: "TEST typed by hand" });
    if (!mine.ok) throw new Error(mine.error);
    const v = await loadLearned(ctx(W.W1), { posts: async () => [] });
    expect(v.ok && v.data?.proposals[0].own).toEqual({ name: "TEST captions at the bottom" });
    const key = proposalKey("caption_position", "top");
    const r = await confirmProposal(ctx(W.W1), key);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toBe(`${ALREADY_YOURS} ("TEST captions at the bottom"). Change or remove that one first.`);
    await db.query(`update public.editing_preferences set status = 'removed' where id = $1`, [mine.data.id]);
  });

  it("confirmed: saved as the customer's own, from the rows as they stand, staged until the profile is confirmed; then not offered again", async () => {
    const r = await confirmProposal(ctx(W.W1), proposalKey("caption_position", "top"), new Date("2026-12-07T10:00:00.000Z"));
    if (!r.ok) throw new Error(r.error);
    expect(r.data).toMatchObject({ kind: "explicit", confidence: "confirmed", category: "captions", value: { captions: { placement: { slot: "top" } } }, source: DECISION_SOURCE.added, name: "Where the captions sit: the top (3 of the last 5 cuts you changed by hand)", projectId: null });
    // Made on My editing style: no cut reads it until the customer confirms the profile.
    expect(HELD_UNTIL_CONFIRMED.sources).toContain(r.data.source);
    const after = await currentProposals(ctx(W.W1));
    expect(after.ok && after.data).toEqual([]);
    // A key that is not offered now saves nothing.
    const again = await confirmProposal(ctx(W.W1), proposalKey("caption_position", "middle"));
    expect(!again.ok && again.error).toBe(LEARNED_WORDS.gone);
  });

  it("dismissed: kept by its thing and value for the brand only, and never offered again for it", async () => {
    const key = proposalKey("font", "anton");
    expect((await currentProposals(ctx(W.WA))).ok).toBe(true);
    const r = await dismissProposal(ctx(W.WA), key);
    expect(r.ok).toBe(true);
    const kept = (await db.query<{ kind: string; value_key: string; dismissed_by: string }>(`select kind, value_key, dismissed_by from public.editing_learning_dismissed where workspace_id = $1`, [W.WA])).rows;
    expect(kept).toEqual([{ kind: "font", value_key: '"anton"', dismissed_by: U.A }]);
    const after = await currentProposals(ctx(W.WA));
    expect(after.ok && after.data).toEqual([]);
    // Once dismissed it is not offered, so dismissing it again is refused and still one row is kept.
    expect((await dismissProposal(ctx(W.WA), key)).ok).toBe(false);
    expect((await db.query(`select 1 from public.editing_learning_dismissed`)).rows).toHaveLength(1);
    expect(await prefs(ctx(W.WA))).toEqual([]);
  });
});

describe("remember this", () => {
  it("for the brand: the value is read from the cut as stored, saved as the customer's own, staged, and said at its level", async () => {
    // Another brand's cut cannot be named.
    const other = await rememberEdit(ctx(W.W2), { kind: "caption_position", buildId: CUT(W.W1, 1), scope: "brand", value: "top" });
    expect(!other.ok && [other.code, other.error]).toEqual(["not_found", REMEMBER_NOTES.noCut]);
    const r = await rememberEdit(ctx(W.W2), { kind: "font", buildId: CUT(W.W2, 1), scope: "brand", value: "montserrat" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.preference).toMatchObject({ kind: "explicit", category: "typography", source: DECISION_SOURCE.added, name: "Font: Montserrat (CapCut Classic)", value: { typography: { font: { category: "sans", match: "exact", supportedFontId: "montserrat" } } } });
    expect(r.data.level.level).toBe("applied");
    expect(r.data.said).toBe("Saved as your style. It is in your preferences now. Once you confirm your editing style, a rule sets it in SOCIA's editor as far as the editor's own choices allow.");
    // The same again repeats their own: refused, naming it.
    const twice = await rememberEdit(ctx(W.W2), { kind: "font", buildId: CUT(W.W2, 2), scope: "brand", value: "montserrat" });
    expect(!twice.ok && twice.error).toBe(`${ALREADY_YOURS} ("Font: Montserrat (CapCut Classic)"). Change or remove that one first.`);
  });

  it("for this project only: an instruction for the cut's own project, refused where one of theirs for the project says the same thing", async () => {
    const r = await rememberEdit(ctx(W.W2), { kind: "caption_position", buildId: CUT(W.W2, 1), scope: "project", value: "top" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.preference).toMatchObject({ kind: "temporary", projectId: PROJ[W.W2], value: { captions: { placement: { slot: "top" } } }, source: DECISION_SOURCE.added, name: "Where the captions sit: the top" });
    expect(r.data.said).toMatch(/^Saved for this project only\. It is in your preferences now\. .* It is used for this project's videos only\.$/);
    const again = await rememberEdit(ctx(W.W2), { kind: "caption_position", buildId: CUT(W.W2, 2), scope: "project", value: "top" });
    expect(!again.ok && again.error).toBe(REMEMBER_NOTES.projectHas("Where the captions sit: the top"));
    // The brand-wide font preference above is not in the way of a project's own instruction.
    const font = await rememberEdit(ctx(W.W2), { kind: "font", buildId: CUT(W.W2, 3), scope: "project", value: "montserrat" });
    expect(font.ok).toBe(true);
  });

  it("only what the style schema has a place for, and only values it can keep; nothing is saved otherwise", async () => {
    const before = await prefs(ctx(W.W1));
    const shown = await rememberEdit(ctx(W.W1), { kind: "captions_shown", buildId: CUT(W.W1, 1), scope: "brand", value: true });
    expect(!shown.ok && shown.error).toBe(REMEMBER_NOTES.noPlace("whether captions are shown"));
    const lower = await rememberEdit(ctx(W.W1), { kind: "caption_position", buildId: CUT(W.W1, 4), scope: "brand", value: "lower" });
    expect(!lower.ok && lower.error).toBe(REMEMBER_NOTES.cannotKeep("where the captions sit", "lower down"));
    const size = await rememberEdit(ctx(W.W1), { kind: "caption_size", buildId: CUT(W.W1, 4), scope: "brand", value: "m" });
    expect(!size.ok && size.error).toBe(REMEMBER_NOTES.cannotKeep("the caption size", "medium"));
    // The cut was saved again after the person was asked: the stored value is not the one shown, and nothing is saved.
    const moved = await rememberEdit(ctx(W.W1), { kind: "caption_position", buildId: CUT(W.W1, 1), scope: "brand", value: "middle" });
    expect(!moved.ok && moved.error).toBe(REMEMBER_NOTES.changed("where the captions sit"));
    expect(await prefs(ctx(W.W1))).toEqual(before);
  });

  it("a field no rule sets from a preference is saved at its true level and says so, never as applied", async () => {
    const r = await rememberEdit(ctx(W.W1), { kind: "brand_colour", buildId: CUT(W.W1, 9), scope: "brand", value: "#ffffff" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.level.level).not.toBe("applied");
    expect(r.data.said).not.toMatch(/a rule sets it/);
  });
});

describe("results by decision", () => {
  const prov: Provenance = { library: "preferences", entryId: "p-TEST", source: "TEST", evidence: "confirmed_preference", confidence: "confirmed" };
  const record = (slot: string) => {
    const r = resolveConflicts([{ rank: "confirmed_preference", provenance: prov, style: { captions: { placement: { slot: slot as "top" } } }, label: "TEST", order: 0 }]);
    const changes: PersonalizeChange[] = r.decisions.map((d) => ({ path: d.path, field: "style.captions.position", from: "lower", to: slot, capability: "caption_placement", rank: "confirmed_preference", provenance: prov, what: "TEST" }));
    return decisionRecordFrom({ pkg: { decisions: r.decisions, constraints: [], parts: {}, budget: { omitted: [] } } as unknown as EditingContextPackage, personalized: { changes, skipped: [] } });
  };
  const result = (m: number) => ({ short: "TEST", text: "TEST", multiplier: m, early: false, measured: true, platform: "Instagram" });

  it("shown only where the rule holds, with no record counted; never where every cut has no record", async () => {
    const posts = [
      { buildId: "x1", postId: "p1", result: result(2), decision: record("top") }, { buildId: "x2", postId: "p2", result: result(1.7), decision: record("top") },
      { buildId: "x3", postId: "p3", result: result(0.7), decision: record("middle") }, { buildId: "x4", postId: "p4", result: result(0.8), decision: record("middle") },
      { buildId: "x5", postId: "p5", result: result(3), decision: null },
    ];
    const v = await loadLearned(ctx(W.W2), { posts: async () => posts });
    if (!v.ok || !v.data?.results) throw new Error("no results");
    expect(v.data.results.counts).toEqual({ published: 5, settled: 5, withRecord: 4, noRecord: 1 });
    const top = v.data.results.lines.find((l) => l.what.endsWith("top"))!;
    expect(top).toMatchObject({ direction: "These posts did better than usual.", posts: 2, sampleSize: 4 });
    expect(v.data.results.notes).toContain("1 settled post came from a cut with no record of how it was decided, so it is not counted.");
    // Every cut without a record (today's state): nothing about results, and with no proposals no section.
    const none = await loadLearned(ctx(W.W2), { posts: async () => posts.map((p) => ({ ...p, decision: null })) });
    expect(none.ok && none.data).toBeNull();
    // Posts that cannot be read hide the results, and say nothing about them.
    const failing = await loadLearned(ctx(W.W1), { posts: async () => { throw new Error("TEST unreadable"); } });
    expect(failing.ok ? (failing.data?.results ?? null) : "not ok").toBeNull();
  });
});
