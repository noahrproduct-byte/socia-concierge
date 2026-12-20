import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { recordAiUsage } from "@/lib/aiUsage";
import { AnalysisError } from "./analysis";
import { countryArt } from "./countryMap";
import { bareDomain, brandLogo } from "./brandLogo";
import { pageCapture, publicPage } from "./pageCapture";
import { sanitizeArt, provOf, ART_MAX, type SceneArt } from "./sceneArt";
import { lookupAsset, type Asset } from "../assets/lookup";
import { CHART_LABEL_MAX, CHART_POINTS_MAX, MAX_PICTURES, SCENE_LABEL_MAX, SEQUENCE_MAX, figureValue, isCardKind, type EdlScene } from "./scenes";
import { isSceneIcon, SCENE_ICON_IDS } from "./sceneIcons";
import { spokenNumbers } from "./spokenNumber";
import { FX_LINE_MAX, FX_TEXT_MAX, MAX_EFFECTS, SCENE_FX, isSceneFx, type SceneFxId } from "./sceneFx";

// Picture scenes from what is said and what the person asked for: the model
// reads the cut's words (numbered, with their times) and the person's prompt,
// picks the few moments worth a picture, and draws each one: a country as a
// map (it only names the country; the outline is real, from countryMap.ts) or
// a thing as a flat drawing of a few shapes. Everything it returns is checked
// by sanitizeArt before it reaches a cut.

/** The most motion cards one answer may place. */
export const MAX_CARDS = 3;
/** Cards the person asked for: as many as a cut holds (lib/studioClips/scenes.ts MAX_SCENES), "a number on each of the 6 clips". */
export const MAX_ASKED_CARDS = 6;
/** The longest typed run of whole numbers ("1 to 6", "1-10") that counts every number in it as typed. */
const TYPED_RANGE_MAX = 20;

const SYSTEM = `You are the motion designer for SOCIA's short-video editor. You are given the words said in a short vertical video, numbered, each with the second it is said, and sometimes what the person editing asked for. Choose the moments that deserve a picture on screen and design each one.

A picture scene shows 1 to 3 drawings side by side with a short headline under them, for 2.5 to 4 seconds, starting on the word it is about. Example: for "I bought a warehouse in Egypt" at the word "warehouse": a drawing of a warehouse and a map of Egypt, headline "Warehouse in Egypt".

Drawings, these kinds:
- A country: {"kind":"map","country":"Egypt"}. Only real countries. Never draw a country yourself.
- A country's flag, only when that country is named in the words or the request: {"kind":"flag","country":"France"}. Never for a language, a food or a guess at where something is from. The standard flag is used, never drawn by you. If the country isn't known, the flag is left out.
- A company or product that is named in the words: {"kind":"logo","brand":"Notion","domain":"notion.so"}. Its real mark is fetched from its website, so give the main website domain of that exact company or product, and only when you are sure of it. Never draw a logo yourself, and never use one for a company that was not named.
- A real web page: {"kind":"page","url":"https://notion.so"}. The page is photographed and shown in a browser window, alone in its scene (give no other drawing with it). Only the home page or a well-known page of a company, product or site that is named in the words, and only when you are sure of the address. At most 2 in a video.
- A thing: {"kind":"draw","name":"warehouse","shapes":[...]}. A bold, flat, simple drawing on a 100 by 100 grid (x right, y down), like a good app icon: 4 to 12 shapes, instantly readable at a glance, filling most of the grid (keep inside 6..94). Each shape is {"d":"<SVG path data>","fill":TONE,"stroke":TONE,"w":N}. TONE is one of "accent" (the brand colour, use it for the main body), "light" (white), "mid" (soft grey, for secondary parts), "dark" (the background colour, for windows, doors and cut-outs on top of filled parts), "none". "w" is the stroke width, 2 to 5. Path data may only use the letters M L H V C S Q T A Z (either case) and numbers. Draw the object itself, front or side view, no text, no people's faces, no logos or brand marks, no flags. A drawing may also carry "move": how the thing behaves once drawn, so it acts the sentence out: "drive" (a vehicle rolling), "spin" (a wheel, a fan, a coin, a loading ring), "bounce" (a ball, something landing or popping), "float" (a balloon, a cloud, something light), "pulse" (a heart, an alarm, a signal), "fill" (a tank, a battery, a glass filling up). Leave it out for things that stand still (a building, a map).
- Several companies named together: give each as its own "logo" drawing in one scene (up to 3) and they stand side by side.

Rules:
- Only picture what is actually said or what the person asked for. Concrete things and places: objects, buildings, vehicles, food, tools, money, countries. Nothing for abstract talk.
- If the person asked for specific pictures, make those, at the word they belong to. If they asked for no pictures, return none.
- At most ${MAX_PICTURES} scenes, at least 3 seconds apart, none in the first second. Fewer and better beats more. Zero is a fine answer when nothing said is picturable and nothing was asked for.
- Headline: 2 to 5 words taken from what is said, no full stop. Optional "label": up to 3 words (a figure or a detail that is said, like "500 rugs").
- "word" is the number of the word the scene starts on. "dur" is seconds, 2.5 to 4.

Effects. Separately from pictures you may give up to ${MAX_EFFECTS} effect scenes: a treatment of the whole frame for 2 to 3.5 seconds on a word. Use them where an editor would: the hook in the first seconds, a big claim, a change of topic. Only when someone is talking to the camera. Never at the same time as a picture scene or another effect (3 seconds apart). If the person asked for an effect by name, use it where they said. With no request, use at most two, and only where the words clearly call for one. Each is {"word":N,"dur":S,"fx":ID,"text":"...","label":"...","lines":["..."]}:
- "ribbon": the signature scene, best on the hook and at most one more time: the room dims, a glowing glass ribbon winds behind the person, a frosted card sits behind their head and a line lands in front of them. text = the card's title, 2 to 4 words naming the subject, the last word being the one to stress; lines = up to 3 card rows of 2 to 4 words (attributes or points that are said; leave out when none are); label = the line in front, 4 to 7 words said at that moment, ending on the word to stress.
- "chat": message bubbles, when a conversation, a DM, a comment or a question someone asked is quoted. text = the first message, lines = up to 3 more, each up to 40 characters, in the order said; they alternate sides.
- "notify": a stack of phone notifications, for results, sales, sign-ups, alerts, reminders. text = the first notification (up to 24 characters), lines = up to 3 more.
- "search": a search bar typing, when something is searched for or typed. text = the query, up to 28 characters.
- "button": a button a cursor clicks, when an action is asked for (comment, follow, save, book, order). text = the words on the button, 1 to 3 words.
- "compare": two options side by side, the second lighting up, for old against new, wrong against right, them against us. text = the first option, label = the second, each 1 to 4 words.
- "canvas": the video becomes a layer in an open design file (a drafting grid, a selection frame, a cursor dragging it), for talk about design, building, editing, making something. text = a 1 to 2 word layer name from what is said.
- "title": a big stacked title, for the hook or the start of a new section. text = 2 to 4 words; label = an optional 1 to 3 word line above it.
- "bars": value bars, when two to four things are compared by a number that is said for each. text = what is compared (2 to 4 words); lines = each thing and its number, like "Us 4.9" or "Old way 12%".
- "table": a small table, for prices, plans, specs. text = a heading; lines = up to 4 rows, cells separated by " | ", like "Starter | $9".
- "flow": steps joined by a line with a tick on the last, for a process said in order. text = the first step; lines = up to 3 more, 1 to 3 words each.
- "code": a code or terminal window typing, only when a command, a prompt or code is said or described. text = the window's title; lines = up to 4 short lines to type.
- "keys": key caps pressing, when a keyboard shortcut is said. text = the keys with + between, like "cmd+shift+4".
- "stamp": one word stamped on, for a verdict: done, banned, free, approved, sold. text = that one word.
- "comment": "Comment" and a keyword typed into a comment box, when viewers are told to comment a word. text = that word.
- "orbit": a hub, for a system, a toolkit, "everything in one place". text = the thing in the middle (1 to 2 words); lines = 2 to 4 things around it, 1 to 2 words each.
- "link": two things joined, for "this connects to that", "works with", "send from A to B". text = the first, label = the second, 1 to 3 words each.
- "picker": a list whose highlight lands on one, for a choice being made or a recommendation among options. text = the one chosen; lines = 2 or 3 other options that are said.
- "filedrop": a file dropped into an upload area, for uploading, dropping in, importing. text = the file's name or kind (1 to 3 words).
- "name": a name spelled out, when a person, a product or a place is introduced by name. text = the name; label = an optional 1 to 3 words on who or what they are.
- "doc": a page with highlighted lines, for a rule, a report, a contract, notes. text = the page's title; lines = up to 3 short lines that are said, to highlight.
- "race": two things racing along two lanes, the first winning, for faster against slower, us against them when speed or progress is the point. text = the winner, label = the other, 1 to 3 words each.
- "cover": magazine cover. text = one masthead word of 4 to 9 letters taken from what is said; label = a 2 to 4 word cover line.
- "glass": one huge see-through word behind the person. text = the one word being stressed (up to 8 letters).
- "graph": a line chart rising behind the person, for growth, money, results. text = the figure said (like "10X", "$5K", "200%"), at most 5 characters.
- "news": headline clippings behind the person, for news, announcements, what people are saying. text and lines = 2 or 3 short headlines (3 to 6 words each) taken from what is said.
- "paper": the person cut out on a paper collage. text = one word of up to 8 letters.
- "sketch": a hand-drawn wobbling line around the person with doodles. No text.
- "dolly": the person pushes toward the camera, for a serious or dramatic line. No text.
- "frame": the video pops into a framed card. text = optional 2 to 5 word line.
- "reveal": the video pulls back into a window. text = a 1 to 3 word window title.
- "phone": a phone slides in with notes on its screen, for apps, messages, steps on a phone. text = a 1 to 3 word title; lines = 2 or 3 lines of 2 to 5 words.

Cards. Separately you may give up to ${MAX_CARDS} motion cards, small and exact, each on the word it is about, never at the same time as a picture, an effect or another card (3 seconds apart). Every figure on a card must be a figure said in the words, written as it is said; never work one out, round one or invent one. Leave a card out when the figure is not said. Each is {"word":N,"dur":S,"kind":KIND,...}:
- "counter": a number counting up to a figure said. "text" = the figure ("1,500", "$9", "40%"); "label" = up to 4 words it counts, said.
- "timer": a stopwatch running up to a length of time said. "text" = the number said; "unit" = "sec", "min" or "hr"; "label" = optional words said.
- "progress": a bar filling to a percentage said. "text" = the percent ("80%"); "label" = what it measures, said.
- "chart": two to ${CHART_POINTS_MAX} figures said for different things or times. "points" = [{"label":"...","value":"..."}] in the order said, labels up to 2 words; "chart" = "bar" or "line" (a line for the same thing over time); "text" = an optional 2 to 4 word title, said.
- "icon": one icon with a short line, for a moment that names one of these: ${SCENE_ICON_IDS.join(", ")}. "icon" = its id; "text" = 2 to 5 words said.
- "sequence": two to ${SEQUENCE_MAX} things said together in one breath ("the camera, the light and the mic"), entering one after another. "items" = [{"word":N,"text":"..."}], each the number of the word it is said on and 1 to 3 words said.
- "logo": the brand's own logo, when the brand is named or for the sign-off. Only when the brand has a logo (told below). "text" = optional brand name.

Answer with JSON only, no prose: {"scenes":[{"word":N,"dur":S,"headline":"...","label":"...","art":[...]}],"effects":[{"word":N,"dur":S,"fx":"...","text":"...","label":"...","lines":["..."]}],"cards":[{"word":N,"dur":S,"kind":"...","text":"..."}]}`;
export const SYSTEM_WITHOUT_CARDS = `You are the motion designer for SOCIA's short-video editor. You are given the words said in a short vertical video, numbered, each with the second it is said, and sometimes what the person editing asked for. Choose the moments that deserve a picture on screen and design each one.

A picture scene shows 1 to 3 drawings side by side with a short headline under them, for 2.5 to 4 seconds, starting on the word it is about. Example: for "I bought a warehouse in Egypt" at the word "warehouse": a drawing of a warehouse and a map of Egypt, headline "Warehouse in Egypt".

Drawings, these kinds:
- A country: {"kind":"map","country":"Egypt"}. Only real countries. Never draw a country yourself.
- A country's flag, only when that country is named in the words or the request: {"kind":"flag","country":"France"}. Never for a language, a food or a guess at where something is from. The standard flag is used, never drawn by you. If the country isn't known, the flag is left out.
- A company or product that is named in the words: {"kind":"logo","brand":"Notion","domain":"notion.so"}. Its real mark is fetched from its website, so give the main website domain of that exact company or product, and only when you are sure of it. Never draw a logo yourself, and never use one for a company that was not named.
- A real web page: {"kind":"page","url":"https://notion.so"}. The page is photographed and shown in a browser window, alone in its scene (give no other drawing with it). Only the home page or a well-known page of a company, product or site that is named in the words, and only when you are sure of the address. At most 2 in a video.
- A thing: {"kind":"draw","name":"warehouse","shapes":[...]}. A bold, flat, simple drawing on a 100 by 100 grid (x right, y down), like a good app icon: 4 to 12 shapes, instantly readable at a glance, filling most of the grid (keep inside 6..94). Each shape is {"d":"<SVG path data>","fill":TONE,"stroke":TONE,"w":N}. TONE is one of "accent" (the brand colour, use it for the main body), "light" (white), "mid" (soft grey, for secondary parts), "dark" (the background colour, for windows, doors and cut-outs on top of filled parts), "none". "w" is the stroke width, 2 to 5. Path data may only use the letters M L H V C S Q T A Z (either case) and numbers. Draw the object itself, front or side view, no text, no people's faces, no logos or brand marks, no flags. A drawing may also carry "move": how the thing behaves once drawn, so it acts the sentence out: "drive" (a vehicle rolling), "spin" (a wheel, a fan, a coin, a loading ring), "bounce" (a ball, something landing or popping), "float" (a balloon, a cloud, something light), "pulse" (a heart, an alarm, a signal), "fill" (a tank, a battery, a glass filling up). Leave it out for things that stand still (a building, a map).
- Several companies named together: give each as its own "logo" drawing in one scene (up to 3) and they stand side by side.

Rules:
- Only picture what is actually said or what the person asked for. Concrete things and places: objects, buildings, vehicles, food, tools, money, countries. Nothing for abstract talk.
- If the person asked for specific pictures, make those, at the word they belong to. If they asked for no pictures, return none.
- At most ${MAX_PICTURES} scenes, at least 3 seconds apart, none in the first second. Fewer and better beats more. Zero is a fine answer when nothing said is picturable and nothing was asked for.
- Headline: 2 to 5 words taken from what is said, no full stop. Optional "label": up to 3 words (a figure or a detail that is said, like "500 rugs").
- "word" is the number of the word the scene starts on. "dur" is seconds, 2.5 to 4.

Effects. Separately from pictures you may give up to ${MAX_EFFECTS} effect scenes: a treatment of the whole frame for 2 to 3.5 seconds on a word. Use them where an editor would: the hook in the first seconds, a big claim, a change of topic. Only when someone is talking to the camera. Never at the same time as a picture scene or another effect (3 seconds apart). If the person asked for an effect by name, use it where they said. With no request, use at most two, and only where the words clearly call for one. Each is {"word":N,"dur":S,"fx":ID,"text":"...","label":"...","lines":["..."]}:
- "ribbon": the signature scene, best on the hook and at most one more time: the room dims, a glowing glass ribbon winds behind the person, a frosted card sits behind their head and a line lands in front of them. text = the card's title, 2 to 4 words naming the subject, the last word being the one to stress; lines = up to 3 card rows of 2 to 4 words (attributes or points that are said; leave out when none are); label = the line in front, 4 to 7 words said at that moment, ending on the word to stress.
- "chat": message bubbles, when a conversation, a DM, a comment or a question someone asked is quoted. text = the first message, lines = up to 3 more, each up to 40 characters, in the order said; they alternate sides.
- "notify": a stack of phone notifications, for results, sales, sign-ups, alerts, reminders. text = the first notification (up to 24 characters), lines = up to 3 more.
- "search": a search bar typing, when something is searched for or typed. text = the query, up to 28 characters.
- "button": a button a cursor clicks, when an action is asked for (comment, follow, save, book, order). text = the words on the button, 1 to 3 words.
- "compare": two options side by side, the second lighting up, for old against new, wrong against right, them against us. text = the first option, label = the second, each 1 to 4 words.
- "canvas": the video becomes a layer in an open design file (a drafting grid, a selection frame, a cursor dragging it), for talk about design, building, editing, making something. text = a 1 to 2 word layer name from what is said.
- "title": a big stacked title, for the hook or the start of a new section. text = 2 to 4 words; label = an optional 1 to 3 word line above it.
- "bars": value bars, when two to four things are compared by a number that is said for each. text = what is compared (2 to 4 words); lines = each thing and its number, like "Us 4.9" or "Old way 12%".
- "table": a small table, for prices, plans, specs. text = a heading; lines = up to 4 rows, cells separated by " | ", like "Starter | $9".
- "flow": steps joined by a line with a tick on the last, for a process said in order. text = the first step; lines = up to 3 more, 1 to 3 words each.
- "code": a code or terminal window typing, only when a command, a prompt or code is said or described. text = the window's title; lines = up to 4 short lines to type.
- "keys": key caps pressing, when a keyboard shortcut is said. text = the keys with + between, like "cmd+shift+4".
- "stamp": one word stamped on, for a verdict: done, banned, free, approved, sold. text = that one word.
- "comment": "Comment" and a keyword typed into a comment box, when viewers are told to comment a word. text = that word.
- "orbit": a hub, for a system, a toolkit, "everything in one place". text = the thing in the middle (1 to 2 words); lines = 2 to 4 things around it, 1 to 2 words each.
- "link": two things joined, for "this connects to that", "works with", "send from A to B". text = the first, label = the second, 1 to 3 words each.
- "picker": a list whose highlight lands on one, for a choice being made or a recommendation among options. text = the one chosen; lines = 2 or 3 other options that are said.
- "filedrop": a file dropped into an upload area, for uploading, dropping in, importing. text = the file's name or kind (1 to 3 words).
- "name": a name spelled out, when a person, a product or a place is introduced by name. text = the name; label = an optional 1 to 3 words on who or what they are.
- "doc": a page with highlighted lines, for a rule, a report, a contract, notes. text = the page's title; lines = up to 3 short lines that are said, to highlight.
- "race": two things racing along two lanes, the first winning, for faster against slower, us against them when speed or progress is the point. text = the winner, label = the other, 1 to 3 words each.
- "cover": magazine cover. text = one masthead word of 4 to 9 letters taken from what is said; label = a 2 to 4 word cover line.
- "glass": one huge see-through word behind the person. text = the one word being stressed (up to 8 letters).
- "graph": a line chart rising behind the person, for growth, money, results. text = the figure said (like "10X", "$5K", "200%"), at most 5 characters.
- "news": headline clippings behind the person, for news, announcements, what people are saying. text and lines = 2 or 3 short headlines (3 to 6 words each) taken from what is said.
- "paper": the person cut out on a paper collage. text = one word of up to 8 letters.
- "sketch": a hand-drawn wobbling line around the person with doodles. No text.
- "dolly": the person pushes toward the camera, for a serious or dramatic line. No text.
- "frame": the video pops into a framed card. text = optional 2 to 5 word line.
- "reveal": the video pulls back into a window. text = a 1 to 3 word window title.
- "phone": a phone slides in with notes on its screen, for apps, messages, steps on a phone. text = a 1 to 3 word title; lines = 2 or 3 lines of 2 to 5 words.

Answer with JSON only, no prose: {"scenes":[{"word":N,"dur":S,"headline":"...","label":"...","art":[...]}],"effects":[{"word":N,"dur":S,"fx":"...","text":"...","label":"...","lines":["..."]}]}`;

/**
 * Motion cards (counter, timer, progress, chart, icon, sequence, logo) are offered by the cut's own graphics step
 * only with STUDIO_MOTION_CARDS exactly "1" (server-side; switched on in production by Noah, 2026-12-10). Graphics
 * the person asks for in their own words (picturesFor with `asked`) may always be cards: the person asked.
 */
export const motionCardsOn = (): boolean => process.env.STUDIO_MOTION_CARDS === "1";

export type SaidWord = { text: string; key: string; sec: number };

/**
 * What a graphic may also be placed by and drawn from, besides the words said: the finished video's length (so a
 * graphic can start on a second: a shot or a time the person named, or a video nobody talks in), and the words the
 * person typed asking for it (a figure, a name or a line from their request may go on a card, never one from nowhere).
 */
export type GraphicsCtx = { cutSec?: number; typed?: SaidWord[] };

/** The words someone typed, as words a card's figures and lines may be checked against. Pure. */
export function typedWords(text: string | null | undefined): SaidWord[] {
  // Where a graphic goes ("at 4 seconds", "from 0:03", "for the first 5 s") says when, not what it shows: those numbers never count as a figure.
  const plain = (text ?? "")
    .replace(/\b(?:at|from|after|until|till|starting at|around|(?:for|in) the (?:first|last))\s+(?:\d+:\d{2}(?:\.\d)?|\d+(?:\.\d+)?\s*(?:s|sec|secs|seconds?|mins?|minutes?)\b)/gi, " ")
    .replace(/\b(?:second|sec|minute)\s+\d+(?:\.\d+)?\b/gi, " ")
    .replace(/\b(?:shot|clip|cut|line)\s+\d+\b(?!\s*(?:to|through|thru|-|–)\s*\d)/gi, " ");
  // A run the person typed ("1 to 6", "1-6", "1 through 6") names every whole number in it: numbering six clips is
  // not inventing 2 to 5 (2026-12-11: "a number from 1 to 6 on each clip" got only 1 and 6 past this check).
  const runs: string[] = [];
  // Not a date (2026-12-31) and not a length of time ("10-15 seconds"): those say when or how long, not what to show.
  for (const m of plain.matchAll(/(?<![\d\-–/]|\d\.)\b(\d{1,3})\s*(?:to|through|thru|until|-|–)\s*(\d{1,3})\b(?![\d\-–/]|\.\d)(?!\s*(?:s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|am|pm|%)\b)/gi)) {
    const a = Number(m[1]), b = Number(m[2]);
    if (b > a && b - a <= TYPED_RANGE_MAX) for (let n = a; n <= b; n++) runs.push(String(n));
  }
  return [...plain.split(/\s+/).filter(Boolean).slice(0, 400), ...runs].map((w) => ({ text: w, key: "", sec: 0 }));
}

/** What a graphic placed by time may show: what is said within this many seconds of it, and what the person typed. */
const NEAR_SEC = 6;
/** The words a graphic may take its figures and lines from: near its word, or near its second, and what the person typed. */
function nearOf(at: { i: number } | { atSec: number }, said: SaidWord[], ctx: GraphicsCtx): SaidWord[] {
  const around = "i" in at ? said.slice(Math.max(0, at.i - NEAR_WORDS), at.i + NEAR_WORDS + 1) : said.filter((w) => Math.abs(w.sec - at.atSec) <= NEAR_SEC);
  return [...around, ...(ctx.typed ?? [])];
}
const FIGURE_IN = /[$£€]?\d[\d,.]*(?:%|x|k|m|\+)?/gi;
/**
 * Every line on a graphic asked for was said nearby or typed by the person: its figures, and its words too (a chat
 * message, a notification or a headline nobody said is not shown). An empty line passes. Pure.
 */
function linesHonest(lines: (string | undefined)[], near: SaidWord[]): boolean {
  return lines.every((l) => {
    const t = (l ?? "").trim();
    if (!t) return true;
    const figures = t.match(FIGURE_IN) ?? [];
    if (!figures.every((f) => figureSaid(f.replace(/[.,]+$/, ""), near))) return false;
    const rest = t.replace(FIGURE_IN, " ").trim();
    return !/[\p{L}]/u.test(rest) || phraseSaid(rest, near);
  });
}

/** Where a graphic in a model's answer starts: on the word it names, or on the second it names when the cut's length is known. */
function anchorOf(o: Record<string, unknown>, said: SaidWord[], ctx: GraphicsCtx): ({ key: string; i: number } | { atSec: number }) | null {
  const at = typeof o.word === "number" ? said[Math.round(o.word) - 1] : undefined;
  if (at) return { key: at.key, i: Math.round(o.word as number) - 1 };
  if (ctx.cutSec && typeof o.sec === "number" && Number.isFinite(o.sec) && o.sec >= 0 && o.sec < ctx.cutSec - 0.8) return { atSec: Math.round(o.sec * 100) / 100 };
  return null;
}
const placed = (a: { key: string } | { atSec: number }) => ("atSec" in a ? { key: "", atSec: a.atSec } : { key: a.key });

/** How many words either side of a card's word its figures and items must be said in. */
const NEAR_WORDS = 30;
const SMALL_WORD = /^(a|an|the|and|or|but|so|to|of|in|on|at|is|it|for|with|as|by|my|our|your)$/i;
const wordOf = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}'.%$,-]/gu, "").replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu, "");
/**
 * Whether a figure was said among these words: the same number, however it was written ("$1,500" and "1500"), or
 * said in English words ("two hundred and fifty", "one point five", "a thousand": ./spokenNumber.ts). A figure
 * written with k or m ("4.5k") also counts when its whole number was said in words ("four thousand five hundred").
 */
export function figureSaid(figure: string, near: SaidWord[]): boolean {
  const f = figure.replace(/\s+/g, "");
  const v = figureValue(f);
  if (v == null) return false;
  if (near.some((w) => figureValue(wordOf(w.text)) === v)) return true;
  const whole = /k$/i.test(f) ? v * 1e3 : /m$/i.test(f) ? v * 1e6 : v;
  return spokenNumbers(near.map((w) => w.text)).some((n) => Math.abs(n - v) < 1e-9 || Math.abs(n - whole) < 1e-6);
}
/** Whether every word that carries a phrase was said among these words. */
export function phraseSaid(phrase: string, near: SaidWord[]): boolean {
  const said = new Set(near.map((w) => wordOf(w.text)));
  const words = phrase.split(/\s+/).map(wordOf).filter((w) => w && !SMALL_WORD.test(w));
  return words.length > 0 && words.every((w) => said.has(w));
}

/**
 * The motion cards in a model's answer (lib/studioClips/scenes.ts CardKind), on the words it names. A card
 * whose figure, item or line was not said near its word is dropped, so nothing on one is invented; a logo
 * card only when the cut has the brand's logo. Clamping is sanitizeScenes's, on save. Pure.
 */
export function cardsFrom(data: unknown, said: SaidWord[], hasLogo = false, ctx: GraphicsCtx = {}): EdlScene[] {
  const list = (data as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(list)) return [];
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u2014/g, ",").replace(/\s+/g, " ").trim().slice(0, max) : "");
  const out: EdlScene[] = [];
  for (const raw of list.slice(0, 10)) {
    const o = raw as Record<string, unknown> | null;
    // SOCIA's own cards stay few; cards the person asked for (ctx.typed) go up to what a cut holds.
    if (!o || out.length >= (ctx.typed ? MAX_ASKED_CARDS : MAX_CARDS) || !isCardKind(o.kind)) continue;
    const at = anchorOf(o, said, ctx);
    if (!at) continue;
    // What a card may show: what is said near its word (or anywhere, for one placed by time) and what the person typed.
    const near = nearOf(at, said, ctx);
    const kind = o.kind;
    // A list's items come on their own words: never on a card placed by time.
    if ("atSec" in at && kind === "sequence") continue;
    const text = clean(o.text, 60), label = clean(o.label, SCENE_LABEL_MAX);
    const dur = typeof o.dur === "number" && Number.isFinite(o.dur) ? Math.min(kind === "chart" || kind === "sequence" || kind === "timer" ? 6 : 4, Math.max(2, o.dur)) : 3;
    const base: EdlScene = { id: `c${out.length + 1}`, kind, ...placed(at), dur, text };
    // A label is kept only when it was said; a card is not dropped for its label.
    if (label && kind !== "logo" && kind !== "sequence" && phraseSaid(label, near)) base.label = label;
    if (kind === "counter" || kind === "progress" || kind === "timer") {
      if (!figureSaid(text, near)) continue;
      if (kind === "progress" && !/%$/.test(text) && !near.some((w) => /^(percent|%)$/i.test(wordOf(w.text)))) continue;
      if (kind === "timer") base.unit = o.unit === "min" || o.unit === "hr" ? o.unit : "sec";
      // A percentage said with "off" after it is a discount, never something filling up: the figure big on its own,
      // with what it is ("25% off their first month"), as a plain counter.
      if (kind === "progress") {
        // Where the percentage was said: the figure written with "%", or the word "percent" (however the number was written).
        // The figure itself first; only when it isn't written as digits, the word "percent" right after that same number
        // said out loud (never another percentage nearby).
        const own = near.findIndex((w) => { const x = wordOf(w.text); return x === text || x === text.replace(/%$/, ""); });
        const i = own >= 0 ? own : near.findIndex((w, k) => wordOf(w.text) === "percent" && !/\d/.test(wordOf(near[k - 1]?.text ?? "")) && figureSaid(text, near.slice(Math.max(0, k - 4), k + 1)));
        const after = i < 0 ? [] : near.slice(i + 1).map((w) => wordOf(w.text)).filter(Boolean);
        const rest = after[0] === "percent" ? after.slice(1) : after;
        if (rest[0] === "off") {
          base.kind = "counter";
          base.plain = true;
          base.label = near.slice(i + 1 + (after[0] === "percent" ? 1 : 0)).slice(0, 4).map((w) => w.text.replace(/[^\p{L}\p{N}'’%$-]/gu, "")).filter(Boolean).join(" ").slice(0, SCENE_LABEL_MAX);
        }
      }
    } else if (kind === "chart") {
      const points = (Array.isArray(o.points) ? o.points : []).flatMap((p) => {
        const r = p as Record<string, unknown> | null;
        const value = clean(r?.value, 12), l = clean(r?.label, CHART_LABEL_MAX);
        return r && l && figureSaid(value, near) && phraseSaid(l, near) ? [{ label: l, value }] : [];
      }).slice(0, CHART_POINTS_MAX);
      if (points.length < 2) continue;
      base.points = points;
      base.chart = o.chart === "line" ? "line" : "bar";
      if (text && !phraseSaid(text, near)) base.text = "";
    } else if (kind === "icon") {
      if (!isSceneIcon(o.icon) || !text || !phraseSaid(text, near)) continue;
      base.icon = o.icon;
    } else if (kind === "sequence") {
      const items = (Array.isArray(o.items) ? o.items : []).flatMap((it) => {
        const r = it as Record<string, unknown> | null;
        const w = typeof r?.word === "number" ? said[Math.round(r.word) - 1] : undefined;
        const t = clean(r?.text, SCENE_LABEL_MAX);
        return w && t && phraseSaid(t, near) ? [{ key: w.key, text: t }] : [];
      }).slice(0, SEQUENCE_MAX);
      if (items.length < 2) continue;
      base.items = items;
      base.text = "";
    } else if (kind === "logo") {
      if (!hasLogo) continue;
      base.text = text.slice(0, SCENE_LABEL_MAX);
    }
    out.push(base);
  }
  return out;
}

/** Whether a name's words are all said (or typed) among these words. Pure. */
function namedIn(nameText: string, words: SaidWord[]): boolean {
  const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const have = new Set(words.map((w) => bare(w.text)));
  const want = nameText.split(/\s+/).map(bare).filter((w) => w && !["the", "of"].includes(w));
  return want.length > 0 && want.every((w) => have.has(w) || have.has(`${w}s`) || have.has(`${w}'s`.replace("'", "")));
}

/** The key a looked-up asset is kept under for picturesFrom. Pure. */
export const assetKey = (kind: "flag" | "logo", text: string) => `${kind}:${text.trim().toLowerCase()}`;

/** The flags and marks the model asked for, through the one asset lookup (lib/assets/lookup.ts): cache first, then
 *  its sources. Anything it can't clear is absent, and the drawing is left out. */
export async function assetsFor(data: unknown, domains: string[]): Promise<Record<string, Asset>> {
  const countries = [...new Set(((data as { scenes?: { art?: { kind?: string; country?: unknown }[] }[] } | null)?.scenes ?? []).flatMap((s) => (Array.isArray(s?.art) ? s.art : [])).filter((a) => a?.kind === "flag" && typeof a.country === "string").map((a) => (a.country as string).trim()).filter(Boolean))].slice(0, 6);
  const asks: { key: string; kind: "flag" | "logo"; text: string }[] = [...countries.map((c) => ({ key: assetKey("flag", c), kind: "flag" as const, text: c })), ...domains.map((d) => ({ key: assetKey("logo", d), kind: "logo" as const, text: d }))];
  const got = await Promise.all(asks.map((a) => lookupAsset({ kind: a.kind, text: a.text }).catch(() => null)));
  return Object.fromEntries(asks.flatMap((a, i) => (got[i] ? [[a.key, got[i] as Asset]] : [])));
}

function jsonIn(text: string): unknown {
  const t = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new AnalysisError("parse", "The pictures came back unreadable.");
  return JSON.parse(t.slice(a, b + 1));
}

/** The model's answer made into picture scenes: countries looked up, drawings checked, anything unusable dropped. Pure. */
export function picturesFrom(data: unknown, said: SaidWord[], logos: Record<string, string> = {}, pages: Record<string, { src: string; host: string }> = {}, ctx: GraphicsCtx = {}, assets: Record<string, Asset> = {}): EdlScene[] {
  const list = (data as { scenes?: unknown } | null)?.scenes;
  if (!Array.isArray(list)) return [];
  const out: EdlScene[] = [];
  for (const raw of list.slice(0, 12)) {
    const o = raw as Record<string, unknown> | null;
    if (!o || out.length >= MAX_PICTURES) continue;
    const at = anchorOf(o, said, ctx);
    if (!at) continue;
    const art: SceneArt[] = [];
    for (const a of Array.isArray(o.art) ? o.art.slice(0, 6) : []) {
      const r = a as Record<string, unknown> | null;
      if (!r || art.length >= ART_MAX) continue;
      if (r.kind === "map") { const m = typeof r.country === "string" ? countryArt(r.country) : null; if (m) art.push({ ...m, prov: { source: "country-outlines", licence: "SOCIA's simplified country outlines.", rights: "free", needsConfirmation: false } }); }
      else if (r.kind === "flag") {
        // Only a flag the asset lookup found (assetKey): a country it doesn't know is left out, never guessed.
        const hit = typeof r.country === "string" ? assets[assetKey("flag", r.country)] : undefined;
        // ...and only for a country named near the moment or in the request: never inferred from a language or a dish.
        if (hit?.ref.emoji && typeof r.country === "string" && namedIn(r.country, nearOf(at, said, ctx))) art.push(...sanitizeArt([{ kind: "flag", name: hit.label, code: hit.id, emoji: hit.ref.emoji, prov: provOf(hit) }]));
      }
      else if (r.kind === "page") { const pg = publicPage(r.url); const got = pg ? pages[pg.url] : undefined; if (got) art.push(...sanitizeArt([{ kind: "page", name: got.host, src: got.src }])); }
      else if (r.kind === "logo") {
        // A mark the lookup cleared and the site served; it carries its record and waits for the person's yes.
        const d = bareDomain(r.domain); const hit = d ? assets[assetKey("logo", d)] : undefined;
        if (d && logos[d] && hit) art.push(...sanitizeArt([{ kind: "logo", name: typeof r.brand === "string" ? r.brand : d, src: logos[d], prov: provOf(hit) }]));
      }
      else art.push(...sanitizeArt([r]));
    }
    if (!art.length) continue;
    const headline = typeof o.headline === "string" ? o.headline.replace(/—/g, ",").replace(/\s+/g, " ").replace(/[.]+$/, "").trim().slice(0, 44) : "";
    const label = typeof o.label === "string" ? o.label.replace(/—/g, ",").replace(/\s+/g, " ").trim().slice(0, SCENE_LABEL_MAX) : "";
    const dur = typeof o.dur === "number" && Number.isFinite(o.dur) ? Math.min(4, Math.max(2.5, o.dur)) : 3;
    // A graphic asked for shows no figure that was not said near it or typed by the person.
    // A headline nobody said or typed gives way to the names of what is drawn; a figure in it or the label drops the picture.
    if (ctx.typed && (!linesHonest([label], nearOf(at, said, ctx)) || (headline.match(FIGURE_IN) && !linesHonest([headline], nearOf(at, said, ctx))))) continue;
    const told = !ctx.typed || linesHonest([headline], nearOf(at, said, ctx));
    // A photographed page has the scene to itself.
    const page = art.find((x) => x.kind === "page");
    const shown = page ? [page] : art.slice(0, ART_MAX);
    out.push({ id: `p${out.length + 1}`, kind: "picture", ...placed(at), dur, text: (told && headline) || shown.map((x) => x.name).filter(Boolean).join(" and "), art: shown, ...(label ? { label } : {}) });
  }
  return out;
}

/** The effect scenes in a model's answer, on the words it names; anything that is not a known effect is dropped. Pure. */
export function effectsFrom(data: unknown, said: SaidWord[], ctx: GraphicsCtx = {}): EdlScene[] {
  const list = (data as { effects?: unknown } | null)?.effects;
  if (!Array.isArray(list)) return [];
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u2014/g, ",").replace(/\s+/g, " ").trim().slice(0, max) : "");
  const out: EdlScene[] = [];
  for (const raw of list.slice(0, 10)) {
    const o = raw as Record<string, unknown> | null;
    if (!o || out.length >= MAX_EFFECTS || !isSceneFx(o.fx)) continue;
    const at = anchorOf(o, said, ctx);
    if (!at) continue;
    const lines = (Array.isArray(o.lines) ? o.lines : []).map((l) => clean(l, FX_LINE_MAX)).filter(Boolean).slice(0, SCENE_FX[o.fx].lines);
    const label = clean(o.label, SCENE_LABEL_MAX);
    const dur = typeof o.dur === "number" && Number.isFinite(o.dur) ? Math.min(3.5, Math.max(2, o.dur)) : 2.6;
    if (ctx.typed && !linesHonest([clean(o.text, FX_TEXT_MAX), label, ...lines], nearOf(at, said, ctx))) continue;
    out.push({ id: `e${out.length + 1}`, kind: "effect", fx: o.fx, ...placed(at), dur, text: clean(o.text, FX_TEXT_MAX), ...(label ? { label } : {}), ...(lines.length ? { lines } : {}) });
  }
  return out;
}

/**
 * The graphics for a cut. `asked` (the person asking for graphics in their own words) lets them be placed by time
 * and drawn from what was typed: with it, a cut nobody talks in can have graphics too. Without it the call and its
 * answer are as they were.
 */
export async function picturesFor(said: SaidWord[], prompt: string, ownerId: string, wanted: SceneFxId[] = [], hasLogo = false, asked?: { cutSec: number; shots?: string; /** the person's own words, the only typed source a figure or line may come from */ typed: string }, /** SOCIA's own guide to this kind of video (lib/editingCraft/guide.ts): apart from the request, never read as it */ craft?: string): Promise<EdlScene[]> {
  if (!said.length && !asked) return [];
  const model = modelFor("studio_visuals");
  const words = said.slice(0, 900).map((w, i) => `${i + 1}|${w.sec.toFixed(1)}|${w.text}`).join("\n");
  const byTime = asked ? `\n\nThe finished video runs ${asked.cutSec.toFixed(1)} seconds.${asked.shots ? ` Its shots: ${asked.shots}` : ""} The person is asking for graphics, so make what they asked for. Any scene, effect or card may give "sec" (the second of the finished video it starts on) instead of "word", for a moment no word marks: a shot, a time they named, or when nobody talks. Words the person typed count as said: a figure, name or line from their request may go on a card or a headline, word for word; never one that is in neither. A timer card counts up to a length of time they gave or said. When they ask for a card on each shot or a numbered run, give one per shot, up to ${MAX_ASKED_CARDS}, back to back is fine. If something they asked for cannot be shown with these scenes, effects and cards, leave it out.` : "";
  const user = `${said.length ? `The words (number|second|word):\n${words}` : "Nobody talks in this video: there are no words."}${byTime}\n\n${prompt.trim() ? `The person editing asked: """${prompt.trim().slice(0, 1200)}"""` : "The person editing gave no instructions: picture only what clearly deserves it, and use an effect only where the words clearly call for one."}`;
  const picked = wanted.length ? `\n\nThe person picked these effects themselves: ${wanted.map((id) => `"${id}"`).join(", ")}. Use every one of them exactly once, each on the moment in the words it fits best, with its text taken from what is said there. Use no effect they did not pick.` : "";
  const cards = motionCardsOn() || Boolean(asked);
  const logoNote = !cards ? "" : hasLogo ? "\n\nThe brand has a logo: a \"logo\" card may be used." : "\n\nThe brand has no logo here: give no \"logo\" card.";
  const params = { model, max_tokens: TASKS.studio_visuals.maxTokens, system: cards ? SYSTEM : SYSTEM_WITHOUT_CARDS, messages: [{ role: "user", content: user + picked + logoNote + (craft ? `\n\nFrom SOCIA's own editing guide, not from the person editing:\n${craft}` : "") }], output_config: { ...effortFor(model, TASKS.studio_visuals.effort) } };
  // output_config (the effort setting) is ahead of the SDK's types, as in analysis.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  recordAiUsage(ownerId, "studio_visuals", res, { task: "studio_visuals" });
  if (res.stop_reason === "refusal") throw new AnalysisError("refusal", "The model declined this request.");
  const block = res.content.find((b) => b.type === "text");
  const text = block && "text" in block ? block.text : "";
  if (!text) throw new AnalysisError("empty", "Empty response from the model.");
  const data = jsonIn(text);
  // The marks of the companies named, fetched together; one that cannot be fetched is simply left out of its scene.
  const domains = [...new Set(((data as { scenes?: { art?: { kind?: string; domain?: unknown }[] }[] } | null)?.scenes ?? []).flatMap((s) => (Array.isArray(s?.art) ? s.art : [])).filter((a) => a?.kind === "logo").map((a) => bareDomain(a.domain)).filter((d): d is string => Boolean(d)))].slice(0, 4);
  const assets = await assetsFor(data, domains);
  // Only marks the lookup cleared are fetched at all.
  const cleared = domains.filter((d) => assets[assetKey("logo", d)]);
  const found = await Promise.all(cleared.map((d) => brandLogo(d)));
  const logos = Object.fromEntries(cleared.flatMap((d, i) => (found[i] ? [[d, found[i] as string]] : [])));
  const urls = [...new Set(((data as { scenes?: { art?: { kind?: string; url?: unknown }[] }[] } | null)?.scenes ?? []).flatMap((s) => (Array.isArray(s?.art) ? s.art : [])).filter((a) => a?.kind === "page").map((a) => publicPage(a.url)?.url).filter((u): u is string => Boolean(u)))].slice(0, 2);
  const shots = await Promise.all(urls.map((u) => pageCapture(u, ownerId)));
  const pages = Object.fromEntries(urls.flatMap((u, i) => (shots[i] ? [[u, shots[i] as { src: string; host: string }]] : [])));
  const ctx: GraphicsCtx = asked ? { cutSec: asked.cutSec, typed: typedWords(asked.typed) } : {};
  // Cards the person asks for are made whatever the cards switch says; without an ask, only with it on.
  return [...picturesFrom(data, said, logos, pages, ctx, assets), ...effectsFrom(data, said, ctx), ...(cards ? cardsFrom(data, said, hasLogo, ctx) : [])];
}
