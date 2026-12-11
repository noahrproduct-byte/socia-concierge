// Numbers said in words, in English, read from a transcript's words: "fifty", "two hundred and fifty", "one point
// five", "half", "a thousand", "twenty five". Pure and deterministic: no model is asked. visualsModel.ts figureSaid
// uses it so a motion card's figure counts as said when the speaker said it in words, not only in digits.
//
// What it reads, and nothing more:
//   zero to nineteen; twenty to ninety, alone or with one to nine after them ("twenty five", "twenty-five");
//   "hundred" after one to nineteen or "a" ("fifteen hundred" is 1500); "thousand", "million", "billion", each after a
//   number below it or "a", largest first; "and" only between a hundred or a scale and the rest ("two hundred and
//   fifty"); "point" and digit words after a whole number ("one point five", "zero point two five"); "half" or "a
//   half" alone (0.5); "and a half" after a whole number ("two and a half" is 2.5).
// What it refuses (reads as separate numbers or none): ordinals ("fifth"), "dozen", "couple", "few", years and
// prices said in pairs ("nineteen ninety" is 19 and 90, "five fifty" is 5 and 50), "point five" with no whole number
// before it, "a" or "and" on their own, digits mixed with words ("2 million" gives nothing here; the digit is read by
// figureSaid as before), and any other language.

const UNITS: Readonly<Record<string, number>> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS: Readonly<Record<string, number>> = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES: Readonly<Record<string, number>> = { thousand: 1e3, million: 1e6, billion: 1e9 };

type Last = "start" | "a" | "unit" | "teen" | "tens" | "hundred" | "scale";

const has = (o: Readonly<Record<string, number>>, k: string | undefined): k is string => k !== undefined && Object.hasOwn(o, k);
const isNumberWord = (k: string | undefined) => has(UNITS, k) || has(TEENS, k) || has(TENS, k);

/**
 * A transcript's words as this reads them: lower case, letters only. A hyphenated word is split only when every part
 * is a number word ("twenty-five"); otherwise ("twenty-first", "twenty-something", "one-off") it is no number at all,
 * kept as one token so no part of it can count as a figure said.
 */
export function numberTokens(words: readonly string[]): string[] {
  return words.flatMap((w) => {
    const parts = w.toLowerCase().split(/[-‐‑]/).map((p) => p.replace(/[^a-z]/g, "")).filter(Boolean);
    if (parts.length > 1 && !parts.every((p) => isNumberWord(p))) return [parts.join("")];
    return parts;
  });
}

/** The number said from token `i` on, read as far as it goes, with the token after it; null where none starts there. */
export function numberAt(tokens: readonly string[], i: number): { value: number; end: number } | null {
  let total = 0, current = 0, last: Last = "start", lastScale = Infinity, j = i;
  let best: { value: number; end: number } | null = null;
  const keep = () => { best = { value: total + current, end: j }; };
  while (j < tokens.length) {
    const t = tokens[j];
    if (t === "a" && last === "start") {
      const n = tokens[j + 1];
      if (n === "half") return { value: 0.5, end: j + 2 };
      if (n !== "hundred" && !has(SCALES, n)) return null;
      last = "a"; j++; continue;
    }
    if (t === "half" && last === "start") return { value: 0.5, end: j + 1 };
    if (has(UNITS, t)) {
      if (last === "tens" && UNITS[t] > 0) current += UNITS[t];
      else if (last === "start" || last === "hundred" || last === "scale") current += UNITS[t];
      else break;
      last = "unit"; j++; keep(); continue;
    }
    if (has(TEENS, t) || has(TENS, t)) {
      if (last !== "start" && last !== "hundred" && last !== "scale") break;
      current += has(TEENS, t) ? TEENS[t] : TENS[t];
      last = has(TEENS, t) ? "teen" : "tens"; j++; keep(); continue;
    }
    if (t === "hundred") {
      if (last === "a") current = 100;
      else if ((last === "unit" || last === "teen") && current >= 1 && current <= 19) current *= 100;
      else break;
      last = "hundred"; j++; keep(); continue;
    }
    if (has(SCALES, t)) {
      const s = SCALES[t];
      if (s >= lastScale) break;
      if (last === "a") current = 1;
      else if (last === "start" || current === 0) break;
      total += current * s; current = 0; lastScale = s;
      last = "scale"; j++; keep(); continue;
    }
    if (t === "and" && last !== "start" && last !== "a") {
      // "and a half" after a whole number.
      if (tokens[j + 1] === "a" && tokens[j + 2] === "half") return { value: total + current + 0.5, end: j + 3 };
      // "two hundred and fifty": only after a hundred or a scale, and only with a number after it.
      if ((last === "hundred" || last === "scale") && isNumberWord(tokens[j + 1])) { j++; last = last === "hundred" ? "hundred" : "scale"; continue; }
      break;
    }
    if (t === "point" && last !== "start" && last !== "a" && has(UNITS, tokens[j + 1])) {
      let k = j + 1, digits = "";
      while (has(UNITS, tokens[k])) { digits += String(UNITS[tokens[k]]); k++; }
      return { value: Number(`${total + current}.${digits}`), end: k };
    }
    break;
  }
  return best;
}

/** Every number said in words among these words, in the order said. A number inside a longer one is not counted on its own. */
export function spokenNumbers(words: readonly string[]): number[] {
  const tokens = numberTokens(words);
  const out: number[] = [];
  for (let i = 0; i < tokens.length;) {
    const n = numberAt(tokens, i);
    if (n && n.end > i) { out.push(n.value); i = n.end; } else i++;
  }
  return out;
}
