// Which video an observation is about, and when it may be paid for (lib/videoObservations/keys.ts). Pure.

import { describe, expect, it } from "vitest";
import { HEARD_KINDS, LOOK_KINDS, OBSERVATION_KINDS, OBSERVATION_LIMITS, fileKey, igKey, isHeardKind, isLookKind, isObservationKind, isVideoKey, mayHold, notNow, ownerOfKey } from "./keys";

const A = "aaaaaaaa-1111-4000-8000-000000000001", B = "bbbbbbbb-1111-4000-8000-000000000002";
const FP = "c".repeat(64);

describe("a video's key", () => {
  it("a public post is one key for everyone; a customer's file carries the customer, so two customers' files are never one", () => {
    expect(igKey("DAbc_123-xy")).toBe("ig:DAbc_123-xy");
    expect([fileKey(A, FP), fileKey(B, FP)]).toEqual([`file:${A}:${FP}`, `file:${B}:${FP}`]);
    expect(fileKey(A.toUpperCase(), FP)).toBe(`file:${A}:${FP}`);
    expect([ownerOfKey(fileKey(A, FP)!), ownerOfKey("ig:DAbc_123-xy"), ownerOfKey("nonsense")]).toEqual([A, null, null]);
  });

  it("nothing that is not a short code, a customer or a fingerprint makes a key", () => {
    for (const bad of [null, undefined, "", "a", "has space", "../etc", "x".repeat(41), "ig:DAbc"]) expect(igKey(bad as never), String(bad)).toBeNull();
    for (const [o, f] of [[null, FP], [A, null], ["not-a-uuid", FP], [A, "short"], [A, "Z".repeat(64)], [A, `${FP}:extra`], [`${A}:x`, FP]] as const) expect(fileKey(o, f), `${o} ${f}`).toBeNull();
    for (const k of ["ig:DAbc_123-xy", `file:${A}:${FP}`]) expect(isVideoKey(k), k).toBe(true);
    for (const k of ["", "ig:", "ig:a b", `file:${FP}`, `file:${A}`, `file:${A}:`, `upload:${FP}`, `file:${A}:${FP}:x`]) expect(isVideoKey(k), k).toBe(false);
    expect([isObservationKind("typography"), isObservationKind("vibes"), isObservationKind(null)]).toEqual([true, false, false]);
    expect(OBSERVATION_KINDS.every((k) => /^[a-z_]{3,40}$/.test(k))).toBe(true);
  });
});

describe("when a video may be paid for", () => {
  const now = new Date("2026-12-05T12:00:00.000Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  it("never tried: yes. Done: never again. Being tried: not until the try is stale. Failed: after a while, a few times at most", () => {
    expect(notNow(null, now)).toBeNull();
    expect(notNow({ status: "ok", attempts: 1, claimedAt: ago(10_000) }, now)).toBe("done");
    expect(notNow({ status: "pending", attempts: 1, claimedAt: ago(OBSERVATION_LIMITS.staleClaimMinutes - 1) }, now)).toBe("busy");
    expect(notNow({ status: "pending", attempts: 1, claimedAt: ago(OBSERVATION_LIMITS.staleClaimMinutes + 1) }, now)).toBeNull();
    expect(notNow({ status: "failed", attempts: 1, claimedAt: ago(OBSERVATION_LIMITS.retryAfterHours * 60 - 1) }, now)).toBe("failed_recently");
    expect(notNow({ status: "failed", attempts: 1, claimedAt: ago(OBSERVATION_LIMITS.retryAfterHours * 60 + 1) }, now)).toBeNull();
    // Out of tries is final, whether the last try failed or never finished, however long ago.
    for (const status of ["failed", "pending"] as const) expect(notNow({ status, attempts: OBSERVATION_LIMITS.maxAttempts, claimedAt: ago(100_000) }, now)).toBe("out_of_tries");
    expect(OBSERVATION_LIMITS.maxAttempts).toBeGreaterThanOrEqual(1);
  });
});

describe("the kinds, and which key may hold which", () => {
  it("the four a look gives are exactly the four they were; the two heard kinds are new; every kind is one of the two lists and fits the table's check", () => {
    expect([...LOOK_KINDS]).toEqual(["typography", "composition", "techniques", "color"]);
    expect([...HEARD_KINDS]).toEqual(["transcript", "storytelling"]);
    expect([...OBSERVATION_KINDS]).toEqual([...LOOK_KINDS, ...HEARD_KINDS]);
    expect(OBSERVATION_KINDS.every((k) => /^[a-z_]{3,40}$/.test(k))).toBe(true);
    for (const k of LOOK_KINDS) expect([k, isLookKind(k), isHeardKind(k), isObservationKind(k)]).toEqual([k, true, false, true]);
    for (const k of HEARD_KINDS) expect([k, isLookKind(k), isHeardKind(k), isObservationKind(k)]).toEqual([k, false, true, true]);
    for (const k of ["audio", "speech", "Transcript", "", null, undefined, 3]) expect([k, isLookKind(k), isHeardKind(k), isObservationKind(k)]).toEqual([k, false, false, false]);
  });

  it("a heard kind is held only under a customer's own file, never under a public post; a look's kinds are held under either", () => {
    const [post, file] = [igKey("DAbc_123-xy")!, fileKey(A, FP)!];
    for (const k of LOOK_KINDS) expect([k, mayHold(post, k), mayHold(file, k)]).toEqual([k, true, true]);
    for (const k of HEARD_KINDS) expect([k, mayHold(post, k), mayHold(file, k)]).toEqual([k, false, true]);
    // Nothing that is not a key or not a kind, whatever the other is.
    for (const bad of ["", "ig:", `file:${A}`, `file:${FP}`, `upload:${FP}`, `file:${A}:${FP}:x`, null as never]) for (const k of OBSERVATION_KINDS) expect([bad, k, mayHold(bad, k)]).toEqual([bad, k, false]);
    for (const k of ["vibes", "", "TRANSCRIPT", null as never]) expect([k, mayHold(file, k), mayHold(post, k)]).toEqual([k, false, false]);
  });
});
