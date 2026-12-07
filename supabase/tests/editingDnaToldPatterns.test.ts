// What was heard in a brand's own videos and how they are told, counted from the real rows
// (lib/editingDna/toldPatternsLoad.ts) on the real migrations (PGlite): the brand's own videos, and each file's
// transcript, reading, text on screen and composition as the store holds them. Every transcript, reading and look here
// is made up ("TEST"): no recogniser and no model was called.
//   O    an owner with a brand (W1)
//   A    another customer (WA), with files of the same fingerprints

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { saveVideo, setVideoExcluded } from "@/lib/editingDna/store";
import { brandToldPatterns } from "@/lib/editingDna/toldPatternsLoad";
import { TOLD_NOTES } from "@/lib/editingDna/toldPatterns";
import { fileKey, igKey, type ObservationKind } from "@/lib/videoObservations/keys";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";
import { storyFrom, type StoryAnswer } from "@/lib/videoObservations/story";
import { TRANSCRIPT_VERSION, type HeardWord, type Transcript } from "@/lib/videoObservations/transcript";
import { typographyFrom } from "@/lib/videoObservations/typography";
import { compositionFrom } from "@/lib/videoObservations/visual";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-06T12:00:00.000Z");
const FRAMES = [{ atSec: 0.2 }, { atSec: 6 }, { atSec: 12 }, { atSec: 22 }];
const fp = (n: number) => n.toString(16).padStart(2, "0").repeat(32);

/** Eight sentences of three words, one every 3 s from `start`. */
const words = (start: number): HeardWord[] => Array.from({ length: 8 }, (_, k) => [0, 0.35, 0.7].map((d, j) => {
  const s = Math.round((start + k * 3 + d) * 1000) / 1000;
  return { t: j === 2 ? `TESTword${k}.` : `TESTword${k}`, s, e: Math.round((s + 0.3) * 1000) / 1000, c: 0.9 };
})).flat();
const transcript = (start = 0.2): Transcript => ({ version: TRANSCRIPT_VERSION, source: "transcribed", provider: "test", language: "en", heardSec: 24, videoSec: 24, words: words(start), notes: [] });
const ANSWER: StoryAnswer = {
  hook: { endSegment: 2, angle: "curiosity", confidence: "high" },
  parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "main_points", fromSegment: 3, toSegment: 7 }, { role: "call_to_action", fromSegment: 8, toSegment: 8 }],
  ask: { said: "yes", segment: 8, kind: "follow", confidence: "high" },
};
const story = (t: Transcript, angle = "curiosity") => { const r = storyFrom({ ...ANSWER, hook: { ...ANSWER.hook, angle } }, t); if (!r.ok) throw new Error(r.error); return r.story; };
const element = (role: string, frames: number[]) => ({
  role, frames, font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight",
  shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high",
});
const comp = (subject: string) => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing: "medium", subject, angle: "eye_level", subjectPlace: "center", people: "one", confidence: "high" })) }, FRAMES);

const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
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
/** Everything for one file: its transcript and reading, its text on screen and its composition. */
const heardAll = async (key: string, o: { start?: number; angle?: string; subject?: string; role?: string } = {}) => {
  const t = transcript(o.start);
  await kept(key, "transcript", t, { sound: { seconds: 24 } });
  await kept(key, "storytelling", story(t, o.angle), {});
  await kept(key, "typography", typographyFrom({ hasText: true, elements: [element(o.role ?? "headline", [0]), element("end_card", [3])] }, FRAMES));
  await kept(key, "composition", comp(o.subject ?? "person_to_camera"));
};
const told = async (b: BrandCtx) => { const p = await brandToldPatterns(b, svc); if (!p.ok) throw new Error(p.error); return p.data; };
const pattern = (p: Awaited<ReturnType<typeof told>>, key: string) => p.patterns.find((x) => x.property === key);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("what was heard in a brand's videos comes from its own videos and what is on record for this customer's files", () => {
  const O1 = () => brand(U.O, W.W1);
  let ids: string[] = [];

  it("a brand with no transcript on record says so, and states nothing", async () => {
    ids = [];
    for (const n of [1, 2, 3, 4]) ids.push((await video(O1(), `TEST-tp-${n}`, n)).id);
    expect(await told(O1())).toEqual({ heard: 0, said: 0, told: 0, patterns: [], findings: [], notes: [TOLD_NOTES.noneHeard] });
  });

  it("each kind is read at its own version, and the video with nothing on record is not counted", async () => {
    for (const n of [1, 2, 3]) await heardAll(fileKey(U.O, fp(n))!, { angle: n === 3 ? "problem" : "curiosity" });
    const p = await told(O1());
    expect([p.heard, p.said, p.told]).toEqual([3, 3, 3]);
    expect(pattern(p, "angle")).toMatchObject({ usual: true, value: "curiosity", seen: 2, of: 3, differing: [ids[2]] });
    expect(pattern(p, "opensWith.text_on_screen")).toMatchObject({ value: "seen", seen: 3, of: 3 });
    expect(pattern(p, "shows")).toMatchObject({ value: "person_to_camera", seen: 3 });
    expect(pattern(p, "how.on_screen")).toMatchObject({ value: "seen", seen: 3 });
    expect(pattern(p, "startsSec")).toMatchObject({ usual: true, seen: 3, of: 3 });
    expect(p.findings.map((f) => f.path)).toEqual(["audio.heard", "hooks.found", "storytelling.found", "cta.found"]);
  });

  it("another customer's rows for the same files, a public post's row and another version are never read", async () => {
    const before = await told(O1());
    // The other customer has a transcript, a reading and a look of this customer's fourth file and of a counted one, all different.
    for (const n of [4, 1]) await heardAll(fileKey(U.A, fp(n))!, { start: 2, angle: "contrarian", subject: "place", role: "label" });
    // A public post's row of what a look saw (a transcript cannot be kept under one at all).
    await kept(igKey("TESTtp0001")!, "composition", comp("place"));
    await expect(claimObservation(svc, igKey("TESTtp0001")!, "transcript", 1, T0)).resolves.toMatchObject({ claimed: false });
    // Rows at another version for a counted file, holding what would change the counts if they were read (a later
    // start, another angle), in the shape the current version keeps.
    const other = transcript(2);
    for (const [kind, observations] of [["transcript", other], ["storytelling", story(other, "contrarian")]] as const) {
      await db.query(`insert into public.video_observations (video_key, kind, version, owner_id, status, observations, observed_at) values ($1, $2, 2, $3, 'ok', $4::jsonb, now())`, [fileKey(U.O, fp(1)), kind, U.O, JSON.stringify(observations)]);
    }
    const after = await told(O1());
    expect(after).toEqual(before);
    expect(JSON.stringify(after.patterns)).not.toMatch(/contrarian|"place"/);
    // The other customer's brand holding the same files sees only what is on record for that customer.
    const A = brand(U.A, W.WA);
    for (const n of [1, 4]) await video(A, `TEST-tpa-${n}`, n);
    const theirs = await told(A);
    expect([theirs.heard, theirs.patterns]).toEqual([2, []]);
    expect(theirs.notes).toContain(TOLD_NOTES.tooFew("hook", "the spoken hook's angle", 2, 2));
  });

  it("a video the customer takes out of the profile is not counted, and comes back when put back", async () => {
    expect((await setVideoExcluded(O1(), ids[2], true)).ok).toBe(true);
    const p = await told(O1());
    expect([p.heard, p.patterns]).toEqual([2, []]);
    expect(JSON.stringify(p)).not.toContain(ids[2]);
    expect((await setVideoExcluded(O1(), ids[2], false)).ok).toBe(true);
    expect(pattern(await told(O1()), "angle")).toMatchObject({ seen: 2, of: 3 });
  });

  it("a store that cannot be read is an error, never \"nothing was heard\"", async () => {
    const answersWithError: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "TEST the store is down" } }) : answersWithError), apply: () => answersWithError });
    const r = await brandToldPatterns(O1(), { from: () => answersWithError } as never);
    expect(r).toEqual({ ok: false, code: "db", error: "SOCIA couldn't read what is on record for the brand's videos: TEST the store is down" });
  });
});
