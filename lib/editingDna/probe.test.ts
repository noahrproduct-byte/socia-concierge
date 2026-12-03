import { describe, expect, it } from "vitest";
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
    expect(probeFrom(INPUT + OUTPUT)).toEqual({ formats: ["mov", "mp4", "m4a", "3gp", "3g2", "mj2"], videoIndex: 0, durationSec: 74.03, width: 1080, height: 1920, fps: 29.97, hasVideo: true, hasAudio: true });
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
    expect(probeFrom(onlyCover)).toEqual({ formats: ["mp3"], videoIndex: null, durationSec: 30, width: null, height: null, fps: null, hasVideo: false, hasAudio: true });
  });

  it("says nothing it was not told: a missing rate, size or length is null, and a log with no file is all unknown", () => {
    const bare = "Input #0, matroska,webm, from 'TEST':\n  Duration: N/A, start: 0.000000, bitrate: N/A\n  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 720x1280, SAR 1:1 DAR 9:16, 1k tbr, 1k tbn (default)\n";
    expect(probeFrom(bare)).toEqual({ formats: ["matroska", "webm"], videoIndex: 0, durationSec: null, width: 720, height: 1280, fps: null, hasVideo: true, hasAudio: false });
    expect(probeFrom("TEST: No such file or directory\n")).toEqual({ formats: [], videoIndex: null, durationSec: null, width: null, height: null, fps: null, hasVideo: null, hasAudio: null });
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
  const file = (...boxes: [string, number, { size?: number; big?: boolean }?][]) => {
    const parts = boxes.map(([name, payload, o]) => {
      const header = o?.big ? 16 : 8;
      const b = new Uint8Array(header + payload);
      const v = new DataView(b.buffer);
      v.setUint32(0, o?.big ? 1 : o?.size ?? header + payload);
      for (let i = 0; i < 4; i++) b[4 + i] = name.charCodeAt(i);
      if (o?.big) v.setBigUint64(8, BigInt(o.size ?? header + payload));
      return b;
    });
    const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.byteLength; }
    return out;
  };
  const WHOLE = { boxes: true, whole: true, described: true, fragmented: false };

  it("a whole file is one whose every box fits, in any order of boxes and with either way of writing a length", () => {
    expect(mp4Layout(file(["ftyp", 8], ["moov", 100], ["mdat", 1000]))).toEqual(WHOLE);
    expect(mp4Layout(file(["ftyp", 8], ["mdat", 1000], ["moov", 100]))).toEqual(WHOLE);
    expect(mp4Layout(file(["ftyp", 8], ["moov", 100], ["mdat", 1000, { big: true }]))).toEqual(WHOLE);
    // A last box that says "to the end of the file" ends where the file does.
    expect(mp4Layout(file(["ftyp", 8], ["moov", 100], ["mdat", 1000, { size: 0 }]))).toEqual(WHOLE);
    expect(mp4Layout(file(["ftyp", 8], ["moov", 100], ["free", 0], ["wide", 0], ["mdat", 10]))).toEqual(WHOLE);
    // A view into a larger buffer is read as the view alone.
    const padded = new Uint8Array([9, 9, 9, ...file(["ftyp", 8], ["moov", 4]), 9, 9]);
    expect(mp4Layout(padded.subarray(3, padded.length - 2))).toEqual(WHOLE);
  });

  it("a file cut off part way is not whole, wherever the cut falls", () => {
    const whole = file(["ftyp", 8], ["moov", 100], ["mdat", 1000]);
    for (const n of [whole.length - 1, whole.length - 500, 16 + 108 + 9, 16 + 108 + 4, 16 + 50, 20, 17]) expect(mp4Layout(whole.slice(0, n)), String(n)).toMatchObject({ boxes: true, whole: false });
    // Cut exactly between two boxes, the boxes that are left all fit: what gives it away is that nothing describes the video.
    expect(mp4Layout(file(["ftyp", 8], ["mdat", 1000], ["moov", 100]).slice(0, 16 + 1008))).toEqual({ boxes: true, whole: true, described: false, fragmented: false });
    expect(mp4Layout(file(["ftyp", 8], ["moov", 100], ["mdat", 1000, { big: true, size: 5000 }]))).toMatchObject({ whole: false });
    expect(mp4Layout(file(["ftyp", 8], ["moov", 100], ["mdat", 0, { size: 4 }]))).toMatchObject({ whole: false });
  });

  it("a file written in fragments says so, whole or not", () => {
    for (const name of ["moof", "styp", "sidx", "mfra"]) expect(mp4Layout(file(["ftyp", 8], ["moov", 100], [name, 40], ["mdat", 100])), name).toEqual({ ...WHOLE, fragmented: true });
    expect(mp4Layout(file(["ftyp", 8], ["moov", 100], ["moof", 40], ["mdat", 100]).slice(0, 150))).toMatchObject({ fragmented: true, whole: false });
  });

  it("what is not boxes at all is not an MP4", () => {
    for (const b of [new Uint8Array(0), new Uint8Array(7), new Uint8Array(5000), new TextEncoder().encode("TEST this is not a video, it is a sentence"), new Uint8Array([0x47, 0x40, 0x11, 0x10, 0, 0x42, 0xf0, 0x25, 0, 1, 0xc1, 0])]) expect(mp4Layout(b).boxes, String(b.length)).toBe(false);
  });
});

