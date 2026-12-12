// How the research workstreams' checks are keyed after the integration step merged duplicate entries (2026-12-07).
// Pure data, with no import of the seed: ../techniqueChecks.ts is loaded on the cut server's path (through
// lib/creativeDecision/editorRules.ts), and the research seed (../seed/research/) must not be. ../seed/research/index.test.ts
// checks that this file says exactly what ../seed/research/index.ts does (RESEARCH_RENAMES, and each merged entry's
// evaluation lines).

/** Each research entry merged into another, and the one kept (../seed/research/index.ts RESEARCH_MERGES). */
export const MERGED_INTO: Readonly<Record<string, string>> = {
  "j-cut-audio-leads-picture": "j-cut-leads-the-next-shot",
  "j-cut-previews-the-next-shot": "j-cut-leads-the-next-shot",
  "cut-for-emotion-then-story-then-rhythm": "rule-of-six-priority",
  "six-criteria-priority": "rule-of-six-priority",
  "emotion-first-cut-criterion": "rule-of-six-priority",
  "continuity-and-the-line": "keep-screen-direction",
  "reframe-landscape-to-vertical-by-subject": "reframe-horizontal-for-vertical",
  "design-for-sound-off": "native-sound-and-captions",
  "opening-must-read-without-sound": "hook-works-without-sound",
  "plan-the-text-zone-first": "safe-zone-by-platform-ui",
  "music-rights-by-account-type": "music-rights-by-platform",
  "platform-audio-rights": "music-rights-by-platform",
  "platform-sound-rights-and-trending": "music-rights-by-platform",
  "l-cut-for-a-spoken-line": "l-cut-voice-carries-over",
  "l-cut-carries-feeling-over": "l-cut-voice-carries-over",
  "keep-the-eye-where-it-is": "eye-trace-continuity",
  "cover-a-jump-with-a-cutaway": "cut-to-a-different-angle-or-size",
  "silence-before-payoff": "silence-at-the-feeling",
  "audio-loop-or-bookend": "loop-or-clean-end",
  "screen-demo": "screen-demo-that-explains",
};

/** The evaluation lines of merged entries that the entry kept does not carry (said once there, in other words): their checks are not keyed. */
export const LINES_NOT_KEPT: Readonly<Record<string, readonly string[]>> = {
  "j-cut-leads-the-next-shot": [
    "A shot's sound starts before its picture",
    "The next shot's sound starts before its picture",
  ],
  "rule-of-six-priority": [
    "Each cut serves the moment's feeling and story before its continuity",
    "The reason for each contested choice can be stated in these criteria",
  ],
  "keep-screen-direction": [
    "A subject keeps its screen direction across cuts unless the cross is shown",
  ],
  "reframe-horizontal-for-vertical": [
    "The subject stays in the vertical frame throughout the shot",
  ],
  "music-rights-by-platform": [
    "The track comes from a library the account type may use on the platform it is posted to",
    "The track comes from a library the account's platform and type may use",
  ],
  "eye-trace-continuity": [
    "The subject sits in about the same region on both sides of each cut",
  ],
  "cut-to-a-different-angle-or-size": [
    "Each jump cut (two pieces of one clip joined by a hard cut) is covered by B-roll over the join or a change of framing",
  ],
  "silence-at-the-feeling": [
    "Before a payoff, the music stops or drops to a bed and returns at it",
  ],
};
