// The panel "Make a video your way" as the server first draws it, with no kinds of video offered: the markup must be
// exactly what it was before "Kind of video" existed (base commit ba1c977b). The snapshot was written by this test
// against that commit's own components/studio/BriefPanel.tsx (put in place with `git show ba1c977b:<path>`) and is
// compared, unchanged, with the panel now. The chooser itself is drawn only where kinds are offered (KindOfVideo).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BriefPanel from "./BriefPanel";

describe("Make a video your way, with no kinds of video offered", () => {
  it("draws exactly what it drew before the kind chooser, on every plan state and with or without clips", async () => {
    const out = [true, false, null].flatMap((canMake) => [null, "p-test"].map((projectId) => ({
      canMake, projectId,
      html: renderToStaticMarkup(createElement(BriefPanel, { projectId, viewerId: "v-test", canMake, onOpen: () => {} })),
    })));
    await expect(JSON.stringify(out, null, 2)).toMatchFileSnapshot("./__snapshots__/BriefPanel.no-kinds.json");
  });
});
