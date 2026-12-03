import { describe, expect, it } from "vitest";
import { fingerprintFile } from "@/lib/studioClips/ingest";
import { fingerprintBytes } from "./fingerprint";

const MB = 1024 * 1024;
/** Bytes that differ everywhere, so a wrong slice gives a different answer. */
const bytes = (n: number, seed = 7) => { const b = new Uint8Array(n); let s = seed; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) % 2147483648; b[i] = s & 255; } return b; };

describe("a file's fingerprint on the server", () => {
  it("is the browser's fingerprint of the same file, byte for byte, small or large", async () => {
    for (const n of [1, 1000, 3 * MB - 1, 3 * MB, 3 * MB + 1, 5 * MB + 12_345, 9 * MB]) {
      const b = bytes(n, n);
      expect(fingerprintBytes(b), `${n} bytes`).toBe(await fingerprintFile(new File([b], "TEST.mp4")));
    }
    // Seven files, up to 9 MB, each made and hashed twice: given room, so a busy machine does not fail it.
  }, 60_000);

  it("is 64 hex characters, the same every time, and different for a different file of the same size", () => {
    const a = fingerprintBytes(bytes(5000, 1));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(fingerprintBytes(bytes(5000, 1))).toBe(a);
    expect(fingerprintBytes(bytes(5000, 2))).not.toBe(a);
    expect(fingerprintBytes(bytes(5001, 1))).not.toBe(a);
  });

  it("reads a view into a larger buffer as the view alone", () => {
    const big = bytes(6000, 3);
    expect(fingerprintBytes(big.subarray(1000, 3000))).toBe(fingerprintBytes(big.slice(1000, 3000)));
  });
});
