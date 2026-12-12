// What the source says about key words, read from a tree's files: the renderer lines that choose and colour the key
// word, digests of the modules that pick it, and every user-facing string that mentions key words or highlighting.
// Read the same way from origin/main (generateMain.test.ts, into main.json) and from the branch
// (keyWordIdentity.test.ts). Node only; parses with the TypeScript compiler, so a quote inside a regex or an
// apostrophe in JSX text is never taken for a string.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/** Modules on the key-word path that the PR does not touch: compared whole. */
export const UNTOUCHED = [
  "lib/studioClips/emphasis.ts", "lib/clipper/emphasis.ts", "lib/studioClips/captionMotion.ts", "lib/studioClips/timeline.ts",
  "lib/studioClips/renderProps.ts", "lib/clipper/pick.ts", "lib/clipper/socia.ts", "lib/clipper/server.ts",
  "components/studio/remotion/CaptionMotion.tsx",
];

/** The source files PR #439 changes at e760f4dc (git diff --name-only 49936fb6 e760f4dc, .ts/.tsx, tests left out). */
export const CHANGED_FILES = [
  "app/api/studio/projects/[id]/brief/route.ts", "components/ai/renderClip.ts", "components/brand/VideoStyleCard.tsx",
  "components/studio/CaptionStylesPanel.tsx", "components/studio/ClipBuilder.tsx", "components/studio/CutoutLab.tsx",
  "components/studio/EndCardPanel.tsx", "components/studio/QuickEdit.tsx", "components/studio/ThemesPanel.tsx",
  "components/studio/remotion/ClipComposition.tsx", "lib/clipper/captionLook.ts", "lib/studioClips/analysis.ts",
  "lib/studioClips/briefIntent.ts", "lib/studioClips/briefParts.ts", "lib/studioClips/creative.ts", "lib/studioClips/edl.ts",
  "lib/studioClips/endCardLook.ts", "lib/studioClips/evals/creativeProperties.cases.ts", "lib/studioClips/evals/creativeProperties.ts",
  "lib/studioClips/fontMatch.ts", "lib/studioClips/houseStyle.ts", "lib/studioClips/instruct.ts", "lib/studioClips/instructModel.ts",
  "lib/studioClips/liveType.ts", "lib/studioClips/newCut.ts", "lib/studioClips/overlay.ts", "lib/studioClips/placement.ts",
  "lib/studioClips/profiles.ts", "lib/studioClips/quickEdit.ts", "lib/studioClips/reference.ts", "lib/studioClips/server.ts",
  "lib/studioClips/style.ts", "lib/studioClips/styleTemplates.ts", "lib/studioClips/teach.ts", "lib/studioClips/themes/apply.ts",
  "lib/studioClips/themes/autoEdit.ts", "lib/studioClips/themes/index.ts", "lib/studioClips/themes/schema.ts",
  "lib/studioClips/tracks.ts", "lib/studioClips/types.ts", "lib/textPresets.ts", "lib/videoStyle.ts", "lib/videoStyleLoad.ts",
  "scripts/evals/creative-properties.ts",
];

export const KEY_WORD_TEXT = /key[- ]?words?|highlight/i;

const read = (root: string, file: string): string | null => (existsSync(join(root, file)) ? readFileSync(join(root, file), "utf8") : null);
export const digest = (root: string, file: string): string | null => { const s = read(root, file); return s == null ? null : createHash("sha256").update(s).digest("hex"); };

/**
 * The renderer lines that decide the key word and its colour (CaptionPage, keyWordOf and the plan
 * ClipCompositionView builds), and the props the Clipper hands the composition. Trimmed, in file order.
 */
export function rendererLines(root: string): { composition: string[]; clipper: string[] } {
  const comp = (read(root, "components/studio/remotion/ClipComposition.tsx") ?? "").split("\n").map((l) => l.trim());
  const composition = comp.filter((l) =>
    /keyWord|wordColor|\bhi\b|emphasis/.test(l)
    || /^const (SMALL_WORDS|capSpec|pageWords|pageMs|cardFrom|linesClearCaptions|pages|card|style|spec) = /.test(l)
    || /^(export function keyWordOf|const clean = words\.map|for \(let i = clean\.length - 1|return clean\.length \?)/.test(l));
  const clip = (read(root, "components/ai/renderClip.ts") ?? "").split("\n").map((l) => l.trim());
  const clipper = clip.filter((l) => /emphasis|CAPTION_WORDS|captionWords|captionsOn|captions: /.test(l));
  return { composition, clipper };
}

/**
 * Every sentence a file can show or send (string literals, template text with `${}` for each value, JSX text) that
 * mentions key words or highlighting. By sentence, so a long prompt changed elsewhere does not count as a new mention.
 */
export function keyWordStrings(root: string, file: string): string[] {
  const src = read(root, file);
  if (src == null) return [];
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = new Set<string>();
  const add = (s: string) => {
    for (const part of s.split(/\n+|(?<=[.!?])\s+|\s-\s/)) { const t = part.replace(/\s+/g, " ").trim(); if (t && KEY_WORD_TEXT.test(t)) found.add(t); }
  };
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text);
    else if (ts.isTemplateExpression(n)) add([n.head.text, ...n.templateSpans.map((s) => `\${}${s.literal.text}`)].join(""));
    else if (ts.isJsxText(n)) add(n.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return [...found].sort();
}

/** keyWordStrings for every changed file, by file. */
export const changedFileStrings = (root: string): Record<string, string[]> => Object.fromEntries(CHANGED_FILES.map((f) => [f, keyWordStrings(root, f)]));
