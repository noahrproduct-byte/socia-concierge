// SOCIA's own sound-effect library (public/editor-sfx): every file was made with ffmpeg from tones and filtered
// noise, no recording, so any customer video may use them. A request in words ("a subtle whoosh when the logo comes
// in", "a ticking sound while the stopwatch runs") is matched to one of these by what the sound is for; a sound the
// library does not have is said so, never swapped for a random one. Pure, client-safe.

export const SFX = [
  { id: "whoosh", file: "/editor-sfx/whoosh.m4a", label: "Whoosh", dur: 0.5, lead: 0.2, level: 0.5, words: /\b(whoosh|swoosh|woosh|transition sound|fly[- ]?in|swoop)\b/i },
  { id: "swish", file: "/editor-sfx/m-swish.m4a", label: "Soft swish", dur: 0.34, lead: 0.12, level: 0.45, words: /\b(swish|subtle whoosh|soft whoosh|light whoosh|swipe|slide sound)\b/i },
  { id: "click", file: "/editor-sfx/m-click.m4a", label: "Click", dur: 0.18, lead: 0, level: 0.6, words: /\b(click|button|tap|mouse|press(es|ing)? the)\b/i },
  { id: "pop", file: "/editor-sfx/m-pop.m4a", label: "Pop", dur: 0.09, lead: 0, level: 0.55, words: /\b(pop|bubble|blip)\b/i },
  { id: "ping", file: "/editor-sfx/m-ping.m4a", label: "Notification ping", dur: 0.25, lead: 0, level: 0.55, words: /\b(notification|notify|message (sound|ping|tone)|ping|alert|text tone|chat sound|dm sound)\b/i },
  { id: "ding", file: "/editor-sfx/sw-ding.m4a", label: "Bell", dur: 1.6, lead: 0, level: 0.5, words: /\b(ding|bell|chime|done sound|ready sound|timer (goes off|ends))\b/i },
  { id: "boom", file: "/editor-sfx/m-boom.m4a", label: "Cinematic impact", dur: 0.6, lead: 0, level: 0.6, words: /\b(impact|boom|cinematic (hit|impact|boom)|bass (drop|hit)|reveal sound|dramatic hit|braam)\b/i },
  { id: "hit", file: "/editor-sfx/m-hit.m4a", label: "Thud", dur: 0.37, lead: 0, level: 0.6, words: /\b(thud|thump|slam|punch|knock|hit(s|ting)? the (counter|table|board)|smack)\b/i },
  { id: "tick", file: "/editor-sfx/tick.m4a", label: "Tick", dur: 0.25, lead: 0, level: 0.5, words: /\b(single tick|one tick|tick sound)\b/i },
  { id: "ticks", file: "/editor-sfx/sw-ticks.m4a", label: "Clock ticking", dur: 300, lead: 0, level: 0.35, words: /\b(ticking|tick[- ]tock|clock (sound|ticking)|timer (sound|running)|while the (stopwatch|timer|clock) (runs|is running))\b/i },
] as const;

export type SfxId = (typeof SFX)[number]["id"];
export type SfxEntry = (typeof SFX)[number];
export const isSfxId = (v: unknown): v is SfxId => SFX.some((s) => s.id === v);
export const sfxOf = (id: SfxId): SfxEntry => SFX.find((s) => s.id === id)!;

/** The longest one sound-effect clip may play (the ticking bed loops for the length of a stopwatch). */
export const SFX_MAX_SEC = 180;

/**
 * The library sound a request names, by what it is for. The id itself ("whoosh") matches; so do the words people use.
 * Order matters: "subtle whoosh" is the soft swish before the plain whoosh, "ticking" before a single tick.
 * Null when the library has no such sound: the caller says so.
 */
export function matchSfx(words: string): SfxEntry | null {
  const w = words.trim().toLowerCase();
  if (!w) return null;
  const exact = SFX.find((s) => s.id === w || s.label.toLowerCase() === w);
  if (exact) return exact;
  const order: SfxId[] = ["swish", "ticks", "tick", "boom", "ping", "click", "ding", "hit", "pop", "whoosh"];
  for (const id of order) { const s = sfxOf(id); if (s.words.test(w)) return s; }
  return null;
}

/** The library as one line, for the editor chat and for "SOCIA has no such sound". */
export const sfxList = (): string => SFX.map((s) => s.label.toLowerCase()).join(", ");
