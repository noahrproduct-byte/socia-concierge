// How often speech and music are likely across a brand's own videos (lib/editingDna/audioPatterns.ts). Pure; every
// row here is made up.

import { describe, expect, it } from "vitest";
import { AUDIO_NOTES, LIKELY, NOT_LIKELY, audioPatternsFrom, audioPatternsOf, type AudioPatterns } from "./audioPatterns";
import { MEASURE_LIMITS } from "./measure";
import { PATTERN_RULE } from "./patterns";

type Heard = { speech?: boolean; music?: boolean };
const measured = (h: Heard) => ({
  hasAudio: true, silenceShare: 0.1,
  ...(h.speech != null ? { speechLikely: h.speech, speechGlideShare: h.speech ? 0.3 : 0.01 } : {}),
  ...(h.music != null ? { musicLikely: h.music, musicScore: h.music ? 0.7 : 0.2 } : {}),
});
let n = 0;
const row = (h: Heard, over: Record<string, unknown> = {}) => {
  n++;
  return { id: `v${n}`, origin: "connected" as const, fingerprint: `f${n}`.padEnd(64, "0"), excludedAt: null, createdAt: `2026-11-${String(n).padStart(2, "0")}T00:00:00.000Z`, analysisStatus: "completed" as const, measurements: measured(h), publishedAt: `2026-10-${String(n).padStart(2, "0")}T00:00:00.000Z`, ...over };
};
const of = (r: AudioPatterns, kind: "speech" | "music") => r.patterns.find((p) => p.kind === kind);

describe("whether speech and music are likely, across a brand's own videos", () => {
  it("counts N of M by the detectors' judgements, with the usual rule and confidence word, and says likely every time", () => {
    const rows = [row({ speech: true, music: false }), row({ speech: true, music: true }), row({ speech: true, music: false }), row({ speech: true, music: false }), row({ speech: false, music: false })];
    const r = audioPatternsOf(rows as never);
    expect(r.videos).toBe(5);
    expect(of(r, "speech")).toMatchObject({ property: "speechLikely", status: "observed", usual: true, value: LIKELY, seen: 4, of: 5, confidence: "medium", agreeing: ["v1", "v2", "v3", "v4"], differing: ["v5"], counts: [{ value: LIKELY, videos: 4 }, { value: NOT_LIKELY, videos: 1 }] });
    expect(of(r, "speech")!.says).toBe("Speech is likely in 4 of 5 videos, by a detector's judgement of the sound.");
    expect(of(r, "music")).toMatchObject({ property: "musicLikely", usual: false, value: null, seen: 1, of: 5, confidence: "low", agreeing: ["v2"] });
    expect(of(r, "music")!.says).toBe("Music is likely in 1 of 5 videos, by a detector's judgement of the sound.");
    // What the judgements are, in the detectors' own terms, is always said.
    expect(r.notes).toEqual(expect.arrayContaining([AUDIO_NOTES.basis, MEASURE_LIMITS.speech, MEASURE_LIMITS.music]));
  });

  it("never says a video has or lacks speech or music, and 'not likely' is never a usual value", () => {
    const none = audioPatternsFrom([1, 2, 3, 4, 5].map((i) => ({ id: `n${i}`, publishedAt: null, measurements: measured({ speech: false, music: false }) })));
    expect(of(none, "speech")).toMatchObject({ usual: false, value: null, seen: 0, of: 5, confidence: "low", agreeing: [] });
    expect(of(none, "speech")!.says).toBe("Speech is likely in none of 5 videos, by a detector's judgement of the sound.");
    const all = audioPatternsFrom([1, 2, 3].map((i) => ({ id: `a${i}`, publishedAt: null, measurements: measured({ speech: true, music: true }) })));
    for (const r of [none, all]) for (const text of [...r.patterns.map((p) => p.says), ...r.notes]) {
      expect(text).not.toMatch(/\bhas (speech|music)\b|\bno (speech|music)\b|\bwithout (speech|music)\b/i);
      expect(text).not.toMatch(/—/);
    }
    for (const p of [...none.patterns, ...all.patterns]) expect(p.says).toMatch(/ is likely in /);
  });

  it("the same thresholds as every other pattern: three videos at least, usual at three in five, high at eight and three in four", () => {
    const at = (likely: number, total: number) => of(audioPatternsFrom(Array.from({ length: total }, (_, i) => ({ id: `x${i}`, publishedAt: null, measurements: measured({ speech: i < likely }) }))), "speech");
    expect(PATTERN_RULE.minVideos).toBe(3);
    expect(at(2, 2)).toBeUndefined();
    expect(at(3, 5)).toMatchObject({ usual: true, value: LIKELY, confidence: "medium" });
    expect(at(2, 5)).toMatchObject({ usual: false, value: null, confidence: "low" });
    expect(at(3, 3)).toMatchObject({ usual: true, confidence: "low" });
    expect(at(6, 8)).toMatchObject({ usual: true, confidence: "high" });
    expect(at(5, 8)).toMatchObject({ usual: true, confidence: "medium" });
  });

  it("a video with no judgement on record is not counted for it, and that is said; too few judged makes no pattern", () => {
    const rows = [row({ speech: true, music: true }), row({ music: true }), row({ music: false }), { ...row({}), measurements: { hasAudio: false } }];
    const r = audioPatternsOf(rows as never);
    expect(r.videos).toBe(4);
    expect(of(r, "speech")).toBeUndefined();
    expect(r.notes).toEqual(expect.arrayContaining([AUDIO_NOTES.notJudged("speech", 3, 4), AUDIO_NOTES.tooFew("speech", 1), AUDIO_NOTES.notJudged("music", 1, 4)]));
    expect(of(r, "music")).toMatchObject({ seen: 2, of: 3 });
    expect(AUDIO_NOTES.tooFew("music", 0)).toBe("Whether music is likely was judged for none of the videos, so no pattern is stated for it.");
    expect(AUDIO_NOTES.notJudged("speech", 1, 4)).toBe("1 of the 4 videos counted has no judgement of whether speech is likely on record, so it is not counted for speech.");
  });

  it("counts the same evidence as the measured patterns: the brand's own, each file once, none taken out, only what was read", () => {
    const own = [row({ speech: true }), row({ speech: true }), row({ speech: true })];
    const rows = [
      ...own,
      row({ speech: false }, { origin: "selected_reference" }),
      row({ speech: false }, { excludedAt: "2026-12-01T00:00:00.000Z" }),
      row({ speech: false }, { analysisStatus: "failed" }),
      // The same file as the first, stored later under another post: one video.
      row({ speech: false }, { fingerprint: own[0].fingerprint }),
    ];
    const r = audioPatternsOf(rows as never);
    expect([r.videos, of(r, "speech")?.seen, of(r, "speech")?.of]).toEqual([3, 3, 3]);
  });

  it("says which it is when there is nothing to count", () => {
    expect(audioPatternsOf([])).toEqual({ videos: 0, patterns: [], notes: [AUDIO_NOTES.noneRead] });
    expect(audioPatternsOf([row({ speech: true }, { excludedAt: "2026-12-01T00:00:00.000Z" })] as never)).toEqual({ videos: 0, patterns: [], notes: [AUDIO_NOTES.allTakenOut] });
    expect(audioPatternsFrom(null as never)).toEqual({ videos: 0, patterns: [], notes: [AUDIO_NOTES.noneRead] });
  });

  it("recency is of the newest third of the dated videos judged", () => {
    const vids = Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, publishedAt: `2026-10-0${i + 1}T00:00:00.000Z`, measurements: measured({ speech: i >= 4 }) }));
    expect(of(audioPatternsFrom(vids), "speech")!.recent).toEqual({ seen: 2, of: 2 });
  });

  it("a damaged entry is passed over, never thrown on", () => {
    const r = audioPatternsFrom([null, { id: "d1", publishedAt: null, measurements: null }, { id: "d2", publishedAt: null, measurements: { speechLikely: "yes" } }] as never);
    expect(r.patterns).toEqual([]);
  });
});
