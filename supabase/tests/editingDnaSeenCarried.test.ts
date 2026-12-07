// Phase 3, workstream D, item D2, end to end on the real migrations (PGlite): a captions answer made on My Editing
// Style, from what a look at the brand's own videos saw, changes nothing on a cut before the editing style is
// confirmed, and once it is, sets the three caption settings its words name (the box, the slot, the key words)
// through the real staging, store, retrieval and rules a cut uses. No model is called. Every video, observation and
// preference is synthetic ("TEST").

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { KEY_WORDS_STATED, personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { holdBackFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { decidePattern } from "@/lib/editingDna/decisions";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { preferenceViewFor } from "@/lib/editingDna/preferenceViewLoad";
import { profileView } from "@/lib/editingDna/profileView";
import { SAYS } from "@/lib/editingDna/supportLevel";
import { brandSeenFindings } from "@/lib/editingDna/seenFindingsLoad";
import { clearConfirmation, confirmProfile, ensureProfile, getProfile, listKept, listSetAside, listVideos, saveVideo } from "@/lib/editingDna/store";
import { fileKey } from "@/lib/videoObservations/keys";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";
import { typographyFrom } from "@/lib/videoObservations/typography";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-06T12:00:00.000Z");
const NOW = new Date("2026-12-06T13:00:00.000Z");
const O = U.B;
const WS = "dddddddd-2222-4000-8000-0000000000d2";
const b = (): BrandCtx => ({ client: svc, ownerId: O, workspace: { id: WS }, viewerId: O });
const made = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => { if (!r.ok) throw new Error(r.error); return r.data; };
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const fp = (n: number) => (0xd0 + n).toString(16).padStart(2, "0").repeat(32);
/** Captions seen in a box, at the top, with no key words picked out; bold white upper case besides. */
const caption = {
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "top", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "box", backgroundColor: "cannot_tell",
  highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high",
};

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
function edl(): Edl {
  const { edl: e } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  e.captions = { source: "transcript" };
  e.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  e.emphasis = ["morning"];
  return e;
}
/** The knowledge a new cut is given under whichever style system governs it, and the rules applied (no typed words: key words enforced). */
async function cut(prompt: string | null = null) {
  const personal = await personalStyleFor(svc, { ownerId: O, wsId: WS });
  const k = await knowledgeForCut(
    { client: svc, ownerId: O, wsId: WS, brief: { prompt, expanded: null, chosen: prompt ? null : "TEST chosen settings", guide: null }, industry: null, brandDetail: null, holdBack: holdBackFor(personal) },
    { ...storeDeps({ client: svc, ownerId: O, workspace: { id: WS } }, svc, { patternScope: null }), sequential: true },
    { svc, timeoutMs: 60_000 },
  );
  return { governs: personal.governs, k, done: k ? personalizeEdl(edl(), k.pkg, { keyWords: k.keyWords }) : null };
}
let answerId = "";

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${O}', 'TEST account')`);
  await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST seen carried', false)`, [WS, O]);
  for (const n of [1, 2, 3, 4, 5]) {
    const secs = 20;
    made(await saveVideo(b(), {
      origin: "connected", platform: "instagram", sourceRef: `TEST-d2-${n}`, fingerprint: fp(n), label: `TEST d2 ${n}`, isSynthetic: true,
      availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
      measurements: measurementsFrom({ durationSec: secs, cutTimes: [2, 4, 6, 8, 10, 12, 14, 16, 18], pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 }).measurements,
      publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z`,
    } as never));
    const key = fileKey(O, fp(n))!;
    const c = await claimObservation(svc, key, "typography", 1, T0);
    if (!c.claimed) throw new Error("not claimed");
    const done = await finishObservation(svc, key, "typography", 1, c, { observations: typographyFrom({ hasText: true, elements: [caption] }, FRAMES), frames: FRAMES, model: "TEST-model", costMicros: 1 }, T0);
    if (!done.ok) throw new Error(done.error);
  }
  await ensureProfile(b());
}, 240_000);
beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("a captions answer from what was seen, through staging", () => {
  it("the finding names the three choices, is told it is partly supported, and the answer is saved as a stated preference", async () => {
    const f = made(await brandSeenFindings(b(), svc)).findings.find((x) => x.path === "captions.seen")!;
    expect(f.value).toMatchObject({ captions: { seen: { position: "top", background: "box", highlight: "none", weight: "bold" } } });
    const answer = made(await decidePattern(b(), "captions.seen", "confirm", NOW, svc));
    answerId = answer.id;
    expect([answer.kind, answer.confidence, answer.status]).toEqual(["explicit", "confirmed", "active"]);
    const v = profileView(made(await getProfile(b())), made(await listVideos(b())), made(await listPreferences(b())), made(await listSetAside(b())), made(await listKept(b())), made(await brandSeenFindings(b(), svc)));
    const row = v.preferences.find((p) => p.id === answerId)!;
    expect([row.level?.level, row.stage]).toEqual(["partly", "held"]);
    expect(v.seen!.findings.find((x) => x.path === "captions.seen")!.level.level).toBe("partly");
  });

  it("the view a decision's route answers with (preferenceViewFor) is the profile's own: partly; saved once the brand's saved settings speak of captions; no level at all where they cannot be read", async () => {
    const answer = made(await listPreferences(b())).find((p) => p.id === answerId)!;
    const inProfile = () => profileViewOf().then((v) => v.preferences.find((p) => p.id === answerId)!.level);
    const profileViewOf = async () => profileView(made(await getProfile(b())), made(await listVideos(b())), made(await listPreferences(b())), made(await listSetAside(b())), made(await listKept(b())), null, false);
    expect((await preferenceViewFor(b(), answer)).level).toEqual(await inProfile());
    expect((await preferenceViewFor(b(), answer)).level?.level).toBe("partly");
    await db.query(`update public.workspaces set brand_detail = $1::jsonb where id = $2`, [JSON.stringify({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { size: "l" } }, width: 1080, height: 1920 } } }), WS]);
    expect((await preferenceViewFor(b(), answer)).level).toMatchObject({ level: "saved", says: SAYS.savedByStyle });
    await db.query(`update public.workspaces set brand_detail = null where id = $1`, [WS]);
    // The saved settings cannot be read: nothing is said about what the editor does with it.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = { ...b(), client: { from: (t: string) => (t === "workspaces" ? { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "TEST refused" } }) }) }) }) } : svc.from(t)) } } as BrandCtx;
    const unknown = await preferenceViewFor(failing, answer);
    expect([unknown.level, unknown.levels, unknown.support, unknown.id]).toEqual([null, [], [], answerId]);
    spy.mockRestore();
    // Any other preference needs none of that and reads nothing.
    const plain = { ...answer, id: "44444444-4444-4444-8444-444444444444", value: { captions: { placement: { slot: "top" } } } } as typeof answer;
    const none = { ...b(), client: { from: () => { throw new Error("TEST nothing may be read"); } } } as unknown as BrandCtx;
    expect((await preferenceViewFor(none, plain)).level?.level).toBe("partly");
  });

  it("before the editing style is confirmed: nothing of it reaches a cut", async () => {
    const c = await cut();
    expect(c.governs).toBe("legacy");
    expect(c.k!.pkg.decisions.filter((d) => d.winner.provenance.entryId === answerId)).toEqual([]);
    expect(c.k!.pkg.decisions.filter((d) => d.path.startsWith("captions."))).toEqual([]);
    expect(c.done!.edl.style!.captions).toMatchObject({ box: false, position: "lower" });
    expect(c.done!.edl.emphasis).toEqual(["morning"]);
    expect(c.k!.pkg.filtered.counts.filter((x) => x.inventory === "D65")).toEqual([]);
  });

  it("once it is confirmed: the box on, the captions at the top, the key words removed, each from the answer; nothing else of the look", async () => {
    made(await confirmProfile(b(), NOW));
    const c = await cut();
    expect(c.governs).toBe("dna");
    expect(c.k!.pkg.decisions.filter((d) => d.winner.provenance.entryId === answerId).map((d) => [d.path, d.winner.rank, d.winner.value])).toEqual([
      ["captions.placement", "confirmed_preference", { slot: "top" }],
      ["captions.highlight", "confirmed_preference", { mode: "none" }],
      ["captions.background", "confirmed_preference", { kind: "box" }],
    ].sort((x, y) => c.k!.pkg.decisions.findIndex((d) => d.path === x[0]) - c.k!.pkg.decisions.findIndex((d) => d.path === y[0])));
    expect(c.done!.edl.style!.captions).toMatchObject({ box: true, position: "top" });
    expect(c.done!.edl.emphasis).toBeUndefined();
    expect(c.done!.changes.filter((x) => x.provenance.entryId === answerId).map((x) => x.path).sort()).toEqual(["captions.background", "captions.highlight", "captions.placement"]);
    expect(c.k!.block).not.toMatch(/captions\.seen \{|"bold"|letterCase|one_word/);
    expect(c.k!.pkg.filtered.counts.filter((x) => x.inventory === "D65").map((x) => x.count)).toEqual([3]);
    // With the person's own words for the video, the "no key words" is stated to the model instead.
    const typed = await cut("TEST my words");
    expect(typed.done!.edl.emphasis).toEqual(["morning"]);
    expect(typed.done!.skipped.filter((s) => s.path === "captions.highlight").map((s) => s.reason)).toEqual([KEY_WORDS_STATED]);
  });

  it("a real cut's own loaders, handed nothing by the cut's read: the stored settings are read once more, and saved captions found then stop the carry", async () => {
    const personal = await personalStyleFor(svc, { ownerId: O, wsId: WS });
    const args = { client: svc, ownerId: O, wsId: WS, brief: { prompt: null, expanded: null, chosen: "TEST chosen settings", guide: null }, industry: null, brandDetail: null, holdBack: holdBackFor(personal) };
    const d65 = (k: Awaited<ReturnType<typeof knowledgeForCut>>) => k!.pkg.filtered.counts.filter((x) => x.inventory === "D65").map((x) => [x.what, x.count]);
    // Nothing is saved, and the second read says so: carried.
    expect(d65(await knowledgeForCut(args, undefined, { svc, timeoutMs: 60_000 }))).toEqual([["parts of a stated, confirmed answer about the captions that name an editor's choice, carried over into the editor's own settings", 3]]);
    // The brand has saved caption settings that the cut's own read missed (it answers "nothing" for a failed read too).
    await db.query(`update public.workspaces set brand_detail = $1::jsonb where id = $2`, [JSON.stringify({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { box: false, position: "lower", size: "m", preset: "classic" } }, width: 1080, height: 1920 } } }), WS]);
    const missed = await knowledgeForCut(args, undefined, { svc, timeoutMs: 60_000 });
    expect(d65(missed)).toEqual([["parts of a stated, confirmed answer about the captions that name an editor's choice, not carried over", 3]]);
    expect(missed!.pkg.decisions.filter((d) => d.winner.provenance.entryId === answerId)).toEqual([]);
    const done = personalizeEdl(edl(), missed!.pkg, { keyWords: missed!.keyWords });
    expect(done.edl.style!.captions).toMatchObject({ box: false, position: "lower" });
    expect(done.edl.emphasis).toEqual(["morning"]);
    await db.query(`update public.workspaces set brand_detail = null where id = $1`, [WS]);
  });

  it("the confirmation taken back: nothing of it reaches a cut again", async () => {
    await clearConfirmation(b());
    const c = await cut();
    expect(c.governs).toBe("legacy");
    expect(c.k!.pkg.decisions.filter((d) => d.winner.provenance.entryId === answerId)).toEqual([]);
    expect(c.done!.edl.style!.captions).toMatchObject({ box: false, position: "lower" });
  });
});
