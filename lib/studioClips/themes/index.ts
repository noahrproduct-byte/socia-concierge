// The thirteen shipped themes. To add one: drop a JSON file in this folder that
// follows schema.ts, import it below and add it to THEMES (docs/editor/THEMES.md).
import { parseTheme, type Theme } from "./schema";
import clean from "./clean.json";
import cleanMinimal from "./clean-minimal.json";
import boldHook from "./bold-hook.json";
import cinematic from "./cinematic.json";
import luxury from "./luxury.json";
import energetic from "./energetic.json";
import talkingHead from "./talking-head.json";
import retro from "./retro.json";
import sociaBrand from "./socia-brand.json";
import showroom from "./showroom.json";
import mograph from "./mograph.json";
import editorial from "./editorial.json";
import story from "./story.json";

export const THEMES: Theme[] = [clean, showroom, story, mograph, editorial, cleanMinimal, boldHook, cinematic, luxury, energetic, talkingHead, retro, sociaBrand].map(parseTheme);

export const themeById = (id: string | null | undefined): Theme | null => THEMES.find((t) => t.id === id) ?? null;
export const isThemeId = (v: unknown): v is string => typeof v === "string" && THEMES.some((t) => t.id === v);
/**
 * The theme every new cut starts with: Clean, white sans words with a soft shadow and no box (Noah's editor brief,
 * 2026-11-29: decorative text is never the default). Showroom, the hand-cut rug reels' look and the default from
 * 2026-11-13, stays one pick away.
 */
export const DEFAULT_THEME_ID = "clean";
/**
 * The theme a STORED cut saved before every cut carried a theme (2026-11-13) opens in, as it has since then: the
 * clean default is for new cuts only, and a stored cut opens and saves exactly as it did (2026-11-29 ruling on PR #439).
 */
export const LEGACY_THEME_ID = "showroom";
export type { Theme } from "./schema";
