// A fixed cut request for the editing model (pass 3, opportunityEdl), test-only:
// one talking clip and one silent clip, a brief, an account. The parity test
// (opportunityEdl.parity.test.ts) and the editing knowledge demonstration
// (lib/editingKnowledge/aiEditor.test.ts) hand it to the model call with
// @/lib/anthropic mocked, and read what the model would have been sent.

import type { AccountContext, ClipInput } from "./analysis";
import type { ClipCard, Opportunity } from "./types";

const card = (over: Partial<ClipCard>): ClipCard => ({
  subject: "a person at a counter", setting: "a small kitchen", action: "talking to camera", people: "one",
  moments: [{ start: 0.5, end: 4, label: "the opening line", strength: "strong", why: "a spoken hook", sound: true }],
  speech: { present: true, summary: "TEST speaker explains the dish", hookLine: "this is the one" },
  quality: { visual: "ok", audio: "ok", notes: [] }, tags: ["talking head"], openerCandidate: true,
  model: "test", createdAt: "2026-11-29T00:00:00.000Z", ...over,
});

const words = "this is the one dish we make every single morning at six".split(" ")
  .map((text, i) => ({ text, startMs: 500 + i * 350, endMs: 800 + i * 350, confidence: 0.9 }));

export const FIXTURE_CLIPS: ClipInput[] = [
  {
    id: "clip-a", position: 1, name: "a.mp4", durationSec: 8, recordedAt: null, facts: null,
    transcript: { provider: "test", language: "en", text: words.map((w) => w.text).join(" "), words, durationMs: 8000, createdAt: "2026-11-29T00:00:00.000Z" },
    frames: [{ t: 1, url: "https://example.test/a-1.jpg" }, { t: 5, url: "https://example.test/a-5.jpg" }],
    card: card({}),
  },
  {
    id: "clip-b", position: 2, name: "b.mp4", durationSec: 6, recordedAt: null, facts: null, transcript: null,
    frames: [{ t: 2, url: "https://example.test/b-2.jpg" }],
    card: card({ action: "plating the dish", people: "none", speech: { present: false, summary: "", hookLine: null }, tags: ["b-roll"], openerCandidate: false }),
  },
];

export const FIXTURE_OPP: Opportunity = {
  idx: -2, title: "The morning dish", angle: "The person explains the dish they make every morning.",
  clipIds: ["clip-a", "clip-b"],
  moments: [{ clipId: "clip-a", start: 0.5, end: 4 }, { clipId: "clip-b", start: 1, end: 4 }],
  opener: { clipId: "clip-a", start: 0.5, end: 2.5, why: "the spoken hook" }, cta: null,
  evidence: { clips: 2, usableSec: 7, distinctMoments: 2, hasOpener: true, hasSpeech: true },
  strength: "strong",
};

export const FIXTURE_ACCT: AccountContext = {
  niche: "TEST cafe", location: "Nashville, Tennessee", goals: "More visits on weekday mornings", brand: null, ownerId: "u-test",
  learned: null, playbook: null, audio: null,
};

export const FIXTURE_BRIEF = "A short video of me explaining our morning dish, then the plate.";
