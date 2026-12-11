// The checks for the combinations built across workstreams at the integration step (../seed/research/combinations.ts),
// built with ../techniqueChecks.ts's tools. Each line is about what is seen and heard together, so none is measured
// on the cut's data. Pure.

import type { CheckTools, Rule } from "../techniqueChecks";

export function integrationChecks(t: CheckTools): Record<string, Record<string, Rule>> {
  const { nc, PICTURE, SOUND } = t;
  return {
    "emphasis-on-a-key-line": {
      "The punch-in, the highlighted word and the lead of the voice fall on the same line": nc("Caption emphasis is laid out when the video is drawn and the voice's lead in the mix is heard, so the cut's data cannot show the three on one line."),
    },
    "build-to-the-reveal": {
      "The shots shorten toward the reveal, the music lifts on it, and the reveal is held": SOUND,
    },
    "product-detail-moment": {
      "The close-up, its sound and its text name one detail together": PICTURE,
    },
    "space-around-the-payoff": {
      "Before the payoff the music drops while the room sound stays, and the payoff is held after it lands": SOUND,
    },
  };
}
