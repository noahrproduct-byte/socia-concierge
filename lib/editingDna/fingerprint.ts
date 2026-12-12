// The content fingerprint of a file SOCIA fetched on the server, worked out
// exactly as the browser works it out for an upload
// (lib/studioClips/ingest.ts fingerprintFile): SHA-256 over the file's size in
// decimal and then the whole file when it is 3 MB or less, or three 1 MB
// samples (start, middle, end) when it is larger. So the same file reached as
// an Instagram post and as an upload gets the same fingerprint, and is counted
// once (./evidence.ts). Not a full hash of a large file, and never presented
// as one. A test holds this against the browser's function byte for byte.

import { createHash } from "node:crypto";

const MB = 1024 * 1024;

export function fingerprintBytes(bytes: Uint8Array): string {
  const size = bytes.byteLength;
  const spots = size <= 3 * MB ? [[0, size]] : [[0, MB], [Math.floor(size / 2 - MB / 2), Math.floor(size / 2 + MB / 2)], [size - MB, size]];
  const h = createHash("sha256");
  h.update(`${size}`);
  for (const [a, b] of spots) h.update(bytes.subarray(a, b));
  return h.digest("hex");
}
