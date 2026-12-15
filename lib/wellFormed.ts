/**
 * Text with no half of a character left over (a slice can cut an emoji in two): neither the Claude API nor Postgres
 * takes one. Walks lists and objects.
 */
export function wellFormed<T>(v: T): T {
  if (typeof v === "string") {
    const s = v as string & { toWellFormed?: () => string };
    return (typeof s.toWellFormed === "function" ? s.toWellFormed() : s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd")) as T;
  }
  if (Array.isArray(v)) return v.map(wellFormed) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, wellFormed(x)])) as T;
  return v;
}
