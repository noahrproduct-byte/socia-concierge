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
};

const EMPTY: FileProbe = { formats: [], videoIndex: null, durationSec: null, width: null, height: null, fps: null, hasVideo: null, hasAudio: null };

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
  if (at >= 0) {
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
