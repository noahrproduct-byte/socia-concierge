// What ffmpeg says about a file when it opens it, read from its log: the
// length, the picture's size and frame rate, and whether there is a picture
// and a sound track. Pure. Only the input part of the log is read; what ffmpeg
// prints about its own output is ignored. Anything the log does not say is
// null, never guessed.

export type FileProbe = {
  /** The kinds of file ffmpeg read it as ("mov", "mp4", ...); empty when the log has no input section. */
  formats: string[];
  /** Which of the file's streams the picture is: the first video stream that is not a cover image. The size and rate below are that stream's. */
  videoIndex: number | null;
  durationSec: number | null;
  /** The picture as it is shown: a file stored sideways with a rotation mark has its sides swapped here. */
  width: number | null;
  height: number | null;
  fps: number | null;
  /** null when the log has no input section at all, so nothing is known. */
  hasVideo: boolean | null;
  hasAudio: boolean | null;
  /** The picture's stream says it is HDR (PQ or HLG). Its values do not mean what an ordinary picture's do. */
  hdr: boolean;
};

const EMPTY: FileProbe = { formats: [], videoIndex: null, durationSec: null, width: null, height: null, fps: null, hasVideo: null, hasAudio: null, hdr: false };

export function probeFrom(log: string): FileProbe {
  const start = log.search(/^Input #0,/m);
  if (start < 0) return EMPTY;
  const rest = log.slice(start);
  const end = rest.search(/^(Output #\d|Stream mapping:)/m);
  const input = end < 0 ? rest : rest.slice(0, end);

  const d = input.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  const seconds = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : null;

  // The first video stream that is a real picture: a cover image attached to a file is not the video.
  const lines = input.split("\n");
  const at = lines.findIndex((l) => /^\s*Stream #\d+:\d+.*: Video:/.test(l) && !/attached pic/.test(l));
  let width: number | null = null, height: number | null = null, fps: number | null = null;
  let videoIndex: number | null = null;
  let hdr = false;
  if (at >= 0) {
    // "yuv420p10le(tv, bt2020nc/bt2020/smpte2084, progressive)": the pixel format, then what the stream says of its
    // range and colour. PQ (smpte2084) and HLG (arib-std-b67) are the two HDR kinds.
    const pix = lines[at].match(/: Video: [^,]+,\s*[a-z0-9]+\(([^)]*)\)/);
    if (pix) {
      const said = pix[1].split(/[,/]\s*|\s+/);
      hdr = said.includes("smpte2084") || said.includes("arib-std-b67");
    }
    const index = lines[at].match(/^\s*Stream #\d+:(\d+)/);
    if (index) videoIndex = Number(index[1]);
    const size = lines[at].match(/,\s*(\d{2,5})x(\d{2,5})(?=[\s,\[]|$)/);
    if (size) { width = Number(size[1]); height = Number(size[2]); }
    const rate = lines[at].match(/,\s*([\d.]+)\s*fps\b/);
    if (rate && Number(rate[1]) > 0) fps = Number(rate[1]);
    // Side data of this stream follows it, up to the next stream. A quarter turn swaps the sides.
    for (let i = at + 1; i < lines.length && !/^\s*Stream #/.test(lines[i]); i++) {
      const turn = lines[i].match(/rotation of (-?[\d.]+) degrees/);
      if (turn && width != null && height != null && Math.abs(Math.round(Number(turn[1]) / 90)) % 2 === 1) [width, height] = [height, width];
    }
  }
  const format = input.match(/^Input #0, ([^\s]+), from /m);
  return {
    formats: format ? format[1].split(",").filter(Boolean) : [],
    videoIndex,
    durationSec: seconds != null && Number.isFinite(seconds) && seconds > 0 ? seconds : null,
    width, height, fps,
    hasVideo: at >= 0,
    hasAudio: lines.some((l) => /^\s*Stream #\d+:\d+.*: Audio:/.test(l)),
    hdr,
  };
}

/**
 * Where a stream's data ends, in seconds, from ffmpeg's list of its packets
 * (`-c copy -f framecrc`, one stream): the latest moment any packet is shown
 * until, which is its presentation time plus its length, in the time base the
 * list states. Read without decoding, so it is where the picture in the file
 * really ends, to the frame. null when the list states no time base or holds
 * no packet. Pure.
 */
export function packetsEnd(list: string): number | null {
  const tb = list.match(/^#tb 0: (\d+)\/(\d+)/m);
  if (!tb || !(Number(tb[1]) > 0) || !(Number(tb[2]) > 0)) return null;
  let end: number | null = null;
  for (const m of list.matchAll(/^0,\s*-?\d+,\s*(-?\d+),\s*(\d+),/gm)) {
    const until = Number(m[1]) + Number(m[2]);
    if (end == null || until > end) end = until;
  }
  if (end == null || !(end > 0)) return null;
  const sec = (end * Number(tb[1])) / Number(tb[2]);
  return Number.isFinite(sec) ? sec : null;
}

const FIRST_BOXES = ["ftyp", "styp", "moov", "mdat", "free", "skip", "wide", "pnot", "uuid"];

export type Mp4Layout = {
  /** The file is laid out as MP4/MOV boxes from its first byte. */
  boxes: boolean;
  /** Every top-level box fits inside the file and the last one ends where the file does: nothing is missing from the end and nothing is left over. */
  whole: boolean;
  /** It has the box that describes the whole video (moov). */
  described: boolean;
  /**
   * It is written in fragments: a fragment box at the top level (moof, styp,
   * sidx, mfra), or the mark inside the description that says fragments
   * follow (mvex), which is there even when the file was cut before its first
   * fragment. Its length is then only the sum of the fragments that happen to
   * be present.
   */
  fragmented: boolean;
  /** A box says it runs "to the end of the file" (a length of 0), so its own length says nothing about whether the file is all there. */
  openEnded: boolean;
  /** There is media (an mdat box), and every piece of media the description points to starts inside the file. */
  media: boolean;
};

type Box = { type: string; from: number; to: number };

/** The boxes laid end to end between `from` and `to`. `ok` is false when one does not fit or the bytes stop making sense; `open` when one runs "to the end". */
function boxesIn(bytes: Uint8Array, view: DataView, from: number, to: number): { list: Box[]; ok: boolean; open: boolean; end: number } {
  const list: Box[] = [];
  let at = from, open = false;
  while (at + 8 <= to) {
    let size = view.getUint32(at);
    const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
    if (!/^[A-Za-z0-9 \u00a9]{4}$/.test(type)) return { list, ok: false, open, end: at };
    let header = 8;
    if (size === 1) {
      if (at + 16 > to) return { list, ok: false, open, end: at };
      const big = view.getBigUint64(at + 8);
      if (big > BigInt(Number.MAX_SAFE_INTEGER)) return { list, ok: false, open, end: at };
      size = Number(big);
      header = 16;
    } else if (size === 0) { size = to - at; open = true; }
    if (size < header || at + size > to) return { list: [...list, { type, from: at + header, to }], ok: false, open, end: at };
    list.push({ type, from: at + header, to: at + size });
    at += size;
  }
  return { list, ok: at === to, open, end: at };
}

/**
 * How an MP4 or MOV file is laid out, from its boxes alone: each is a 4-byte
 * length and a 4-byte name (a length of 1 means an 8-byte length follows; 0
 * means "to the end of the file"). Reads the top-level boxes and, inside the
 * description, only what says where the media is; never the media itself.
 * This is what tells a whole file from one cut off part way before any tool
 * is asked. Pure.
 */
export function mp4Layout(bytes: Uint8Array): Mp4Layout {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Mp4Layout = { boxes: false, whole: false, described: false, fragmented: false, openEnded: false, media: false };
  if (bytes.byteLength < 8) return out;
  const first = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  // The first box of an MP4 or MOV is one of a handful; anything else is some other kind of file whose first bytes
  // only happen to look like a name.
  if (!FIRST_BOXES.includes(first)) return out;
  const top = boxesIn(bytes, view, 0, bytes.byteLength);
  out.boxes = true;
  out.whole = top.ok;
  out.openEnded = top.open;
  out.fragmented = top.list.some((b) => b.type === "moof" || b.type === "styp" || b.type === "sidx" || b.type === "mfra");
  const moov = top.list.find((b) => b.type === "moov" && b.to <= bytes.byteLength);
  if (!moov) return out;
  out.described = true;
  // The boxes inside a box. If they cannot be followed to its end (a name that is not one, a length that does not
  // fit), what the description says cannot be relied on, and the file is not taken as having its media.
  let followed = true;
  const inside = (b: Box) => { const r = boxesIn(bytes, view, b.from, b.to); if (!r.ok) followed = false; return r.list.filter((c) => c.to <= b.to); };
  const parts = inside(moov);
  if (parts.some((b) => b.type === "mvex")) out.fragmented = true;
  // Where the media is: each track's list of chunk offsets (stco, or co64 for 8-byte offsets), counted from the
  // start of the file.
  let chunks = 0, allInside = true;
  for (const trak of parts.filter((b) => b.type === "trak")) {
    for (const mdia of inside(trak).filter((b) => b.type === "mdia")) for (const minf of inside(mdia).filter((b) => b.type === "minf")) for (const stbl of inside(minf).filter((b) => b.type === "stbl")) {
      for (const t of inside(stbl).filter((b) => b.type === "stco" || b.type === "co64")) {
        const wide = t.type === "co64";
        if (t.from + 8 > t.to) { allInside = false; continue; }
        const n = view.getUint32(t.from + 4);
        if (t.from + 8 + n * (wide ? 8 : 4) > t.to) { allInside = false; continue; }
        for (let i = 0; i < n; i++) {
          const at = t.from + 8 + i * (wide ? 8 : 4);
          const offset = wide ? Number(view.getBigUint64(at)) : view.getUint32(at);
          chunks++;
          if (!(offset < bytes.byteLength)) allInside = false;
        }
      }
    }
  }
  out.media = top.list.some((b) => b.type === "mdat") && chunks > 0 && allInside && followed;
  return out;
}
