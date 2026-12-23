// Noah's founder clip after #600 (2026-12-13): "Keep everything I say" came back 50.8 s from 67.6 s with about 14 s of
// speech cut ("It's called SOCIA…"); the covered half had stretches of a small caption on black; a rubber stamp and a
// script ending broke "clean black and white"; a cover's start read as a frozen shot. These pin the fixes.
import { describe, expect, it } from "vitest";
import { asksCleanLook, asksKeepAll, bareCovers, cleanLook, commentWord, coverBeats, endsOnComment, keepEveryWord, lookDrift, stageCaptions, uncarried, withCommentEnding, wordsCut } from "./keepWords";
import { repairCut, technicalFindings } from "./finishedReview";
import { renderPlan } from "./renderCheck";
import { addScene, sanitizeScenes, withPictures, MAX_SCENES } from "./scenes";
import { timeline } from "./timeline";
import { clearLines, oneEndingAsk } from "./lineClear";
import type { Edl, TranscriptWord } from "./types";

const NOAH = "Make a 60 second ad for my app SOCIA from this clip. I'm talking to local business owners about why they should use it. Keep everything I say. Halfway through the camera points at my notebook, so don't show that part, use animated text and graphics over my voice instead. Clean black and white look, bold captions, modern motion graphics like a tech ad. End on the 25% off offer and telling people to comment SOCIA.";

// 67 s of talking: a phrase of 6 words every 4 s (0.4 s a word, two short sentences), with a 1.6 s pause between phrases.
const W: TranscriptWord[] = Array.from({ length: 16 }, (_, p) => Array.from({ length: 6 }, (_, k) => ({ text: k === 0 && p === 5 ? "SOCIA" : `w${p}x${k}${k === 2 || k === 5 ? "." : ""}`, startMs: p * 4000 + k * 400, endMs: p * 4000 + k * 400 + 350, confidence: 1 }))).flat();
const CLIP = { id: "c1", words: W, durationSec: 67.6 };
const seg = (id: string, a: number, b: number) => ({ id, clipId: "c1", in: a, out: b, role: "body" as const, note: "" });
// The model's cut: two stretches of the talk, about 14 s of it gone (20 to 34 s).
const cut = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 30, max: 60 }, segments: [{ ...seg("s1", 0, 20), role: "opener" }, seg("s2", 34, 64)], text: [{ id: "t1", at: 46, end: 50, text: "Comment SOCIA", role: "cta" }], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], brief: { asked: NOAH } as never, ...extra }) as Edl;
const review = [{ id: "c1", position: 0, durationSec: 67.6, words: W }];

describe("keep everything I say", () => {
  it("is read from the prompt, and only when asked", () => {
    expect(asksKeepAll(NOAH)).toBe(true);
    for (const p of ["keep every word", "don't cut any of my words", "Keep all of what I say", "please don't cut anything I say", "Keep everything I say in the video", "keep every word in the edit", "Keep everything I say, don't use any music", "Keep everything I say and don't use the notebook part"]) expect(asksKeepAll(p), p).toBe(true);
    for (const p of ["keep it short", "make a 60 second ad", "keep the best bits", "", null, "You don't have to keep everything I say, cut it to 30 seconds", "no need to keep every word", "include all that I say about pricing", "keep every word on screen short"]) expect(asksKeepAll(p), String(p)).toBe(false);
  });
  it("no word is cut: every phrase is back in, in the order said, only the pauses shortened", () => {
    expect(wordsCut(cut(), [CLIP])[0].words.length).toBeGreaterThan(0);
    const kept = keepEveryWord(cut(), [CLIP], 60)!;
    expect(wordsCut(kept.edl, [CLIP])).toEqual([]);
    expect(kept.edl.segments.map((s) => s.in)).toEqual([...kept.edl.segments.map((s) => s.in)].sort((a, b) => a - b));
    // Every word in; each 1.6 s pause cut to 0.3 s: 16 phrases of 2.35 s plus the 0.3 s pads.
    const dur = timeline(kept.edl).durationSec;
    expect(dur).toBeLessThan(67.6);
    expect(dur).toBeGreaterThan(60 * 0.6);
    expect(kept.edl.targetSec.max).toBeGreaterThanOrEqual(Math.ceil(dur));
    expect(kept.note).toMatch(/^You asked to keep everything you say, so every word is in and only the pauses are shortened\./);
    // The ending's line stays at the end.
    const cta = kept.edl.text[0];
    expect(cta.end).toBeCloseTo(dur, 1);
    expect(cta.end - cta.at).toBeCloseTo(4, 1);
  });
  it("when keeping every word runs past the length asked for, the words win and the cut says so", () => {
    const long = W.concat(Array.from({ length: 80 }, (_, k) => ({ text: `x${k}`, startMs: 67000 + k * 400, endMs: 67000 + k * 400 + 350, confidence: 1 })));
    const kept = keepEveryWord(cut(), [{ ...CLIP, words: long, durationSec: 110 }], 60)!;
    expect(wordsCut(kept.edl, [{ ...CLIP, words: long, durationSec: 110 }])).toEqual([]);
    expect(timeline(kept.edl).durationSec).toBeGreaterThan(60);
    expect(kept.note).toMatch(/longer than the 60 you asked for, because keeping every word comes first/);
  });
  it("a cut that already has every word is left alone", () => {
    const all = keepEveryWord(cut(), [CLIP], 60)!.edl;
    expect(keepEveryWord(all, [CLIP], 60)).toBeNull();
  });
  it("the finished-video check finds words cut and puts them back first", () => {
    expect(technicalFindings(cut(), review).map((f) => f.id)).toContain("words-cut");
    const r = repairCut(cut(), review);
    expect(wordsCut(r.edl, [CLIP])).toEqual([]);
    expect(r.fixed[0]).toMatch(/^every word you asked to keep is back in/);
    expect(r.left.map((f) => f.id)).not.toContain("words-cut");
    // Without the ask, a cut that leaves words out is the person's choice.
    expect(technicalFindings(cut({ brief: { asked: "make a 60 second ad" } as never }), review).map((f) => f.id)).not.toContain("words-cut");
  });
});

describe("keep everything with more than one clip, and the edges", () => {
  const B: TranscriptWord[] = [{ text: "look", startMs: 500, endMs: 900, confidence: 1 }];
  it("the order of the cut stays: a cutaway keeps its place, and each phrase goes with the cut nearest it", () => {
    const e = cut({ segments: [{ ...seg("s1", 0, 10), role: "opener" }, { id: "s2", clipId: "c2", in: 0, out: 3, role: "body", note: "" }, { ...seg("s3", 20, 30), role: "ending" }], text: [] });
    const kept = keepEveryWord(e, [CLIP, { id: "c2", words: [], durationSec: 5 }], null)!;
    const ids = kept.edl.segments.map((s) => s.clipId);
    const cut2 = ids.indexOf("c2");
    expect(cut2).toBeGreaterThan(0);
    expect(cut2).toBeLessThan(ids.length - 1);
    // Talking before the cutaway's place in the clip plays before it; talking after it, after.
    expect(Math.max(...kept.edl.segments.slice(0, cut2).map((s) => s.out))).toBeLessThanOrEqual(20);
    expect(Math.min(...kept.edl.segments.slice(cut2 + 1).map((s) => s.in))).toBeGreaterThanOrEqual(10);
    expect(wordsCut(kept.edl, [CLIP])).toEqual([]);
  });
  it("a lone short word is never a cut too short to see, and a clip with no length still cuts", () => {
    const one = keepEveryWord(cut({ segments: [{ ...seg("s1", 0.3, 1.2), clipId: "c2", role: "opener" }], text: [] }), [{ id: "c2", words: B, durationSec: 0 }], null);
    expect(one).toBeNull();
    const k = keepEveryWord(cut({ segments: [{ ...seg("s1", 2, 3), clipId: "c2", role: "opener" }], text: [] }), [{ id: "c2", words: B, durationSec: 0 }], null)!;
    expect(k.edl.segments[0].out - k.edl.segments[0].in).toBeGreaterThanOrEqual(0.7);
  });
  it("a clip that only plays muted was silenced on purpose: nothing is claimed back for it", () => {
    const e = cut({ segments: [{ ...seg("s1", 0, 10), role: "opener", volume: 0 }], text: [] });
    expect(wordsCut(e, [CLIP])).toEqual([]);
    expect(keepEveryWord(e, [CLIP], null)).toBeNull();
  });
  it("running past the length the cut aimed at is said even without a length in the prompt", () => {
    const k = keepEveryWord(cut({ targetSec: { min: 10, max: 30 } }), [CLIP], null)!;
    expect(k.note).toMatch(/longer than the 30 the cut was set to, because keeping every word comes first/);
  });
});

describe("covered footage gets a new beat every couple of seconds", () => {
  const covered = () => cut({ segments: [{ ...seg("s1", 0, 64), role: "opener" }], covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 64, why: "you asked not to show the notebook" }], text: [] });
  it("a covered stretch with nothing on screen for over 3 s is found", () => {
    expect(bareCovers(covered(), [CLIP])).toEqual([{ at: 36, end: 64 }]);
  });
  it("beats are whole short sentences said there, and don't count against the graphics cap", () => {
    const beats = coverBeats(covered(), [CLIP]);
    expect(beats.length).toBeGreaterThan(5);
    for (const b of beats) { expect(b.kind).toBe("line"); expect(b.beat).toBe(true); expect(b.text).toMatch(/^W\d+x\d/); expect(b.text.split(" ").length).toBeLessThanOrEqual(3); }
    const starts = beats.map((b) => b.atSec!);
    starts.slice(1).forEach((t, i) => expect(t - starts[i]).toBeLessThanOrEqual(4.01));
    const six = Array.from({ length: MAX_SCENES }, (_, i) => ({ id: `g${i}`, kind: "line", key: "", atSec: i, dur: 1, text: "x" }));
    expect(sanitizeScenes([...six, ...beats], new Set(["c1"]))?.length).toBe(MAX_SCENES + beats.length);
    expect(sanitizeScenes([...six, ...six], new Set(["c1"]))?.length).toBe(MAX_SCENES);
  });
  it("adding a graphic in the editor, or the graphics step, keeps the beats", () => {
    const e = covered();
    const beats = coverBeats(e, [CLIP]);
    const six = Array.from({ length: MAX_SCENES }, (_, i) => ({ id: `g${i}`, kind: "line" as const, key: "", atSec: i * 1.5, dur: 1, text: "x" }));
    const withAll = { ...e, scenes: [...six, ...beats] };
    const added = addScene(withAll, { c1: W }, { id: "new", kind: "line", key: "", atSec: 20, dur: 1, text: "mine" });
    expect(added.filter((c) => c.beat).length).toBe(beats.length);
    expect(added.some((c) => c.text === "mine")).toBe(true);
    expect(added.filter((c) => !c.beat).length).toBe(MAX_SCENES);
    expect(withPictures(withAll, [], { c1: W }).filter((c) => c.beat).length).toBe(beats.length);
  });
  it("the stage is a fallback: a graphic the model or the person puts over covered footage replaces the beats there", () => {
    const e = covered();
    const mine = { id: "g1", kind: "line" as const, key: "", atSec: 40, dur: 4, text: "mine" };
    // Designed first: no beat is made under it.
    const around = coverBeats({ ...e, scenes: [mine] }, [CLIP]);
    expect(around.some((b) => (b.atSec ?? 0) < 44 && (b.atSec ?? 0) + b.dur > 40)).toBe(false);
    // Designed after: the beats it lands on give way, the rest stay.
    const beats = coverBeats(e, [CLIP]);
    const added = addScene({ ...e, scenes: beats }, { c1: W }, mine);
    expect(added.some((c) => c.text === "mine")).toBe(true);
    expect(added.filter((c) => c.beat).some((b) => (b.atSec ?? 0) < 44 && (b.atSec ?? 0) + b.dur > 40)).toBe(false);
    expect(added.filter((c) => c.beat).length).toBeGreaterThan(0);
  });
  it("b-roll over a covered stretch is something on screen", () => {
    expect(bareCovers({ ...covered(), broll: [{ id: "b1", clipId: "c1", in: 0, out: 30, at: 36 }] as Edl["broll"] }, [CLIP])).toEqual([]);
  });
  it("the finished-video check adds them and nothing bare is left", () => {
    const r = repairCut(covered(), review);
    expect((r.edl.scenes ?? []).filter((c) => c.beat).length).toBeGreaterThan(5);
    expect(r.left.filter((f) => f.id.startsWith("cover-bare"))).toEqual([]);
  });
  it("a join under a cover is not probed for a frozen shot", () => {
    const e = cut({ covers: [{ id: "cover-1", clipId: "c1", start: 34, end: 64, why: "x" }] });
    expect(renderPlan(e).probes.filter((p) => p.kind === "join")).toEqual([]);
    expect(renderPlan(cut()).probes.filter((p) => p.kind === "join").length).toBeGreaterThan(0);
  });
});

describe("a clean look stays one look", () => {
  it("is read from the prompt", () => {
    expect(asksCleanLook(NOAH)).toBe(true);
    expect(asksCleanLook("make it fun and colourful")).toBe(false);
  });
  it("a rubber stamp and a script ending are found and set plain", () => {
    const e = cut({ scenes: [{ id: "g1", kind: "effect", fx: "stamp", key: "", atSec: 50, dur: 2, text: "25% OFF" }] as Edl["scenes"], endCard: { location: "", cta: "Comment SOCIA", site: "" }, style: { font: "kaushan", accent: "#ffffff", textBox: "none", captions: { position: "lower", size: "l", box: false, uppercase: false } } as never });
    expect(lookDrift(e, true)).toEqual(["a rubber stamp graphic", "a script font", "a script ending"]);
    const c = cleanLook(e, true);
    expect(c.scenes?.[0]).toMatchObject({ kind: "line", text: "25% OFF", atSec: 50 });
    expect(c.style?.font).toBe("montserrat");
    expect(c.endCard?.look).toBe("bold");
    expect(lookDrift(c, false)).toEqual([]);
    expect(technicalFindings(e, review).map((f) => f.id)).toContain("look-drift");
  });
});

describe("the comment the person asked for is how the video ends (2026-12-13 founder run)", () => {
  it("reads the word to comment, and nothing when there is none or it is turned down", () => {
    expect(commentWord(NOAH)).toBe("SOCIA");
    expect(commentWord("Make an ad. Comment SOCIA for the link")).toBe("SOCIA");
    expect(commentWord("ask viewers to COMMENT socia", ["SOCIA"])).toBe("socia");
    expect(commentWord("tell people to comment 'menu' for the full list")).toBe("menu");
    expect(commentWord("ask them to comment below")).toBeNull();
    expect(commentWord("don't ask people to comment SOCIA")).toBeNull();
    expect(commentWord("a calm video of the shop")).toBeNull();
    // "Comment" that isn't an ask for a word (sentinel, 2026-12-13): nothing, so no finding and no card rewritten.
    for (const p of ["Ask people to COMMENT BELOW", "MAKE PEOPLE COMMENT ABOUT THE FOOD", "Reply to every comment in the video", "make people comment about their favourite dish", "ask them to comment what they think", "show a comment from a customer", "pin the top comment under the post", "comment '25%' for the deal", "make people comment socia"]) {
      expect(commentWord(p), p).toBeNull();
    }
  });
  it("a cut with no comment ending gets the bold one, kept to the last frame, in the brand's spelling", () => {
    const e = withCommentEnding(cut({ text: [], endCard: undefined, spellings: ["SOCIA"] }), "make people comment socia")!;
    // A person's own ending is kept when they didn't ask for a comment.
    expect(withCommentEnding(cut({ text: [], endCard: { location: "", site: "", cta: "Book a table" } }), "Reply to every comment in the video")).toBeNull();
    expect(e.endCard).toMatchObject({ cta: "Comment SOCIA", look: "bold" });
    // One already there is left alone, on the card or as the closing line.
    expect(withCommentEnding({ ...e }, NOAH)).toBeNull();
    expect(withCommentEnding(cut(), NOAH)).toBeNull();
  });
  it("the finished-video check finds it missing and puts it back", () => {
    const r = repairCut(cut({ text: [], endCard: undefined }), review);
    expect(r.edl.endCard).toMatchObject({ cta: "Comment SOCIA", look: "bold" });
    expect(r.left.some((f) => f.id === "comment-ending")).toBe(false);
  });
});

describe("in the clean look the model's short lines are bold headlines, not small captions", () => {
  it("a short caption-look line becomes a headline; a long one and the ask stay as they are", () => {
    const e = cut({ text: [
      { id: "a", at: 1, end: 3, text: "Your entire social media team", role: "mid", presetId: "caption_bar" },
      { id: "b", at: 4, end: 6, text: "A sentence that is far too long to set as one big bold headline here", role: "mid", presetId: "caption_bar" },
      { id: "c", at: 46, end: 50, text: "Comment SOCIA", role: "cta", presetId: "caption_bar" },
    ] });
    expect(lookDrift(e)).toContain("small text lines");
    const out = cleanLook(e).text;
    expect(out.map((t) => t.presetId)).toEqual(["hook_title", "caption_bar", "caption_bar"]);
    // No slot is written (live type places it above the captions); a line on screen with another stays as it was.
    expect(out[0].slot).toBeUndefined();
  });
  it("a short line on screen with another is neither flagged nor changed, so the check clears (sentinel, 2026-12-13)", () => {
    const e = cut({ text: [
      { id: "t1", role: "opener", at: 0, end: 3, text: "Wait for it", presetId: "hook_title" },
      { id: "t2", role: "mid", at: 2, end: 4, text: "Your entire social media team", presetId: "caption_bar" },
    ] as Edl["text"] });
    expect(lookDrift(e)).toEqual([]);
    expect(cleanLook(e).text.map((t) => t.presetId)).toEqual(["hook_title", "caption_bar"]);
    expect(lookDrift(cleanLook(e))).toEqual([]);
  });
});

describe("once the stage is made, a covered stretch still bare is still found (sentinel, 2026-12-13)", () => {
  const covered = () => cut({ segments: [{ ...seg("s1", 0, 64), role: "opener" }], covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 64, why: "x" }], text: [] });
  const beat = { id: "b1", kind: "line" as const, key: "", atSec: 36, dur: 1.5, text: "Something", beat: true as const };
  it("where words are said under captions, the captions carry it", () => {
    expect(uncarried({ ...covered(), scenes: [beat] }, [CLIP])).toEqual([]);
  });
  it("a stretch with nothing said for over 3 s is bare", () => {
    const quiet = { ...CLIP, words: W.filter((w) => w.startMs < 44000 || w.startMs > 52000) };
    expect(uncarried({ ...covered(), scenes: [beat] }, [quiet]).length).toBeGreaterThan(0);
  });
  it("with captions off, or on a cover the stage never reached, it is bare", () => {
    expect(uncarried({ ...covered(), scenes: [beat], captions: null }, [CLIP]).length).toBeGreaterThan(0);
    const two = { ...covered(), covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 44, why: "x" }, { id: "cover-2", clipId: "c1", start: 50, end: 64, why: "x" }], scenes: [beat] };
    expect(uncarried(two, [CLIP]).some((g) => g.at >= 50)).toBe(true);
  });
});

describe("what the stage leaves bare over covered footage, the words fill large in the middle (founder ad, 2026-12-13)", () => {
  const covered = () => cut({ segments: [{ ...seg("s1", 0, 64), role: "opener" }], covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 64, why: "x" }], text: [] });
  it("captions that come on in a bare covered stretch are set as Word pop, for that caption alone", () => {
    const e = stageCaptions(covered(), [CLIP])!;
    const keys = Object.keys(e.captionOverrides ?? {});
    expect(keys.length).toBeGreaterThan(5);
    expect(Object.values(e.captionOverrides!).every((o) => o.preset === "pop")).toBe(true);
    // Never on the picture: every one starts inside the cover.
    expect(keys.every((k) => Number(k.split("@")[1]) / 1000 >= 35.9)).toBe(true);
    expect(e.style).toEqual(covered().style);
  });
  it("where a graphic is up, the caption keeps its own look; one the person styled is left alone", () => {
    const beat = { id: "b1", kind: "line" as const, key: "", atSec: 36, dur: 28, text: "Something", beat: true as const };
    expect(stageCaptions({ ...covered(), scenes: [beat] }, [CLIP])).toBeNull();
    const first = Object.keys(stageCaptions(covered(), [CLIP])!.captionOverrides!)[0];
    const mine = stageCaptions({ ...covered(), captionOverrides: { [first]: { preset: "karaoke" } } }, [CLIP])!;
    expect(mine.captionOverrides![first]).toEqual({ preset: "karaoke" });
  });
  it("nothing with the captions off", () => {
    expect(stageCaptions({ ...covered(), captions: null }, [CLIP])).toBeNull();
  });
});

// Both founder ads of 2026-12-21 showed "Comment SOCIA" twice at the end: a designed graphic, and the ending card on
// top of it in another typeface. The ask is shown once: the graphic stays and the card's ask goes.
describe("the ask is shown once at the ending", () => {
  const words = { c1: W };
  const carded = (extra: Partial<Edl> = {}) => cut({ text: [], endCard: { location: "", site: "", cta: "Comment SOCIA", look: "bold" }, ...extra });
  const total = timeline(carded()).durationSec;
  const graphic = (atSec: number, dur = 2.8) => ({ id: "motion-5", kind: "line" as const, key: "", atSec, dur, text: "", motion: { v: 1, dur, layers: [{ id: "a", type: "text", text: "COMMENT" }, { id: "b", type: "text", text: "SOCIA" }] } });

  it("a graphic showing the same ask as the card comes in takes the card out, and says so", () => {
    const e = carded({ scenes: [graphic(total - 3)] as never });
    const r = oneEndingAsk(e, words);
    expect(r.edl.endCard).toBeUndefined();
    expect(r.note).toContain("Comment SOCIA");
    expect(clearLines(e, words).edl.endCard).toBeUndefined();
  });

  it("the finished check does not put the card back on top of the graphic", () => {
    const r = repairCut(oneEndingAsk(carded({ scenes: [graphic(total - 3)] as never }), words).edl, review);
    expect(r.edl.endCard).toBeUndefined();
    expect(r.left.some((f) => f.id === "comment-ending")).toBe(false);
  });

  it("a card with a place on it keeps the place", () => {
    const r = oneEndingAsk(carded({ endCard: { location: "Nashville, Tennessee", site: "", cta: "Comment SOCIA" }, scenes: [graphic(total - 3)] as never }), words);
    expect(r.edl.endCard).toMatchObject({ location: "Nashville, Tennessee", cta: "" });
  });

  it("a graphic that ended well before the card, or shows other words, leaves the card alone", () => {
    const early = carded({ scenes: [graphic(10)] as never });
    expect(oneEndingAsk(early, words)).toEqual({ edl: early, note: null });
    const other = carded({ scenes: [{ ...graphic(total - 3), motion: { v: 1, dur: 2.8, layers: [{ id: "a", type: "text", text: "25% off" }] } }] as never });
    expect(oneEndingAsk(other, words).edl).toBe(other);
  });

  it("a cut with no graphics is returned as it was", () => {
    const e = carded();
    expect(oneEndingAsk(e, words).edl).toBe(e);
  });

  it("a card with a website on it keeps the website", () => {
    const r = oneEndingAsk(carded({ endCard: { location: "", site: "sociaos.com", cta: "Comment SOCIA" }, scenes: [graphic(total - 3)] as never }), words);
    expect(r.edl.endCard).toMatchObject({ site: "sociaos.com", cta: "" });
  });

  it("the same words early in the video are not the ending: the finished check still adds the ask", () => {
    const early = cut({ text: [], scenes: [graphic(5)] as never });
    expect(endsOnComment(early, "SOCIA", words)).toBe(false);
    expect(endsOnComment(cut({ text: [], scenes: [graphic(total - 3)] as never }), "SOCIA", words)).toBe(true);
    // Without the transcripts nothing can be placed in time, so no graphic counts.
    expect(endsOnComment(cut({ text: [], scenes: [graphic(total - 3)] as never }), "SOCIA")).toBe(false);
    // The whole way through: asked to comment SOCIA, shown only five seconds in, the video still ends on the ask.
    const asked = { ...early, brief: { prompt: "End by asking people to comment SOCIA" } } as Edl;
    const r = repairCut(asked, review);
    expect(r.edl.endCard?.cta).toBe("Comment SOCIA");
  });

  it("a graphic that only shares letters with the ask doesn't count", () => {
    const near = (layers: string[]) => cut({ text: [], scenes: [{ ...graphic(total - 3), motion: { v: 1, dur: 2.8, layers: layers.map((text, i) => ({ id: `l${i}`, type: "text", text })) } }] as never });
    expect(endsOnComment(near(["Comments", "SOCIA tips"]), "SOCIA", words)).toBe(false);
    expect(endsOnComment(near(["Comment", "SOCIAL media"]), "SOCIA", words)).toBe(false);
    expect(endsOnComment(near(["Comment “SOCIA”"]), "socia", words)).toBe(true);
  });
});
