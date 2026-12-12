import { describe, expect, it } from "vitest";
import type { VideoStyle } from "../videoStyle";
import { briefIntent } from "./briefIntent";
import { paceOfCuts, sheetFromVideoStyle, styleLines, templateById, withStyle, edlStyleFromVideoStyle, STYLE_TEMPLATES } from "./styleTemplates";

const vs = {
  version: 1, read_at: "2026-11-28T00:00:00Z",
  sources: [{ id: "a", from: "own" }, { id: "b", from: "competitor" }],
  measured: { own: { seconds: 31, cutsPer10s: 2, palette: [] }, competitors: { seconds: 20, cutsPer10s: 8 } },
  identity: { background: "#101010", text: "#FFFFFF", accent: "#FFD60A", palette: [], font: "condensed", type: "Bold capitals in the middle", logo: { spot: "none", what: "" }, characters: "", stage: "", formats: [] },
  structure: { hooks: ["A question in the first second"], pacing: "A cut on every sentence.", spines: [], endings: ["One ask"] },
  limitations: [], confirmed_at: null,
} as unknown as VideoStyle;

describe("the account's own style as a sheet", () => {
  it("takes the look from its own Reels and the pace from both", () => {
    expect(paceOfCuts(8)).toBe("fast");
    expect(paceOfCuts(1)).toBe("calm");
    const s = sheetFromVideoStyle(vs)!;
    expect(s.direction.pace).toBe("steady"); // (2 + 8) / 2 = 5 cuts per 10 s, a 2 s shot
    expect(s.notes[0]).toBe("Your look: Bold capitals in the middle");
    expect(s.notes.some((n) => n.startsWith("Best in your niche: 8 cuts"))).toBe(true);
    expect(s.sources).toEqual(["your Reels", "competitors' Reels"]);
    expect(sheetFromVideoStyle(null)).toBeNull();
    expect(edlStyleFromVideoStyle(vs)?.font).toBe("bebas");
    expect(edlStyleFromVideoStyle(vs)?.accent.toLowerCase()).toBe("#ffd60a");
  });
});

describe("the style added to a brief", () => {
  it("adds notes and a direction, unless the brief has its own direction", () => {
    const t = templateById("simple")!;
    const lines = styleLines(t, { name: "Simple style", hasDirection: false });
    expect(lines).toContain("Simple style: Keep it plain");
    expect(lines).toContain("Creative direction:");
    expect(styleLines(t, { name: "Simple style", hasDirection: true })).not.toContain("Creative direction:");
    expect(styleLines(null, { name: "x", hasDirection: false })).toBe("");
  });
  it("stays inside the prompt's limit and leaves the prompt's own intent alone", () => {
    expect(withStyle("add captions", "", 2000)).toBe("add captions");
    expect(withStyle("x".repeat(1990), "STYLE ".repeat(20), 2000)).toBe("x".repeat(1990));
    expect(withStyle("make it fun", "S".repeat(3000), 2000)!.length).toBe(2000);
    expect(withStyle("make it fun", "STYLE", 2000)).toBe("make it fun\n\nSTYLE");
    // The route reads intent from the person's words alone: a finishing-only ask keeps the whole video.
    expect(briefIntent("add captions").keepWhole).toBe(true);
    expect(STYLE_TEMPLATES.every((x) => templateById(x.id) === x)).toBe(true);
  });
});
