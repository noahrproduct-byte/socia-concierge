// Noah's review of the first measured Autopilot build (Salvos, "How we make every pizza", 2026-12-13): a radio was
// captioned as speech, a clip carried "The Process" from an earlier edit, the steps ran out of order, no music and a
// generic ask over the ending.
import { describe, it, expect } from "vitest";
import { burnedText, ctaAlone, finishAutopilotCut, inBeatOrder, isMontage, makingLines, montageCut, orderByBeats, autopilotPlan, MONTAGE_CLIP_VOLUME } from "./montage";
import { libraryObservations, promptLine, type LibraryRow } from "./observations";
import { parseDiscovery, withTainted } from "./discover";
import { withoutSpeech } from "@/lib/studioClips/noSpeech";
import type { ClipCard, Edl, EdlSegment, EdlText } from "@/lib/studioClips/types";

const card = (over: Partial<ClipCard> & Pick<ClipCard, "subject" | "action" | "setting">): ClipCard => ({
  people: "none", moments: [{ start: 0, end: 3, label: over.action, strength: "strong", why: "" }],
  speech: { present: false, summary: "", hookLine: null },
  quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: false, model: "test", createdAt: "2026-12-01T00:00:00Z",
  ...over,
});
let n = 0;
const row = (c: ClipCard): LibraryRow => {
  n++;
  return { id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, project_id: `p${n}`, fingerprint: `fp${n}`, name: `clip${n}.mov`, duration_s: 8, created_at: "2026-12-01T10:00:00Z", card: c, status: "ready", purged_at: null };
};
const seg = (id: string, clipId: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...extra });
const edlOf = (segments: EdlSegment[], text: EdlText[] = [], extra: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 15, max: 30 }, segments, text,
  captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra,
} as Edl);

// The Salvos plan: dough balls, stretch, sauce, oven, cheese pull, in that order. No one talks to the viewer.
const beats = [
  { role: "hook" as const, clipId: "A", start: 0, end: 2, label: "dough balls" },
  { role: "step" as const, clipId: "B", start: 0, end: 3, label: "stretching the dough" },
  { role: "step" as const, clipId: "C", start: 1, end: 4, label: "sauce" },
  { role: "step" as const, clipId: "D", start: 0, end: 3, label: "into the oven" },
  { role: "payoff" as const, clipId: "E", start: 2, end: 5, label: "cheese pull" },
];

describe("a process idea with no one talking is a music-led montage, never captioned from the clips' sound", () => {
  it("is a montage when no beat is talk, and not when one is", () => {
    expect(isMontage({ beats })).toBe(true);
    expect(isMontage({ beats: [...beats, { role: "talk" }] })).toBe(false);
  });

  it("the cut of a montage has no captions, low clip sound and no voice tails, even if the model captioned a radio", () => {
    const edl = edlOf([seg("s1", "A", 0, 2, { volume: 1, voiceTail: 0.4 }), seg("s2", "E", 2, 5, { sound: true, volume: 1 })]);
    const out = montageCut(edl);
    expect(out.captions).toBeNull();
    expect(out.captionsOff).toBe(true);
    expect(out.segments[0].volume).toBe(MONTAGE_CLIP_VOLUME);
    expect(out.segments[0].voiceTail).toBeUndefined();
    // The sound of the action itself (a slice, a sizzle) stays as it was.
    expect(out.segments[1].volume).toBe(1);
  });

  it("the cut reads the clips as saying nothing, without changing what is stored", () => {
    const stored = { transcript: { provider: "x", language: "es", text: "la radio canta", words: [{ text: "la", startMs: 0, endMs: 200 }], durationMs: 8000 }, card: card({ subject: "dough", action: "x", setting: "y", speech: { present: true, summary: "song lyrics", hookLine: "la radio" } }) } as never as { transcript: { words: unknown[]; text: string }; card: ClipCard };
    const read = withoutSpeech(stored as never) as typeof stored;
    expect(read.transcript.words).toEqual([]);
    expect(read.card.speech.present).toBe(false);
    // The stored row keeps its words for every other use (re-uploads, Quick Analyze, the caption writer).
    expect(stored.transcript.words).toHaveLength(1);
    expect(stored.card.speech.present).toBe(true);
  });

  it("puts music from the playlist under the clips, and says plainly when there is none", () => {
    const edl = edlOf([seg("s1", "A", 0, 2)]);
    const withTrack = finishAutopilotCut(edl, { montage: true, beats: [], track: { trackId: "t1", name: "Sunny groove", path: "o/music/t1.mp3", known: true } });
    // The clips' sound is lowered once, per shot: the soundtrack doesn't lower it again.
    expect(withTrack.edl.soundtrack).toMatchObject({ trackId: "t1", originalVolume: 1 });
    expect(withTrack.edl.captions).toBeNull();
    const without = finishAutopilotCut(edl, { montage: true, beats: [], track: null });
    expect(without.edl.soundtrack).toBeUndefined();
    expect(without.notes.join(" ")).toMatch(/No music yet: your playlist has no tracks/);
    const unsuited = finishAutopilotCut(edl, { montage: true, beats: [], track: null, noFit: true });
    expect(unsuited.notes.join(" ")).not.toMatch(/has no tracks/);
  });

  it("tells the model to edit it as a montage and never caption the sound", () => {
    expect(makingLines({ kind: "process", beats }, null).join(" ")).toMatch(/music-led montage.*Never caption/);
    const plan = autopilotPlan({ title: "How we make every pizza", summary: null, hook: null, kind: "process", beats }, null, 15);
    expect(plan.captions).toMatch(/^None/);
    expect(plan.beats.map((b) => b.clipId)).toEqual(["A", "B", "C", "D", "E"]);
  });
});

describe("clips with text from an earlier edit on the picture are skipped", () => {
  const titled = row(card({ subject: "pizza dough", action: "dough balls on a tray", setting: "kitchen", quality: { visual: "ok", audio: "ok", notes: ["on-screen text reads \"The Process\""] } }));
  const clean = row(card({ subject: "pizza", action: "stretching the dough", setting: "kitchen" }));
  const sign = row(card({ subject: "shop front", action: "the shop sign reads Salvos", setting: "street" }));
  const obs = libraryObservations([titled, clean, sign], new Map());

  it("finds text an edit put on the picture, never a sign filmed in the room", () => {
    expect(burnedText(titled.card)).toMatch(/The Process/);
    expect(burnedText(clean.card)).toBeNull();
    expect(burnedText(sign.card)).toBeNull();
    expect(burnedText(card({ subject: "pizza", action: "x", setting: "y", tags: ["text overlay"] }))).toBe("text overlay");
    const note = (t: string) => burnedText(card({ subject: "pizza", action: "x", setting: "y", quality: { visual: "ok", audio: "ok", notes: [t] } }));
    for (const t of ["white title text \"The Process\" across the top", "words 'The Process' written over the frame", "caption reading The Process", "graphic title over the dough"]) expect(note(t)).toBe(t);
    for (const t of ["on-screen text \"The Process\" over the dough on a wooden board", "title text The Process across the top of the pizza box", "text overlay above the menu-style layout"]) expect(note(t)).toBe(t);
    for (const t of ["no on-screen text", "clean frame, no subtitles", "laptop screen recording with on-screen text of the dashboard", "the menu board text across the top"]) expect(note(t)).toBeNull();
  });

  it("marks the clip in the producer's footage list", () => {
    const o = obs.find((x) => x.clipId === titled.id)!;
    expect(promptLine("c1", o)).toMatch(/never use this clip/);
    expect(promptLine("c2", obs.find((x) => x.clipId === clean.id)!)).not.toMatch(/never use this clip/);
  });

  it("drops a beat on that clip and lists the shot as missing instead", () => {
    const clips = obs;
    const ci = (id: string) => `c${clips.findIndex((x) => x.clipId === id) + 1}`;
    const out = parseDiscovery({ opportunities: [{ key: "pizza", title: "How we make every pizza", kind: "process", beats: [
      { role: "hook", clip: ci(titled.id), start: 0, end: 2, label: "dough balls" },
      { role: "step", clip: ci(clean.id), start: 0, end: 3, label: "stretching" },
    ] }] }, clips, new Set());
    const p = out.proposals[0];
    expect(p.beats.map((b) => b.clipId)).toEqual([clean.id]);
    expect(p.missing[0]).toMatchObject({ essential: true });
    expect(p.missing[0].shot).toMatch(/dough balls, filmed without text/);
  });

  it("never pushes the model's own essential missing shots out", () => {
    const m = withTainted([{ shot: "a", essential: false }, { shot: "the cheese pull", essential: true }], [{ label: "dough balls", essential: false }]) as { shot: string }[];
    expect(m.map((x) => x.shot)).toEqual(["the cheese pull", "dough balls, filmed without text on the picture", "a"]);
  });
});

describe("process beats stay in real order", () => {
  it("puts the Salvos timeline (1, 2, 2, 1, 4, 3, 4, 5) back in the plan's order and drops shots the plan didn't ask for", () => {
    const out = [
      seg("1", "A", 0, 1), seg("2", "B", 0, 1.5), seg("3", "B", 1.5, 3), seg("4", "A", 1, 2),
      seg("5", "D", 0, 1.5), seg("6", "C", 1, 4), seg("7", "D", 1.5, 3), seg("8", "E", 2, 5), seg("9", "Z", 0, 2),
    ];
    expect(inBeatOrder(out, beats)).toBe(false);
    const fixed = orderByBeats(out, beats)!;
    expect(fixed.map((s) => s.id)).toEqual(["1", "4", "2", "3", "6", "5", "7", "8"]);
    expect(inBeatOrder(fixed, beats)).toBe(true);
    expect(fixed[0].role).toBe("opener");
    expect(fixed[fixed.length - 1].role).toBe("ending");
  });

  it("lets a short tease of the payoff open the video, then the steps in order", () => {
    const out = [seg("t", "E", 2, 3), seg("d", "D", 0, 2), seg("a", "A", 0, 2), seg("e", "E", 3, 5)];
    expect(orderByBeats(out, beats)!.map((s) => s.id)).toEqual(["t", "a", "d", "e"]);
  });

  it("ends on the payoff when the model opened on the only payoff shot", () => {
    const out = [seg("e", "E", 2, 5), seg("a", "A", 0, 2), seg("b", "B", 0, 3)];
    expect(orderByBeats(out, beats)!.map((s) => s.id)).toEqual(["a", "b", "e"]);
  });

  it("a process video opens on a short tease from the end of the payoff shot and still ends on the full payoff", () => {
    const out = [seg("a", "A", 0, 2), seg("b", "B", 0, 3), seg("e", "E", 2, 5)];
    const fixed = orderByBeats(out, beats, { tease: true })!;
    expect(fixed.map((s) => s.id)).toEqual(["e-tease", "a", "b", "e"]);
    expect(fixed[0]).toMatchObject({ clipId: "E", in: 3.5, out: 5, role: "opener" });
    expect(fixed[3]).toMatchObject({ in: 2, out: 5, role: "ending" });
  });

  it("ends on the payoff even when the plan lists a beat after it", () => {
    const plan = [beats[0], { role: "payoff" as const, clipId: "E", start: 2, end: 5, label: "cheese pull" }, { role: "detail" as const, clipId: "F", start: 0, end: 2, label: "the crust" }];
    const fixed = orderByBeats([seg("a", "A", 0, 2), seg("e", "E", 2, 5), seg("f", "F", 0, 2)], plan)!;
    expect(fixed.map((s) => s.id)).toEqual(["a", "f", "e"]);
  });

  it("leaves a cut that is already in order alone", () => {
    expect(orderByBeats([seg("a", "A", 0, 2), seg("b", "B", 0, 3), seg("e", "E", 2, 5)], beats)).toBeNull();
  });
});

describe("the call to action stands alone and serves the business", () => {
  it("drops a generic ask, and no other line runs over the ask", () => {
    const text: EdlText[] = [
      { id: "o", at: 0, end: 2, text: "Every pizza", role: "opening" },
      { id: "m", at: 14, end: 19, text: "The cheese pull", role: "mid" },
      { id: "c", at: 17, end: 20, text: "Order for pickup in Tennessee", role: "cta" },
    ];
    expect(ctaAlone(text).find((t) => t.id === "m")!.end).toBe(17);
    const out = finishAutopilotCut(edlOf([seg("a", "A", 0, 2)], [{ id: "g", at: 17, end: 20, text: "Comment your favorite", role: "cta" }]), { montage: false, beats: [], track: null });
    expect(out.edl.text.some((t) => /comment your favorite/i.test(t.text))).toBe(false);
  });

  it("asks the model for one short ask built on the brand's own goals", () => {
    expect(makingLines({ kind: "process", beats }, "Local orders and catering at our Tennessee locations").join(" ")).toMatch(/Local orders and catering at our Tennessee locations/);
  });
});
