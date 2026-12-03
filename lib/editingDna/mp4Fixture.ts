// Builds small MP4-shaped files for tests: the boxes and the list that says
// where the media is, with nothing playable in them. Used only by tests of the
// layout check (./probe.ts mp4Layout) and of the reader with a stand-in tool.

export const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
const u64 = (n: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; };
const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
export const join = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
};
export const zeros = (n: number) => new Uint8Array(n);

/** A box: its length, its name, then what it holds. */
export const box = (name: string, ...parts: Uint8Array[]): Uint8Array => { const body = join(...parts); return join(u32(8 + body.byteLength), text(name), body); };
/** The same, with its length written the 8-byte way; `says` overrides the length it states. */
export const bigBox = (name: string, body: Uint8Array, says?: number): Uint8Array => join(u32(1), text(name), u64(says ?? 16 + body.byteLength), body);
/** A box that says it runs to the end of the file. */
export const openBox = (name: string, body: Uint8Array): Uint8Array => join(u32(0), text(name), body);
/** A box whose stated length is not its real one. */
export const lyingBox = (name: string, body: Uint8Array, says: number): Uint8Array => join(u32(says), text(name), body);

/** The list of where a track's media chunks start, counted from the start of the file. */
export const stco = (offsets: number[]) => box("stco", u32(0), u32(offsets.length), ...offsets.map(u32));
export const co64 = (offsets: number[]) => box("co64", u32(0), u32(offsets.length), ...offsets.map(u64));
/** A track holding that list, at the depth a real file keeps it. */
export const trak = (list: Uint8Array) => box("trak", box("mdia", box("minf", box("stbl", list))));
/** The description of the whole video: one track per list of offsets, plus anything extra. */
export const moov = (tracks: number[][], ...extra: Uint8Array[]) => box("moov", ...tracks.map((o) => trak(stco(o))), ...extra);

const FTYP = box("ftyp", zeros(8));
/**
 * A whole, unfragmented file of `size` bytes with its description first: a
 * file-type box, the description, and media, with the description pointing at
 * two places inside the media.
 */
export function wholeMp4(size = 5000): Uint8Array {
  const describe = (at: number) => moov([[at, at + 100]]);
  const head = FTYP.byteLength + describe(0).byteLength;
  return join(FTYP, describe(head + 8), box("mdat", zeros(size - head - 8)));
}
/** The same with the media first and the description at the end, as a camera writes it. */
export function wholeMp4DescribedLast(size = 5000): Uint8Array {
  const tail = moov([[FTYP.byteLength + 8, FTYP.byteLength + 108]]);
  return join(FTYP, box("mdat", zeros(size - FTYP.byteLength - 8 - tail.byteLength)), tail);
}
