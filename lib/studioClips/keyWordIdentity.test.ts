// Key-word highlighting behaves exactly as on origin/main 49936fb6 (P21.7 step B2, PR #439, after the key-word change
// was backed out in e760f4dc). Method: every path that stores or draws key words is run here on the branch and
// compared with what main does for the same input, recorded in __mainSnapshot__/main.json by running the same
// scenarios (__mainSnapshot__/keyWordScenarios.ts) in a worktree of main (__mainSnapshot__/generateMain.test.ts).
// Compared: the stored emphasis, and the caption plan the composition draws (every page, the index of its coloured
// word, the colour, which pages are drawn). Where the branch differs because of another reviewed change, the test
// pins exactly that difference and names the commit; any other difference fails.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { branchApi } from "./__mainSnapshot__/branchApi";
import { keyWordOf, runScenarios, type Outcome, type PagePlan, type Plan } from "./__mainSnapshot__/keyWordScenarios";
import { KEY_WORD_TEXT, UNTOUCHED, changedFileStrings, digest, rendererLines } from "./__mainSnapshot__/sourceFacts";
import { emphasisIndex } from "@/lib/clipper/emphasis";
import { emphasisWord } from "./captionMotion";
import { LEGACY_STYLE } from "./style";
import { DEFAULT_THEME_ID, LEGACY_THEME_ID, themeById } from "./themes";
import { CLIPPER_STYLE } from "@/lib/clipper/captionLook";

const MAIN_COMMIT = "49936fb6c116949686c68fcd7de1468d35068d46";
const here = fileURLToPath(new URL(".", import.meta.url));
const root = join(here, "../..");
type Snapshot = {
  commit: string; defaultThemeId: string; themes: string[]; fallbackStyle: unknown; clipperStyle: unknown;
  digests: Record<string, string | null>; renderer: { composition: string[]; clipper: string[] };
  strings: Record<string, string[]>; scenarios: Record<string, Outcome>;
};
const main = JSON.parse(readFileSync(join(here, "__mainSnapshot__/main.json"), "utf8")) as Snapshot;
const SPACING = JSON.parse(readFileSync(join(here, "__mainSnapshot__/captionSpacing.json"), "utf8")) as { file: string; why: string; replacements: { main: string; now: string }[] };
const branch = runScenarios(branchApi);

// --------------------------------------------------------- what may differ ----
// Each is another reviewed change of this PR, not the key-word code. The test checks the difference is exactly this.

const SHOWROOM = themeById("showroom")!.typography;
const CLEAN = themeById(DEFAULT_THEME_ID)!.typography;
/** A new cut built on the branch carries the Clean theme (classic captions, #ffd60a) where main's carried Showroom ("script", gold #f2c25b): 6aab5f6f. */
const NEW_CUT_LOOK = /^(?!.*Showroom picked)(1 brief: (model|a mark)|3 editor: new cut, (model marked|nothing to pick)|4 tell: new cut, (model marked|nothing to pick)|5 again: new cut, model marked)/;
/** quickCut with a theme that has a spoken hook: main wrote the hook on screen as an opening line, which hid the captions under it; the branch writes no line (00525b73). */
const HOOK_LINE = /^2 quickCut: (bold-hook|socia-brand),/;
/** A new cut from a brand preset keeps the preset's caption style and colour on both; only the theme id is Clean (6aab5f6f). */
const PRESET_THEME = /^1 brief: brand preset/;
/** Make it again on a new cut from a brand preset: main dropped the preset for Showroom's look; the branch records the preset on the theme and keeps it (6aab5f6f, overridesForStyle). */
const AGAIN_PRESET = /^5 again: new cut, brand preset/;

type Kind = "identical" | "new cut look" | "hook line" | "preset theme" | "again preset";
const kindOf = (name: string): Kind => (NEW_CUT_LOOK.test(name) ? "new cut look" : HOOK_LINE.test(name) ? "hook line" : PRESET_THEME.test(name) ? "preset theme" : AGAIN_PRESET.test(name) ? "again preset" : "identical");

const pageKey = (p: PagePlan) => ({ at: p.at, text: p.text, key: p.key, word: p.word, preset: p.preset, mark: p.mark, pick: p.pick });
const keyWordNotes = (o: Outcome) => (o.notes ?? []).filter((n) => KEY_WORD_TEXT.test(n));

/** Checks one scenario against main; returns how it compared. */
function compare(name: string): Kind {
  const m = main.scenarios[name], b = branch[name];
  expect(b, name).toBeDefined();
  // Always the same, whatever the look: the words stored as key words, and every reply or note about them.
  expect(b.plan.emphasis, name).toEqual(m.plan.emphasis);
  expect(keyWordNotes(b), name).toEqual(keyWordNotes(m));
  const kind = kindOf(name);
  const mp: Plan = m.plan, bp: Plan = b.plan;
  if (kind === "identical") { expect(bp, name).toEqual(mp); return kind; }
  if (kind === "hook line") {
    expect({ ...bp, drawn: [] }, name).toEqual({ ...mp, drawn: [] });
    expect(bp.drawn, name).toEqual(expect.arrayContaining(mp.drawn));
    // The pages main left out sat under the hook line, which was up for at most the first 3 seconds.
    for (const at of bp.drawn.filter((f) => !mp.drawn.includes(f))) expect(at, name).toBeLessThan(90);
    expect(bp.drawn.length, name).toBeGreaterThan(mp.drawn.length);
    return kind;
  }
  if (kind === "preset theme") {
    expect([mp.theme, bp.theme], name).toEqual(["showroom", DEFAULT_THEME_ID]);
    expect({ ...bp, theme: null }, name).toEqual({ ...mp, theme: null });
    return kind;
  }
  if (kind === "again preset") {
    expect([mp.theme, mp.preset, mp.highlight], name).toEqual(["showroom", SHOWROOM.captionPreset, SHOWROOM.highlight]);
    expect([bp.theme, bp.preset, bp.highlight], name).toEqual([DEFAULT_THEME_ID, "highlight", "#ff3ab0"]);
    return kind;
  }
  // "new cut look": main's new cut was Showroom, the branch's is Clean; a style or colour someone set is the same.
  expect([mp.theme, bp.theme], name).toEqual(["showroom", DEFAULT_THEME_ID]);
  expect(bp.captionsOn, name).toBe(mp.captionsOn);
  if (mp.preset !== bp.preset) expect([mp.preset, bp.preset], name).toEqual([SHOWROOM.captionPreset, CLEAN.captionPreset]);
  if (mp.highlight !== bp.highlight) expect([mp.highlight, bp.highlight], name).toEqual([SHOWROOM.highlight, CLEAN.highlight]);
  if (mp.preset === bp.preset) {
    // Same caption style: the same pages, the same word coloured on each, in the theme's own colour.
    expect(bp.pages.map(pageKey), name).toEqual(mp.pages.map(pageKey));
    expect(bp.drawn, name).toEqual(mp.drawn);
    bp.pages.forEach((p, i) => { const was = mp.pages[i].colour; expect(p.colour === was || (was === SHOWROOM.highlight && p.colour === CLEAN.highlight), name).toBe(true); });
  }
  return kind;
}

/** The renderer's choice for one page, from its words alone, with this branch's functions (CaptionPage, MotionCaption). */
function ruleKey(p: PagePlan, emphasis: string[] | null): number {
  const words = p.text.split(" ");
  if (p.mark === "motion") return emphasisWord(words, p.pick, emphasis ?? undefined);
  return emphasis?.length ? emphasisIndex(words, emphasis) : p.mark === "script" ? keyWordOf(words) : -1;
}

const names = Object.keys(main.scenarios);
const byPath = (n: number) => names.filter((k) => k.startsWith(`${n} `));

// ------------------------------------------------------------------ source ----

describe("key-word highlighting: the source is main's", () => {
  it("the snapshot was written from origin/main 49936fb6, whose new cuts took Showroom", () => {
    expect(main.commit).toBe(MAIN_COMMIT);
    expect(main.defaultThemeId).toBe(LEGACY_THEME_ID);
    expect(names.length).toBeGreaterThan(390);
  });
  it("the modules that pick, store and page key words are byte for byte main's", () => {
    for (const f of UNTOUCHED.filter((x) => x !== SPACING.file)) expect(digest(root, f), f).toBe(main.digests[f]);
  });
  it("CaptionMotion.tsx is main's byte for byte once the reviewed Punch spacing change is undone, and nothing else differs", () => {
    // Punch Captions lays its line out at the settled key word's size (caption spacing fix, 2026-12-21,
    // components/studio/remotion/CaptionPage.markup.test.ts). Undoing exactly those replacements must give main's file.
    let src = readFileSync(join(root, SPACING.file), "utf8");
    for (const r of SPACING.replacements) {
      expect(src.split(r.now).length - 1, r.now.slice(0, 60)).toBe(1);
      src = src.replace(r.now, () => r.main);
    }
    expect(createHash("sha256").update(src).digest("hex")).toBe(main.digests[SPACING.file]);
  });
  it("the renderer's key-word lines are main's, apart from four reviewed changes that do not touch the key word", () => {
    const now = rendererLines(root);
    // 1. The caption face: captions are drawn in their own face (captionFamily) since 6aab5f6f; the key word is passed as before.
    // 2. A cut with no style falls back to LEGACY_STYLE, main's DEFAULT_STYLE under its new name since 3d6b53dc (checked equal below).
    // 3. Highlight's spoken word: the page is laid out at the spoken size and the other words drawn smaller, with the space
    //    outside each word's box, so the spoken word no longer covers the spaces beside it (caption spacing fix, 2026-12-21,
    //    components/studio/remotion/CaptionPage.markup.test.ts). The word's colour expression is main's, character for character.
    const HIGHLIGHT_NOW = '<span style={{ display: "inline-block", color: active ? hi : wordColor(i, "#fff"), transform: active ? "scale(1)" : `scale(${Math.round((1 / grow) * 10000) / 10000})` }}>{text.slice(lead)}</span>';
    const HIGHLIGHT_MAIN = '<span key={`${t.fromMs}-${i}`} style={{ display: "inline-block", color: active ? hi : wordColor(i, "#fff"), transform: active ? "scale(1.12)" : "scale(1)" }}>';
    const same = (l: string) => (l === HIGHLIGHT_NOW ? HIGHLIGHT_MAIN : l).replace(" fontFamily={captionFamily} ", " fontFamily={fontFamily} ").replace("edl.style ?? LEGACY_STYLE;", "edl.style ?? DEFAULT_STYLE;");
    expect(now.composition.map(same)).toEqual(main.renderer.composition);
    // 4. The Clipper's style moved to lib/clipper/captionLook.ts (3d6b53dc); its caption style and colour are checked below and in path 8.
    expect(now.clipper).toEqual(main.renderer.clipper.filter((l) => !l.startsWith("const CLIP_STYLE = ")));
    expect(main.renderer.clipper.filter((l) => l.startsWith("const CLIP_STYLE = "))).toHaveLength(1);
    expect(LEGACY_STYLE).toEqual(main.fallbackStyle);
  });
  it("keyWordOf in the scenarios is a copy of the renderer's", () => {
    const copy = readFileSync(join(here, "__mainSnapshot__/keyWordScenarios.ts"), "utf8");
    const lines = main.renderer.composition.filter((l) => /^(const SMALL_WORDS = |export function keyWordOf|const clean = words\.map|for \(let i = clean\.length - 1|return clean\.length \?)/.test(l));
    expect(lines).toHaveLength(5);
    for (const l of lines) expect(copy).toContain(l);
  });
  it("the AI Clipper's captions keep main's caption style and highlight colour (the face and edge are the reviewed clean look)", () => {
    const was = main.clipperStyle as typeof CLIPPER_STYLE;
    expect([CLIPPER_STYLE.captions.preset, CLIPPER_STYLE.captions.highlight, CLIPPER_STYLE.captions.size, CLIPPER_STYLE.captions.position]).toEqual([was.captions.preset, was.captions.highlight, was.captions.size, was.captions.position]);
  });
});

// ------------------------------------------------------------------- paths ----

describe("key-word highlighting: every path, on the branch and on main, for the same input", () => {
  it("every scenario main ran runs on the branch, and the branch's extra ones are the Clean theme's", () => {
    for (const n of names) expect(branch[n], n).toBeDefined();
    const extra = Object.keys(branch).filter((n) => !main.scenarios[n]);
    expect(extra.length).toBeGreaterThan(0);
    for (const n of extra) expect(n).toMatch(/^6 theme: clean,/);
  });
  it("the stored key words are main's in every scenario", () => {
    for (const n of names) expect(branch[n].plan.emphasis, n).toEqual(main.scenarios[n].plan.emphasis);
  });
  it("on every page, main's choice of key word and the branch's are the same rule: given the same page and words, the same word", () => {
    for (const [n, o] of [...Object.entries(main.scenarios), ...Object.entries(branch)]) {
      for (const p of o.plan.pages) {
        expect(p.key, `${n}: ${p.text}`).toBe(ruleKey(p, o.plan.emphasis));
        if (p.preset === o.plan.preset) expect(p.colour, `${n}: ${p.text}`).toBe(p.key >= 0 ? o.plan.highlight : null);
      }
    }
  });

  it("1. a new cut from a brief: the same words stored; drawn the same once the same theme is on", () => {
    const kinds = byPath(1).map((n) => ({ n, k: compare(n) }));
    expect(kinds.filter((x) => x.k === "identical").map((x) => x.n)).toEqual(byPath(1).filter((n) => n.endsWith("Showroom picked")));
    expect(new Set(kinds.map((x) => x.k))).toEqual(new Set(["identical", "new cut look", "preset theme"]));
  });
  it("1. a new cut with nothing marked: main coloured the script look's last strong word on each page in gold; the branch colours none, because its new cuts are Clean (classic captions)", () => {
    const m = main.scenarios["1 brief: model marks none, nothing to pick"].plan, b = branch["1 brief: model marks none, nothing to pick"].plan;
    expect(m.emphasis).toBeNull();
    expect([m.preset, m.highlight]).toEqual(["script", SHOWROOM.highlight]);
    expect(m.pages.every((p) => p.key >= 0 && p.colour === SHOWROOM.highlight)).toBe(true);
    expect([b.preset, b.highlight]).toEqual(["classic", CLEAN.highlight]);
    expect(b.pages.every((p) => p.key === -1 && p.colour === null)).toBe(true);
    // With Showroom picked on the branch's new cut, it is main's again, page for page.
    expect(branch["1 brief: model marks none, nothing to pick, Showroom picked"].plan).toEqual(m);
  });
  it("2. the one-screen editor (quickCut, quickLook, a theme and a caption style picked): the same word on every page in the same colour", () => {
    const kinds = byPath(2).map(compare);
    expect(new Set(kinds)).toEqual(new Set(["identical", "hook line"]));
  });
  it("3. the editor, committing a change that is not about key words (and the highlight switch): stored cuts identical, new cuts as in 1", () => {
    for (const n of byPath(3)) {
      const k = compare(n);
      if (/^3 editor: stored|Showroom picked/.test(n)) expect(k, n).toBe("identical");
    }
  });
  it("4. Tell SOCIA (caption_style highlight, karaoke and their colour, captions off and on): stored cuts identical, new cuts as in 1", () => {
    for (const n of byPath(4)) {
      const k = compare(n);
      if (/^4 tell: stored|Showroom picked/.test(n)) expect(k, n).toBe("identical");
    }
  });
  it("5. Make it again, on a new cut and on stored cuts: stored cuts identical", () => {
    for (const n of byPath(5)) {
      const k = compare(n);
      if (/^5 again: (stored|new cut, Showroom picked)/.test(n)) expect(k, n).toBe("identical");
    }
  });
  it("6. a theme pick and a change on top of it: identical for every theme main has", () => {
    expect(byPath(6).length).toBe(main.themes.length * 8);
    for (const n of byPath(6)) expect(compare(n), n).toBe("identical");
  });
  it("7. the script caption style (Showroom and the Script key word preset), emphasis empty and set: identical", () => {
    for (const n of byPath(7)) expect(compare(n), n).toBe("identical");
  });
  it("8. the AI Clipper (the picker's marks checked, stored, read back and drawn): identical", () => {
    for (const n of byPath(8)) expect(compare(n), n).toBe("identical");
  });
});

// ------------------------------------------------------- replies and notes ----

describe("key-word highlighting: nothing this PR adds tells the person about key words", () => {
  it("no reply or note from any path mentions key words or highlighting unless main's did", () => {
    for (const n of names) expect(keyWordNotes(branch[n]), n).toEqual(keyWordNotes(main.scenarios[n]));
  });
  it("the only new sentences about key words or highlighting are instructions to the model, the eval's own cases, and one of main's sentences shortened", () => {
    const now = changedFileStrings(root);
    const added = Object.fromEntries(Object.entries(now).map(([f, list]) => [f, list.filter((s) => !(main.strings[f] ?? []).includes(s))]).filter(([, l]) => l.length));
    expect(Object.keys(added).sort()).toEqual([
      // The Themes panel's house-style line: main's sentence with the opening-line promise taken out (hook themes no
      // longer write a line). Its words about captions and the key word are main's, unchanged.
      "components/studio/ThemesPanel.tsx",
      // BRIEF_CUT_RULES, the editing model's brief.
      "lib/studioClips/analysis.ts",
      // The creative-properties eval: paid model checks run by hand (scripts/evals), never in the app.
      "lib/studioClips/evals/creativeProperties.cases.ts",
      "lib/studioClips/evals/creativeProperties.ts",
      // SYSTEM, Tell SOCIA's model instructions (the caption_style op gained fontFor; the "highlight" field is main's).
      "lib/studioClips/instructModel.ts",
      // SYSTEM, the model that reads an account's look (the sentence gained weight and width; the key-word part is main's).
      "lib/videoStyleLoad.ts",
    ]);
    const HOUSE = "Every theme keeps to the house style: captions a few words at a time with the key word coloured, the ask in the post text, and cuts by default outside the fast themes.";
    expect(added["components/studio/ThemesPanel.tsx"]).toEqual([HOUSE]);
    expect((main.strings["components/studio/ThemesPanel.tsx"] ?? []).map((s: string) => s.replace(" a line on screen from the first second,", ""))).toContain(HOUSE);
    expect(added["lib/studioClips/analysis.ts"]).toEqual(["- Captions, headlines, text overlays, the end card, graphics, animations, typography, capitalisation and key-word highlighting are separate properties: a request about one says nothing about the others."]);
    expect(added["lib/studioClips/instructModel.ts"]).toHaveLength(2);
    for (const s of added["lib/studioClips/instructModel.ts"]) expect(s).toMatch(/^(- \{"op":"caption_style"|Captions, headlines, text overlays, the end card, graphics, animations, typography, capitalisation and key-word highlighting are separate properties)/);
    expect(added["lib/videoStyleLoad.ts"]).toEqual(["- type: one or two sentences on how the words look: weight (light, regular, bold, heavy), width (condensed, normal, wide), case, size, where they sit, how a key word is set apart, how words appear."]);
    // Each of these is inside a prompt constant, never a reply, a note or a label.
    expect(readFileSync(join(root, "lib/studioClips/analysis.ts"), "utf8")).toMatch(/export const BRIEF_CUT_RULES = `[^`]*key-word highlighting are separate properties/);
    expect(readFileSync(join(root, "lib/studioClips/instructModel.ts"), "utf8")).toMatch(/const SYSTEM = `[^`]*key-word highlighting are separate properties/);
    expect(readFileSync(join(root, "lib/videoStyleLoad.ts"), "utf8")).toMatch(/const SYSTEM = `[^`]*how a key word is set apart/);
  });
});
