// What was heard in a brand's own videos and how they are told, counted across them (./toldPatterns.ts). Pure; no
// model is called and nothing is read. Every row, transcript, reading and look here is made up ("TEST").

import { describe, expect, it } from "vitest";
import { TOLD_LEAVES, heardAsCounted, styleSpec } from "@/lib/editingKnowledge/style";
import { speechFacts } from "@/lib/videoObservations/speech";
import { storyFrom, type StoryAnswer } from "@/lib/videoObservations/story";
import { TRANSCRIPT_VERSION, type HeardWord, type Transcript } from "@/lib/videoObservations/transcript";
import { typographyFrom } from "@/lib/videoObservations/typography";
import { compositionFrom } from "@/lib/videoObservations/visual";
import { MORE_THAN_ONE } from "./countRule";
import type { SeenFinding } from "./seenFindings";
import {
  NOT_SEEN, SEEN, TOLD_CONFIDENCE, TOLD_NAMES, TOLD_NOTES, TOLD_PARTS, TOLD_PATH, TOLD_RULE, TOLD_WHY,
  emptyToldByFile, toldPatternsOf, type ToldByFile, type ToldFinding, type ToldPatterns,
} from "./toldPatterns";
import type { DnaVideo, Measurements } from "./types";

const fp = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
let made = 0;
const row = (n: number, over: Partial<DnaVideo> & { m?: Partial<Measurements> } = {}): DnaVideo => {
  const id = `00000000-0000-4000-8000-${String(++made).padStart(12, "0")}`;
  const { m, ...rest } = over;
  return {
    id, origin: "connected", fingerprint: fp(n), excludedAt: null, createdAt: `2026-11-01T00:00:${String(made % 60).padStart(2, "0")}.000Z`, analysisStatus: "completed",
    measurements: { durationSec: 24, hasAudio: true, silenceShare: 0.1, speechLikely: true, ...m }, publishedAt: `2026-11-${String((n % 27) + 1).padStart(2, "0")}T12:00:00.000Z`, ...rest,
  } as DnaVideo;
};

/**
 * Sentences of three words, one sentence every `every` seconds from `start`: each sentence is one segment, said in
 * 1 s. Every word is "TESTword...", so a test can tell that no word is kept.
 */
const words = (o: { start?: number; sentences?: number; every?: number } = {}): HeardWord[] => {
  const { start = 0.2, sentences = 8, every = 3 } = o;
  return Array.from({ length: sentences }, (_, k) => [0, 0.35, 0.7].map((d, j) => {
    const s = Math.round((start + k * every + d) * 1000) / 1000;
    return { t: j === 2 ? `TESTword${k}.` : `TESTword${k}`, s, e: Math.round((s + 0.3) * 1000) / 1000, c: 0.9 };
  })).flat();
};
const transcript = (w: HeardWord[] = words(), videoSec = 24): Transcript => ({ version: TRANSCRIPT_VERSION, source: "transcribed", provider: "test", language: "en", heardSec: videoSec, videoSec, words: w, notes: [] });
const GOOD: StoryAnswer = {
  hook: { endSegment: 2, angle: "curiosity", confidence: "high" },
  parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "main_points", fromSegment: 3, toSegment: 6 }, { role: "call_to_action", fromSegment: 7, toSegment: 7 }, { role: "sign_off", fromSegment: 8, toSegment: 8 }],
  ask: { said: "yes", segment: 7, kind: "follow", confidence: "high" },
};
const story = (t: Transcript, over: Partial<Record<keyof StoryAnswer, unknown>> = {}) => { const r = storyFrom({ ...GOOD, ...over }, t); if (!r.ok) throw new Error(r.error); return r.story; };

const FRAMES = [{ atSec: 0.2 }, { atSec: 6 }, { atSec: 12 }, { atSec: 22 }];
const element = (role: string, frames: number[], confidence = "high") => ({
  role, frames, font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight",
  shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence,
});
const typo = (...elements: Record<string, unknown>[]) => ({ observations: typographyFrom({ hasText: elements.length > 0, elements }, FRAMES), frames: FRAMES });
const comp = (subject: string, confidence = "high") => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing: "medium", subject, angle: "eye_level", subjectPlace: "center", people: "one", confidence })) }, FRAMES);

/** A brand: each video is a row and what is on record for its file. */
type Made = { rows: DnaVideo[]; by: ToldByFile };
const brand = (videos: { m?: Partial<Measurements>; t?: Transcript | null; s?: unknown; typo?: { observations: unknown; frames: unknown }; comp?: unknown; row?: Partial<DnaVideo> }[]): Made => {
  const by = emptyToldByFile() as { [K in keyof ToldByFile]: Map<string, never> };
  const rows = videos.map((v, i) => {
    const n = i + 1;
    if (v.t !== null) (by.transcript as Map<string, unknown>).set(fp(n), v.t ?? transcript());
    if (v.s !== undefined) (by.storytelling as Map<string, unknown>).set(fp(n), v.s);
    if (v.typo) (by.typography as Map<string, unknown>).set(fp(n), v.typo);
    if (v.comp) (by.composition as Map<string, unknown>).set(fp(n), v.comp);
    return row(n, { m: v.m, ...v.row });
  });
  return { rows, by };
};
const told = (b: Made) => toldPatternsOf(b.rows, b.by);
const pattern = (p: ToldPatterns, key: string) => p.patterns.find((x) => x.property === key);
const finding = (p: ToldPatterns, path: string) => p.findings.find((f) => f.path === path);
const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

describe("the four places and the parts", () => {
  it("every part belongs to one of the four places, and the places are the schema's TOLD_LEAVES", () => {
    expect(Object.values(TOLD_PATH).sort()).toEqual(Object.keys(TOLD_LEAVES).sort());
    expect(new Set(TOLD_PARTS.map((p) => p.of))).toEqual(new Set(["heard", "hook", "story", "ask"]));
    expect(Object.keys(TOLD_NAMES).sort()).toEqual(["ask", "heard", "hook", "story"]);
  });

  it("nothing on record: no transcript means nothing counted, said once", () => {
    expect(toldPatternsOf([], emptyToldByFile())).toEqual({ heard: 0, said: 0, told: 0, patterns: [], findings: [], notes: [TOLD_NOTES.noneHeard] });
    const b = brand(times(4, () => ({ t: null, typo: typo(element("headline", [0])), comp: comp("food_or_drink") })));
    expect(told(b)).toEqual({ heard: 0, said: 0, told: 0, patterns: [], findings: [], notes: [TOLD_NOTES.noneHeard] });
  });

  it("every video taken out of the profile: said as taken out, not as never heard", () => {
    const b = brand(times(4, () => ({ row: { excludedAt: "2026-12-01T00:00:00.000Z" } })));
    expect(told(b).notes).toEqual([TOLD_NOTES.allTakenOut]);
  });
});

describe("speech, counted from the transcript", () => {
  it("the share, the pace, the first word and the pauses, each by the shared rule with its own distance; the finding holds the ranges", () => {
    const f = speechFacts(transcript());
    expect([f.share, f.wordsPerMin, f.firstWordSec, f.pausesPerMin]).toEqual([0.333, 180, 0.2, 19.1]);
    // Four alike and one that starts late and talks over most of the video.
    const late = transcript(words({ start: 2.5, sentences: 7, every: 3 }));
    const p = told(brand([...times(4, () => ({})), { t: late }]));
    expect(pattern(p, "share")).toMatchObject({ usual: true, range: { min: 0.19, max: 0.48 }, seen: 5, of: 5 });
    expect(pattern(p, "startsSec")).toMatchObject({ usual: true, range: { min: 0, max: 0.7 }, seen: 4, of: 5 });
    expect(pattern(p, "startsSec")!.says).toBe("Speech: the time of the first word is between 0 and 0.7 seconds from the start, in 4 of 5 videos, counted from the transcript.");
    expect(pattern(p, "wordsPerMin")).toMatchObject({ usual: true, range: { min: 135, max: 225 } });
    const h = finding(p, "audio.heard")!;
    expect(h).toMatchObject({ of: "heard", from: "transcript", usual: true, count: 5, together: 4, confidence: "medium", rule: TOLD_CONFIDENCE.medium });
    expect(styleSpec.safeParse(h.value).success).toBe(true);
    expect((h.value as { audio: { heard: Record<string, unknown> } }).audio.heard).toEqual({ share: { min: 0.19, max: 0.48 }, wordsPerMin: { min: 135, max: 225 }, startsSec: { min: 0, max: 0.7 }, pausesPerMin: { min: 17.1, max: 21.1 } });
    for (const part of h.parts) expect(part.says).toMatch(/counted from the transcript\.$/);
  });

  it("a video counts for nothing said unless its transcript has at least 10 words AND speech was judged likely", () => {
    // Every one with words has a reading, so only the rule decides what is counted.
    const s = story(transcript());
    const lyrics = { m: { speechLikely: false }, s };
    const unjudged = { m: { speechLikely: undefined }, s };
    const nine = { t: transcript(words({ sentences: 3 })) };
    const none = { t: transcript([]) };
    const p = told(brand([...times(3, () => ({ s })), lyrics, unjudged, nine, none]));
    expect([p.heard, p.said]).toEqual([7, 3]);
    for (const key of ["share", "wordsPerMin", "startsSec", "pausesPerMin", "opensWith.speech", "angle", "parts", "ends", "how.said", "kind"]) expect([key, pattern(p, key)?.of]).toEqual([key, 3]);
    expect(p.notes).toContain(TOLD_NOTES.notSaid(4));
    // With the same transcripts and speech judged likely in all, every one counts (but the two too short).
    const q = told(brand([...times(3, () => ({ s })), { s }, { s }, nine, none]));
    expect(q.said).toBe(5);
  });

  it("no words recognised is never said as no speech", () => {
    const p = told(brand(times(4, () => ({ t: transcript([]) }))));
    const all = JSON.stringify(p);
    expect(all).not.toMatch(/no speech|without speech|silent/i);
    expect(p.notes).toContain(TOLD_NOTES.notSaid(4));
    expect(p.patterns.filter((x) => x.leaf === "heard")).toEqual([]);
  });

  it("fewer than three videos tell a part: no pattern, and a note says how many", () => {
    const p = told(brand(times(2, () => ({}))));
    expect(p.patterns).toEqual([]);
    expect(p.findings).toEqual([]);
    expect(p.notes).toContain(TOLD_NOTES.tooFew("heard", "the pace of speech", 2, 2));
  });
});

describe("how it is told: a reading of the transcript", () => {
  it("the hook's angle, the structure as its roles in order (two in a row with one role are one), the last part, a call to action said and what it asks for", () => {
    const t = transcript();
    const split = story(t, { parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "main_points", fromSegment: 3, toSegment: 4 }, { role: "main_points", fromSegment: 5, toSegment: 6 }, { role: "call_to_action", fromSegment: 7, toSegment: 7 }, { role: "sign_off", fromSegment: 8, toSegment: 8 }] });
    const other = story(t, { parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "call_to_action", fromSegment: 3, toSegment: 3 }, { role: "main_points", fromSegment: 4, toSegment: 8 }], hook: { endSegment: 1, angle: "problem", confidence: "high" } });
    const p = told(brand([{ s: story(t) }, { s: story(t) }, { s: split }, { s: story(t) }, { s: other }]));
    expect(pattern(p, "parts")).toMatchObject({ usual: true, value: "hook,main_points,call_to_action,sign_off", seen: 4, of: 5 });
    expect(pattern(p, "parts")!.says).toBe("How videos are told: the order of the parts is hook, main points, call to action, sign off in 4 of 5 videos.");
    expect(pattern(p, "ends")).toMatchObject({ usual: true, value: "sign_off", seen: 4 });
    expect(pattern(p, "angle")).toMatchObject({ usual: true, value: "curiosity", seen: 4, of: 5 });
    expect(pattern(p, "kind")).toMatchObject({ usual: true, value: "follow", seen: 5, of: 5 });
    const s = finding(p, "storytelling.found")!;
    expect(s).toMatchObject({ from: "transcript", usual: true, value: { storytelling: { found: { parts: ["hook", "main_points", "call_to_action", "sign_off"], ends: "sign_off" } } } });
    expect(p.told).toBe(5);
  });

  it("a reading marked low confidence is not counted for the hook or the call to action, and a note says so", () => {
    const t = transcript();
    const unsure = story(t, { hook: { endSegment: 2, angle: "problem", confidence: "low" }, ask: { said: "yes", segment: 7, kind: "buy", confidence: "low" } });
    const p = told(brand([...times(3, () => ({ s: story(t) })), { s: unsure }, { s: unsure }]));
    expect(pattern(p, "angle")).toMatchObject({ of: 3, seen: 3, counts: [{ value: "curiosity", videos: 3 }] });
    expect(pattern(p, "kind")).toMatchObject({ of: 3 });
    expect(pattern(p, "how.said")).toMatchObject({ of: 3 });
    // The parts carry no confidence of their own: the reading's structure still counts.
    expect(pattern(p, "parts")).toMatchObject({ of: 5 });
    expect(p.notes).toContain(TOLD_NOTES.unsure(2));
  });

  it("\"cannot tell\" is no value; a reading of another transcript is not counted", () => {
    const t = transcript();
    const cannot = story(t, { parts: "cannot_tell", hook: { endSegment: 2, angle: "cannot_tell", confidence: "high" }, ask: { said: "cannot_tell", kind: "cannot_tell", confidence: "high" } });
    const ofOther = { ...story(t), rests: { transcript: { version: TRANSCRIPT_VERSION, words: 99 } } };
    const p = told(brand([...times(3, () => ({ s: story(t) })), { s: cannot }, { s: ofOther }]));
    for (const key of ["angle", "parts", "how.said", "kind"]) expect([key, pattern(p, key)?.of]).toEqual([key, 3]);
    expect(p.notes).toContain(TOLD_NOTES.notOfTranscript(1));
    expect(p.told).toBe(4);
  });

  it("a sighting that was not found is never a usual value: no call to action said in five videos keeps nothing", () => {
    const t = transcript();
    const none = story(t, { ask: { said: "no", kind: "cannot_tell", confidence: "high" }, parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "main_points", fromSegment: 3, toSegment: 8 }] });
    const p = told(brand(times(5, () => ({ s: none }))));
    expect(pattern(p, "how.said")).toMatchObject({ usual: false, value: null, seen: 0, of: 5, counts: [{ value: NOT_SEEN, videos: 5 }] });
    expect(pattern(p, "how.said")!.says).toBe("Calls to action: the reading found no call to action said in any of the 5 videos counted.");
    const a = finding(p, "cta.found")!;
    expect(a).toMatchObject({ usual: false, value: null, count: 0, together: 0, confidence: "low" });
    expect(a.parts.every((x) => !x.kept)).toBe(true);
    expect(a.says).toBe(`${TOLD_NAMES.ask}: nothing here can be kept as usual across the videos counted.`);
  });
});

describe("the opening and a call to action on screen: what a look saw", () => {
  it("text in the first seconds is seen, not seen only where a frame of the opening was looked at, and nothing to say otherwise", () => {
    const early = typo(element("headline", [0]));
    const later = typo(element("caption", [2]));
    const noOpening = { observations: typographyFrom({ hasText: false, elements: [] }, [{ atSec: 5 }, { atSec: 9 }]), frames: [{ atSec: 5 }, { atSec: 9 }] };
    const unsureEarly = typo(element("headline", [0], "low"));
    const p = told(brand([{ typo: early }, { typo: early }, { typo: early }, { typo: later }, { typo: noOpening }, { typo: unsureEarly }]));
    expect(pattern(p, "opensWith.text_on_screen")).toMatchObject({ usual: true, value: SEEN, seen: 3, of: 4, counts: [{ value: SEEN, videos: 3 }, { value: NOT_SEEN, videos: 1 }] });
    expect(pattern(p, "opensWith.text_on_screen")!.says).toBe(`Openings: text is seen on screen in the first ${TOLD_RULE.openingSec} seconds in 3 of 4 videos, and not in the frames looked at of the others.`);
  });

  it("what the first frame is of, from a frame within the opening the model was sure of", () => {
    const late = compositionFrom({ frames: [0, 1, 2].map((frame) => ({ frame, framing: "medium", subject: "place", angle: "eye_level", subjectPlace: "center", people: "none", confidence: "high" })) }, [{ atSec: 4 }, { atSec: 8 }, { atSec: 12 }]);
    const p = told(brand([...times(3, () => ({ comp: comp("person_to_camera") })), { comp: comp("place") }, { comp: comp("food_or_drink", "low") }, { comp: late }]));
    expect(pattern(p, "shows")).toMatchObject({ usual: true, value: "person_to_camera", seen: 3, of: 4 });
    expect(pattern(p, "shows")!.says).toBe("Openings: what the first frame is mainly of is a person to camera in 3 of 4 videos.");
  });

  it("the opening's finding holds what it opens with as a list of what was found, the angle and the first frame", () => {
    const t = transcript();
    const p = told(brand(times(5, () => ({ s: story(t), typo: typo(element("headline", [0])), comp: comp("person_to_camera") }))));
    const h = finding(p, "hooks.found")!;
    expect(h).toMatchObject({ from: "both", usual: true, count: 5, together: 5, confidence: "medium" });
    expect(h.value).toEqual({ hooks: { found: { opensWith: ["speech", "text_on_screen"], angle: "curiosity", shows: "person_to_camera" } } });
    expect(h.says).toBe(`${TOLD_NAMES.hook}: words are said in the first 3 seconds (5 of 5 videos); text is seen on screen in the first 3 seconds (5 of 5 videos); the spoken hook's angle is curiosity (5 of 5 videos); what the first frame is mainly of is a person to camera (5 of 5 videos). 5 of the 5 videos that tell all of these agree on all of them.`);
  });

  it("a call to action on screen and the third it comes in; said in one third and shown in another is more than one value, never usual", () => {
    const t = transcript();
    const endCard = typo(element("end_card", [3]));
    const midCta = typo(element("call_to_action", [1]));
    // Said at 18.2 s of 24 (the last third) and shown at 22 s: agree. Said at 18.2 s and shown at 6 s: more than one.
    const p = told(brand([...times(3, () => ({ s: story(t), typo: endCard })), { s: story(t), typo: midCta }, { s: story(t), typo: typo(element("headline", [0])) }]));
    expect(pattern(p, "how.on_screen")).toMatchObject({ usual: true, value: SEEN, seen: 4, of: 5 });
    expect(pattern(p, "when")).toMatchObject({ usual: true, value: "end", seen: 4, of: 5, counts: [{ value: "end", videos: 4 }, { value: MORE_THAN_ONE, videos: 1 }] });
    const a = finding(p, "cta.found")!;
    expect(a.value).toEqual({ cta: { found: { how: ["said", "on_screen"], kind: "follow", when: "end" } } });
    expect(a.from).toBe("both");
  });
});

describe("the whole of a finding", () => {
  it("a part told in too few of the videos the rest is told in is left out and says why; the value holds the rest", () => {
    const t = transcript();
    // Words in the opening are told in all five; the hook's angle only in the three the model was sure of.
    const angle = (confidence: string) => story(t, { hook: { endSegment: 2, angle: "curiosity", confidence } });
    const p = told(brand([{ s: angle("high") }, { s: angle("high") }, { s: angle("high") }, { s: angle("low") }, { s: angle("low") }]));
    expect(pattern(p, "angle")).toMatchObject({ usual: true, seen: 3, of: 3 });
    const h = finding(p, "hooks.found")!;
    // The words in the opening (5 of 5) first; with the angle the answer would rest on 3 videos instead of 5: left out.
    expect(h.parts.find((x) => x.property === "angle")).toMatchObject({ usual: true, kept: false, why: TOLD_WHY.notTogether });
    expect(h.value).toEqual({ hooks: { found: { opensWith: ["speech"] } } });
    expect([h.count, h.together]).toEqual([5, 5]);
    // A part in fewer videos that still agree with the rest in three in five is kept (the rule of a finding from what a look saw).
    const q = told(brand([{ s: story(t) }, { s: story(t) }, { s: story(t) }, { s: story(t, { hook: { endSegment: 2, angle: "problem", confidence: "high" } }) }, { s: story(t, { hook: { endSegment: 2, angle: "problem", confidence: "high" } }) }]));
    expect(finding(q, "hooks.found")!).toMatchObject({ value: { hooks: { found: { opensWith: ["speech"], angle: "curiosity" } } }, count: 5, together: 3 });
  });

  it("the order of the rows changes nothing", () => {
    const t = transcript();
    const b = brand([{ s: story(t) }, { s: story(t, { hook: { endSegment: 1, angle: "problem", confidence: "high" } }) }, { s: story(t) }, { t: transcript(words({ start: 1.4 })) }, { m: { speechLikely: false } }]);
    // The same counts, values and sentences; only the order the ids are listed in follows the rows.
    const sorted = (p: ToldPatterns) => JSON.parse(JSON.stringify(p, (k, v) => (k === "agreeing" || k === "differing" ? [...v].sort() : v)));
    expect(sorted(toldPatternsOf([...b.rows].reverse(), b.by))).toEqual(sorted(told(b)));
  });

  it("a finding has every field a finding from what a look saw has, and nothing in it needs counting again", () => {
    const t = transcript();
    const p = told(brand(times(5, () => ({ s: story(t), typo: typo(element("end_card", [3])), comp: comp("place") }))));
    expect(p.findings.map((f) => f.path)).toEqual(["audio.heard", "hooks.found", "storytelling.found", "cta.found"]);
    for (const f of p.findings) {
      // Type-level: a finding here is a finding from what a look saw, but for `of` and the added `from`.
      const asSeen: Omit<SeenFinding, "of"> = f;
      expect(asSeen.path).toBe(TOLD_PATH[f.of]);
      expect(f.from).toBe(TOLD_LEAVES[f.path].from);
      expect(f.what).toBe(TOLD_NAMES[f.of]);
      expect(styleSpec.safeParse(f.value).success, f.path).toBe(true);
      expect(f.rule).toBe(TOLD_CONFIDENCE[f.confidence]);
    }
  });
});

describe("review: a rate past what the schema holds", () => {
  it("the cap is the schema's own; no value above it is counted, and a stated range ends at it", () => {
    // The schema refuses a pace of speech above 600 words a minute.
    expect(heardAsCounted.safeParse({ wordsPerMin: { min: 500, max: 600 } }).success).toBe(true);
    expect(heardAsCounted.safeParse({ wordsPerMin: { min: 500, max: 600.01 } }).success).toBe(false);
    const part = TOLD_PARTS.find((x) => x.key === "wordsPerMin")!;
    expect(part.cap).toBe(600);
  });
});

describe("honesty of every sentence", () => {
  const t = transcript();
  const mixed = told(brand([
    ...times(4, () => ({ s: story(t), typo: typo(element("end_card", [3])), comp: comp("place") })),
    { s: story(t, { ask: { said: "no", kind: "cannot_tell", confidence: "high" } }), typo: typo(), comp: comp("food_or_drink") },
    { m: { speechLikely: false } }, { t: transcript([]) }, { s: { ...story(t), rests: { transcript: { version: 1, words: 3 } } } },
    { s: story(t, { hook: { endSegment: 2, angle: "problem", confidence: "low" } }) },
  ]));
  const sentences = (p: ToldPatterns) => [
    ...p.notes, ...p.patterns.map((x) => x.says), ...p.patterns.map((x) => x.what),
    ...p.findings.flatMap((f: ToldFinding) => [f.says, f.what, f.rule, ...f.parts.flatMap((x) => [x.says, x.label, x.words ?? "", x.why ?? ""])]),
    ...Object.values(TOLD_NAMES), ...Object.values(TOLD_CONFIDENCE), ...Object.values(TOLD_WHY),
  ];

  it("no sentence says measured, gives an accuracy, says no speech, or uses a dash for a pause", () => {
    const all = sentences(mixed);
    expect(all.length).toBeGreaterThan(30);
    for (const s of all) {
      expect(s, s).not.toMatch(/measur/i);
      // The one percentage allowed is a share of the video's own length ("between 19% and 48% of its length"): never an accuracy.
      expect(s.replace(/between \d+% and \d+% of its length/g, ""), s).not.toMatch(/accura|precis|\d+ ?%|per ?cent/i);
      expect(s, s).not.toMatch(/no speech|without speech/i);
      expect(s, s).not.toMatch(/—|–/);
      expect(s, s).not.toMatch(/editor will|will be used|SOCIA will/i);
    }
  });

  it("no word of a transcript, and no time or segment of a reading, is kept in anything counted", () => {
    const all = JSON.stringify(mixed);
    expect(all).not.toMatch(/TESTword|fromWord|toWord|startSec|endSec|Segment/);
    // The only times are the numbers counted from the transcript's words (when the first word comes).
    expect(mixed.patterns.filter((x) => x.range).map((x) => x.property)).toEqual(["share", "wordsPerMin", "startsSec", "pausesPerMin"]);
  });
});
