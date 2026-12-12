import { describe, expect, it } from "vitest";
import { bigBox, box, co64, join, lyingBox, moov, openBox, stco, trak, u32, wholeMp4, wholeMp4DescribedLast, zeros } from "./mp4Fixture";
import { mp4Layout, packetsEnd, probeFrom } from "./probe";

const INPUT = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/tmp/TEST/video':
  Metadata:
    major_brand     : isom
  Duration: 00:01:14.03, start: 0.000000, bitrate: 2534 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1080x1920 [SAR 1:1 DAR 9:16], 2400 kb/s, 29.97 fps, 29.97 tbr, 30k tbn (default)
    Metadata:
      handler_name    : VideoHandler
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 128 kb/s (default)
`;
const OUTPUT = `Stream mapping:
  Stream #0:0 -> #0:0 (h264 (native) -> wrapped_avframe (native))
Output #0, null, to 'pipe:':
  Stream #0:0(und): Video: wrapped_avframe, yuv420p(progressive), 640x360 [SAR 1:1 DAR 16:9], q=2-31, 200 kb/s, 60 fps, 60 tbn (default)
  Stream #0:1(und): Audio: pcm_s16le, 44100 Hz, stereo, s16, 1411 kb/s (default)
`;

describe("what ffmpeg says about a file it opened", () => {
  it("gives the length, the picture's size and rate, and whether there is sound", () => {
    expect(probeFrom(INPUT + OUTPUT)).toEqual({ formats: ["mov", "mp4", "m4a", "3gp", "3g2", "mj2"], videoIndex: 0, durationSec: 74.03, width: 1080, height: 1920, fps: 29.97, hasVideo: true, hasAudio: true, hdr: false });
  });

  it("says when the picture's stream is HDR, and only then", () => {
    const hdr = (as: string) => probeFrom(INPUT.replace("yuv420p(tv, bt709, progressive)", as)).hdr;
    expect(hdr("yuv420p10le(tv, bt2020nc/bt2020/smpte2084, progressive)")).toBe(true);
    expect(hdr("yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67)")).toBe(true);
    // Ordinary pictures, wide colour that is not HDR, and a stream that says nothing.
    for (const as of ["yuv420p(tv, bt709, progressive)", "yuvj420p(pc, bt470bg/unknown/unknown)", "yuv420p10le(tv, bt2020nc/bt2020/bt709)", "yuv420p(tv, smpte170m/bt470bg/smpte170m, progressive)", "yuv420p", "yuv420p(progressive)"]) expect(hdr(as), as).toBe(false);
    // What a cover image says is not what the picture says.
    const cover = INPUT.replace("  Stream #0:0", "  Stream #0:2[0x0]: Video: mjpeg (Baseline), yuvj420p(pc, bt2020nc/bt2020/smpte2084), 600x600, 90k tbr, 90k tbn (attached pic)\n  Stream #0:0");
    expect(probeFrom(cover).hdr).toBe(false);
  });

  it("reads the file it opened, not what it was told to write", () => {
    const silent = INPUT.split("\n").filter((l) => !/Audio:/.test(l)).join("\n");
    expect(probeFrom(silent + OUTPUT)).toMatchObject({ width: 1080, height: 1920, fps: 29.97, hasAudio: false });
  });

  it("a file stored sideways with a rotation mark is given as it is shown", () => {
    const turned = INPUT.replace("1080x1920 [SAR 1:1 DAR 9:16]", "1920x1080 [SAR 1:1 DAR 16:9]").replace("      handler_name    : VideoHandler\n", "      handler_name    : VideoHandler\n    Side data:\n      displaymatrix: rotation of -90.00 degrees\n");
    expect(probeFrom(turned)).toMatchObject({ width: 1080, height: 1920 });
    expect(probeFrom(turned.replace("-90.00", "180.00"))).toMatchObject({ width: 1920, height: 1080 });
    expect(probeFrom(turned.replace("-90.00", "270.00"))).toMatchObject({ width: 1080, height: 1920 });
    // A rotation mark on another stream turns nothing.
    const other = INPUT + "    Side data:\n      displaymatrix: rotation of -90.00 degrees\n";
    expect(probeFrom(other)).toMatchObject({ width: 1080, height: 1920 });
  });

  it("a cover image is not the video", () => {
    const cover = INPUT.replace("  Stream #0:0", "  Stream #0:2[0x0]: Video: mjpeg (Baseline), yuvj420p(pc), 600x600, 90k tbr, 90k tbn (attached pic)\n  Stream #0:0");
    // The picture is the stream after the cover image, and that is the one named for every later pass.
    expect(probeFrom(cover)).toMatchObject({ width: 1080, height: 1920, hasVideo: true, videoIndex: 0 });
    const second = INPUT.replace("Stream #0:0[0x1](und): Video", "Stream #0:3[0x1](und): Video").replace("  Stream #0:3", "  Stream #0:0: Video: mjpeg, yuvj420p, 600x600, 90k tbr (attached pic)\n  Stream #0:3");
    expect(probeFrom(second)).toMatchObject({ width: 1080, height: 1920, videoIndex: 3 });
    // Two real pictures: the first one, with its own size and rate.
    const two = INPUT.replace("  Stream #0:1", "  Stream #0:2: Video: h264, yuv420p, 180x320, 25 fps, 25 tbr (default)\n  Stream #0:1");
    expect(probeFrom(two)).toMatchObject({ width: 1080, height: 1920, fps: 29.97, videoIndex: 0 });
    const onlyCover = "Input #0, mp3, from 'TEST':\n  Duration: 00:00:30.00, start: 0.0\n  Stream #0:0: Audio: mp3, 44100 Hz, stereo\n  Stream #0:1: Video: mjpeg, yuvj420p, 600x600, 90k tbr (attached pic)\n";
    expect(probeFrom(onlyCover)).toEqual({ formats: ["mp3"], videoIndex: null, durationSec: 30, width: null, height: null, fps: null, hasVideo: false, hasAudio: true, hdr: false });
  });

  it("says nothing it was not told: a missing rate, size or length is null, and a log with no file is all unknown", () => {
    const bare = "Input #0, matroska,webm, from 'TEST':\n  Duration: N/A, start: 0.000000, bitrate: N/A\n  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 720x1280, SAR 1:1 DAR 9:16, 1k tbr, 1k tbn (default)\n";
    expect(probeFrom(bare)).toEqual({ formats: ["matroska", "webm"], videoIndex: 0, durationSec: null, width: 720, height: 1280, fps: null, hasVideo: true, hasAudio: false, hdr: false });
    expect(probeFrom("TEST: No such file or directory\n")).toEqual({ formats: [], videoIndex: null, durationSec: null, width: null, height: null, fps: null, hasVideo: null, hasAudio: null, hdr: false });
    expect(probeFrom("")).toMatchObject({ hasVideo: null, hasAudio: null });
    expect(probeFrom("Input #0, mov, from 'TEST':\n  Duration: 00:00:00.00, start: 0\n").durationSec).toBeNull();
  });

  it("where a stream's packets end is the latest moment any of them is shown until, in the list's own time base", () => {
    const LIST = "#software: Lavf60.3.100\n#tb 0: 1/15360\n#media_type 0: video\n0,      -1024,          0,      512,    24527, 0x369887b5\n0,       -512,       1024,      512,    23166, 0x640f85e2, F=0x0\n0,          0,        512,      512,    23134, 0x091c3ef4, F=0x0\n0,     121344,     122368,      512,    22001, 0xdc9bbb0c, F=0x0\n0,     121856,     121856,      512,    22001, 0xdc9bbb0c, F=0x0\n";
    // Not the last line: with frames stored out of order, the latest-shown packet is not the last one in the file.
    expect(packetsEnd(LIST)).toBe(8);
    expect(packetsEnd("#tb 0: 1/1000\n0, 0, 0, 200, 10, 0x1\n0, 200, 19800, 200, 10, 0x1\n")).toBe(20);
    expect(packetsEnd("#tb 0: 1/1000\n")).toBeNull();
    expect(packetsEnd("0, 0, 0, 200, 10, 0x1\n")).toBeNull();
    expect(packetsEnd("#tb 0: 1/0\n0, 0, 0, 200, 10, 0x1\n")).toBeNull();
    expect(packetsEnd("")).toBeNull();
  });
});

describe("how an MP4 or MOV file is laid out", () => {
  const WHOLE = { boxes: true, whole: true, described: true, fragmented: false, openEnded: false, media: true };
  const FTYP = box("ftyp", zeros(8));
  /** ftyp, a description pointing at `offsets`, then whatever follows. */
  const described = (offsets: number[][], ...rest: Uint8Array[]) => join(FTYP, moov(offsets), ...rest);

  it("a whole file is one whose every box fits and whose description points inside it, however it is ordered or written", () => {
    expect(mp4Layout(wholeMp4())).toEqual(WHOLE);
    expect(mp4Layout(wholeMp4DescribedLast())).toEqual(WHOLE);
    expect(mp4Layout(wholeMp4(200_000))).toEqual(WHOLE);
    // Media written with an 8-byte length, 8-byte offsets, several tracks, and padding boxes in between.
    expect(mp4Layout(described([[200]], bigBox("mdat", zeros(1000))))).toEqual(WHOLE);
    expect(mp4Layout(join(FTYP, box("moov", trak(co64([300, 400])), trak(stco([500]))), box("free", zeros(4)), box("wide"), box("mdat", zeros(1000))))).toEqual(WHOLE);
    expect(mp4Layout(join(box("uuid", zeros(16)), described([[200]], box("mdat", zeros(1000)))))).toEqual(WHOLE);
    // A view into a larger buffer is read as the view alone.
    const padded = join(zeros(3), wholeMp4(), zeros(2));
    expect(mp4Layout(padded.subarray(3, padded.length - 2))).toEqual(WHOLE);
  });

  it("a file cut off part way is not all there, wherever the cut falls", () => {
    for (const whole of [wholeMp4(), wholeMp4DescribedLast()]) {
      for (const n of [whole.length - 1, whole.length - 500, Math.floor(whole.length / 2), 200, 100, 30, 20, 17, 9]) {
        const l = mp4Layout(whole.slice(0, n));
        expect(l.whole && l.described && l.media, `${n} of ${whole.length}`).toBe(false);
      }
    }
    // Cut exactly between two boxes, every box that is left fits. What gives it away is what is missing:
    const first = wholeMp4();
    const head = first.length - (5000 - 16 - moov([[0, 0]]).byteLength);
    //   with the description first, the media it points at;
    expect(mp4Layout(first.slice(0, head))).toMatchObject({ boxes: true, whole: true, described: true, media: false });
    //   with the media first, the description.
    const last = wholeMp4DescribedLast();
    expect(mp4Layout(last.slice(0, last.length - moov([[0, 0]]).byteLength))).toMatchObject({ boxes: true, whole: true, described: false, media: false });
    // A second piece of media gone: the description points past the end.
    expect(mp4Layout(described([[200], [5000]], box("mdat", zeros(1000))))).toMatchObject({ whole: true, media: false });
    // A list of offsets that says it holds more than it does, or a description with no media listed at all.
    expect(mp4Layout(join(FTYP, box("moov", trak(lyingBox("stco", zeros(8), 16))), box("mdat", zeros(100))))).toMatchObject({ media: false });
    expect(mp4Layout(join(FTYP, box("moov"), box("mdat", zeros(100))))).toMatchObject({ described: true, media: false });
    // The same with 8-byte offsets: one that points past the end is seen as that, not read as its first four bytes.
    expect(mp4Layout(join(FTYP, box("moov", trak(co64([300, 9000]))), box("mdat", zeros(1000))))).toMatchObject({ whole: true, media: false });
    // One track's list is fine and another's says it holds five offsets when one is there.
    expect(mp4Layout(join(FTYP, box("moov", trak(stco([300])), trak(box("stco", u32(0), u32(5), u32(300)))), box("mdat", zeros(1000))))).toMatchObject({ whole: true, media: false });
    // A description that points inside the file, at something that is not media: there is no media box at all.
    expect(mp4Layout(join(FTYP, moov([[20, 40]]), box("free", zeros(200))))).toMatchObject({ whole: true, described: true, media: false });
    // A piece of media that would start exactly at the end of the file is not in it.
    const edge = join(FTYP, moov([[0]]), box("mdat", zeros(100)));
    const atEnd = join(FTYP, moov([[edge.length]]), box("mdat", zeros(100)));
    expect(mp4Layout(atEnd)).toMatchObject({ whole: true, media: false });
    expect(mp4Layout(join(FTYP, moov([[edge.length - 1]]), box("mdat", zeros(100))))).toMatchObject({ whole: true, media: true });
    // A list of offsets too short to hold even its own count, beside a track that is fine.
    expect(mp4Layout(join(FTYP, box("moov", trak(stco([300])), trak(box("stco", u32(0)))), box("mdat", zeros(1000))))).toMatchObject({ whole: true, media: false });
    // The same list as the very last thing in the file, where reading its count would run off the end.
    expect(mp4Layout(join(FTYP, box("mdat", zeros(1000)), box("moov", trak(stco([300])), trak(box("stco", u32(0))))))).toMatchObject({ whole: true, described: true, media: false });
    // Something inside the description that cannot be followed: what comes after it cannot be relied on, so the
    // file is not taken as having its media, and a fragment mark hidden behind it changes nothing.
    const junk = join(u32(12), Uint8Array.from([0, 1, 2, 3]), zeros(4));
    expect(mp4Layout(join(FTYP, box("moov", trak(stco([300])), junk, box("mvex", zeros(24))), box("mdat", zeros(1000))))).toMatchObject({ whole: true, described: true, media: false });
    // A box that says it is longer or shorter than it can be.
    expect(mp4Layout(described([[200]], bigBox("mdat", zeros(1000), 5000)))).toMatchObject({ whole: false });
    expect(mp4Layout(described([[200]], lyingBox("mdat", zeros(0), 4)))).toMatchObject({ whole: false });
  });

  it("bytes after the last box are not part of the video, so the file is not taken as whole", () => {
    for (const extra of [zeros(3), zeros(16), Uint8Array.from("TEST junk at the end", (c) => c.charCodeAt(0))]) expect(mp4Layout(join(wholeMp4(), extra)).whole, String(extra.length)).toBe(false);
  });

  it("a file written in fragments says so, whole or cut, and also when it was cut before its first fragment", () => {
    for (const name of ["moof", "styp", "sidx", "mfra"]) expect(mp4Layout(described([[200]], box(name, zeros(40)), box("mdat", zeros(1000)))), name).toEqual({ ...WHOLE, fragmented: true });
    expect(mp4Layout(described([[200]], box("moof", zeros(40)), box("mdat", zeros(1000))).slice(0, 150))).toMatchObject({ fragmented: true, whole: false });
    // The usual layout: the description holds the first samples and a mark that fragments follow. Cut just before
    // the first fragment, there is no fragment box anywhere, every box fits, and the media it points at is there.
    const cutBeforeFirstFragment = join(FTYP, moov([[200, 300]], box("mvex", zeros(24))), box("mdat", zeros(1000)));
    expect(mp4Layout(cutBeforeFirstFragment)).toEqual({ ...WHOLE, fragmented: true });
  });

  it("media that runs 'to the end of the file' says nothing about where the end should be", () => {
    const open = described([[200]], openBox("mdat", zeros(1000)));
    expect(mp4Layout(open)).toMatchObject({ openEnded: true });
    // However much of it is there, the boxes still fit: only the mark gives it away.
    expect(mp4Layout(open.slice(0, open.length - 600))).toMatchObject({ openEnded: true, whole: true });
  });

  it("what is not boxes at all is not an MP4", () => {
    for (const b of [zeros(0), zeros(7), zeros(5000), new TextEncoder().encode("TEST this is not a video, it is a sentence"), new Uint8Array([0x47, 0x40, 0x11, 0x10, 0, 0x42, 0xf0, 0x25, 0, 1, 0xc1, 0])]) expect(mp4Layout(b).boxes, String(b.length)).toBe(false);
  });
});
