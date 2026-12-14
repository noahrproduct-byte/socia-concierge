// What goes on screen over covered footage, picked from what is said there, the way Noah's own founder ad does it
// (docs/video-editing/patterns/noah-founder-edit.md). The panel over the footage is a stage, and the words said over it
// become its beats, one every one to three seconds:
//   "no X, no Y, no Z"                      the rows, each on its word         (sequence)
//   "what to post, what to say, how to..."  the parallel things, in order      (sequence)
//   "simpler, faster, more affordable"      the qualities, stacking            (sequence)
//   "the time to X, nor the money to Y"     the pair, side by side             (sequence)
//   "25% off"                               the figure, big, on its own        (counter, plain)
//   the brand's own name                    its wordmark, spelled the brand's way (line)
//   anything else                           a headline of its content words    (line)
// Every word on a beat was said there. Nothing is worked out, rounded or invented. Pure.
import type { EdlScene } from "./scenes";

export type HeardWord = { text: string; at: number; key: string };
export type Span = { at: number; end: number };

/** Words a headline leaves out: the captions carry the sentence, the beat names what it is about ("One platform"). */
export const SMALL = new Set("um umm uh uhh er ah like so and but or the a an to of in on at for with from by is are was were be been it it's its this that these those i i'm me my we our you your they them he she his her just really very basically actually kind sort then there here what which who how when where why can will would could should do does did have has had not if as up out about into than also all some any more most get got make makes made going gonna want".split(" "));
const BEAT_MAX = 5, SEQ_MAX = 4, ITEM_MAX = 40;
/** How long a list stays after its last row lands (each row lands on its own word: SceneLayer, for a beat). */
const LIST_HOLD = 1.6;
/** One frame and a little: a beat ends this much before the next starts, so frame rounding never drops one (scenes.ts sceneSpans). */
const FRAME_GAP = 0.07;
const r2 = (n: number) => Math.round(n * 100) / 100;
const clean = (t: string) => t.replace(/[^\p{L}\p{N}%$'’-]/gu, "");
const low = (t: string) => clean(t).toLowerCase();
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** Where a spoken phrase ends: a sentence or clause mark after the word. */
const stops = (t: string) => /[.,!?;:]$/.test(t.trim());

export type Pick = { from: number; to: number; scene: Omit<EdlScene, "id"> };

/** "no X" rows: each "no"/"without" and the words after it, up to a comma, the next "no", or four words. */
function noRows(ws: HeardWord[]): Pick[] {
  const out: Pick[] = [];
  let i = 0;
  while (i < ws.length) {
    const rows: { key: string; text: string; from: number; to: number }[] = [];
    let j = i;
    while (j < ws.length && low(ws[j].text) === "no" && !stops(ws[j].text) && (!rows.length || ws[j].at - ws[rows.at(-1)!.to].at < 4)) {
      let k = j + 1;
      const said: string[] = [];
      while (k < ws.length && said.length < 4 && low(ws[k].text) !== "no") { said.push(clean(ws[k].text)); if (stops(ws[k].text)) { k++; break; } k++; }
      // A whole row: it ends on a mark or where the next "no" begins, never cut off mid-phrase.
      if (!said.filter(Boolean).length || !(stops(ws[k - 1].text) || low(ws[k]?.text ?? "") === "no")) break;
      rows.push({ key: ws[j].key, text: `No ${said.filter(Boolean).join(" ")}`.slice(0, ITEM_MAX), from: j, to: k - 1 });
      j = k;
      while (j < ws.length && /^(and|or|also)$/.test(low(ws[j].text))) j++;
    }
    if (rows.length >= 2) {
      const items = rows.slice(0, SEQ_MAX);
      out.push({ from: items[0].from, to: items.at(-1)!.to, scene: { kind: "sequence", key: items[0].key, dur: r2(Math.min(8, ws[items.at(-1)!.from].at - ws[items[0].from].at + LIST_HOLD)), text: "", items: items.map((r) => ({ key: r.key, text: r.text })), beat: true } });
      i = items.at(-1)!.to + 1;
    } else i++;
  }
  return out;
}

/** Parallel things said in a row: "what to post, what to say, how to film it", "simpler, faster, more affordable". */
function parallels(ws: HeardWord[]): Pick[] {
  const out: Pick[] = [];
  const isQ = (t: string) => /^(what|how|where|when|why|who)$/.test(low(t));
  const isQuality = (i: number) => /^\w{3,}er$/.test(low(ws[i].text)) && !/^(never|ever|other|after|over|under|either|whether|together|number|offer|order|water|paper|super)$/.test(low(ws[i].text));
  let i = 0;
  while (i < ws.length) {
    const rows: { key: string; text: string; from: number; to: number }[] = [];
    let j = i;
    // "what to X" rows
    while (j + 2 < ws.length && isQ(ws[j].text) && low(ws[j + 1].text) === "to") {
      let k = j + 2;
      const said = [clean(ws[j].text), "to"];
      while (k < ws.length && said.length < 5 && !isQ(ws[k].text) && low(ws[k].text) !== "and") { said.push(clean(ws[k].text)); if (stops(ws[k].text)) { k++; break; } k++; }
      rows.push({ key: ws[j].key, text: cap(said.join(" ")).slice(0, ITEM_MAX), from: j, to: k - 1 });
      j = k;
      while (j < ws.length && /^(and|or)$/.test(low(ws[j].text))) j++;
    }
    // "saving time, saving money, and growing your business" rows: each starts on an -ing word and ends at its comma
    if (rows.length < 2) {
      rows.length = 0; j = i;
      while (j < ws.length && /^\w{3,}ing$/.test(low(ws[j].text)) && !/^(thing|something|nothing|anything|everything|bring|king|morning|evening)$/.test(low(ws[j].text))) {
        let k = j;
        const said: string[] = [];
        while (k < ws.length && said.length < 4) { said.push(clean(ws[k].text)); if (stops(ws[k].text)) { k++; break; } k++; }
        rows.push({ key: ws[j].key, text: cap(said.join(" ")).slice(0, ITEM_MAX), from: j, to: k - 1 });
        j = k;
        while (j < ws.length && /^(and|or)$/.test(low(ws[j].text))) j++;
        if (!stops(ws[k - 1]?.text ?? "") && !/^(and|or)$/.test(low(ws[k - 1]?.text ?? ""))) break;
      }
    }
    // "simpler, faster, more affordable" rows
    if (rows.length < 2) {
      rows.length = 0; j = i;
      while (j < ws.length) {
        // A comma between the qualities ("simpler, faster, and ..."): two -er words side by side are no list ("a better burger").
        const listed = rows.length === 0 ? stops(ws[j].text) || (/^(more|less)$/.test(low(ws[j].text)) && stops(ws[j + 1]?.text ?? "")) : stops(ws[rows.at(-1)!.to].text);
        if (!listed) break;
        if (isQuality(j)) { rows.push({ key: ws[j].key, text: `${cap(clean(ws[j].text))}.`, from: j, to: j }); j++; }
        else if (/^(more|less)$/.test(low(ws[j].text)) && j + 1 < ws.length && /^\w{4,}$/.test(clean(ws[j + 1].text)) && !SMALL.has(low(ws[j + 1].text))) { rows.push({ key: ws[j].key, text: `${cap(clean(ws[j].text))} ${clean(ws[j + 1].text)}.`, from: j, to: j + 1 }); j += 2; }
        else break;
        while (j < ws.length && /^(and|or)$/.test(low(ws[j].text))) j++;
      }
    }
    if (rows.length >= 2) {
      const items = rows.slice(0, SEQ_MAX);
      out.push({ from: items[0].from, to: items.at(-1)!.to, scene: { kind: "sequence", key: items[0].key, dur: r2(Math.min(8, ws[items.at(-1)!.from].at - ws[items[0].from].at + LIST_HOLD)), text: "", items: items.map((r) => ({ key: r.key, text: r.text })), beat: true } });
      i = items.at(-1)!.to + 1;
    } else i++;
  }
  return out;
}

/**
 * Two things said as a pair, "the time to create content, nor the money to hire an agency": a phrase ending on a mark,
 * "nor" (or "or"), and a second phrase that opens on the same word as the first. Each row is the phrase as said, its
 * opening article dropped ("Time to create content"). Three to eight words each once the article is dropped; never a
 * question.
 */
function pairs(ws: HeardWord[]): Pick[] {
  const out: Pick[] = [];
  ws.forEach((w, n) => {
    if (!/^(nor|or)$/.test(low(w.text)) || n < 2 || n + 2 >= ws.length || !stops(ws[n - 1].text)) return;
    const lead = low(ws[n + 1].text);
    // The shared opening is a determiner ("the", "your", "no", "more"): two things named, not two clauses ("we had..., or we could...").
    if (!/^(the|a|an|your|my|our|their|his|her|its|no|more|less)$/.test(lead)) return;
    let b = -1;
    for (let k = n - 2; k >= Math.max(0, n - 8); k--) { if (k < n - 1 && stops(ws[k].text)) break; if (low(ws[k].text) === lead) { b = k; break; } }
    if (b < 0) return;
    let e = n + 1;
    while (e < ws.length - 1 && e - n < 8 && !stops(ws[e].text)) e++;
    if (!stops(ws[e].text)) return;
    const row = (a: number, z: number) => {
      const said = ws.slice(a, z + 1).map((x) => clean(x.text)).filter(Boolean);
      return cap((/^(the|a|an)$/.test(said[0]?.toLowerCase() ?? "") ? said.slice(1) : said).join(" "));
    };
    const rows = [{ key: ws[b].key, text: row(b, n - 1), from: b, to: n - 1 }, { key: ws[n + 1].key, text: row(n + 1, e), from: n + 1, to: e }];
    // Things named with what they are for ("time to create content"), never a plain either/or ("the train, or the bus")
    // or a question ("the red one, or the blue one?").
    if (/\?$/.test(ws[e].text.trim()) || rows.some((r) => r.text.split(" ").length < 3 || r.text.length > ITEM_MAX)) return;
    out.push({ from: b, to: e, scene: { kind: "sequence", key: rows[0].key, dur: r2(Math.min(8, ws[n + 1].at - ws[b].at + LIST_HOLD)), text: "", items: rows.map((r) => ({ key: r.key, text: r.text })), beat: true } });
  });
  return out;
}

/** A percentage said ("25%", "25 percent"), big on its own, with the words right after it ("off your first month"). */
function percents(ws: HeardWord[]): Pick[] {
  const out: Pick[] = [];
  ws.forEach((w, i) => {
    const t = clean(w.text);
    const pct = /^\d{1,3}%$/.test(t) ? t : /^\d{1,3}$/.test(t) && low(ws[i + 1]?.text ?? "") === "percent" ? `${t}%` : null;
    // "100%" is said for emphasis ("100% sure"), not as a figure.
    if (!pct || pct === "100%") return;
    const after = pct === t ? i + 1 : i + 2;
    const label = ws.slice(after, after + 4).map((x) => clean(x.text)).filter(Boolean);
    const cut = label.findIndex((_, k) => stops(ws[after + k]?.text ?? ""));
    const words = cut >= 0 ? label.slice(0, cut + 1) : label;
    out.push({ from: i, to: Math.max(i, after - 1 + words.length), scene: { kind: "counter", key: w.key, dur: 2.4, text: pct, ...(words.length ? { label: words.join(" ").slice(0, 40) } : {}), plain: true, beat: true } });
  });
  return out;
}

/** The brand's name said: its wordmark, spelled the brand's way. */
function wordmarks(ws: HeardWord[], spellings: string[]): Pick[] {
  const names = new Map(spellings.map((s) => [s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), s]));
  return ws.flatMap((w, i) => {
    const name = names.get(low(w.text).replace(/[^\p{L}\p{N}]/gu, ""));
    return name ? [{ from: i, to: i, scene: { kind: "line" as const, key: "", atSec: r2(w.at), dur: 1.6, text: name, beat: true as const } }] : [];
  });
}

/** The patterns found in `ws`, in the order above, none overlapping another (word indices into `ws`). */
export function patternPicks(ws: HeardWord[], spellings: string[] = []): Pick[] {
  const taken: Pick[] = [];
  for (const p of [...noRows(ws), ...parallels(ws), ...pairs(ws), ...percents(ws), ...wordmarks(ws, spellings)]) {
    if (taken.some((t) => p.from <= t.to && t.from <= p.to)) continue;
    taken.push(p);
  }
  return taken;
}

/**
 * The beats for the covered stretches `spans` from the words heard there (output seconds). Patterns first, in the
 * order above, never overlapping; the time left between them gets a headline where a whole short clause is said there.
 */
export function stageBeats(heard: HeardWord[], spans: Span[], spellings: string[] = []): Omit<EdlScene, "id">[] {
  const out: { at: number; scene: Omit<EdlScene, "id"> }[] = [];
  for (const g of spans) {
    const ws = heard.filter((w) => w.at >= g.at - 0.2 && w.at < g.end);
    const taken = patternPicks(ws, spellings);
    // Each pattern beat comes on with its first word and lasts no further than the next one or the stretch's end.
    // Only patterns whose first word is inside the cover (never a beat over the face), each at least 0.8 s clear of the
    // last one; each then ends a frame before the next starts.
    // Two too close together: the one that carries more of what is said stays (a list over the brand's name before it).
    const placed: { at: number; pick: Pick; scene: Omit<EdlScene, "id"> }[] = [];
    // A beat needs 0.8 s of cover left to be read: one said just before the cover ends gives its words back.
    for (const p of taken.filter((p) => ws[p.from].at >= g.at && g.end - ws[p.from].at >= 0.8).sort((a, b) => ws[a.from].at - ws[b.from].at)) {
      const at = r2(ws[p.from].at);
      const x = { at, pick: p, scene: { ...p.scene, ...(p.scene.atSec != null ? { atSec: at } : {}) } };
      const prev = placed.at(-1);
      if (prev && at - prev.at < 0.8 + FRAME_GAP) { if (p.to - p.from > prev.pick.to - prev.pick.from) placed[placed.length - 1] = x; continue; }
      placed.push(x);
    }
    // Only the beats placed keep their words from the headlines; a pattern left out gives its words back.
    const used = placed.map((x) => x.pick);
    // Each lasts until the next or the cover's end, and never past the cover: off it, the stage would be bare text on the picture.
    placed.forEach((x, k) => { x.scene.dur = r2(Math.min(g.end - x.at, Math.max(0.8, Math.min(x.scene.dur, Math.min(g.end, placed[k + 1]?.at ?? g.end) - x.at - FRAME_GAP)))); });
    const gaps: Span[] = [];
    let t = g.at;
    for (const x of placed) { if (x.at - t > 0.8) gaps.push({ at: t, end: x.at - FRAME_GAP }); t = Math.max(t, x.at + x.scene.dur + FRAME_GAP); }
    if (g.end - t > 0.8) gaps.push({ at: t, end: g.end });
    // Headlines over the time left: a whole short clause as it is said (two to seven words between pauses or marks), never
    // a piece of a sentence. Where no clause that short is said, nothing: the captions carry it.
    const lines: { at: number; scene: Omit<EdlScene, "id"> }[] = [];
    const free = ws.filter((w) => !used.some((t) => w.at >= ws[t.from].at && w.at <= ws[t.to].at));
    const clauses: HeardWord[][] = [[]];
    free.forEach((w, k) => {
      const prev = free[k - 1];
      if (prev && (stops(prev.text) || w.at - prev.at > 0.9 || ws.indexOf(w) !== ws.indexOf(prev) + 1)) clauses.push([]);
      clauses[clauses.length - 1].push(w);
    });
    for (const gap of gaps) {
      for (const c of clauses) {
        // Up to seven words (two or three lines on the stage), never longer than a stage line holds.
        if (c.length < 2 || c.length > 7 || c[0].at < gap.at - 0.2 || c[0].at >= gap.end - 0.8) continue;
        if (c.map((w) => clean(w.text)).join(" ").length > ITEM_MAX) continue;
        if (!c.some((w) => !SMALL.has(low(w.text)))) continue;
        // Whole on both sides: it starts after a mark (or the stretch's first word) and ends on one, and doesn't lean on
        // what came before ("and right now", "because ...").
        const first = ws.indexOf(c[0]);
        if (!stops(c.at(-1)!.text) || (first > 0 && !stops(ws[first - 1].text)) || /^(and|but|so|or|because|then|which|that)$/.test(low(c[0].text))) continue;
        const at = r2(Math.max(gap.at, c[0].at));
        if (lines.length && at < lines.at(-1)!.at + lines.at(-1)!.scene.dur + FRAME_GAP) continue;
        const end = Math.min(gap.end, Math.max(at + 1.4, c.at(-1)!.at + 0.8), at + BEAT_MAX);
        lines.push({ at, scene: { kind: "line", key: "", atSec: at, dur: r2(end - at - FRAME_GAP), text: cap(c.map((w) => clean(w.text)).filter(Boolean).join(" ")), beat: true } });
      }
    }
    const all = [...placed, ...lines].sort((a, b) => a.at - b.at);
    // The same line twice in a row (the brand named again a moment later) stays up as one.
    const merged: typeof all = [];
    for (const x of all) {
      const last = merged.at(-1);
      if (last && x.scene.kind === "line" && last.scene.kind === "line" && last.scene.text === x.scene.text && x.at - (last.at + last.scene.dur) < 0.3 && x.at + x.scene.dur - last.at <= BEAT_MAX) { last.scene.dur = r2(x.at + x.scene.dur - last.at); continue; }
      merged.push(x);
    }
    // Covered footage is never left empty between two beats: each stays up until the next one comes on (or the cover
    // ends), up to BEAT_MAX, so the stage hands over instead of going black between them.
    merged.forEach((x, k) => { const next = merged[k + 1]?.at ?? g.end; x.scene.dur = r2(Math.max(x.scene.dur, Math.min(BEAT_MAX, next - x.at - FRAME_GAP, g.end - x.at))); });
    out.push(...merged.map((x) => ({ at: x.at, scene: x.scene })));
  }
  return out.sort((a, b) => a.at - b.at).map((x) => x.scene);
}
