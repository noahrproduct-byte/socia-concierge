// How this branch wires the key-word paths (keyWordScenarios.ts KeyWordApi), restated from lib/studioClips/server.ts
// (buildFromBrief, regenerateBuild), components/studio/ClipBuilder.tsx (opening a cut, styleChange, the caption style
// buttons) and components/ai/renderClip.ts (CLIP_STYLE = lib/clipper/captionLook.ts CLIPPER_STYLE). The .tsx parts
// cannot be loaded by vitest, so their few lines are restated; server.ts's pure steps are called as they are.
import type { Edl } from "../types";
import type { AccountContext } from "../analysis";
import { shaped, withDefaultTheme } from "../server";
import { asNewCut } from "../newCut";
import { askedOf, settingsOf, storedAskedOf } from "../briefParts";
import { CAPCUT_STYLE, CLEAN_STYLE, LEGACY_STYLE, captionStyle, pinCaptionLook, withCaptionStyle, type EdlStyle } from "../style";
import { applyTheme, captionSizeOverride, resolveTheme, setThemeOverride } from "../themes/apply";
import { LEGACY_THEME_ID, themeById } from "../themes";
import { muteSilentShots } from "../shotSound";
import { CLIPPER_STYLE } from "@/lib/clipper/captionLook";
import type { KeyWordApi, Words } from "./keyWordScenarios";

const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };

/** ClipBuilder styleChange on this branch. */
function styleChange(edl: Edl, asked: Partial<EdlStyle>, words: Words): Edl {
  const st = edl.style ?? LEGACY_STYLE;
  const patch = pinCaptionLook(st, asked, edl.textLook === "clean");
  if (!edl.theme) return { ...edl, style: { ...st, ...patch } };
  const theme = resolveTheme(edl);
  const o: Record<string, unknown> = {};
  const ty: Record<string, unknown> = {};
  if (patch.font) ty.font = patch.font;
  if (patch.textBox) ty.textBox = patch.textBox;
  if (patch.accent) o.color = { accent: patch.accent };
  const c = patch.captions;
  if (c) {
    if ("font" in c) ty.captionFont = c.font;
    if ("font" in c || "followFont" in c) ty.captionFollow = c.followFont;
    if ("textBox" in c) ty.captionTextBox = c.textBox;
    if (c.position) ty.captionPosition = c.position;
    if (c.size) Object.assign(ty, captionSizeOverride(theme, c.size, c.size === "s" ? 0.85 : c.size === "l" ? 1.2 : 1));
    if (typeof c.box === "boolean") ty.pill = c.box;
    if (typeof c.uppercase === "boolean") ty.transform = c.uppercase ? "upper" : "none";
    if (c.preset) ty.captionPreset = c.preset;
    if (c.highlight) ty.highlight = c.highlight;
    if (c.animation) ty.captionAnimation = c.animation;
  }
  if (Object.keys(ty).length) o.typography = ty;
  return setThemeOverride(edl, o, { words });
}

export const branchApi: KeyWordApi = {
  // ClipCompositionView: `edl.style ?? LEGACY_STYLE`.
  fallbackStyle: LEGACY_STYLE,
  newCutFromBrief(r, clips, a) {
    const parts = { prompt: a.prompt, expanded: null, chosen: null, guide: null };
    const edl = shaped(r, clips, acct, settingsOf(parts), "process", null, true, askedOf(parts));
    edl.style = a.preset ?? CLEAN_STYLE;
    edl.cleanSound = true;
    edl.brief = { prompt: a.prompt, reference: null, referenceName: null };
    return { ...edl, ...asNewCut(withDefaultTheme(edl, clips, a.preset ?? null), { brief: askedOf(parts) }) };
  },
  makeItAgain(row, r, clips) {
    const brief = row.brief ?? null;
    const person = brief ? storedAskedOf(brief) : null;
    const edl = shaped(r, clips, acct, brief ? settingsOf(brief) : null, row.editStyle ?? "process", null, Boolean(brief), person);
    edl.style = row.style ?? CAPCUT_STYLE;
    edl.cleanSound = row.cleanSound ?? true;
    if (brief) { edl.brief = brief; edl.width = row.width; edl.height = row.height; if (row.style) edl.style = row.style; if (row.captions) edl.captions = row.captions; }
    Object.assign(edl, withDefaultTheme(edl, clips, null, row.theme?.id ?? (row.textLook === "clean" ? null : LEGACY_THEME_ID), row.theme?.overrides));
    if (row.captionsOff) { edl.captions = null; edl.captionsOff = true; }
    if (row.textLook === "clean") Object.assign(edl, asNewCut(edl, { brief: person }));
    return edl;
  },
  openStored(edl, words) {
    const theme = !edl.theme ? themeById(LEGACY_THEME_ID) : null;
    return theme ? muteSilentShots(applyTheme(edl, theme, { words }), words).edl : edl;
  },
  styleChange,
  pickCaptionStyle(edl, id, words) {
    const next = withCaptionStyle(edl.style ?? LEGACY_STYLE, id);
    return styleChange(edl, { captions: { ...next.captions, animation: captionStyle(id).animation } }, words);
  },
  clipperStyle: CLIPPER_STYLE,
};
