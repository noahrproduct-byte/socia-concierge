import { describe, expect, it } from "vitest";
import { lastTime, probeFrom } from "./probe";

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
    expect(probeFrom(INPUT + OUTPUT)).toEqual({ durationSec: 74.03, width: 1080, height: 1920, fps: 29.97, hasVideo: true, hasAudio: true });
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
    expect(probeFrom(cover)).toMatchObject({ width: 1080, height: 1920, hasVideo: true });
    const onlyCover = "Input #0, mp3, from 'TEST':\n  Duration: 00:00:30.00, start: 0.0\n  Stream #0:0: Audio: mp3, 44100 Hz, stereo\n  Stream #0:1: Video: mjpeg, yuvj420p, 600x600, 90k tbr (attached pic)\n";
    expect(probeFrom(onlyCover)).toEqual({ durationSec: 30, width: null, height: null, fps: null, hasVideo: false, hasAudio: true });
  });

  it("says nothing it was not told: a missing rate, size or length is null, and a log with no file is all unknown", () => {
    const bare = "Input #0, matroska,webm, from 'TEST':\n  Duration: N/A, start: 0.000000, bitrate: N/A\n  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 720x1280, SAR 1:1 DAR 9:16, 1k tbr, 1k tbn (default)\n";
    expect(probeFrom(bare)).toEqual({ durationSec: null, width: 720, height: 1280, fps: null, hasVideo: true, hasAudio: false });
    expect(probeFrom("TEST: No such file or directory\n")).toEqual({ durationSec: null, width: null, height: null, fps: null, hasVideo: null, hasAudio: null });
    expect(probeFrom("")).toMatchObject({ hasVideo: null, hasAudio: null });
    expect(probeFrom("Input #0, mov, from 'TEST':\n  Duration: 00:00:00.00, start: 0\n").durationSec).toBeNull();
  });

  it("the last position reached is the last one reported, and a negative or missing one is none", () => {
    expect(lastTime("frame=    0 fps=0.0 q=-1.0 size=0kB time=-00:00:00.06 bitrate=N/A\rframe=  240 fps=0.0 q=-1.0 Lsize=N/A time=00:00:07.90 bitrate=N/A speed=8e+03x\n")).toBe(7.9);
    expect(lastTime("time=00:00:03.50 x\rtime=01:02:03.25 y")).toBe(3723.25);
    expect(lastTime("frame=0 time=00:00:05.00\rframe=0 time=-577014:32:22.77 bitrate=N/A")).toBeNull();
    expect(lastTime("time=N/A")).toBeNull();
    expect(lastTime("")).toBeNull();
  });
});
