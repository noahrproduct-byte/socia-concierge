// Country flags as the Unicode flag emoji for the country's ISO 3166-1 code (two regional-indicator letters). Nothing
// is downloaded or licensed: the code is a standard, and the flag is drawn by the viewer's own font. The name table is
// deliberately limited to the names SOCIA can match exactly; a country it does not list is "not found", never guessed.
export const COUNTRY_CODES: Record<string, string> = {
  "united states": "US", usa: "US", america: "US", "united kingdom": "GB", uk: "GB", britain: "GB", england: "GB", canada: "CA", mexico: "MX",
  brazil: "BR", argentina: "AR", chile: "CL", colombia: "CO", peru: "PE", france: "FR", germany: "DE", italy: "IT", spain: "ES", portugal: "PT",
  netherlands: "NL", belgium: "BE", switzerland: "CH", austria: "AT", ireland: "IE", sweden: "SE", norway: "NO", denmark: "DK", finland: "FI",
  iceland: "IS", poland: "PL", greece: "GR", turkey: "TR", ukraine: "UA", romania: "RO", "czech republic": "CZ", czechia: "CZ", hungary: "HU",
  russia: "RU", israel: "IL", egypt: "EG", morocco: "MA", nigeria: "NG", ghana: "GH", kenya: "KE", ethiopia: "ET", "south africa": "ZA",
  "saudi arabia": "SA", "united arab emirates": "AE", uae: "AE", qatar: "QA", india: "IN", pakistan: "PK", bangladesh: "BD", "sri lanka": "LK",
  china: "CN", japan: "JP", "south korea": "KR", korea: "KR", taiwan: "TW", "hong kong": "HK", vietnam: "VN", thailand: "TH", malaysia: "MY",
  singapore: "SG", indonesia: "ID", philippines: "PH", australia: "AU", "new zealand": "NZ", jamaica: "JM", cuba: "CU", "puerto rico": "PR",
  "dominican republic": "DO", "costa rica": "CR", panama: "PA", jordan: "JO", lebanon: "LB", iran: "IR", iraq: "IQ", scotland: "GB", wales: "GB",
};

/** The flag emoji for an ISO alpha-2 code; null when it isn't two letters. */
export function flagEmoji(code: string): string | null {
  const c = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return null;
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** The flag for a country's name or two-letter code, as written; null for anything not listed above. */
export function flagFor(text: string): { code: string; name: string; emoji: string } | null {
  const t = text.trim().toLowerCase().replace(/^((the|a|an)\s+)?(flag of\s+)?(the\s+)?/, "").replace(/\s+flag$/, "").trim();
  if (!t) return null;
  const known = new Set(Object.values(COUNTRY_CODES));
  const code = COUNTRY_CODES[t] ?? (/^[a-z]{2}$/.test(t) && known.has(t.toUpperCase()) ? t.toUpperCase() : null);
  const emoji = code ? flagEmoji(code) : null;
  return code && emoji ? { code, name: t, emoji } : null;
}
