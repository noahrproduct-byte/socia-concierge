// Readiness: SOCIA's rules for when a video opportunity is worth making, decided in code from what the discovery
// pass proposed and what the clips' observations say, so the decision is the same every time and can be tested.
// No fixed number of clips: a video is ready when its story is complete (an opening, what happens, an ending) from
// footage that is good enough. Pure.
import type { Observation } from "./observations";
import type { Beat, MissingShot, OppStatus, ReusePref } from "./types";

export type Proposal = {
  key: string;
  title: string;
  kind: string | null;
  hook: string | null;
  story: string | null;
  beats: Beat[];
  missing: MissingShot[];
  /** What the footage already covers, in a few words ("preparation footage"), for the filming recommendation. */
  have: string | null;
  /** The concept key of a video already made that this one would repeat. */
  sameAs: string | null;
  qualityIssue: string | null;
  planIndex: number | null;
};

export type Decision = { status: OppStatus; reason: string; recommendation: string | null };

/** Shortest story worth posting, in seconds of picked moments. */
export const MIN_STORY_SEC = 6;

const sumSec = (beats: Beat[]) => beats.reduce((a, b) => a + (b.end - b.start), 0);

export function decide(p: Proposal, obs: Map<string, Observation>, made: { keys: Set<string>; clipUse: Map<string, number> }, reuse: ReusePref): Decision {
  const beats = p.beats.filter((b) => obs.has(b.clipId));
  const clips = Array.from(new Set(beats.map((b) => b.clipId))).map((id) => obs.get(id)!);
  const essential = p.missing.filter((m) => m.essential);

  // Already made: the same concept, or a video whose every clip is already in a made video when reuse is off.
  if (made.keys.has(p.key) || (p.sameAs && made.keys.has(p.sameAs))) return { status: "covered", reason: "A video like this was already made from this footage.", recommendation: null };
  if (reuse === "never" && clips.length && clips.every((c) => (made.clipUse.get(c.clipId) ?? 0) > 0)) {
    return { status: "covered", reason: "Every clip it needs is already in another video, and you asked SOCIA not to reuse footage.", recommendation: null };
  }

  if (!beats.length) return { status: "needs_footage", reason: "None of your clips fits this video yet.", recommendation: recommend(essential[0] ?? p.missing[0] ?? null, p.have) };

  // Quality: weak footage is never turned into a video just because there is enough of it.
  const usable = clips.filter((c) => c.quality !== "poor" && c.feedback !== "weak");
  const poorShare = 1 - usable.length / clips.length;
  if (poorShare > 0.5 || (p.qualityIssue && usable.length < 2)) {
    const weak = clips.find((c) => c.quality === "poor" || c.feedback === "weak");
    return {
      status: "low_quality",
      reason: p.qualityIssue ?? `Most of the clips it needs are too ${weak?.qualityNotes[0] ?? "weak"} to use.`,
      recommendation: weak ? `Record "${weak.subject}" again in better light, holding the phone steady. The rest of the video can stay as it is.` : null,
    };
  }

  const hasHook = beats.some((b) => b.role === "hook") || clips.some((c) => c.hook);
  const hasPayoff = beats.some((b) => b.role === "payoff") || p.kind === "talking" || p.kind === "list";
  const seconds = sumSec(beats);

  if (essential.length >= 2 || seconds < MIN_STORY_SEC / 2) {
    return { status: "needs_footage", reason: `It still needs ${essential.length >= 2 ? `${essential.length} shots` : "more footage"} before it can tell the whole story.`, recommendation: recommend(essential[0] ?? p.missing[0] ?? null, p.have) };
  }
  if (essential.length === 1) {
    return { status: "almost", reason: "One shot away.", recommendation: recommend(essential[0], p.have) };
  }
  if (!hasHook || !hasPayoff || seconds < MIN_STORY_SEC) {
    const gap = !hasHook ? "an opening shot that grabs attention" : !hasPayoff ? "an ending that shows the result" : "a few more seconds of footage";
    const shot: MissingShot = p.missing[0] ?? { shot: gap, seconds: 3, why: "", essential: true };
    return { status: "almost", reason: `It needs ${gap}.`, recommendation: recommend(shot, p.have) };
  }
  return { status: "ready", reason: `${clips.length} clip${clips.length === 1 ? "" : "s"} cover the whole story.`, recommendation: null };
}

/**
 * The filming recommendation: the missing shot as a plain instruction, and what SOCIA already has, so the customer
 * knows this is the only thing to film. "Record a five-second close-up of the finished pizza being sliced. I already
 * have enough preparation footage to make the rest of the video."
 */
export function recommend(shot: MissingShot | null, have: string | null): string | null {
  if (!shot) return null;
  const words = lowerFirst(shot.shot.replace(/^(record|film|shoot|capture)\s+/i, "").replace(/\.$/, "").trim());
  // "a close-up of the slice" becomes "a five-second close-up of the slice"; a shot that already says how long stays.
  const timed = /^\d|^(one|two|three|four|five|six|seven|eight|nine|ten)\b|\bseconds?\b/i.test(words);
  const lead = timed ? words : /^(a|an)\s+/i.test(words) ? `${secondsWord(shot.seconds)} ${words.replace(/^(a|an)\s+/i, "")}` : `${secondsWord(shot.seconds)} shot of ${words}`;
  const first = `Record ${lead}.`;
  return have ? `${first} I already have enough ${have.replace(/\.$/, "")} to make the rest of the video.` : first;
}

const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const secondsWord = (s: number) => `a ${s <= 10 ? NUM[s] : String(s)}-second`;
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** The footage an opportunity rests on, as one string: when it changes, the opportunity is looked at again and may notify again. */
export function footageSig(beats: Beat[], missing: MissingShot[]): string {
  const b = beats.map((x) => `${x.clipId}:${x.start}-${x.end}`).sort().join(",");
  const m = missing.filter((x) => x.essential).map((x) => x.shot.toLowerCase()).sort().join("|");
  let h = 0;
  for (const ch of `${b}#${m}`) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * What happens to an opportunity already saved when the discovery pass runs again. The customer's and creation's
 * statuses (dismissed, creating, created, failed) are never changed by discovery. An open one the pass no longer
 * proposes becomes No longer relevant.
 */
export function nextStatus(current: OppStatus | null, decided: OppStatus | null): OppStatus | null {
  if (current === "dismissed" || current === "creating" || current === "created") return null;
  if (current === "failed") return decided === "ready" ? null : decided;
  if (decided == null) return current && current !== "stale" ? "stale" : null;
  return decided === current ? null : decided;
}
