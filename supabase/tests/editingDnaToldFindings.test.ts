// Answering what was HEARD in a brand's own videos and how they are told (heard step 2b, the screen half:
// lib/editingDna/seenFindingsLoad.ts with lib/editingDna/decisions.ts) on the real migrations (PGlite), through the
// real preference store. Every transcript, reading, look and preference is made up ("TEST"): no recogniser and no
// model was called.
//   O    an owner with a brand (W1), five videos with a transcript, a reading, text on screen and a composition
//   A    another customer (WA) with the same five files, whose records of them all say something else

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { TOLD_LEAVES } from "@/lib/editingKnowledge/style";
import { listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { DECISION_NOTES, DECISION_SOURCE, HEARD_EVIDENCE_SOURCE, addPreference, decidePattern } from "@/lib/editingDna/decisions";
import { profileView } from "@/lib/editingDna/profileView";
import { brandSeenFindings, seenFor } from "@/lib/editingDna/seenFindingsLoad";
import { getProfile, listKept, listSetAside, listVideos, saveVideo } from "@/lib/editingDna/store";
import { TOLD_NAMES } from "@/lib/editingDna/toldPatterns";
import { fileKey, type ObservationKind } from "@/lib/videoObservations/keys";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";
import { storyFrom, type StoryAnswer } from "@/lib/videoObservations/story";
import { TRANSCRIPT_VERSION, type HeardWord, type Transcript } from "@/lib/videoObservations/transcript";
import { typographyFrom } from "@/lib/videoObservations/typography";
import { compositionFrom } from "@/lib/videoObservations/visual";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-07T08:00:00.000Z");
const NOW = new Date("2026-12-07T09:00:00.000Z");
const FRAMES = [{ atSec: 0.2 }, { atSec: 6 }, { atSec: 12 }, { atSec: 22 }];
const fp = (n: number) => (0x40 + n).toString(16).padStart(2, "0").repeat(32);
const FOUR = Object.keys(TOLD_LEAVES);

const words = (start: number): HeardWord[] => Array.from({ length: 8 }, (_, k) => [0, 0.35, 0.7].map((d, j) => {
  const s = Math.round((start + k * 3 + d) * 1000) / 1000;
  return { t: j === 2 ? `TESTword${k}.` : `TESTword${k}`, s, e: Math.round((s + 0.3) * 1000) / 1000, c: 0.9 };
})).flat();
const transcript = (start: number): Transcript => ({ version: TRANSCRIPT_VERSION, source: "transcribed", provider: "test", language: "en", heardSec: 24, videoSec: 24, words: words(start), notes: [] });
const answer = (angle: string, kind: string): StoryAnswer => ({
  hook: { endSegment: 2, angle, confidence: "high" },
  parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "main_points", fromSegment: 3, toSegment: 6 }, { role: "call_to_action", fromSegment: 7, toSegment: 8 }],
  ask: { said: "yes", segment: 7, kind, confidence: "high" },
} as StoryAnswer);
const element = (role: string, frames: number[]) => ({
  role, frames, font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight",
  shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high",
});
const comp = (subject: string) => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing: "medium", subject, angle: "eye_level", subjectPlace: "center", people: "one", confidence: "high" })) }, FRAMES);

const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
const O1 = () => brand(U.O, W.W1);
const A1 = () => brand(U.A, W.WA);
const video = async (b: BrandCtx, ref: string, n: number) => {
  const v = await saveVideo(b, {
    origin: "connected", platform: "instagram", sourceRef: ref, fingerprint: fp(n), label: `TEST ${ref}`, isSynthetic: true, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false },
    analysisStatus: "completed", analysisVersion: 1, measurements: { durationSec: 24, hasAudio: true, silenceShare: 0.1, speechLikely: true, speechGlideShare: 0.5 }, publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z`,
  } as never);
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const kept = async (key: string, kind: ObservationKind, observations: unknown, frames: unknown = FRAMES) => {
  const c = await claimObservation(svc, key, kind, 1, T0);
  if (!c.claimed) throw new Error(`not claimed: ${key} ${kind}`);
  const done = await finishObservation(svc, key, kind, 1, c, { observations, frames, model: "TEST-model", costMicros: 1 }, T0);
  if (!done.ok) throw new Error(done.error);
};
/** Everything on record for one file under one customer's key. */
const heardAll = async (owner: string, n: number, o: { start: number; angle: string; kind: string; subject: string }) => {
  const key = fileKey(owner, fp(n))!;
  const t = transcript(o.start);
  const s = storyFrom(answer(o.angle, o.kind), t);
  if (!s.ok) throw new Error(s.error);
  await kept(key, "transcript", t, { sound: { seconds: 24 } });
  await kept(key, "storytelling", s.story, {});
  await kept(key, "typography", typographyFrom({ hasText: true, elements: [element("headline", [0]), element("call_to_action", [3])] }, FRAMES));
  await kept(key, "composition", comp(o.subject));
};
const found = async (b: BrandCtx) => { const r = await brandSeenFindings(b, svc); if (!r.ok) throw new Error(r.error); return r.data; };
const prefs = async (b: BrandCtx) => { const r = await listPreferences(b, { includeInactive: true }); if (!r.ok) throw new Error(r.error); return r.data; };
const snapshot = async (b: BrandCtx) => JSON.stringify((await prefs(b)).map((p) => [p.id, p.status, p.version, p.kind, p.value]));

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  for (const n of [1, 2, 3, 4, 5]) {
    await video(O1(), `TEST-tf-${n}`, n);
    await heardAll(U.O, n, { start: 0.2, angle: "curiosity", kind: "follow", subject: "person_to_camera" });
    // The other customer holds the SAME files, and what is on record for them under their own key says something else.
    await video(A1(), `TEST-tfa-${n}`, n);
    await heardAll(U.A, n, { start: 2, angle: "contrarian", kind: "buy", subject: "place" });
  }
}, 180_000);

describe("the four findings come from this customer's own files only", () => {
  it("each owner's findings are counted from what is on record under their own key, whatever the other holds", async () => {
    const [o, a] = [await found(O1()), await found(A1())];
    expect(o.findings.filter((f) => f.from !== "look").map((f) => f.path)).toEqual(FOUR);
    expect(o.heard).toMatchObject({ videos: 5, said: 5, told: 5 });
    const hook = (f: typeof o) => f.findings.find((x) => x.path === "hooks.found")!.value;
    expect(hook(o)).toMatchObject({ hooks: { found: { angle: "curiosity", shows: "person_to_camera" } } });
    expect(hook(a)).toMatchObject({ hooks: { found: { angle: "contrarian", shows: "place" } } });
    expect(JSON.stringify(o)).not.toMatch(/contrarian|"place"|"buy"/);
    expect(JSON.stringify(a)).not.toMatch(/curiosity|person_to_camera|"follow"/);
    // The screen's reader gives the brand the same, and the view has a told group with the four.
    const screen = await seenFor(O1());
    expect(screen?.all).toEqual(o);
  });
});

describe("answering what was heard", () => {
  it("each of the four, yes then no, is saved for the whole brand with the heard evidence source and kind inferred", async () => {
    for (const path of FOUR) {
      const f = (await found(O1())).findings.find((x) => x.path === path)!;
      const yes = await decidePattern(O1(), path, "confirm", NOW, svc);
      if (!yes.ok) throw new Error(yes.error);
      expect([path, yes.data.kind, yes.data.source, yes.data.name, yes.data.value, yes.data.formats]).toEqual([path, "explicit", DECISION_SOURCE.confirmed, f.what, f.value, []]);
      expect([path, yes.data.evidence.map((e) => [e.kind, e.source])]).toEqual([path, [["inferred", HEARD_EVIDENCE_SOURCE[f.from as "transcript" | "both"]]]]);
      const no = await decidePattern(O1(), path, "reject", NOW, svc);
      if (!no.ok) throw new Error(no.error);
      expect([path, no.data.kind, no.data.id]).toEqual([path, "rejected", yes.data.id]);
      expect(no.data.evidence[0]).toMatchObject({ kind: "inferred", source: HEARD_EVIDENCE_SOURCE[f.from as "transcript" | "both"] });
    }
    expect((await prefs(O1())).filter((p) => p.status === "active").map((p) => p.name).sort()).toEqual(Object.values(TOLD_NAMES).sort());
    // The other customer's brand holds none of them.
    expect(await prefs(A1())).toEqual([]);
  });

  it("the view shows the answers in the told group, whole, and at the level saved", async () => {
    const b = O1();
    const [p, v, f, m, k] = [await getProfile(b), await listVideos(b), await listPreferences(b), await listSetAside(b), await listKept(b)];
    if (!p.ok || !v.ok || !f.ok || !m.ok || !k.ok) throw new Error("not loaded");
    const view = profileView(p.data, v.data, f.data, m.data, k.data, await found(b));
    expect(view.told!.findings.map((x) => [x.path, x.answer?.standing, x.answer?.matches, x.answer?.parts, x.level.level])).toEqual(FOUR.map((path) => [path, "rejected", true, undefined, "saved"]));
    // The same files were looked at, so what a look saw is shown too, apart: none of the four is in it.
    expect(view.seen!.findings.every((x) => x.from === "look")).toBe(true);
    expect(view.preferences.every((x) => x.level?.level === "saved")).toBe(true);
  });

  it("parts, an answer for a kind, and a value written by hand are refused, and nothing is written", async () => {
    const before = await snapshot(O1());
    expect(await decidePattern(O1(), "hooks.found", "confirm", NOW, svc, { parts: ["angle"] })).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.partsOnlySeen });
    process.env.EDITING_DNA_KINDS = "1";
    try {
      expect(await decidePattern(O1(), "cta.found", "confirm", NOW, svc, { kind: "TEST recipes" })).toMatchObject({ ok: false, error: DECISION_NOTES.toldBrandOnly });
    } finally { delete process.env.EDITING_DNA_KINDS; }
    expect(await addPreference(O1(), { category: "cta", name: "TEST by hand", value: { cta: { found: { kind: "buy" } } } }, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.seenByAnswer });
    // Without the server's own reader there is nothing to answer from.
    expect(await decidePattern(O1(), "audio.heard", "confirm", NOW)).toEqual({ ok: false, code: "db", error: DECISION_NOTES.seenNotRead });
    expect(await snapshot(O1())).toBe(before);
  });
});
