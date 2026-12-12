// How origin/main 49936fb6 wires the key-word paths (keyWordScenarios.ts KeyWordApi), restated from main's
// lib/studioClips/server.ts (buildFromBrief, regenerateBuild), components/studio/ClipBuilder.tsx (opening a cut,
// styleChange, the caption style buttons) and components/ai/renderClip.ts (CLIP_STYLE). It is run ONLY by
// generateMain.test.ts inside a worktree of origin/main, so every name imported here means what it meant on main:
// DEFAULT_STYLE is main's pre-styles look (the branch calls it LEGACY_STYLE) and DEFAULT_THEME_ID is main's
// "showroom". On the branch this file only has to compile; keyWordIdentity.test.ts never runs it.
// main's server.ts does not export shaped and withDefaultTheme; the generator adds `export` to those two
// declarations in its temporary worktree and nothing else (see generateMain.test.ts).
import type { Edl } from "../types";
import type { AccountContext } from "../analysis";
import { shaped, withDefaultTheme } from "../server";
import { CAPCUT_STYLE, CLEAN_STYLE, DEFAULT_STYLE, captionStyle, withCaptionStyle, type EdlStyle } from "../style";
import { applyTheme, setThemeOverride } from "../themes/apply";
import { DEFAULT_THEME_ID, themeById } from "../themes";
import { muteSilentShots } from "../shotSound";
import type { KeyWordApi, Words } from "./keyWordScenarios";

const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };

/** main's ClipBuilder styleChange: a theme override on a themed cut, the cut's own style otherwise. */
function styleChange(edl: Edl, patch: Partial<EdlStyle>, words: Words): Edl {
  const st = edl.style ?? DEFAULT_STYLE;
  if (!edl.theme) return { ...edl, style: { ...st, ...patch } };
  const o: Record<string, unknown> = {};
  const ty: Record<string, unknown> = {};
  if (patch.font) ty.font = patch.font;
  if (patch.textBox) ty.textBox = patch.textBox;
  if (patch.accent) o.color = { accent: patch.accent };
  const c = patch.captions;
  if (c) {
    if (c.position) ty.captionPosition = c.position;
    if (c.size) ty.sizeScale = c.size === "s" ? 0.85 : c.size === "l" ? 1.2 : 1;
    if (typeof c.box === "boolean") ty.pill = c.box;
    if (typeof c.uppercase === "boolean") ty.transform = c.uppercase ? "upper" : "none";
    if (c.preset) ty.captionPreset = c.preset;
    if (c.highlight) ty.highlight = c.highlight;
    if (c.animation) ty.captionAnimation = c.animation;
  }
  if (Object.keys(ty).length) o.typography = ty;
  return setThemeOverride(edl, o, { words });
}

export const mainApi: KeyWordApi = {
  // ClipCompositionView: `edl.style ?? DEFAULT_STYLE`.
  fallbackStyle: DEFAULT_STYLE,
  newCutFromBrief(r, clips, a) {
    const edl = shaped(r, clips, acct, a.prompt, "process", null, true);
    edl.style = a.preset ?? CLEAN_STYLE;
    edl.cleanSound = true;
    edl.brief = { prompt: a.prompt, reference: null, referenceName: null };
    return { ...edl, ...withDefaultTheme(edl, clips, a.preset ?? null) };
  },
  makeItAgain(row, r, clips) {
    const brief = row.brief ?? null;
    // askedOf(brief) on main is the prompt and the chosen settings; these briefs have a prompt only.
    const edl = shaped(r, clips, acct, brief ? brief.prompt : null, row.editStyle ?? "process", null, Boolean(brief));
    edl.style = row.style ?? CAPCUT_STYLE;
    edl.cleanSound = row.cleanSound ?? true;
    if (brief) { edl.brief = brief; edl.width = row.width; edl.height = row.height; if (row.style) edl.style = row.style; if (row.captions) edl.captions = row.captions; }
    Object.assign(edl, withDefaultTheme(edl, clips, null, row.theme?.id, row.theme?.overrides));
    if (row.captionsOff) { edl.captions = null; edl.captionsOff = true; }
    return edl;
  },
  openStored(edl, words) {
    const theme = !edl.theme ? themeById(DEFAULT_THEME_ID) : null;
    return theme ? muteSilentShots(applyTheme(edl, theme, { words }), words).edl : edl;
  },
  styleChange,
  pickCaptionStyle(edl, id, words) {
    const next = withCaptionStyle(edl.style ?? DEFAULT_STYLE, id);
    return styleChange(edl, { font: next.font, textBox: next.textBox, captions: { ...next.captions, animation: captionStyle(id).animation } }, words);
  },
  // renderClip.ts CLIP_STYLE on main.
  clipperStyle: { ...CAPCUT_STYLE, captions: { ...CAPCUT_STYLE.captions, size: "m", position: "lower" } },
};
