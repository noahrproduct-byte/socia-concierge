// Waitlist addresses: what counts as one, and the one form it is stored in.
// Pure and browser-safe, so the form and the server agree.

export const EMAIL_MAX = 254;

// A practical check, not RFC 5322: one @, a local part without spaces, and a
// domain with a dot and a letters-only ending of two or more.
const SHAPE = /^[^\s@"<>(),;:\\[\]]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/;

/** The address as stored: trimmed and lower-cased. */
export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

/** The stored form of a valid address, or null. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = normalizeEmail(raw);
  if (e.length < 6 || e.length > EMAIL_MAX) return null;
  const [local] = e.split("@");
  if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  return SHAPE.test(e) ? e : null;
}

/** What the form says for an address that doesn't pass, or null when it's fine. */
export function emailProblem(raw: string): string | null {
  if (!raw.trim()) return "Enter your email address.";
  return cleanEmail(raw) ? null : "That email address doesn't look right. Check it and try again.";
}
